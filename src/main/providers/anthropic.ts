import type { ProviderAdapter, ProviderMessage, StreamResult } from './types'
import { httpError } from '../errors'
import { fetchWithConnectTimeout, readErrorBody, sseLines } from './stream-utils'
import { estimateMessagesTokens, estimateTokens } from '@shared/tokens'

const API_VERSION = '2023-06-01'

function splitParts(dataUrl: string): { mediaType: string; data: string } {
  const match = /^data:([^;]+);base64,(.*)$/.exec(dataUrl)
  if (!match) return { mediaType: 'image/png', data: dataUrl }
  return { mediaType: match[1], data: match[2] }
}

function toApiMessages(messages: ProviderMessage[]): unknown[] {
  const out: unknown[] = []
  for (const m of messages) {
    if (m.role === 'system') continue // system handled separately
    if (m.images && m.images.length > 0) {
      out.push({
        role: m.role,
        content: [
          ...m.images.map((url) => {
            const { mediaType, data } = splitParts(url)
            return { type: 'image', source: { type: 'base64', media_type: mediaType, data } }
          }),
          { type: 'text', text: m.content }
        ]
      })
    } else {
      out.push({ role: m.role, content: m.content })
    }
  }
  return out
}

export function createAnthropicAdapter(): ProviderAdapter {
  return {
    id: 'anthropic',
    async listModels(cfg) {
      const res = await fetch(`${cfg.baseUrl}/models`, {
        headers: {
          'x-api-key': cfg.apiKey ?? '',
          'anthropic-version': API_VERSION
        }
      })
      if (!res.ok) throw httpError(res.status, 'anthropic', await readErrorBody(res))
      const data = (await res.json()) as { data?: { id: string }[] }
      return (data.data ?? []).map((m) => m.id).sort()
    },
    async streamChat(cfg, messages, onDelta, signal): Promise<StreamResult> {
      const system = messages
        .filter((m) => m.role === 'system')
        .map((m) => m.content)
        .join('\n\n')
      const res = await fetchWithConnectTimeout(`${cfg.baseUrl}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': cfg.apiKey ?? '',
          'anthropic-version': API_VERSION
        },
        body: JSON.stringify({
          model: cfg.model,
          max_tokens: 4096,
          stream: true,
          ...(system ? { system } : {}),
          messages: toApiMessages(messages)
        })
      }, signal)
      if (!res.ok) throw httpError(res.status, 'anthropic', await readErrorBody(res))
      let content = ''
      let inputTokens: number | undefined
      let outputTokens: number | undefined
      for await (const line of sseLines(res, signal)) {
        if (!line.startsWith('data:')) continue
        const payload = line.slice(5).trim()
        try {
          const json = JSON.parse(payload) as {
            type?: string
            delta?: { text?: string }
            message?: { usage?: { input_tokens?: number; output_tokens?: number } }
            usage?: { output_tokens?: number }
          }
          if (json.type === 'content_block_delta' && json.delta?.text) {
            content += json.delta.text
            onDelta(json.delta.text)
          }
          if (json.type === 'message_start' && json.message?.usage) {
            inputTokens = json.message.usage.input_tokens
            outputTokens = json.message.usage.output_tokens
          }
          if (json.type === 'message_delta' && json.usage?.output_tokens) {
            outputTokens = json.usage.output_tokens
          }
        } catch {
          // ignore
        }
      }
      return {
        content,
        usage: {
          inputTokens: inputTokens ?? estimateMessagesTokens(messages),
          outputTokens: outputTokens ?? estimateTokens(content)
        }
      }
    }
  }
}
