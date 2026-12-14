import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import http from 'node:http'
import { getAdapter } from '../src/main/providers'
import type { ProviderRuntimeConfig } from '../src/main/providers/types'
import { resolveInstructions } from '../src/shared/instructions'
import { DEFAULT_INSTRUCTIONS } from '../src/shared/defaults'

// A mock BYOK provider: real HTTP + SSE/NDJSON so the adapters are exercised
// end-to-end without any external credentials.

let server: http.Server
let port: number
const seen: { url: string; headers: http.IncomingHttpHeaders; body: string }[] = []

function json(res: http.ServerResponse, body: unknown): void {
  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(body))
}

function sse(res: http.ServerResponse, lines: string[]): void {
  res.writeHead(200, { 'Content-Type': 'text/event-stream' })
  for (const line of lines) res.write(`${line}\n\n`)
  res.end()
}

function ndjson(res: http.ServerResponse, lines: string[]): void {
  res.writeHead(200, { 'Content-Type': 'application/x-ndjson' })
  for (const line of lines) res.write(`${line}\n`)
  res.end()
}

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let body = ''
    req.on('data', (d) => (body += d))
    req.on('end', () => {
      const url = req.url ?? '/'
      seen.push({ url, headers: req.headers, body })
      if (url === '/v1/models') return json(res, { data: [{ id: 'mock-gpt' }] })
      if (url === '/v1/chat/completions') {
        return sse(res, [
          'data: {"choices":[{"delta":{"content":"Hello"}}]}',
          'data: {"choices":[{"delta":{"content":" world"}}],"usage":{"prompt_tokens":12,"completion_tokens":2}}',
          'data: [DONE]'
        ])
      }
      if (url === '/v1/messages') {
        return sse(res, [
          'event: message_start\ndata: {"type":"message_start","message":{"usage":{"input_tokens":7,"output_tokens":0}}}',
          'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"text":"Hi"}}',
          'event: message_delta\ndata: {"type":"message_delta","usage":{"output_tokens":3}}'
        ])
      }
      if (url.includes(':streamGenerateContent')) {
        return sse(res, [
          'data: {"candidates":[{"content":{"parts":[{"text":"Hey"}]}}],"usageMetadata":{"promptTokenCount":5,"candidatesTokenCount":1}}'
        ])
      }
      if (url.startsWith('/v1beta/models')) {
        return json(res, { models: [{ name: 'models/mock-gemini', supportedGenerationMethods: ['generateContent'] }] })
      }
      if (url === '/api/tags') return json(res, { models: [{ name: 'mock-llama' }] })
      if (url === '/api/chat') {
        return ndjson(res, [
          '{"message":{"content":"Yo"},"done":false}',
          '{"message":{"content":""},"done":true,"prompt_eval_count":4,"eval_count":1}'
        ])
      }
      if (url === '/unauthorized/chat/completions') {
        res.writeHead(401)
        return res.end('invalid api key')
      }
      if (url === '/rate/chat/completions') {
        res.writeHead(429)
        return res.end('slow down')
      }
      res.writeHead(404)
      res.end('not found')
    })
  })
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      port = (server.address() as { port: number }).port
      resolve()
    })
  })
})

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
})

const base = (): string => `http://127.0.0.1:${port}`
const cfg = (provider: ProviderRuntimeConfig['provider'], prefix = ''): ProviderRuntimeConfig => ({
  provider,
  apiKey: 'test-key',
  baseUrl: `${base()}${prefix}`,
  model: 'mock-model'
})

describe('OpenAI-compatible adapter (mock BYOK)', () => {
  it('streams SSE deltas and reads provider usage', async () => {
    const deltas: string[] = []
    const res = await getAdapter('openai').streamChat(
      cfg('openai', '/v1'),
      [{ role: 'user', content: 'hi' }],
      (d) => deltas.push(d),
      new AbortController().signal
    )
    expect(deltas.join('')).toBe('Hello world')
    expect(res.content).toBe('Hello world')
    expect(res.usage).toEqual({ inputTokens: 12, outputTokens: 2 })
    const req = seen.find((s) => s.url === '/v1/chat/completions')
    expect(req?.headers.authorization).toBe('Bearer test-key')
    expect(req?.body).toContain('"stream":true')
  })

  it('lists models', async () => {
    const models = await getAdapter('openai').listModels(cfg('openai', '/v1'))
    expect(models).toContain('mock-gpt')
  })

  it('maps HTTP 401 to an unauthorized error', async () => {
    await expect(
      getAdapter('openai').streamChat(
        cfg('openai', '/unauthorized'),
        [{ role: 'user', content: 'hi' }],
        () => {},
        new AbortController().signal
      )
    ).rejects.toMatchObject({ code: 'unauthorized', retryable: false })
  })

  it('maps HTTP 429 to a retryable rate limit', async () => {
    await expect(
      getAdapter('openai').streamChat(
        cfg('openai', '/rate'),
        [{ role: 'user', content: 'hi' }],
        () => {},
        new AbortController().signal
      )
    ).rejects.toMatchObject({ code: 'rate_limited', retryable: true })
  })

  it('sends resolved custom instructions in the real request body', async () => {
    const resolved = resolveInstructions({
      mode: 'ask',
      baseSystem: 'BASE_SYSTEM_QA',
      instructions: {
        ...DEFAULT_INSTRUCTIONS,
        ask: { enabled: true, text: 'ALWAYS_END_WITH_QA_MARKER', presetId: 'custom' }
      }
    })
    await getAdapter('openai').streamChat(
      cfg('openai', '/v1'),
      [
        { role: 'system', content: resolved.system },
        { role: 'user', content: 'hi' }
      ],
      () => {},
      new AbortController().signal
    )
    const req = [...seen].reverse().find((s) => s.url === '/v1/chat/completions')
    expect(req?.body).toContain('BASE_SYSTEM_QA')
    expect(req?.body).toContain('ALWAYS_END_WITH_QA_MARKER')
    expect(req?.body.indexOf('BASE_SYSTEM_QA')).toBeLessThan(req.body.indexOf('ALWAYS_END_WITH_QA_MARKER'))
  })

  it('honours cancellation', async () => {
    await expect(
      getAdapter('openai').streamChat(
        cfg('openai', '/v1'),
        [{ role: 'user', content: 'hi' }],
        () => {},
        AbortSignal.abort()
      )
    ).rejects.toThrow(/abort/i)
  })
})

describe('Anthropic adapter (mock BYOK)', () => {
  it('streams text deltas and reads usage', async () => {
    const res = await getAdapter('anthropic').streamChat(
      cfg('anthropic', '/v1'),
      [{ role: 'system', content: 'be nice' }, { role: 'user', content: 'hi' }],
      () => {},
      new AbortController().signal
    )
    expect(res.content).toBe('Hi')
    expect(res.usage).toEqual({ inputTokens: 7, outputTokens: 3 })
    const req = seen.find((s) => s.url === '/v1/messages')
    expect(req?.headers['x-api-key']).toBe('test-key')
    expect(req?.headers['anthropic-version']).toBeDefined()
    expect(req?.body).toContain('"system":"be nice"')
  })
})

describe('Gemini adapter (mock BYOK)', () => {
  it('streams parts and reads usage metadata', async () => {
    const res = await getAdapter('gemini').streamChat(
      cfg('gemini', '/v1beta'),
      [{ role: 'user', content: 'hi' }],
      () => {},
      new AbortController().signal
    )
    expect(res.content).toBe('Hey')
    expect(res.usage).toEqual({ inputTokens: 5, outputTokens: 1 })
    const req = seen.find((s) => s.url.includes('streamGenerateContent'))
    expect(req?.url).toContain('key=test-key')
  })

  it('lists models', async () => {
    const models = await getAdapter('gemini').listModels(cfg('gemini', '/v1beta'))
    expect(models).toContain('mock-gemini')
  })
})

describe('Ollama adapter (mock local runtime)', () => {
  it('streams NDJSON and reads eval counts', async () => {
    const deltas: string[] = []
    const res = await getAdapter('ollama').streamChat(
      cfg('ollama'),
      [{ role: 'user', content: 'hi' }],
      (d) => deltas.push(d),
      new AbortController().signal
    )
    expect(deltas.join('')).toBe('Yo')
    expect(res.usage).toEqual({ inputTokens: 4, outputTokens: 1 })
  })

  it('lists local models', async () => {
    expect(await getAdapter('ollama').listModels(cfg('ollama'))).toContain('mock-llama')
  })
})
