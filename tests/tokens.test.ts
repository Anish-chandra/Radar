import { describe, expect, it } from 'vitest'
import { estimateMessagesTokens, estimateTokens, formatTokens } from '../src/shared/tokens'

describe('token estimate', () => {
  it('returns 0 for empty text', () => {
    expect(estimateTokens('')).toBe(0)
  })

  it('estimates ~4 ASCII chars per token', () => {
    expect(estimateTokens('abcd')).toBe(1)
    expect(estimateTokens('a'.repeat(400))).toBe(100)
  })

  it('counts non-ASCII characters individually', () => {
    expect(estimateTokens('日本語')).toBe(3)
  })

  it('adds per-message overhead', () => {
    expect(estimateMessagesTokens([{ content: 'abcd' }, { content: 'abcd' }])).toBe(10)
  })

  it('formats compactly', () => {
    expect(formatTokens(999)).toBe('999')
    expect(formatTokens(1500)).toBe('1.5k')
    expect(formatTokens(2_500_000)).toBe('2.50M')
  })
})
