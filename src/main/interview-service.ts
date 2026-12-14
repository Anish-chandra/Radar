import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from 'electron'
import type {
  AppSettings,
  InterviewAnswer,
  InterviewStatus,
  SecretName,
  SerializedError,
  TranscriptCleanupResult,
  TranscriptEvent,
  TranscriptionProvider,
  UtteranceRequest
} from '@shared/types'
import { normalizeTranscript, shouldAutoAnswer } from '@shared/interview-routing'
import { BASE_SYSTEM_PROMPTS, resolveInstructions } from '@shared/instructions'
import { AppError, serializeError, withRetry } from './errors'
import type { AiService } from './ai-service'
import { transcribeAudio } from './transcription-client'

// Clean-room bridge for the installed `moonshine_voice` Python API:
//   Transcriber(model_path, model_arch), add_audio(List[float], sample_rate),
//   listener callbacks receiving events with a `line.text` field.
const MOONSHINE_BRIDGE = String.raw`
import sys, json, struct, traceback

def emit(obj):
    print(json.dumps(obj), flush=True)

def main():
    model_path = sys.argv[1] if len(sys.argv) > 1 else ""
    arch_name = sys.argv[2] if len(sys.argv) > 2 else "base"
    auto_download = (sys.argv[3] == "1") if len(sys.argv) > 3 else False
    try:
        from moonshine_voice import get_model_for_language, string_to_model_arch
        from moonshine_voice.transcriber import Transcriber, TranscriptEventListener
    except Exception as e:
        emit({"type": "error", "message": "moonshine_voice is not installed: %s" % e})
        return

    try:
        if not model_path:
            if not auto_download:
                emit({"type": "error", "message": "No Moonshine model path configured and auto-download is disabled."})
                return
            emit({"type": "status", "message": "Downloading Moonshine model..."})
            model_path = get_model_for_language("en")
        kwargs = {"model_path": model_path}
        try:
            arch = string_to_model_arch(arch_name) if arch_name else None
            if arch is not None:
                kwargs["model_arch"] = arch
        except Exception:
            pass
        transcriber = Transcriber(**kwargs)
    except Exception as e:
        emit({"type": "error", "message": "Could not load Moonshine model: %s" % e})
        return

    class Listener(TranscriptEventListener):
        def on_line_completed(self, event):
            line = getattr(event, "line", None)
            text = getattr(line, "text", "") if line is not None else ""
            if text:
                emit({"type": "transcript", "text": text, "final": True})
        def on_line_text_changed(self, event):
            line = getattr(event, "line", None)
            text = getattr(line, "text", "") if line is not None else ""
            if text:
                emit({"type": "transcript", "text": text, "final": False})
        def on_error(self, event):
            emit({"type": "error", "message": "Moonshine error: %s" % event})

    try:
        transcriber.add_listener(Listener())
        transcriber.start()
    except Exception as e:
        emit({"type": "error", "message": "Could not start transcriber: %s" % e})
        return

    emit({"type": "ready"})
    try:
        while True:
            data = sys.stdin.buffer.read(4096)
            if not data:
                break
            n = len(data) // 2
            if n == 0:
                continue
            samples = struct.unpack("<%dh" % n, data[: n * 2])
            floats = [s / 32768.0 for s in samples]
            try:
                transcriber.add_audio(floats, 16000)
            except Exception as e:
                emit({"type": "error", "message": "Transcription failed: %s" % e})
                break
    finally:
        try: transcriber.stop()
        except Exception: pass
        try: transcriber.close()
        except Exception: pass

if __name__ == "__main__":
    try:
        main()
    except Exception:
        emit({"type": "error", "message": traceback.format_exc()})
`;

export class InterviewService {
  private proc: ChildProcessWithoutNullStreams | null = null
  private running = false
  private engine: AppSettings['interview']['engine'] = 'moonshine'
  private lastError: SerializedError | null = null
  private lastTranscript = ''
  private lastTranscriptAt = 0
  private lastSubmittedQuestion: string | null = null
  private lastSubmittedAt = 0
  private context: { role: 'user' | 'assistant'; content: string }[] = []

  constructor(
    private getSettings: () => AppSettings,
    private ai: AiService,
    private sendTranscript: (e: TranscriptEvent) => void,
    private sendStatus: (s: InterviewStatus) => void,
    private sendSuggestion: (text: string) => void,
    private getSecret: (name: SecretName) => string | undefined,
    private sendAnswer: (a: InterviewAnswer) => void,
    private sendCleanup: (r: TranscriptCleanupResult) => void
  ) {}

  async start(): Promise<InterviewStatus> {
    const settings = this.getSettings().interview
    this.engine = settings.engine
    this.lastError = null
    if (this.running) return this.status()
    if (settings.engine !== 'moonshine') {
      // Web Speech / manual are driven by the renderer; nothing to spawn here.
      this.running = true
      const s: InterviewStatus = { running: true, engine: settings.engine, detail: 'Renderer-managed transcription' }
      this.sendStatus(s)
      return s
    }
    try {
      await this.startMoonshine(settings)
      this.running = true
      const s: InterviewStatus = { running: true, engine: 'moonshine', detail: 'Moonshine bridge started' }
      this.sendStatus(s)
      return s
    } catch (err) {
      const e: SerializedError = serializeError(err)
      this.running = false
      const s: InterviewStatus = { running: false, engine: 'moonshine', error: e }
      this.sendStatus(s)
      return s
    }
  }

  private async startMoonshine(settings: AppSettings['interview']): Promise<void> {
    const dir = app.getPath('userData')
    await mkdir(dir, { recursive: true })
    const scriptPath = join(dir, 'moonshine_bridge.py')
    await writeFile(scriptPath, MOONSHINE_BRIDGE, 'utf8')

    const python = settings.pythonCommand || 'python'
    const proc = spawn(
      python,
      ['-u', scriptPath, settings.modelPath ?? '', settings.modelArch ?? 'base', settings.autoDownload ? '1' : '0'],
      {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true
    })
    this.proc = proc
    let stderr = ''
    proc.stderr.on('data', (d: Buffer) => {
      stderr += d.toString()
      if (stderr.length > 4000) stderr = stderr.slice(-4000)
    })
    proc.stdout.on('data', (chunk: Buffer) => {
      for (const line of chunk.toString().split('\n')) {
        if (!line.trim()) continue
        try {
          const msg = JSON.parse(line) as { type: string; text?: string; final?: boolean; message?: string }
          if (msg.type === 'transcript' && msg.text) {
            this.sendTranscript({ text: msg.text, final: msg.final ?? true, at: Date.now() })
          } else if (msg.type === 'error') {
            this.lastError = {
              code: 'transcription_failed',
              message: msg.message ?? 'Moonshine error',
              retryable: false
            }
            this.sendStatus({ running: false, engine: 'moonshine', error: this.lastError })
          }
        } catch {
          // non-JSON output from the bridge is ignored
        }
      }
    })
    proc.on('exit', (code) => {
      this.proc = null
      this.running = false
      this.sendStatus({
        running: false,
        engine: 'moonshine',
        detail: `Bridge exited (${code})${stderr ? `: ${stderr.slice(-500)}` : ''}`,
        // Keep a previously reported bridge error visible instead of erasing it.
        error: this.lastError ?? undefined
      })
    })
    // Give the bridge a moment to report a startup error.
    await new Promise((r) => setTimeout(r, 700))
    if (proc.exitCode !== null) {
      throw new AppError(
        'transcription_failed',
        `Moonshine bridge exited immediately. ${stderr.slice(-600) || 'Check that Python and moonshine-voice are installed.'}`,
        { retryable: false, hint: 'Install with: pip install --user moonshine-voice, or switch to Web Speech.' }
      )
    }
  }

  /**
   * One segmented utterance from the Audio tab. Transcribes it, logs it with
   * its source, and only auto-answers interviewer speech.
   */
  async utterance(req: UtteranceRequest): Promise<void> {
    const settings = this.getSettings().interview
    const at = Date.now()
    const source = req.source === 'interviewer' ? 'interviewer' : 'user'
    if (typeof req.wavBase64 !== 'string' || req.wavBase64.length === 0) {
      this.sendTranscript({ text: '', final: true, at, speaker: source, error: 'Empty audio utterance.' })
      return
    }
    if (req.wavBase64.length > 20_000_000) {
      this.sendTranscript({ text: '', final: true, at, speaker: source, error: 'Audio utterance too large.' })
      return
    }

    const chain = this.providerChain(settings)
    if (chain.length === 0) {
      this.sendTranscript({
        text: '',
        final: true,
        at,
        speaker: source,
        error: 'No transcription provider configured. Add a Groq or OpenAI API key in Settings → Interview.'
      })
      return
    }

    let text = ''
    let lastErr: unknown
    let used: TranscriptionProvider | null = null
    for (const p of chain) {
      try {
        text = await withRetry(
          () =>
            transcribeAudio({
              provider: p.provider,
              apiKey: p.key,
              model: p.model,
              wavBase64: req.wavBase64,
              language: req.language ?? settings.language
            }),
          { retries: 1 }
        )
        used = p.provider
        break
      } catch (err) {
        lastErr = err
      }
    }
    if (!text) {
      this.sendTranscript({
        text: '',
        final: true,
        at,
        speaker: source,
        error: `Transcription failed: ${serializeError(lastErr).message}`
      })
      return
    }
    if (used && used !== settings.transcriptionProvider) {
      this.sendTranscript({
        text: '',
        final: true,
        at,
        speaker: source,
        error: `Fell back to ${used} after ${settings.transcriptionProvider} failed.`
      })
    }

    const normalized = normalizeTranscript(text)
    if (!normalized) return
    if (normalized === this.lastTranscript && Date.now() - this.lastTranscriptAt < 20_000) return
    this.lastTranscript = normalized
    this.lastTranscriptAt = Date.now()
    this.sendTranscript({ text: normalized, final: true, at: Date.now(), speaker: source })

    if (
      shouldAutoAnswer(source, normalized, settings.autoAnswers, this.lastSubmittedQuestion) &&
      Date.now() - this.lastSubmittedAt > 3_000
    ) {
      this.lastSubmittedQuestion = normalized
      this.lastSubmittedAt = Date.now()
      await this.generateAnswer(normalized)
    }
  }

  private providerChain(
    settings: AppSettings['interview']
  ): { provider: TranscriptionProvider; model: string; key: string }[] {
    const chain: { provider: TranscriptionProvider; model: string; key: string }[] = []
    const primary = settings.transcriptionProvider
    const primaryKey = this.getSecret(primary)
    if (primaryKey) {
      chain.push({
        provider: primary,
        model: primary === 'groq' ? settings.modelGroq : settings.modelOpenAI,
        key: primaryKey
      })
    }
    if (settings.allowFallback) {
      const other: TranscriptionProvider = primary === 'groq' ? 'openai' : 'groq'
      const key = this.getSecret(other)
      if (key) {
        chain.push({
          provider: other,
          model: other === 'groq' ? settings.modelGroq : settings.modelOpenAI,
          key
        })
      }
    }
    return chain
  }

  private async generateAnswer(question: string): Promise<void> {
    const profile = this.getSettings().interview.profileContext.trim()
    const resolved = resolveInstructions({
      mode: 'interview',
      baseSystem:
        BASE_SYSTEM_PROMPTS.interview +
        (profile ? `\n\nCandidate profile (use only when relevant):\n${profile}` : ''),
      instructions: this.getSettings().instructions
    })
    try {
      const answer = await this.ai.complete({
        system: resolved.system,
        messages: [...this.context, { role: 'user', content: question }]
      })
      this.context.push({ role: 'user', content: question }, { role: 'assistant', content: answer })
      if (this.context.length > 8) this.context = this.context.slice(-8)
      this.sendAnswer({ question, answer, at: Date.now() })
    } catch (err) {
      this.sendAnswer({ question, answer: '', at: Date.now(), error: serializeError(err).message })
    }
  }

  /**
   * AI cleanup of a transcript for readability. The source transcript is
   * never replaced or persisted - only a derived view is returned.
   */
  async cleanTranscript(text: string): Promise<void> {
    const at = Date.now()
    const source = (text ?? '').slice(0, 20000)
    if (!source.trim()) {
      this.sendCleanup({ sourceLength: 0, cleaned: '', at, error: 'Nothing to clean.' })
      return
    }
    const resolved = resolveInstructions({
      mode: 'audio',
      baseSystem: BASE_SYSTEM_PROMPTS.audio,
      instructions: this.getSettings().instructions
    })
    try {
      const cleaned = await this.ai.complete({
        system: resolved.system,
        messages: [
          {
            role: 'user',
            content: `Transcript to clean (do not alter the source, only produce a readable copy):\n${source}`
          }
        ]
      })
      this.sendCleanup({ sourceLength: source.length, cleaned, at })
    } catch (err) {
      this.sendCleanup({ sourceLength: source.length, cleaned: '', at, error: serializeError(err).message })
    }
  }

  clearContext(): void {
    this.context = []
    this.lastSubmittedQuestion = null
    this.lastSubmittedAt = 0
    this.lastTranscript = ''
    this.lastTranscriptAt = 0
  }

  writeAudio(base64Pcm16: string): void {
    if (!this.proc?.stdin.writable) return
    this.proc.stdin.write(Buffer.from(base64Pcm16, 'base64'))
  }

  stop(): void {
    this.running = false
    if (this.proc) {
      try {
        this.proc.stdin.end()
      } catch {
        // already closed
      }
      this.proc.kill()
      this.proc = null
    }
    this.sendStatus({ running: false, engine: this.engine, detail: 'Stopped' })
  }

  status(): InterviewStatus {
    return { running: this.running, engine: this.engine }
  }

  async suggest(transcript: string): Promise<void> {
    const text = transcript.trim()
    if (!text) return
    try {
      const resolved = resolveInstructions({
        mode: 'interview',
        baseSystem:
          'You are an interview copilot. Given the live transcript, suggest a concise, accurate answer the candidate can say. ' +
          'Use short bullet points, be specific, and never invent credentials. Keep it under 150 words.',
        instructions: this.getSettings().instructions
      })
      const answer = await this.ai.complete({
        system: resolved.system,
        messages: [{ role: 'user', content: `Live transcript so far:\n${text}\n\nSuggest the best answer.` }]
      })
      this.sendSuggestion(answer)
    } catch (err) {
      this.sendSuggestion(`Suggestion failed: ${serializeError(err).message}`)
    }
  }
}
