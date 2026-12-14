import type { ChatMessage, Conversation } from './types'

/** Accepts our format and common {title, messages:[{role, content}]} shapes. */
export function normalizeImported(raw: unknown, now = Date.now()): Conversation | null {
  if (typeof raw !== 'object' || raw === null) return null
  const obj = raw as Record<string, unknown>
  const rawMessages = Array.isArray(obj.messages) ? obj.messages : Array.isArray(obj.chat) ? obj.chat : null
  if (!rawMessages) return null
  const messages: ChatMessage[] = []
  for (const m of rawMessages) {
    if (typeof m !== 'object' || m === null) continue
    const mm = m as Record<string, unknown>
    const role = mm.role === 'assistant' ? 'assistant' : mm.role === 'system' ? 'system' : 'user'
    const content =
      typeof mm.content === 'string'
        ? mm.content
        : typeof mm.text === 'string'
          ? mm.text
          : typeof mm.message === 'string'
            ? mm.message
            : ''
    if (!content) continue
    messages.push({
      id: crypto.randomUUID(),
      role,
      content,
      createdAt: typeof mm.createdAt === 'number' ? mm.createdAt : now
    })
  }
  if (messages.length === 0) return null
  return {
    id: crypto.randomUUID(),
    title: typeof obj.title === 'string' && obj.title ? obj.title : messages[0].content.slice(0, 60),
    createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : now,
    updatedAt: now,
    messages
  }
}
