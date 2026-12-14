import type { ProviderAdapter, ProviderMessage, ProviderRuntimeConfig, StreamResult } from './types'
import { httpError } from '../errors'
import { fetchWithConnectTimeout, ndjsonLines, readErrorBody, sseLines } from './stream-utils'
import { estimateMessagesTokens, estimateTokens } from '@shared/tokens'

function toApiMessages(messages: ProviderMessage[]): unknown[] {
  return messages.map((m) => {
    if (m.images && m.images.length > 0 && m.role === 'user') {
      return {
        role: m.role,
        content: [
          { type: 'text', text: m.content },
          ...m.images.map((url) => ({ type: 'image_url', image_url: { url } }))
        ]
      }
    }
    return { role: m.role, content: m.content }
  })
}

export function createOpenAiCompatibleAdapter(id: 'openai' | 'deepseek' | 'openrouter'): ProviderAdapter {
  return {
    id,
    async listModels(cfg) {
      const res = await fetch(`${cfg.baseUrl}/models`, {
        headers: cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}
      })
      if (!res.ok) throw httpError(res.status, id, await readErrorBody(res))
      const data = (await res.json()) as { data?: { id: string }[] }
      return (data.data ?? []).map((m) => m.id).sort()
    },
    async streamChat(cfg, messages, onDelta, signal): Promise<StreamResult> {
      const res = await fetchWithConnectTimeout(`${cfg.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {})
        },
        body: JSON.stringify({
          model: cfg.model,
          messages: toApiMessages(messages),
          stream: true
        })
      }, signal)
      if (!res.ok) throw httpError(res.status, id, await readErrorBody(res))
      let content = ''
      let usage: { prompt_tokens?: number; completion_tokens?: number } | undefined
      for await (const line of sseLines(res, signal)) {
        if (!line.startsWith('data:')) continue
        const payload = line.slice(5).trim()
        if (payload === '[DONE]') break
        try {
          const json = JSON.parse(payload) as {
            choices?: { delta?: { content?: string } }[]
            usage?: { prompt_tokens?: number; completion_tokens?: number }
          }
          const delta = json.choices?.[0]?.delta?.content ?? ''
          if (delta) {
            content += delta
            onDelta(delta)
          }
          if (json.usage) usage = json.usage
        } catch {
          // ignore malformed keep-alive lines
        }
      }
      return {
        content,
        usage: {
          inputTokens: usage?.prompt_tokens ?? estimateMessagesTokens(messages),
          outputTokens: usage?.completion_tokens ?? estimateTokens(content)
        }
      }
    }
  }
}

export function createOllamaAdapter(): ProviderAdapter {
  return {
    id: 'ollama',
    async listModels(cfg) {
      const res = await fetch(`${cfg.baseUrl}/api/tags`)
      if (!res.ok) throw httpError(res.status, 'ollama', await readErrorBody(res))
      const data = (await res.json()) as { models?: { name: string }[] }
      return (data.models ?? []).map((m) => m.name).sort()
    },
    async streamChat(cfg, messages, onDelta, signal): Promise<StreamResult> {
      const res = await fetchWithConnectTimeout(`${cfg.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: cfg.model,
          messages: messages.map((m) => ({
            role: m.role,
            content: m.content,
            ...(m.images ? { images: m.images.map(stripDataUrl) } : {})
          })),
          stream: true
        })
      }, signal)
      if (!res.ok) throw httpError(res.status, 'ollama', await readErrorBody(res))
      let content = ''
      let promptEval: number | undefined
      let evalCount: number | undefined
      for await (const line of ndjsonLines(res, signal)) {
        try {
          const json = JSON.parse(line) as {
            message?: { content?: string }
            done?: boolean
            prompt_eval_count?: number
            eval_count?: number
          }
          const delta = json.message?.content ?? ''
          if (delta) {
            content += delta
            onDelta(delta)
          }
          if (json.done) {
            promptEval = json.prompt_eval_count
            evalCount = json.eval_count
          }
        } catch {
          // ignore
        }
      }
      return {
        content,
        usage: {
          inputTokens: promptEval ?? estimateMessagesTokens(messages),
          outputTokens: evalCount ?? estimateTokens(content)
        }
      }
    }
  }
}

function stripDataUrl(dataUrl: string): string {
  const comma = dataUrl.indexOf(',')
  return comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl
}
