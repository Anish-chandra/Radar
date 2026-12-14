import { describe, expect, it } from 'vitest'
import { compareVersions } from '../src/shared/version'
import { normalizeUrl } from '../src/shared/url'
import { mergeSettings } from '../src/shared/merge'

describe('version comparison', () => {
  it('compares numeric segments', () => {
    expect(compareVersions('1.2.0', '1.1.9')).toBeGreaterThan(0)
    expect(compareVersions('v2.0.0', '2.0.0')).toBe(0)
    expect(compareVersions('1.0.0-beta', '1.0.0')).toBeLessThan(0)
  })
})

describe('URL normalization', () => {
  it('keeps schemes', () => {
    expect(normalizeUrl('https://example.com')).toBe('https://example.com')
    expect(normalizeUrl('file:///C:/x.html')).toBe('file:///C:/x.html')
  })
  it('adds https to domains', () => {
    expect(normalizeUrl('example.com/a')).toBe('https://example.com/a')
  })
  it('searches for plain text', () => {
    expect(normalizeUrl('hello world')).toContain('duckduckgo.com/?q=hello%20world')
  })
})

describe('settings merge', () => {
  const base = { a: 1, nested: { x: 1, y: 2 }, keep: 'yes' }

  it('merges nested patches and ignores unknown keys', () => {
    const out = mergeSettings(base, { nested: { y: 5 }, keep: 'no', hack: true })
    expect(out).toEqual({ a: 1, nested: { x: 1, y: 5 }, keep: 'no' })
  })

  it('ignores non-object patches', () => {
    expect(mergeSettings(base, null)).toBe(base)
    expect(mergeSettings(base, 'nope')).toBe(base)
  })

  it('adds new keys inside nested dictionaries (models per provider)', () => {
    const s = { models: {} as Record<string, string>, a: 1 }
    const out = mergeSettings(s, { models: { ollama: 'qwen3.5:4b' } })
    expect(out.models.ollama).toBe('qwen3.5:4b')
  })

  it('still rejects unknown top-level keys', () => {
    const out = mergeSettings(base, { hack: 1 })
    expect('hack' in out).toBe(false)
  })
})
