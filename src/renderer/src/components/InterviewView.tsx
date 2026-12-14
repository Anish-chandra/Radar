import { useCallback, useEffect, useRef, useState } from 'react'
import type { AppSettings, InterviewAnswer, InterviewStatus, TranscriptEvent } from '@shared/types'
import ErrorCard from './ErrorCard'
import InterviewAudioTab from './InterviewAudioTab'

interface RecognitionLike {
  continuous: boolean
  interimResults: boolean
  lang: string
  start(): void
  stop(): void
  onresult: ((event: { resultIndex: number; results: { length: number; [i: number]: { isFinal: boolean; 0: { transcript: string } } } }) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
}

function floatToBase64Pcm16(input: Float32Array): string {
  const buffer = new ArrayBuffer(input.length * 2)
  const view = new DataView(buffer)
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]))
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true)
  }
  const bytes = new Uint8Array(buffer)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 8192) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 8192))
  }
  return btoa(bin)
}

export default function InterviewView({
  settings,
  notify,
  onOpenSettings,
  recordToggleSignal
}: {
  settings: AppSettings
  notify: (text: string, kind?: 'info' | 'error') => void
  onOpenSettings: () => void
  recordToggleSignal: number
}): React.JSX.Element {
  const [tab, setTab] = useState<'chat' | 'audio'>('chat')
  const [status, setStatus] = useState<InterviewStatus | null>(null)
  const [lines, setLines] = useState<TranscriptEvent[]>([])
  const [suggestion, setSuggestion] = useState('')
  const [manualText, setManualText] = useState('')
  const [running, setRunning] = useState(false)
  const [paused, setPaused] = useState(false)
  const [answers, setAnswers] = useState<InterviewAnswer[]>([])
  const [profileDraft, setProfileDraft] = useState(settings.interview.profileContext)
  const audioRef = useRef<{ ctx: AudioContext; stream: MediaStream; node: ScriptProcessorNode } | null>(null)
  const recognitionRef = useRef<RecognitionLike | null>(null)
  const pausedRef = useRef(false)
  const runningRef = useRef(false)
  const engine = settings.interview.engine

  useEffect(() => {
    runningRef.current = running
  }, [running])

  useEffect(() => {
    setProfileDraft(settings.interview.profileContext)
  }, [settings.interview.profileContext])

  useEffect(() => {
    const offT = window.radar.interview.onTranscript((e) => setLines((prev) => [...prev.slice(-300), e]))
    const offS = window.radar.interview.onStatus((s) => {
      setStatus(s)
      setRunning(s.running)
      if (s.error) notify(s.error.message, 'error')
    })
    const offSug = window.radar.interview.onSuggestion((text) => setSuggestion(text))
    const offAns = window.radar.interview.onAnswer((a) => {
      setAnswers((prev) => [...prev.slice(-50), a])
      if (a.error) notify(`Interview answer failed: ${a.error}`, 'error')
    })
    return () => {
      offT()
      offS()
      offSug()
      offAns()
    }
  }, [notify])

  const transcriptText = lines.map((l) => l.text).join(' ') + (manualText ? ` ${manualText}` : '')
  const autoSuggestedRef = useRef(0)

  useEffect(() => {
    if (!settings.interview.autoSuggest || !running) return
    const finalCount = lines.filter((l) => l.final).length
    if (finalCount === 0 || finalCount <= autoSuggestedRef.current) return
    const text = lines.map((l) => l.text).join(' ')
    const timer = setTimeout(() => {
      autoSuggestedRef.current = finalCount
      if (text.trim()) void window.radar.interview.suggest(text)
    }, 900)
    return () => clearTimeout(timer)
  }, [lines, running, settings.interview.autoSuggest])

  const stop = useCallback(() => {
    void window.radar.interview.stop()
    if (audioRef.current) {
      audioRef.current.node.disconnect()
      audioRef.current.stream.getTracks().forEach((t) => t.stop())
      void audioRef.current.ctx.close()
      audioRef.current = null
    }
    recognitionRef.current?.stop()
    recognitionRef.current = null
    pausedRef.current = false
    setPaused(false)
    setRunning(false)
  }, [])

  useEffect(() => () => stop(), [stop])

  const startWebSpeech = (): boolean => {
    const w = window as unknown as {
      SpeechRecognition?: new () => RecognitionLike
      webkitSpeechRecognition?: new () => RecognitionLike
    }
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition
    if (!Ctor) {
      notify('Web Speech is not available in this runtime. Use manual mode.', 'error')
      return false
    }
    const rec = new Ctor()
    rec.continuous = true
    rec.interimResults = true
    rec.lang = 'en-US'
    rec.onresult = (event) => {
      if (pausedRef.current) return
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const r = event.results[i]
        setLines((prev) => [...prev.slice(-300), { text: r[0].transcript, final: r.isFinal, at: Date.now() }])
      }
    }
    rec.onerror = (e) => notify(`Speech recognition: ${e.error}`, 'error')
    rec.onend = () => {
      if (!pausedRef.current && runningRef.current) setRunning(false)
    }
    rec.start()
    recognitionRef.current = rec
    return true
  }

  const start = async (): Promise<void> => {
    setSuggestion('')
    if (engine === 'manual') {
      setRunning(true)
      notify('Manual mode: type or paste the transcript below.')
      return
    }
    const s = await window.radar.interview.start()
    setStatus(s)
    if (!s.running) {
      notify(s.error?.message ?? s.detail ?? 'Interview mode failed to start', 'error')
      return
    }
    setRunning(true)
    if (engine === 'webspeech') {
      if (!startWebSpeech()) setRunning(false)
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const ctx = new AudioContext({ sampleRate: 16000 })
      const source = ctx.createMediaStreamSource(stream)
      const node = ctx.createScriptProcessor(4096, 1, 1)
      node.onaudioprocess = (ev) => {
        if (pausedRef.current) return
        const data = ev.inputBuffer.getChannelData(0)
        void window.radar.interview.chunk(floatToBase64Pcm16(data))
      }
      source.connect(node)
      node.connect(ctx.destination)
      audioRef.current = { ctx, stream, node }
    } catch (err) {
      notify(`Microphone unavailable: ${String(err)}`, 'error')
      stop()
    }
  }

  const togglePause = (): void => {
    const next = !paused
    pausedRef.current = next
    setPaused(next)
    if (engine === 'webspeech' && recognitionRef.current) {
      if (next) recognitionRef.current.stop()
      else recognitionRef.current.start()
    }
  }

  const suggest = async (): Promise<void> => {
    if (!transcriptText.trim()) {
      notify('No transcript yet.')
      return
    }
    setSuggestion('Thinking…')
    await window.radar.interview.suggest(transcriptText)
  }

  return (
    <div className="view">
      <div className="view-head">
        <h1>Interview</h1>
        <div className="segmented">
          <button className={tab === 'chat' ? 'active' : ''} onClick={() => setTab('chat')}>
            Chat
          </button>
          <button className={tab === 'audio' ? 'active' : ''} onClick={() => setTab('audio')}>
            Audio
          </button>
        </div>
        <span className="badge">no time limit</span>
        <span className="grow" />
        <span className="badge">{engine} bridge</span>
      </div>

      {tab === 'chat' ? (
        <div className="scroll">
          <div className="col" style={{ gap: 12 }}>
            <div className="card">
              <div className="row">
                <h3 className="grow" style={{ margin: 0 }}>
                  AI answers from the interviewer
                </h3>
                <button
                  className="ghost tiny"
                  onClick={() => {
                    setAnswers([])
                    void window.radar.interview.clear()
                  }}
                  disabled={answers.length === 0}
                >
                  Clear
                </button>
              </div>
              {answers.length === 0 && (
                <div className="muted small" style={{ marginTop: 8 }}>
                  Open the Audio tab, start recording, and the AI answers to interviewer questions appear here
                  automatically.
                </div>
              )}
              {answers.map((a, i) => (
                <div key={i} className="answer-entry">
                  <div className="small muted">
                    {new Date(a.at).toLocaleTimeString()} · Q: {a.question}
                  </div>
                  {a.error ? (
                    <div className="log-error">{a.error}</div>
                  ) : (
                    <div style={{ whiteSpace: 'pre-wrap' }}>{a.answer}</div>
                  )}
                </div>
              ))}
            </div>

            <div className="card">
              <h3>Candidate profile context (optional)</h3>
              <div className="small muted">
                Resume highlights or background used when generating answers. Stored locally in your settings.
              </div>
              <textarea
                style={{ marginTop: 8, minHeight: 70 }}
                value={profileDraft}
                onChange={(e) => setProfileDraft(e.target.value)}
                onBlur={() =>
                  void window.radar.settings.update({ interview: { ...settings.interview, profileContext: profileDraft } })
                }
                placeholder="e.g. 5 years backend engineer, TypeScript, distributed systems…"
              />
            </div>

            <div className="card">
              <div className="row">
                <h3 className="grow" style={{ margin: 0 }}>
                  AI answer suggestion
                </h3>
                <button onClick={() => void suggest()} disabled={!transcriptText.trim()}>
                  Suggest answer
                </button>
              </div>
              <div className="small" style={{ whiteSpace: 'pre-wrap', marginTop: 8, minHeight: 80 }}>
                {suggestion || 'Use the local bridge below (or the Audio tab) to get a transcript, then suggest.'}
              </div>
            </div>

            <details className="card">
              <summary style={{ cursor: 'pointer' }}>
                Local transcription bridge (Moonshine / Web Speech / manual)
              </summary>
              {status?.error && <ErrorCard error={status.error} onRetry={() => void start()} />}
              {status?.detail && <div className="small muted">{status.detail}</div>}
              <div className="row" style={{ marginTop: 8 }}>
                {running ? (
                  <>
                    <button className="danger" onClick={stop}>
                      Stop
                    </button>
                    {engine !== 'manual' && (
                      <button onClick={togglePause}>{paused ? 'Resume' : 'Pause'}</button>
                    )}
                  </>
                ) : (
                  <button className="primary" onClick={() => void start()}>
                    Start listening
                  </button>
                )}
                <span className={`badge ${running && !paused ? 'err' : paused ? 'warn' : ''}`}>
                  {running ? (paused ? '⏸ Paused' : '● Recording') : 'idle'}
                </span>
              </div>
              <div className="transcript" style={{ marginTop: 8 }}>
                {lines.length === 0 && <span className="muted small">Nothing captured yet.</span>}
                {lines.map((l, i) => (
                  <div key={i} className={`line ${l.final ? 'final' : 'partial'}`}>
                    {l.speaker ? `[${l.speaker === 'interviewer' ? 'Interviewer' : 'You'}] ` : ''}
                    {l.error ? <span className="log-error">{l.error}</span> : l.text}
                  </div>
                ))}
              </div>
              {engine === 'manual' && (
                <textarea
                  style={{ marginTop: 8, minHeight: 70 }}
                  placeholder="Type or paste the interview transcript…"
                  value={manualText}
                  onChange={(e) => setManualText(e.target.value)}
                />
              )}
              <div className="small muted" style={{ marginTop: 8 }}>
                Moonshine uses Python with <span className="mono">moonshine_voice</span>; model settings are in
                Settings → Interview.
              </div>
            </details>
          </div>
        </div>
      ) : (
        <div className="scroll">
          <InterviewAudioTab
            settings={settings}
            notify={notify}
            onOpenSettings={onOpenSettings}
            toggleSignal={recordToggleSignal}
          />
        </div>
      )}
    </div>
  )
}
