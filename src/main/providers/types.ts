import type { ProviderId, TokenUsage } from '@shared/types'

export interface ProviderMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
  images?: string[] // data URLs
}

export interface ProviderRuntimeConfig {
  provider: ProviderId
  apiKey?: string
  baseUrl: string
  model: string
}

export interface StreamResult {
  content: string
  usage: TokenUsage
}

export type DeltaHandler = (delta: string) => void

export interface ProviderAdapter {
  id: ProviderId
  listModels(cfg: ProviderRuntimeConfig): Promise<string[]>
  streamChat(
    cfg: ProviderRuntimeConfig,
    messages: ProviderMessage[],
    onDelta: DeltaHandler,
    signal: AbortSignal
  ): Promise<StreamResult>
}
