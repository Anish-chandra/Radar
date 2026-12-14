import { describe, expect, it } from 'vitest'
import { buildExport } from '../src/shared/history-export'
import type { Conversation } from '../src/shared/types'

const conv: Conversation = {
  id: '123e4567-e89b-12d3-a456-426614174000',
  title: 'Test chat',
  createdAt: 1700000000000,
  updatedAt: 1700000000000,
  messages: [
    { id: 'a', role: 'user', content: 'hello', createdAt: 1700000000000 },
    { id: 'b', role: 'assistant', content: 'hi there', createdAt: 1700000001000 }
  ]
}

describe('history export', () => {
  it('exports JSON round-trippable', () => {
    const out = buildExport(conv, 'json')
    expect(JSON.parse(out).messages).toHaveLength(2)
  })

  it('exports Markdown with roles and content', () => {
    const out = buildExport(conv, 'markdown')
    expect(out).toContain('# Test chat')
    expect(out).toContain('**user**')
    expect(out).toContain('hi there')
    expect(out).toContain('---')
  })
})
