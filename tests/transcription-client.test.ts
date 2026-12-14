import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import http from 'node:http'
import { encodeWav } from '../src/shared/audio'
import { transcribeAudio } from '../src/main/transcription-client'

let server: http.Server
let port: number
const seen: { auth?: string; body: string; contentType?: string }[] = []

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let body = ''
    req.on('data', (d) => (body += d))
    req.on('end', () => {
      seen.push({ auth: req.headers.authorization, body, contentType: req.headers['content-type'] })
      const url = req.url ?? '/'
      if (url === '/ok') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        return res.end(JSON.stringify({ text: ' hello world ' }))
      }
      if (url === '/empty') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        return res.end(JSON.stringify({ text: '   ' }))
      }
      if (url === '/malformed') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        return res.end('not json')
      }
      if (url === '/401') {
        res.writeHead(401)
        return res.end('invalid key')
      }
      if (url === '/429') {
        res.writeHead(429)
        return res.end('slow down')
      }
      if (url === '/slow') {
        return // never respond
      }
      res.writeHead(404)
      res.end('nope')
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

const wavBase64 = (): string => Buffer.from(encodeWav(new Float32Array(160), 16000)).toString('base64')

describe('transcription client (mock Whisper endpoints)', () => {
  it('uploads WAV multipart and returns trimmed text', async () => {
    seen.length = 0
    const text = await transcribeAudio({
      provider: 'groq',
      apiKey: 'test-key',
      model: 'whisper-test',
      wavBase64: wavBase64(),
      language: 'en-US',
      endpointOverride: `http://127.0.0.1:${port}/ok`
    })
    expect(text).toBe('hello world')
    expect(seen[0].auth).toBe('Bearer test-key')
    expect(seen[0].contentType).toContain('multipart/form-data')
    expect(seen[0].body).toContain('name="model"')
    expect(seen[0].body).toContain('whisper-test')
    expect(seen[0].body).toContain('RIFF')
    expect(seen[0].body).toContain('name="language"')
  })

  it('omits language for auto-detect', async () => {
    seen.length = 0
    await transcribeAudio({
      provider: 'openai',
      apiKey: 'k',
      model: 'whisper-1',
      wavBase64: wavBase64(),
      language: 'auto',
      endpointOverride: `http://127.0.0.1:${port}/ok`
    })
    expect(seen[0].body).not.toContain('name="language"')
  })

  it('rejects empty audio', async () => {
    await expect(
      transcribeAudio({
        provider: 'groq',
        apiKey: 'k',
        model: 'm',
        wavBase64: Buffer.from('abc').toString('base64'),
        endpointOverride: `http://127.0.0.1:${port}/ok`
      })
    ).rejects.toThrow(/empty|invalid/i)
  })

  it('rejects empty transcriptions', async () => {
    await expect(
      transcribeAudio({
        provider: 'groq',
        apiKey: 'k',
        model: 'm',
        wavBase64: wavBase64(),
        endpointOverride: `http://127.0.0.1:${port}/empty`
      })
    ).rejects.toThrow(/empty/i)
  })

  it('rejects malformed responses', async () => {
    await expect(
      transcribeAudio({
        provider: 'groq',
        apiKey: 'k',
        model: 'm',
        wavBase64: wavBase64(),
        endpointOverride: `http://127.0.0.1:${port}/malformed`
      })
    ).rejects.toThrow(/malformed/i)
  })

  it('maps 401 and 429', async () => {
    await expect(
      transcribeAudio({
        provider: 'openai',
        apiKey: 'bad',
        model: 'm',
        wavBase64: wavBase64(),
        endpointOverride: `http://127.0.0.1:${port}/401`
      })
    ).rejects.toMatchObject({ code: 'unauthorized' })
    await expect(
      transcribeAudio({
        provider: 'groq',
        apiKey: 'k',
        model: 'm',
        wavBase64: wavBase64(),
        endpointOverride: `http://127.0.0.1:${port}/429`
      })
    ).rejects.toMatchObject({ code: 'rate_limited', retryable: true })
  })

  it('honours cancellation/timeout', async () => {
    await expect(
      transcribeAudio({
        provider: 'groq',
        apiKey: 'k',
        model: 'm',
        wavBase64: wavBase64(),
        endpointOverride: `http://127.0.0.1:${port}/slow`,
        signal: AbortSignal.timeout(200)
      })
    ).rejects.toThrow(/abort|timeout/i)
  })
})
