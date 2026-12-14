import { useCallback, useEffect, useRef, useState } from 'react'
import type { AppSettings, ChatMessage, SerializedError } from '@shared/types'

interface UseChatOptions {
  settings: AppSettings | null
  onUsageChanged?: () => void
}

function newId(): string {
  return crypto.randomUUID()
}

export function useChat({ settings, onUsageChanged }: UseChatOptions) {
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [streaming, setStreaming] = useState(false)
  const [error, setError] = useState<SerializedError | null>(null)
  const requestIdRef = useRef<string | null>(null)
  const assistantIdRef = useRef<string | null>(null)
  const messagesRef = useRef<ChatMessage[]>([])
  const conversationRef = useRef<string | null>(null)

  const commit = useCallback((next: ChatMessage[]) => {
    messagesRef.current = next
    setMessages(next)
  }, [])

  useEffect(() => {
    const off = window.radar.chat.onEvent((e) => {
      if (e.requestId !== requestIdRef.current) return
      if (e.type === 'chunk') {
        commit(
          messagesRef.current.map((m) =>
            m.id === assistantIdRef.current ? { ...m, content: m.content + e.delta } : m
          )
        )
      } else if (e.type === 'done') {
        const next = messagesRef.current.map((m) =>
          m.id === assistantIdRef.current
            ? { ...m, content: e.content || m.content, tokens: e.usage.inputTokens + e.usage.outputTokens }
            : m
        )
        commit(next)
        setStreaming(false)
        onUsageChanged?.()
        if (conversationRef.current) void window.radar.history.save(conversationRef.current, next)
      } else {
        setError(e.error)
        setStreaming(false)
        onUsageChanged?.()
      }
    })
    return off
  }, [commit, onUsageChanged])

  const send = useCallback(
    async (text: string, images?: string[], systemPrompt?: string) => {
      const trimmed = text.trim()
      if (!trimmed || streaming || !settings) return
      let convId = conversationRef.current
      if (!convId) {
        const conv = await window.radar.history.create(trimmed.slice(0, 60) || 'New chat')
        convId = conv.id
        conversationRef.current = conv.id
        setConversationId(conv.id)
      }
      const provider = settings.activeProvider
      const model = settings.models[provider]
      const userMsg: ChatMessage = {
        id: newId(),
        role: 'user',
        content: trimmed,
        images,
        createdAt: Date.now()
      }
      const assistantMsg: ChatMessage = {
        id: newId(),
        role: 'assistant',
        content: '',
        createdAt: Date.now(),
        provider,
        model
      }
      const history = [...messagesRef.current, userMsg]
      commit([...history, assistantMsg])
      await window.radar.history.save(convId, history)
      const requestId = newId()
      requestIdRef.current = requestId
      assistantIdRef.current = assistantMsg.id
      setStreaming(true)
      setError(null)
      await window.radar.chat.stream({
        requestId,
        conversationId: convId,
        messages: history,
        provider,
        model,
        images,
        systemPrompt: systemPrompt || undefined
      })
    },
    [settings, streaming, commit]
  )

  const abort = useCallback(async () => {
    if (requestIdRef.current) await window.radar.chat.abort(requestIdRef.current)
    setStreaming(false)
  }, [])

  const retry = useCallback(async () => {
    const lastUser = [...messagesRef.current].reverse().find((m) => m.role === 'user')
    if (!lastUser) return
    const withoutLastAssistant = messagesRef.current.filter(
      (m, i) => !(m.role === 'assistant' && i === messagesRef.current.length - 1)
    )
    commit(withoutLastAssistant.filter((m) => m.id !== lastUser.id))
    await send(lastUser.content, lastUser.images)
  }, [commit, send])

  const loadConversation = useCallback(async (id: string) => {
    const conv = await window.radar.history.get(id)
    if (!conv) return
    conversationRef.current = conv.id
    setConversationId(conv.id)
    commit(conv.messages)
    setError(null)
  }, [commit])

  const newChat = useCallback(() => {
    conversationRef.current = null
    setConversationId(null)
    commit([])
    setError(null)
  }, [commit])

  return {
    conversationId,
    messages,
    streaming,
    error,
    send,
    abort,
    retry,
    loadConversation,
    newChat,
    setError
  }
}

export type ChatController = ReturnType<typeof useChat>
