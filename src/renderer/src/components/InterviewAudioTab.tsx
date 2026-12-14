import { useCallback, useEffect, useRef, useState } from 'react'
import type { AppSettings, SecretStatus, TranscriptCleanupResult } from '@shared/types'
import { base64FromBytes, encodeWav, UtteranceSegmenter } from '@shared/audio'

type RecState = 'idle' | 'recording' | 'paused'

interface LogEntry {
  speaker?: 'interviewer' | 'user'
  text: string
  at: number
  error?: string
}

interface AudioDevice {
  deviceId: string
  label: string
}

interface CaptureResources {
  contexts: AudioContext[]
  streams: MediaStream[]
  nodes: ScriptProcessorNode[]
}

function emptyResources(): CaptureResources {
  return { contexts: [], streams: [], nodes: [] }
}

function formatDuration(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60)
  const s = totalSeconds % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export default function InterviewAudioTab({
  settings,
  notify,
  onOpenSettings,
  toggleSignal
}: {
  settings: AppSettings
  notify: (text: string, kind?: 'info' | 'error') => void
  onOpenSettings: () => void
  toggleSignal: number
}): React.JSX.Element {
  const [recState, setRecState] = useState<RecState>('idle')
  const [seconds, setSeconds] = useState(0)
  const [log, setLog] = useState<LogEntry[]>([])
  const [devices, setDevices] = useState<AudioDevice[]>([])
  const [micId, setMicId] = useState('')
  const [singleSource, setSingleSource] = useState<'mic' | 'system'>('mic')
  const [keyStatus, setKeyStatus] = useState<SecretStatus[]>([])
  const [loopbackNote, setLoopbackNote] = useState('')
  const [cleanupSource, setCleanupSource] = useState('')
  const [cleanup, setCleanup] = useState<TranscriptCleanupResult | null>(null)
  const resourcesRef = useRef<CaptureResources>(emptyResources())
  const pausedRef = useRef(false)
  const recStateRef = useRef<RecState>('idle')
  recStateRef.current = recState
  const logRef = useRef<HTMLDivElement>(null)

  const interview = settings.interview
  const hasKey = useCallback(
    (name: string): boolean => keyStatus.some((s) => s.provider === name && s.hasKey),
    [keyStatus]
  )

  const refreshDevices = useCallback(async (): Promise<void> => {
    try {
      const all = await navigator.mediaDevices.enumerateDevices()
      const inputs = all
        .filter((d) => d.kind === 'audioinput')
        .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Microphone ${i + 1}` }))
      setDevices(inputs)
      setMicId((cur) => cur || inputs[0]?.deviceId || '')
    } catch (err) {
      notify(`Could not list audio devices: ${String(err)}`, 'error')
    }
  }, [notify])

  useEffect(() => {
    void refreshDevices()
    void window.radar.secrets.status().then(setKeyStatus)
    const onChange = (): void => void refreshDevices()
    navigator.mediaDevices.addEventListener('devicechange', onChange)
    return () => navigator.mediaDevices.removeEventListener('devicechange', onChange)
  }, [refreshDevices])

  useEffect(() => {
    const off = window.radar.interview.onTranscript((e) =>
      setLog((prev) => [
        ...prev.slice(-400),
        { speaker: e.speaker, text: e.text, at: e.at, error: e.error }
      ])
    )
    const offCleanup = window.radar.interview.onCleanup((r) => setCleanup(r))
    return () => {
      off()
      offCleanup()
    }
  }, [])

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight })
  }, [log])

  useEffect(() => {
    if (recState !== 'recording') return
    const t = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [recState])

  const stopRecording = useCallback((): void => {
    const res = resourcesRef.current
    resourcesRef.current = emptyResources()
    for (const n of res.nodes) {
      try {
        n.disconnect()
      } catch {
        // already disconnected
      }
    }
    for (const s of res.streams) s.getTracks().forEach((t) => t.stop())
    for (const c of res.contexts) void c.close().catch(() => undefined)
    pausedRef.current = false
    setRecState('idle')
    setSeconds(0)
  }, [])

  useEffect(() => () => stopRecording(), [stopRecording])

  const startRecording = useCallback(async (): Promise<void> => {
    if (!hasKey('groq') && !hasKey('openai')) {
      notify(
        'No transcription provider configured. Add a Groq or OpenAI API key in Settings → Interview.',
        'error'
      )
      return
    }
    const res = emptyResources()
    try {
      const mic = await navigator.mediaDevices.getUserMedia({
        audio: micId ? { deviceId: { exact: micId } } : true
      })
      res.streams.push(mic)
      void refreshDevices()

      const targets: { stream: MediaStream; speaker: 'interviewer' | 'user' }[] = []

      const wantSystem = interview.dualSource || singleSource === 'system'
      if (wantSystem) {
        setLoopbackNote('')
        try {
          const screenSources = await window.radar.dual.sources()
          const screenSource = screenSources.find((s) => s.kind === 'screen')
          if (!screenSource) throw new Error('no screen source available for loopback')
          const constraints = {
            audio: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: screenSource.id } },
            video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: screenSource.id } }
          } as unknown as MediaStreamConstraints
          const loop = await navigator.mediaDevices.getUserMedia(constraints)
          loop.getVideoTracks().forEach((t) => t.stop())
          const audioTracks = loop.getAudioTracks()
          if (audioTracks.length === 0) {
            loop.getTracks().forEach((t) => t.stop())
            throw new Error('loopback returned no audio track')
          }
          const loopStream = new MediaStream(audioTracks)
          res.streams.push(loopStream)
          targets.push({ stream: loopStream, speaker: 'interviewer' })
        } catch (err) {
          setLoopbackNote(`System audio unavailable: ${err instanceof Error ? err.message : String(err)}`)
        }
      }
      if (!(interview.dualSource && targets.length > 0) && singleSource !== 'system') {
        targets.push({ stream: mic, speaker: 'user' })
      } else if (singleSource === 'system' && targets.length === 0) {
        targets.push({ stream: mic, speaker: 'interviewer' })
      }

      const ctx = new AudioContext({ sampleRate: 16000 })
      res.contexts.push(ctx)
      if (ctx.state === 'suspended') await ctx.resume()
      for (const { stream, speaker } of targets) {
        const sourceNode = ctx.createMediaStreamSource(stream)
        const node = ctx.createScriptProcessor(4096, 1, 1)
        const segmenter = new UtteranceSegmenter({ silenceMs: interview.silenceThreshold * 1000 })
        node.onaudioprocess = (ev) => {
          if (pausedRef.current) return
          const data = new Float32Array(ev.inputBuffer.getChannelData(0))
          for (const utterance of segmenter.process(data)) {
            const wav = encodeWav(utterance, 16000)
            void window.radar.interview.utterance({
              source: speaker,
              wavBase64: base64FromBytes(wav),
              language: interview.language
            })
          }
        }
        sourceNode.connect(node)
        node.connect(ctx.destination)
        res.nodes.push(node)
      }
      resourcesRef.current = res
      pausedRef.current = false
      setRecState('recording')
      setSeconds(0)
    } catch (err) {
      for (const s of res.streams) s.getTracks().forEach((t) => t.stop())
      for (const c of res.contexts) void c.close()
      notify(`Could not start recording: ${err instanceof Error ? err.message : String(err)}`, 'error')
    }
  }, [hasKey, micId, interview, singleSource, notify, refreshDevices])

  // Global Ctrl+Shift+L toggle (routed through App).
  useEffect(() => {
    if (toggleSignal === 0) return
    if (recStateRef.current === 'idle') void startRecording()
    else stopRecording()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toggleSignal])

  const togglePause = (): void => {
    if (recState === 'recording') {
      pausedRef.current = true
      setRecState('paused')
    } else if (recState === 'paused') {
      pausedRef.current = false
      setRecState('recording')
    }
  }

  const update = async (patch: Record<string, unknown>): Promise<void> => {
    await window.radar.settings.update(patch)
  }

  const logText = log
    .filter((e) => !e.error && e.text)
    .map((e) => `${e.speaker ? `[${e.speaker}] ` : ''}${e.text}`)
    .join('\n')

  return (
    <div className="col" style={{ gap: 12 }}>
      <div className="cards">
        <div className="card">
          <h3>Transcription providers</h3>
          <div className="col" style={{ gap: 6 }}>
            <div className="row">
              <span className={`badge ${hasKey('groq') ? 'ok' : ''}`}>Groq Whisper</span>
              <span className="small muted">{hasKey('groq') ? 'configured' : 'not configured'}</span>
            </div>
            <div className="row">
              <span className={`badge ${hasKey('openai') ? 'ok' : ''}`}>OpenAI Whisper</span>
              <span className="small muted">{hasKey('openai') ? 'configured' : 'not configured'}</span>
            </div>
            <div className="row">
              <span className="badge">Gemini</span>
              <span className="small muted">not supported for transcription</span>
            </div>
            <div className="row">
              <button className="tiny" onClick={onOpenSettings}>
                Provider settings
              </button>
            </div>
          </div>
        </div>

        <div className="card">
          <h3>Audio devices</h3>
          <div className="row">
            <button className="tiny" onClick={() => void refreshDevices()}>
              Refresh devices
            </button>
            <span className="small muted">{devices.length} input device(s)</span>
          </div>
          {interview.dualSource ? (
            <>
              <label>Interviewer audio source</label>
              <div className="small muted">System output (loopback) - captures what the interviewer says through your speakers/headphones.</div>
              <label>My microphone</label>
              <select value={micId} onChange={(e) => setMicId(e.target.value)} disabled={recState !== 'idle'}>
                {devices.length === 0 && <option value="">Default input</option>}
                {devices.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label}
                  </option>
                ))}
              </select>
            </>
          ) : (
            <>
              <label>Audio source</label>
              <div className="row">
                <select
                  value={singleSource}
                  onChange={(e) => setSingleSource(e.target.value as 'mic' | 'system')}
                  disabled={recState !== 'idle'}
                >
                  <option value="mic">Microphone</option>
                  <option value="system">System audio (loopback)</option>
                </select>
                {singleSource === 'mic' && (
                  <select value={micId} onChange={(e) => setMicId(e.target.value)} disabled={recState !== 'idle'}>
                    {devices.length === 0 && <option value="">Default input</option>}
                    {devices.map((d) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </>
          )}
          {loopbackNote && <div className="small" style={{ color: 'var(--warn)' }}>{loopbackNote}</div>}
          <label className="row" style={{ marginTop: 10 }}>
            <input
              type="checkbox"
              checked={interview.dualSource}
              onChange={(e) => void update({ interview: { ...interview, dualSource: e.target.checked } })}
              style={{ width: 'auto' }}
            />
            <span>Distinguish interviewer's voice from mine (2 sources)</span>
          </label>
          <div className="small muted">
            Only interviewer speech automatically triggers an AI answer. Your microphone speech is transcribed and
            logged separately.
          </div>
          <label className="row" style={{ marginTop: 8 }}>
            <input
              type="checkbox"
              checked={interview.autoAnswers}
              onChange={(e) => void update({ interview: { ...interview, autoAnswers: e.target.checked } })}
              style={{ width: 'auto' }}
            />
            <span>Automatically answer interviewer questions</span>
          </label>
        </div>

        <div className="card">
          <h3>Audio settings</h3>
          <label>Silence threshold (ends an utterance)</label>
          <select
            value={String(interview.silenceThreshold)}
            onChange={(e) =>
              void update({ interview: { ...interview, silenceThreshold: Number(e.target.value) } })
            }
          >
            <option value="1">1.0 s - fast</option>
            <option value="1.8">1.8 s - balanced</option>
            <option value="2.5">2.5 s - patient</option>
            <option value="3.5">3.5 s - very patient</option>
          </select>
          <label>Language</label>
          <select
            value={interview.language}
            onChange={(e) => void update({ interview: { ...interview, language: e.target.value } })}
          >
            <option value="en-US">English (US)</option>
            <option value="en-IN">English (India)</option>
            <option value="hi">Hindi</option>
            <option value="auto">Auto-detect</option>
          </select>
          <div className="small muted" style={{ marginTop: 8 }}>
            Audio is converted to 16 kHz mono WAV locally. It is sent to your selected transcription provider only
            after you start recording and an utterance is detected.
          </div>
        </div>
      </div>

      <div className="card">
        <div className="row">
          <h3 className="grow" style={{ margin: 0 }}>
            Recording
          </h3>
          {recState !== 'idle' && (
            <span className={`badge ${recState === 'paused' ? 'warn' : 'err'}`}>
              {recState === 'paused' ? '⏸ Paused' : '● Recording'} {formatDuration(seconds)}
            </span>
          )}
          <span className="badge mono">{formatDuration(seconds)}</span>
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          {recState === 'idle' ? (
            <button className="primary" onClick={() => void startRecording()}>
              Tap to Record
            </button>
          ) : (
            <>
              <button className="danger" onClick={stopRecording}>
                Listening… Tap to Stop
              </button>
              <button onClick={togglePause}>{recState === 'paused' ? 'Resume' : 'Pause'}</button>
            </>
          )}
          <button
            className="ghost"
            onClick={() => {
              setLog([])
              void window.radar.interview.clear()
            }}
            disabled={log.length === 0}
          >
            Clear transcription log
          </button>
        </div>
        <div className="small muted" style={{ marginTop: 6 }}>
          Global hotkey <span className="kbd">Ctrl+Shift+L</span> starts/stops recording.
        </div>
      </div>

      <div className="card">
        <h3>Transcript cleanup (AI)</h3>
        <div className="small muted">
          Produces a readable copy using the Audio instructions. The transcription log and the original transcript are
          never modified.
        </div>
        <textarea
          style={{ marginTop: 8, minHeight: 70 }}
          placeholder="Transcript to clean (defaults to the log above)"
          value={cleanupSource}
          onChange={(e) => setCleanupSource(e.target.value)}
        />
        <div className="row" style={{ marginTop: 8 }}>
          <button
            className="primary"
            disabled={!(cleanupSource.trim() || logText.trim())}
            onClick={() => void window.radar.interview.cleanup(cleanupSource.trim() || logText)}
          >
            Clean transcript (AI)
          </button>
          {cleanup && (
            <span className="small muted">
              Source {cleanup.sourceLength} chars · original unchanged · {new Date(cleanup.at).toLocaleTimeString()}
            </span>
          )}
        </div>
        {cleanup && (
          <div style={{ marginTop: 8 }}>
            {cleanup.error ? (
              <div className="log-error">{cleanup.error}</div>
            ) : (
              <div style={{ whiteSpace: 'pre-wrap' }}>{cleanup.cleaned}</div>
            )}
          </div>
        )}
      </div>

      <div className="card grow" style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <h3>Transcription log</h3>
        <div className="transcript grow" ref={logRef} style={{ maxHeight: 'none' }}>
          {log.length === 0 && <span className="muted small">Nothing transcribed yet.</span>}
          {log.map((entry, i) => (
            <div key={i} className={`log-entry ${entry.speaker ?? ''}`}>
              <span className="log-time">{new Date(entry.at).toLocaleTimeString()}</span>
              {entry.speaker && (
                <span className={`log-speaker ${entry.speaker}`}>
                  {entry.speaker === 'interviewer' ? '[Interviewer]' : '[You]'}
                </span>
              )}
              {entry.error ? (
                <span className="log-error">{entry.error}</span>
              ) : (
                <span>{entry.text}</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
