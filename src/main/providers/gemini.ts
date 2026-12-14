import type { ProviderAdapter, ProviderMessage, StreamResult } from './types'
import { httpError } from '../errors'
import { fetchWithConnectTimeout, readErrorBody, sseLines } from './stream-utils'
import { estimateMessagesTokens, estimateTokens } from '@shared/tokens'

function splitParts(dataUrl: string): { mimeType: string; data: string } {
  const match = /^data:([^;]+);base64,(.*)$/.exec(dataUrl)
  if (!match) return { mimeType: 'image/png', data: dataUrl }
  return { mimeType: match[1], data: match[2] }
}

function toContents(messages: ProviderMessage[]): unknown[] {
  return messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [
        { text: m.content },
        ...(m.images ?? []).map((url) => {
          const { mimeType, data } = splitParts(url)
          return { inlineData: { mimeType, data } }
        })
      ]
    }))
}

export function createGeminiAdapter(): ProviderAdapter {
  return {
    id: 'gemini',
    async listModels(cfg) {
      const res = await fetch(`${cfg.baseUrl}/models?key=${encodeURIComponent(cfg.apiKey ?? '')}`)
      if (!res.ok) throw httpError(res.status, 'gemini', await readErrorBody(res))
      const data = (await res.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] }
      return (data.models ?? [])
        .filter((m) => !m.supportedGenerationMethods || m.supportedGenerationMethods.includes('generateContent'))
        .map((m) => m.name.replace(/^models\//, ''))
        .sort()
    },
    async streamChat(cfg, messages, onDelta, signal): Promise<StreamResult> {
      const system = messages
        .filter((m) => m.role === 'system')
        .map((m) => m.content)
        .join('\n\n')
      const url = `${cfg.baseUrl}/models/${encodeURIComponent(cfg.model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(cfg.apiKey ?? '')}`
      const res = await fetchWithConnectTimeout(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: toContents(messages),
          ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {})
        })
      }, signal)
      if (!res.ok) throw httpError(res.status, 'gemini', await readErrorBody(res))
      let content = ''
      let inputTokens: number | undefined
      let outputTokens: number | undefined
      for await (const line of sseLines(res, signal)) {
        if (!line.startsWith('data:')) continue
        const payload = line.slice(5).trim()
        try {
          const json = JSON.parse(payload) as {
            candidates?: { content?: { parts?: { text?: string }[] } }[]
            usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number }
          }
          for (const part of json.candidates?.[0]?.content?.parts ?? []) {
            if (part.text) {
              content += part.text
              onDelta(part.text)
            }
          }
          if (json.usageMetadata) {
            inputTokens = json.usageMetadata.promptTokenCount
            outputTokens = json.usageMetadata.candidatesTokenCount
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
