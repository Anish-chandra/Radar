import { useEffect, useState } from 'react'

export default function OverlayView(): React.JSX.Element {
  const [status, setStatus] = useState('Ready')
  const [analysis, setAnalysis] = useState('')
  const [question, setQuestion] = useState('')
  const [opacity, setOpacity] = useState(1)

  useEffect(() => {
    void window.radar.settings.get().then((s) => {
      document.documentElement.dataset.theme = s.theme === 'system' ? 'dark' : s.theme
      setOpacity(s.opacity)
    })
  }, [])

  useEffect(() => {
    const off = window.radar.dual.onEvent((e) => {
      if (e.type === 'status') setStatus(e.text)
      else if (e.type === 'analysis') {
        setAnalysis(e.text)
        setStatus('Analysis ready')
      } else if (e.type === 'captured') {
        setStatus(`Captured ${e.capture.sourceName}`)
      }
    })
    return off
  }, [])

  return (
    <div className="overlay-root">
      <div className="overlay-panel" style={{ opacity }}>
        <div className="drag">
          <span>Radar · Duel</span>
          <button className="ghost tiny" onClick={() => void window.radar.dual.action('hide')}>
            Hide
          </button>
        </div>
        <div className="overlay-out">
          <div className="muted small">{status}</div>
          {analysis && <div style={{ marginTop: 6 }}>{analysis}</div>}
        </div>
        <input
          placeholder="Optional question for the screen…"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void window.radar.dual.action('inspect', question)
          }}
        />
        <div className="overlay-actions">
          <button onClick={() => void window.radar.dual.action('capture')}>Capture</button>
          <button className="primary" onClick={() => void window.radar.dual.action('inspect', question)}>
            Inspect
          </button>
          <button onClick={() => void window.radar.dual.action('send')}>Send</button>
        </div>
        <div className="overlay-actions">
          <button className="danger" onClick={() => void window.radar.dual.action('quit')}>
            Quit overlay
          </button>
        </div>
      </div>
    </div>
  )
}
