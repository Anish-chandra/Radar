import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { AppSettings, UsageSnapshot } from '@shared/types'
import icon from './assets/icon.png'
import { useChat } from './hooks/useChat'
import ChatView from './components/ChatView'
import BrowserView from './components/BrowserView'
import InterviewView from './components/InterviewView'
import AgentView from './components/AgentView'
import DualView from './components/DualView'
import HistoryView from './components/HistoryView'
import SettingsView from './components/SettingsView'
import UsageView from './components/UsageView'

export type ViewName = 'chat' | 'browser' | 'interview' | 'agent' | 'dual' | 'history' | 'settings' | 'usage'

const NAV: { id: ViewName; label: string; icon: string }[] = [
  { id: 'chat', label: 'AI Chat', icon: '💬' },
  { id: 'browser', label: 'Browser', icon: '🌐' },
  { id: 'interview', label: 'Interview', icon: '🎧' },
  { id: 'agent', label: 'Agent', icon: '🤖' },
  { id: 'dual', label: 'Dual / Overlay', icon: '🖥️' },
  { id: 'history', label: 'History', icon: '🗂️' },
  { id: 'usage', label: 'Usage', icon: '📊' },
  { id: 'settings', label: 'Settings', icon: '⚙️' }
]

export default function App(): React.JSX.Element {
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [view, setView] = useState<ViewName>('chat')
  const [usage, setUsage] = useState<UsageSnapshot | null>(null)
  const [version, setVersion] = useState('')
  const [toast, setToast] = useState<{ text: string; kind: 'info' | 'error' } | null>(null)
  const [recordToggleSignal, setRecordToggleSignal] = useState(0)

  const notify = useCallback((text: string, kind: 'info' | 'error' = 'info') => {
    setToast({ text, kind })
  }, [])

  const seenAlerts = useRef<Set<string>>(new Set())
  const refreshUsage = useCallback(async () => {
    const snap = await window.radar.usage.get()
    for (const a of snap.alerts) {
      if (!seenAlerts.current.has(a)) {
        seenAlerts.current.add(a)
        notify(a)
      }
    }
    setUsage(snap)
  }, [notify])

  const chat = useChat({ settings, onUsageChanged: refreshUsage })
  const chatSendRef = useRef(chat.send)
  chatSendRef.current = chat.send

  useEffect(() => {
    void window.radar.settings.get().then((s) => {
      setSettings(s)
      console.info(`Radar renderer ready (provider: ${s.activeProvider})`)
    })
    void window.radar.app.version().then(setVersion)
    refreshUsage()
  }, [refreshUsage])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 4000)
    return () => clearTimeout(t)
  }, [toast])

  useEffect(() => {
    if (!settings) return
    document.documentElement.dataset.theme = settings.theme === 'system' ? 'dark' : settings.theme
    document.documentElement.style.setProperty('--chat-font-size', `${settings.chatFontSize}px`)
  }, [settings])

  useEffect(() => {
    const off = window.radar.dual.onEvent((e) => {
      if (e.type === 'send-to-chat') {
        setView('chat')
        void chatSendRef.current(e.text, e.image ? [e.image] : undefined)
      } else if (e.type === 'hotkey') {
        if (e.action === 'inspect' || e.action === 'screenshot' || e.action === 'duelCapture') setView('dual')
        if (e.action === 'send' || e.action === 'paste') setView('chat')
        if (e.action === 'recordToggle') {
          setView('interview')
          setRecordToggleSignal((n) => n + 1)
        }
      } else if (e.type === 'analysis') {
        notify('Screen analysis arrived in the Dual panel')
      }
    })
    const offTelegram = window.radar.telegram.onStatus((s) => {
      if (s.error) notify(`Telegram: ${s.error}`, 'error')
    })
    return () => {
      off()
      offTelegram()
    }
  }, [notify])

  const updateSettings = useCallback(
    async (patch: Record<string, unknown>) => {
      const next = await window.radar.settings.update(patch)
      setSettings(next)
      return next
    },
    []
  )

  const sendToChat = useCallback((text: string, images?: string[]) => {
    setView('chat')
    void chat.send(text, images)
  }, [chat])

  const openConversation = useCallback(
    async (id: string) => {
      await chat.loadConversation(id)
      setView('chat')
    },
    [chat]
  )

  const nav = useMemo(() => NAV, [])

  if (!settings) {
    return <div className="view muted">Loading Radar…</div>
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <img src={icon} alt="Radar logo" className="brand-logo" />
          <span className="brand-name">Radar</span>
        </div>
        {nav.map((n) => (
          <button
            key={n.id}
            className={`nav-item ${view === n.id ? 'active' : ''}`}
            onClick={() => setView(n.id)}
            title={n.label}
          >
            <span className="nav-icon">{n.icon}</span>
            <span className="nav-label">{n.label}</span>
          </button>
        ))}
        <div className="spacer" />
        <div className="version">v{version} · BYOK / local</div>
      </aside>
      <main className="main">
        {view === 'chat' && (
          <ChatView chat={chat} settings={settings} onOpenSettings={() => setView('settings')} />
        )}
        {view === 'browser' && <BrowserView onSendToChat={sendToChat} notify={notify} />}
        {view === 'interview' && (
          <InterviewView
            settings={settings}
            notify={notify}
            onOpenSettings={() => setView('settings')}
            recordToggleSignal={recordToggleSignal}
          />
        )}
        {view === 'agent' && <AgentView settings={settings} notify={notify} />}
        {view === 'dual' && <DualView onSendToChat={sendToChat} notify={notify} />}
        {view === 'history' && <HistoryView onOpen={openConversation} notify={notify} />}
        {view === 'usage' && (
          <UsageView usage={usage} onRefresh={refreshUsage} settings={settings} onChange={updateSettings} />
        )}
        {view === 'settings' && (
          <SettingsView
            settings={settings}
            onChange={updateSettings}
            notify={notify}
            version={version}
          />
        )}
      </main>
      {toast && <div className={`toast ${toast.kind}`}>{toast.text}</div>}
    </div>
  )
}
