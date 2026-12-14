import { readFile } from 'node:fs/promises'
import type { TelegramSettings, TelegramStatus } from '@shared/types'

interface TelegramHandlers {
  onMessage: (text: string) => void
  onScreenshot: () => Promise<string | null>
  onQuit: () => void
}

interface TelegramUpdate {
  update_id: number
  message?: {
    chat?: { id?: number }
    text?: string
  }
}

/**
 * Optional Telegram remote. Disabled by default and never ships credentials:
 * the user supplies their own bot token (stored via safeStorage) and an
 * allowlisted chat ID.
 */
export class TelegramService {
  private running = false
  private offset = 0
  private lastUpdateAt?: number
  private error?: string
  private abort: AbortController | null = null

  constructor(
    private getSettings: () => TelegramSettings,
    private getToken: () => string | undefined,
    private handlers: TelegramHandlers,
    private onStatus: (s: TelegramStatus) => void
  ) {}

  status(): TelegramStatus {
    const s = this.getSettings()
    return {
      enabled: s.enabled,
      configured: !!s.chatId && !!this.getToken(),
      running: this.running,
      lastUpdateAt: this.lastUpdateAt,
      error: this.error
    }
  }

  start(): TelegramStatus {
    const settings = this.getSettings()
    if (!settings.enabled) {
      this.error = 'Telegram is disabled in Settings.'
      return this.status()
    }
    if (!this.getToken()) {
      this.error = 'No Telegram bot token configured.'
      return this.status()
    }
    if (!settings.chatId) {
      this.error = 'No allowed chat ID configured.'
      return this.status()
    }
    if (this.running) return this.status()
    this.running = true
    this.error = undefined
    this.abort = new AbortController()
    void this.loop(this.abort.signal)
    this.onStatus(this.status())
    return this.status()
  }

  stop(): TelegramStatus {
    this.running = false
    this.abort?.abort()
    this.abort = null
    this.onStatus(this.status())
    return this.status()
  }

  private async loop(signal: AbortSignal): Promise<void> {
    while (this.running && !signal.aborted) {
      try {
        const updates = await this.api<TelegramUpdate[]>(
          'getUpdates',
          { offset: this.offset + 1, timeout: 25, allowed_updates: ['message'] },
          signal,
          35_000
        )
        for (const u of updates ?? []) {
          this.offset = Math.max(this.offset, u.update_id)
          const msg = u.message
          if (!msg?.text || !msg.chat?.id) continue
          if (String(msg.chat.id) !== this.getSettings().chatId.trim()) continue
          this.lastUpdateAt = Date.now()
          await this.handleCommand(msg.text)
        }
        this.error = undefined
      } catch (err) {
        if (signal.aborted || !this.running) break
        this.error = sanitizeError(err)
        this.onStatus(this.status())
        await sleep(3000)
      }
    }
    this.running = false
    this.onStatus(this.status())
  }

  private async handleCommand(text: string): Promise<void> {
    const [cmd, ...rest] = text.trim().split(/\s+/)
    const arg = rest.join(' ')
    switch (cmd.toLowerCase()) {
      case '/status':
        await this.sendMessage(`Radar is running. Remote control active.`)
        return
      case '/send':
        if (!arg) {
          await this.sendMessage('Usage: /send <text>')
          return
        }
        this.handlers.onMessage(arg)
        await this.sendMessage('Sent to Radar.')
        return
      case '/screenshot': {
        const path = await this.handlers.onScreenshot()
        if (path) await this.sendPhoto(path, 'Radar screenshot')
        else await this.sendMessage('Screenshot failed.')
        return
      }
      case '/quit':
        await this.sendMessage('Quitting Radar.')
        this.handlers.onQuit()
        return
      default:
        await this.sendMessage('Commands: /status, /send <text>, /screenshot, /quit')
    }
  }

  async sendMessage(text: string): Promise<void> {
    if (!this.getToken()) return
    await this.api('sendMessage', { chat_id: this.getSettings().chatId, text: text.slice(0, 4000) })
  }

  async sendPhoto(path: string, caption?: string): Promise<void> {
    const token = this.getToken()
    if (!token) return
    const buf = await readFile(path)
    const form = new FormData()
    form.append('chat_id', this.getSettings().chatId)
    form.append('photo', new Blob([new Uint8Array(buf)], { type: 'image/png' }), 'screenshot.png')
    if (caption) form.append('caption', caption)
    const res = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, { method: 'POST', body: form })
    if (!res.ok) throw new Error(`Telegram sendPhoto failed (HTTP ${res.status})`)
  }

  private async api<T = unknown>(
    method: string,
    body?: Record<string, unknown>,
    signal?: AbortSignal,
    timeoutMs = 15_000
  ): Promise<T> {
    const token = this.getToken()
    if (!token) throw new Error('No Telegram token')
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    const onAbort = () => controller.abort()
    signal?.addEventListener('abort', onAbort, { once: true })
    try {
      const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal
      })
      const json = (await res.json()) as { ok: boolean; result?: T; description?: string }
      if (!json.ok) throw new Error(`Telegram ${method} failed: ${json.description ?? res.status}`)
      return json.result as T
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
    }
  }
}

function sanitizeError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err)
  return msg.replace(/bot\d+:[A-Za-z0-9_-]+/g, 'bot<redacted>')
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}
