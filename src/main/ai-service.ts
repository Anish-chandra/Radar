import type {
  ChatRequest,
  ChatStreamEvent,
  ProviderId,
  ProviderModelList,
  SerializedError,
  TokenUsage
} from '@shared/types'
import { PROVIDERS } from '@shared/defaults'
import { getAdapter } from './providers'
import type { ProviderMessage, ProviderRuntimeConfig } from './providers/types'
import { AppError, serializeError, withRetry } from './errors'
import type { SettingsStore } from './settings-store'
import type { SecretStore } from './secrets'
import type { UsageTracker } from './usage-tracker'
import { BASE_SYSTEM_PROMPTS, resolveInstructions } from '@shared/instructions'

export const DEFAULT_SYSTEM_PROMPT = BASE_SYSTEM_PROMPTS.ask

export class AiService {
  private controllers = new Map<string, AbortController>()

  constructor(
    private settings: SettingsStore,
    private secrets: SecretStore,
    private usage: UsageTracker,
    private send: (event: ChatStreamEvent) => void
  ) {}

  providerInfo(provider: ProviderId) {
    return PROVIDERS.find((p) => p.id === provider)!
  }

  private runtimeConfig(provider: ProviderId, model?: string): ProviderRuntimeConfig {
    const s = this.settings.get()
    const info = this.providerInfo(provider)
    const baseUrl = provider === 'ollama' ? s.ollamaBaseUrl.replace(/\/$/, '') : info.baseUrl
    const chosenModel = model || s.models[provider] || info.defaultModels[0]
    const apiKey = this.secrets.getKey(provider)
    if (info.requiresKey && !apiKey) {
      throw new AppError('missing_api_key', `No API key configured for ${info.name}.`, {
        provider,
        retryable: false,
        hint: 'Add a key in Settings > Providers, or switch to Ollama for free local inference.'
      })
    }
    return { provider, apiKey, baseUrl, model: chosenModel }
  }

  async listModels(provider: ProviderId): Promise<ProviderModelList> {
    const info = this.providerInfo(provider)
    try {
      const cfg = this.runtimeConfig(provider)
      const models = await getAdapter(provider).listModels(cfg)
      return { provider, models }
    } catch (err) {
      const e = serializeError(err)
      return { provider, models: info.defaultModels, error: e.message }
    }
  }

  async testProvider(provider: ProviderId): Promise<{ ok: boolean; detail: string }> {
    try {
      const cfg = this.runtimeConfig(provider)
      const models = await getAdapter(provider).listModels(cfg)
      return { ok: true, detail: `Connected. ${models.length} model(s) available.` }
    } catch (err) {
      const e = err instanceof AppError ? err : new AppError('network', String(err))
      return { ok: false, detail: e.message }
    }
  }

  abort(requestId: string): void {
    this.controllers.get(requestId)?.abort()
    this.controllers.delete(requestId)
  }

  abortAll(): void {
    for (const c of this.controllers.values()) c.abort()
    this.controllers.clear()
  }

  /**
   * Stream a chat completion to the renderer. Retries only before the first
   * delta is emitted, so text is never duplicated.
   */
  async streamChat(req: ChatRequest): Promise<void> {
    const provider = req.provider ?? this.settings.get().activeProvider
    const controller = new AbortController()
    this.controllers.set(req.requestId, controller)
    const emit = (e: ChatStreamEvent) => this.send(e)

    try {
      const cfg = this.runtimeConfig(provider, req.model)
      const mapped: ProviderMessage[] = req.messages
        .filter((m) => m.role !== 'system')
        .map((m) => ({
          role: m.role as 'user' | 'assistant',
          content: m.content,
          images: m.images
        }))
      if (req.images && req.images.length > 0) {
        const lastUser = [...mapped].reverse().find((m) => m.role === 'user')
        if (lastUser) lastUser.images = [...(lastUser.images ?? []), ...req.images]
      }
      const resolved = resolveInstructions({
        mode: 'ask',
        baseSystem: req.systemPrompt || DEFAULT_SYSTEM_PROMPT,
        instructions: this.settings.get().instructions
      })
      const messages: ProviderMessage[] = [{ role: 'system', content: resolved.system }, ...mapped]
      let emitted = false
      const result = await withRetry(
        () =>
          getAdapter(provider).streamChat(
            cfg,
            messages,
            (delta) => {
              emitted = true
              emit({ requestId: req.requestId, type: 'chunk', delta })
            },
            controller.signal
          ),
        {
          retries: 2,
          onRetry: (err, attempt) => {
            if (emitted) throw err
            const e = serializeError(err)
            emit({
              requestId: req.requestId,
              type: 'chunk',
              delta: `\n_(retrying ${provider} - attempt ${attempt}: ${e.message})_\n`
            })
          }
        }
      )
      const usage: TokenUsage = result.usage
      this.usage.recordRequest(provider, usage)
      emit({ requestId: req.requestId, type: 'done', usage, content: result.content })
    } catch (err) {
      emit({ requestId: req.requestId, type: 'error', error: this.normalize(err, provider) })
    } finally {
      this.controllers.delete(req.requestId)
    }
  }

  /** Non-streaming convenience used by interview suggestions, agent and dual mode. */
  async complete(opts: {
    messages: ProviderMessage[]
    provider?: ProviderId
    model?: string
    system?: string
    images?: string[]
    signal?: AbortSignal
  }): Promise<string> {
    const provider = opts.provider ?? this.settings.get().activeProvider
    const cfg = this.runtimeConfig(provider, opts.model)
    const messages: ProviderMessage[] = [
      { role: 'system', content: opts.system || DEFAULT_SYSTEM_PROMPT },
      ...opts.messages
    ]
    if (opts.images && opts.images.length > 0) {
      const last = messages[messages.length - 1]
      if (last && last.role === 'user') last.images = opts.images
    }
    const result = await withRetry(() => getAdapter(provider).streamChat(cfg, messages, () => {}, opts.signal ?? new AbortController().signal))
    this.usage.recordRequest(provider, result.usage)
    return result.content
  }

  private normalize(err: unknown, provider: ProviderId): SerializedError {
    const e = serializeError(err)
    if (e.code === 'unknown' || e.code === 'network') {
      if (provider === 'ollama') {
        return {
          code: 'provider_offline',
          message: `Ollama is not reachable at ${this.settings.get().ollamaBaseUrl}.`,
          retryable: true,
          provider,
          hint: 'Start Ollama (https://ollama.com) or check the base URL in Settings.'
        }
      }
      return { ...e, provider }
    }
    return e
  }
}
