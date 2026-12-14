import { EventEmitter } from 'node:events'
import type { ProviderId, TokenUsage, UsageSnapshot } from '@shared/types'

interface AlertSettings {
  enabled: boolean
  messages: number
  tokens: number
  minutes: number
}

interface DismissedAt {
  messages: number
  tokens: number
  minutes: number
}

/**
 * Local usage tracker that replaces tier paywalls: session timer, message
 * counter and estimated token usage with optional soft alerts. Nothing is
 * ever blocked.
 */
export class UsageTracker extends EventEmitter {
  private sessionStartedAt = Date.now()
  private messages = 0
  private requests = 0
  private inputTokens = 0
  private outputTokens = 0
  private byProvider: Record<string, TokenUsage & { messages: number }> = {}
  private alertSettings: AlertSettings = { enabled: false, messages: 100, tokens: 50000, minutes: 60 }
  private dismissedAt: DismissedAt | null = null
  private fired = new Set<string>()

  /** Restore a persisted session (survives app restarts). */
  restore(data: Partial<UsageSnapshot> | null): void {
    if (!data) return
    this.sessionStartedAt = typeof data.sessionStartedAt === 'number' ? data.sessionStartedAt : Date.now()
    this.messages = data.messages ?? 0
    this.requests = data.requests ?? 0
    this.inputTokens = data.inputTokens ?? 0
    this.outputTokens = data.outputTokens ?? 0
    this.byProvider = { ...(data.byProvider ?? {}) }
    this.emit('changed', this.snapshot())
  }

  setAlertSettings(s: AlertSettings): void {
    this.alertSettings = s
    if (!s.enabled) this.dismissedAt = null
  }

  recordRequest(provider: ProviderId, usage: TokenUsage): void {
    this.requests++
    this.messages++
    this.inputTokens += usage.inputTokens
    this.outputTokens += usage.outputTokens
    const cur = this.byProvider[provider] ?? { inputTokens: 0, outputTokens: 0, messages: 0 }
    cur.inputTokens += usage.inputTokens
    cur.outputTokens += usage.outputTokens
    cur.messages++
    this.byProvider[provider] = cur
    this.checkAlerts()
    this.emit('changed', this.snapshot())
  }

  snapshot(): UsageSnapshot {
    return {
      sessionStartedAt: this.sessionStartedAt,
      messages: this.messages,
      requests: this.requests,
      inputTokens: this.inputTokens,
      outputTokens: this.outputTokens,
      byProvider: { ...this.byProvider },
      alerts: this.currentAlerts()
    }
  }

  dismissAlerts(): UsageSnapshot {
    this.dismissedAt = {
      messages: this.messages,
      tokens: this.inputTokens + this.outputTokens,
      minutes: this.elapsedMinutes()
    }
    this.fired.clear()
    const snap = this.snapshot()
    this.emit('changed', snap)
    return snap
  }

  reset(): UsageSnapshot {
    this.sessionStartedAt = Date.now()
    this.messages = 0
    this.requests = 0
    this.inputTokens = 0
    this.outputTokens = 0
    this.byProvider = {}
    this.dismissedAt = null
    this.fired.clear()
    this.emit('changed', this.snapshot())
    return this.snapshot()
  }

  private elapsedMinutes(): number {
    return Math.floor((Date.now() - this.sessionStartedAt) / 60000)
  }

  private currentAlerts(): string[] {
    const s = this.alertSettings
    if (!s.enabled) return []
    const out: string[] = []
    const d = this.dismissedAt
    const totalTokens = this.inputTokens + this.outputTokens
    const minutes = this.elapsedMinutes()
    if (s.messages > 0 && this.messages >= s.messages && (!d || this.messages > d.messages)) {
      out.push(`Message soft alert: ${this.messages} messages this session`)
    }
    if (s.tokens > 0 && totalTokens >= s.tokens && (!d || totalTokens > d.tokens)) {
      out.push(`Token soft alert: ~${totalTokens} tokens this session`)
    }
    if (s.minutes > 0 && minutes >= s.minutes && (!d || minutes > d.minutes)) {
      out.push(`Time soft alert: ${minutes} minutes this session`)
    }
    return out
  }

  private checkAlerts(): void {
    for (const a of this.currentAlerts()) {
      if (!this.fired.has(a)) {
        this.fired.add(a)
        this.emit('alert', a)
      }
    }
  }
}
