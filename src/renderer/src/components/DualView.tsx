import { useEffect, useState } from 'react'
import type { DualCaptureResult, ScreenshotSource } from '@shared/types'
import Markdown from './Markdown'

export default function DualView({
  onSendToChat,
  notify
}: {
  onSendToChat: (text: string, images?: string[]) => void
  notify: (text: string, kind?: 'info' | 'error') => void
}): React.JSX.Element {
  const [sources, setSources] = useState<ScreenshotSource[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [capture, setCapture] = useState<DualCaptureResult | null>(null)
  const [question, setQuestion] = useState('')
  const [analysis, setAnalysis] = useState('')
  const [busy, setBusy] = useState(false)
  const [capturing, setCapturing] = useState(false)
  const [captureStatus, setCaptureStatus] = useState('')

  const refreshSources = async (): Promise<void> => {
    try {
      const list = await window.radar.dual.sources()
      setSources(list)
      if (!selected && list[0]) setSelected(list[0].id)
    } catch (err) {
      notify(String(err), 'error')
    }
  }

  useEffect(() => {
    void refreshSources()
    const off = window.radar.dual.onEvent((e) => {
      if (e.type === 'captured') setCapture(e.capture)
      else if (e.type === 'analysis') setAnalysis(e.text)
    })
    return off
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const captureNow = async (): Promise<void> => {
    setCapturing(true)
    setCaptureStatus('Capturing…')
    try {
      const c = await window.radar.dual.capture(selected ?? undefined)
      setCapture(c)
      setAnalysis('')
      setCaptureStatus(
        `Captured ${c.sourceName}${c.width ? ` (${c.width}×${c.height})` : ''} at ${new Date(c.capturedAt).toLocaleTimeString()}`
      )
    } catch (err) {
      setCaptureStatus(`Capture failed: ${err instanceof Error ? err.message : String(err)}`)
      notify(String(err), 'error')
    } finally {
      setCapturing(false)
    }
  }

  const selectRegion = async (): Promise<void> => {
    try {
      const c = await window.radar.dual.selectRegion()
      if (c) {
        setCapture(c)
        setAnalysis('')
      } else {
        notify('Region selection cancelled.')
      }
    } catch (err) {
      notify(String(err), 'error')
    }
  }

  const inspect = async (): Promise<void> => {
    if (!capture) {
      notify('Capture a screen or window first.')
      return
    }
    setBusy(true)
    setAnalysis('')
    try {
      const text = await window.radar.dual.inspect(capture.imageDataUrl, question)
      setAnalysis(text)
    } catch (err) {
      notify(String(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="view">
      <div className="view-head">
        <h1>Dual / Overlay</h1>
        <span className="badge">desktopCapturer</span>
        <span className="grow" />
        <button onClick={() => void window.radar.dual.showOverlay()}>Show duel overlay</button>
        <button className="ghost" onClick={() => void window.radar.dual.hideOverlay()}>
          Hide overlay
        </button>
      </div>

      <div className="cards">
        <div className="card">
          <h3>Capture source</h3>
          <div className="row">
            <button onClick={() => void refreshSources()}>Refresh</button>
            <button className="primary" onClick={() => void captureNow()} disabled={capturing}>
              {capturing ? 'Capturing…' : 'Capture'}
            </button>
            <button onClick={() => void selectRegion()}>Select region…</button>
            {capturing && (
              <span className="badge err">
                <span className="spin" /> capturing
              </span>
            )}
          </div>
          {captureStatus && <div className="small muted" style={{ marginTop: 6 }}>{captureStatus}</div>}
          {(['screen', 'window'] as const).map((kind) => {
            const group = sources.filter((s) => s.kind === kind)
            if (group.length === 0) return null
            return (
              <div key={kind} style={{ marginTop: 10 }}>
                <div className="small muted" style={{ marginBottom: 6 }}>
                  {kind === 'screen' ? 'Desktop / displays' : 'Application windows'}
                </div>
                <div className="thumb-grid">
                  {group.map((s) => (
                    <button
                      key={s.id}
                      className={`thumb ${selected === s.id ? 'selected' : ''}`}
                      onClick={() => setSelected(s.id)}
                      title={s.id}
                    >
                      <img src={s.thumbnail} alt={s.name} />
                      <div className="name">{s.name}</div>
                    </button>
                  ))}
                </div>
              </div>
            )
          })}
        </div>

        <div className="card">
          <h3>Inspect → Send</h3>
          {capture ? (
            <img src={capture.imageDataUrl} className="preview" alt="capture" />
          ) : (
            <div className="muted small">No capture yet.</div>
          )}
          <label>Question (optional)</label>
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="e.g. Solve the multiple-choice question on screen"
          />
          <div className="row" style={{ marginTop: 8 }}>
            <button className="primary" onClick={() => void inspect()} disabled={busy || !capture}>
              {busy ? 'Inspecting…' : 'Inspect'}
            </button>
            <button
              onClick={() => {
                if (!analysis) return
                onSendToChat(analysis, capture ? [capture.imageDataUrl] : undefined)
              }}
              disabled={!analysis}
            >
              Send to chat
            </button>
          </div>
          {analysis && (
            <div style={{ marginTop: 10 }}>
              <Markdown text={analysis} />
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <h3>Duel overlay</h3>
        <div className="small muted">
          The overlay is a normal always-on-top window with Inspect / Send / Hide controls. It never blocks close and
          never respawns the app. Global hotkeys (see Settings → Hotkeys) can show/hide it and trigger capture.
        </div>
      </div>
    </div>
  )
}
