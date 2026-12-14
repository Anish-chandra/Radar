import { describe, expect, it } from 'vitest'
import { UsageTracker } from '../src/main/usage-tracker'

describe('usage tracker', () => {
  it('starts empty with a session start time', () => {
    const u = new UsageTracker()
    const s = u.snapshot()
    expect(s.messages).toBe(0)
    expect(s.inputTokens + s.outputTokens).toBe(0)
    expect(s.alerts).toEqual([])
    expect(s.sessionStartedAt).toBeGreaterThan(0)
  })

  it('accumulates totals and per-provider usage', () => {
    const u = new UsageTracker()
    u.recordRequest('ollama', { inputTokens: 10, outputTokens: 5 })
    u.recordRequest('openai', { inputTokens: 1, outputTokens: 2 })
    const s = u.snapshot()
    expect(s.messages).toBe(2)
    expect(s.requests).toBe(2)
    expect(s.inputTokens).toBe(11)
    expect(s.outputTokens).toBe(7)
    expect(s.byProvider.ollama).toEqual({ inputTokens: 10, outputTokens: 5, messages: 1 })
    expect(s.byProvider.openai).toEqual({ inputTokens: 1, outputTokens: 2, messages: 1 })
  })

  it('fires soft alerts at thresholds, allows dismissal, re-fires when exceeded again', () => {
    const u = new UsageTracker()
    u.setAlertSettings({ enabled: true, messages: 2, tokens: 1000, minutes: 0 })
    const fired: string[] = []
    u.on('alert', (a: string) => fired.push(a))
    u.recordRequest('ollama', { inputTokens: 10, outputTokens: 5 })
    expect(u.snapshot().alerts).toEqual([])
    u.recordRequest('ollama', { inputTokens: 10, outputTokens: 5 })
    expect(u.snapshot().alerts.some((a) => a.includes('2 messages'))).toBe(true)
    expect(fired).toHaveLength(1)
    u.dismissAlerts()
    expect(u.snapshot().alerts).toEqual([])
    u.recordRequest('ollama', { inputTokens: 10, outputTokens: 5 })
    expect(u.snapshot().alerts.some((a) => a.includes('3 messages'))).toBe(true)
    expect(fired).toHaveLength(2)
  })

  it('does not alert when disabled', () => {
    const u = new UsageTracker()
    u.setAlertSettings({ enabled: false, messages: 1, tokens: 1, minutes: 1 })
    u.recordRequest('ollama', { inputTokens: 100, outputTokens: 100 })
    expect(u.snapshot().alerts).toEqual([])
  })

  it('restores a persisted session', () => {
    const u = new UsageTracker()
    u.restore({
      sessionStartedAt: 1000,
      messages: 4,
      requests: 4,
      inputTokens: 30,
      outputTokens: 20,
      byProvider: { ollama: { inputTokens: 30, outputTokens: 20, messages: 4 } }
    })
    const s = u.snapshot()
    expect(s.sessionStartedAt).toBe(1000)
    expect(s.messages).toBe(4)
    expect(s.byProvider.ollama.outputTokens).toBe(20)
  })

  it('resets the session without blocking anything', () => {
    const u = new UsageTracker()
    u.recordRequest('ollama', { inputTokens: 10, outputTokens: 5 })
    const s = u.reset()
    expect(s.messages).toBe(0)
    expect(s.byProvider).toEqual({})
    expect(s.alerts).toEqual([])
  })
})
