import { useCallback, useEffect, useRef, useState } from 'react'
import type { BrowserLoadError, BrowserTabsPayload } from '@shared/api'

export default function BrowserView({
  onSendToChat,
  notify
}: {
  onSendToChat: (text: string) => void
  notify: (text: string, kind?: 'info' | 'error') => void
}): React.JSX.Element {
  const [tabs, setTabs] = useState<BrowserTabsPayload>({ tabs: [], activeId: null })
  const [url, setUrl] = useState('')
  const [loadError, setLoadError] = useState<BrowserLoadError | null>(null)
  const [selector, setSelector] = useState('')
  const [typeText, setTypeText] = useState('')
  const [autoOut, setAutoOut] = useState('')
  const [autoOpen, setAutoOpen] = useState(false)
  const stageRef = useRef<HTMLDivElement>(null)
  const createdRef = useRef(false)
  const activeTab = tabs.tabs.find((t) => t.id === tabs.activeId)

  useEffect(() => {
    if (createdRef.current) return
    createdRef.current = true
    void window.radar.browser.tabs().then(async (payload) => {
      if (payload.tabs.length === 0) await window.radar.browser.createTab()
      else setTabs(payload)
    })
  }, [])

  useEffect(() => {
    const offTabs = window.radar.browser.onTabsChanged((p) => setTabs(p))
    const offErr = window.radar.browser.onLoadError((e) => setLoadError(e))
    return () => {
      offTabs()
      offErr()
    }
  }, [])

  useEffect(() => {
    if (activeTab) setUrl(activeTab.url)
  }, [activeTab?.id, activeTab?.url])

  const syncBounds = useCallback(() => {
    const el = stageRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    void window.radar.browser.setBounds({
      x: Math.round(r.left),
      y: Math.round(r.top),
      width: Math.round(r.width),
      height: Math.round(r.height)
    })
  }, [])

  useEffect(() => {
    syncBounds()
    const el = stageRef.current
    const ro = el ? new ResizeObserver(syncBounds) : null
    if (el && ro) ro.observe(el)
    window.addEventListener('resize', syncBounds)
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', syncBounds)
      void window.radar.browser.setBounds({ x: 0, y: 0, width: 0, height: 0 })
    }
  }, [syncBounds])

  const go = (): void => {
    if (!url.trim()) return
    setLoadError(null)
    void window.radar.browser.navigate(url)
  }

  const automate = async (action: 'read_text' | 'click' | 'type'): Promise<void> => {
    try {
      const res = await window.radar.browser.automate({ action, selector, text: typeText })
      setAutoOut(res.detail.slice(0, 4000))
    } catch (err) {
      setAutoOut(String(err))
    }
  }

  const capture = async (): Promise<void> => {
    try {
      const ctx = await window.radar.browser.captureContext()
      const parts = [`Page: ${ctx.title}`, `URL: ${ctx.url}`]
      if (ctx.selectedText.trim()) parts.push(`Selection:\n${ctx.selectedText}`)
      parts.push(`Content:\n${ctx.text.slice(0, 12000)}`)
      onSendToChat(parts.join('\n\n'))
    } catch (err) {
      notify(String(err), 'error')
    }
  }

  return (
    <div className="view">
      <div className="view-head">
        <h1>Browser</h1>
        <span className="badge">WebContentsView</span>
        <span className="grow" />
        <button className="ghost" onClick={() => void capture()} disabled={!activeTab}>
          Capture page → Chat
        </button>
      </div>
      <div className="browser-shell">
        <div className="tabs">
          {tabs.tabs.map((t) => (
            <button
              key={t.id}
              className={`tab ${t.id === tabs.activeId ? 'active' : ''}`}
              onClick={() => void window.radar.browser.activateTab(t.id)}
              title={t.url}
            >
              <span>{t.loading ? '◌' : '●'}</span>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.title || t.url}</span>
              <span
                className="x"
                onClick={(e) => {
                  e.stopPropagation()
                  void window.radar.browser.closeTab(t.id)
                }}
              >
                ×
              </span>
            </button>
          ))}
          <button className="ghost tiny" onClick={() => void window.radar.browser.createTab()}>
            +
          </button>
        </div>
        <div className="browser-toolbar">
          <button className="ghost tiny" onClick={() => void window.radar.browser.back()}>
            ←
          </button>
          <button className="ghost tiny" onClick={() => void window.radar.browser.forward()}>
            →
          </button>
          <button className="ghost tiny" onClick={() => void window.radar.browser.reload()}>
            ⟳
          </button>
          <button className="ghost tiny" onClick={() => void window.radar.browser.stop()}>
            ×
          </button>
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') go()
            }}
            placeholder="Search or enter address"
          />
          <button className="primary tiny" onClick={go}>
            Go
          </button>
        </div>
        {loadError && (
          <div className="row" style={{ padding: '6px 10px', borderBottom: '1px solid var(--border)' }}>
            <span className="badge err">Load failed ({loadError.code})</span>
            <span className="small muted">
              {loadError.description} · {loadError.url}
            </span>
            <span className="grow" />
            <button
              className="tiny"
              onClick={() => {
                setLoadError(null)
                void window.radar.browser.navigate(loadError.url)
              }}
            >
              Retry
            </button>
          </div>
        )}
        <div className="row" style={{ padding: '4px 8px', borderBottom: '1px solid var(--border)', gap: 6 }}>
          <button className="ghost tiny" onClick={() => setAutoOpen((v) => !v)}>
            {autoOpen ? '▾' : '▸'} Automate
          </button>
          {autoOpen && (
            <>
              <input
                placeholder="CSS selector"
                value={selector}
                onChange={(e) => setSelector(e.target.value)}
                style={{ width: 180 }}
              />
              <input
                placeholder="text to type"
                value={typeText}
                onChange={(e) => setTypeText(e.target.value)}
                style={{ width: 160 }}
              />
              <button className="tiny" onClick={() => void automate('read_text')}>
                Read text
              </button>
              <button className="tiny" onClick={() => void automate('click')} disabled={!selector}>
                Click
              </button>
              <button className="tiny" onClick={() => void automate('type')} disabled={!selector}>
                Type
              </button>
              <span className="small muted" style={{ maxWidth: 360, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {autoOut}
              </span>
            </>
          )}
        </div>
        <div className="browser-stage" ref={stageRef}>
          <div className="placeholder">
            {activeTab ? 'Page area (native view)' : 'No tab open'}
          </div>
        </div>
      </div>
    </div>
  )
}
