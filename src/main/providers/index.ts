import type { ProviderAdapter } from './types'
import type { ProviderId } from '@shared/types'
import { createOllamaAdapter, createOpenAiCompatibleAdapter } from './openai-compatible'
import { createAnthropicAdapter } from './anthropic'
import { createGeminiAdapter } from './gemini'

const adapters: Record<ProviderId, ProviderAdapter> = {
  openai: createOpenAiCompatibleAdapter('openai'),
  deepseek: createOpenAiCompatibleAdapter('deepseek'),
  openrouter: createOpenAiCompatibleAdapter('openrouter'),
  anthropic: createAnthropicAdapter(),
  gemini: createGeminiAdapter(),
  ollama: createOllamaAdapter()
}

export function getAdapter(provider: ProviderId): ProviderAdapter {
  return adapters[provider]
}
