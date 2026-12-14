import { describe, expect, it } from 'vitest'
import { normalizeImported } from '../src/shared/history-import'

describe('history import normalization', () => {
  it('imports a messages array', () => {
    const conv = normalizeImported(
      { title: 'Chat', messages: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'hello' }] },
      1000
    )
    expect(conv?.title).toBe('Chat')
    expect(conv?.messages).toHaveLength(2)
    expect(conv?.messages[1].role).toBe('assistant')
  })

  it('accepts chat arrays and text fields', () => {
    const conv = normalizeImported({ chat: [{ role: 'user', text: 'hello' }] }, 1000)
    expect(conv?.messages[0].content).toBe('hello')
  })

  it('rejects malformed input', () => {
    expect(normalizeImported(null)).toBeNull()
    expect(normalizeImported({ title: 'no messages' })).toBeNull()
    expect(normalizeImported({ messages: [{ role: 'user' }] })).toBeNull()
  })
})
