import { useEffect, useRef, useState } from 'react'
import type { AppSettings } from '@shared/types'
import { SYSTEM_PROMPT_PRESETS } from '@shared/defaults'
import type { ChatController } from '../hooks/useChat'
import Markdown from './Markdown'
import ErrorCard from './ErrorCard'

export default function ChatView({
  chat,
  settings,
  onOpenSettings
}: {
  chat: ChatController
  settings: AppSettings
  onOpenSettings: () => void
}): React.JSX.Element {
  const [input, setInput] = useState('')
  const [presetId, setPresetId] = useState('default')
  const [customPrompt, setCustomPrompt] = useState('')
  const listRef = useRef<HTMLDivElement>(null)
  const taRef = useRef<HTMLTextAreaElement>(null)

  const preset = SYSTEM_PROMPT_PRESETS.find((p) => p.id === presetId) ?? SYSTEM_PROMPT_PRESETS[0]
  const systemPrompt = presetId === 'custom' ? customPrompt : preset.prompt

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
  }, [chat.messages])

  const submit = (): void => {
    if (!input.trim() || chat.streaming) return
    void chat.send(input, undefined, systemPrompt)
    setInput('')
  }

  const providerLabel = settings.activeProvider
  const model = settings.models[settings.activeProvider] || 'default model'

  return (
    <div className="view">
      <div className="view-head">
        <h1>AI Chat</h1>
        <span className="badge">{providerLabel}</span>
        <span className="badge">{model}</span>
        <span className="grow" />
        <button className="ghost" onClick={chat.newChat}>
          New chat
        </button>
        <button className="ghost" onClick={onOpenSettings}>
          Provider settings
        </button>
      </div>
      <div className="scroll" ref={listRef}>
        <div className="chat-list">
          {chat.messages.length === 0 && (
            <div className="muted">
              <p>Ask anything. Free local mode uses Ollama at {settings.ollamaBaseUrl}.</p>
              <p className="small">
                Try: “Summarize this error message”, “Write a TypeScript debounce hook”, or open Browser/Dual and send
                captured context here.
              </p>
            </div>
          )}
          {chat.messages.map((m) => (
            <div key={m.id} className={`msg ${m.role}`}>
              <div className="avatar">{m.role === 'user' ? 'You' : 'AI'}</div>
              <div className="body">
                <div className="meta">
                  {m.role === 'user' ? 'You' : `${m.provider ?? providerLabel} · ${m.model ?? model}`}
                  {m.tokens ? ` · ~${m.tokens} tokens` : ''}
                </div>
                <div className="bubble">
                  {m.content ? <Markdown text={m.content} /> : <span className="muted">…</span>}
                  {m.images?.map((src, i) => <img key={i} src={src} className="preview" alt="attachment" />)}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
      {chat.error && <ErrorCard error={chat.error} onRetry={() => void chat.retry()} />}
      <div className="composer">
        <textarea
          ref={taRef}
          placeholder="Message Radar…  (Enter to send, Shift+Enter for a new line)"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              submit()
            }
          }}
        />
        <div className="composer-row">
          <select value={presetId} onChange={(e) => setPresetId(e.target.value)} title="System prompt preset">
            {SYSTEM_PROMPT_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          {presetId === 'custom' && (
            <input
              className="grow"
              placeholder="Custom system prompt…"
              value={customPrompt}
              onChange={(e) => setCustomPrompt(e.target.value)}
            />
          )}
          <span className="muted small">
            {chat.streaming ? 'Streaming…' : 'Ready'} · provider {providerLabel}
          </span>
          <span className="grow" />
          {chat.streaming ? (
            <button className="danger" onClick={() => void chat.abort()}>
              Stop
            </button>
          ) : (
            <button className="primary" onClick={submit} disabled={!input.trim()}>
              Send
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
