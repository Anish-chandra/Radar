import type { TranscriptionProvider } from '@shared/types'
import { languageToIso } from '@shared/interview-routing'
import { AppError, httpError } from './errors'
import { fetchWithConnectTimeout, readErrorBody } from './providers/stream-utils'

export const TRANSCRIPTION_ENDPOINTS: Record<TranscriptionProvider, string> = {
  groq: 'https://api.groq.com/openai/v1/audio/transcriptions',
  openai: 'https://api.openai.com/v1/audio/transcriptions'
}

export interface TranscribeOptions {
  provider: TranscriptionProvider
  apiKey: string
  model: string
  wavBase64: string
  language?: string
  signal?: AbortSignal
  /** Test hook: point the client at a mock server. */
  endpointOverride?: string
}

/**
 * Whisper-compatible transcription over multipart/form-data. The API key only
 * ever goes into the Authorization header of the official endpoint.
 */
export async function transcribeAudio(opts: TranscribeOptions): Promise<string> {
  const bytes = Buffer.from(opts.wavBase64, 'base64')
  if (bytes.length <= 44) throw new AppError('invalid_request', 'Empty or invalid audio buffer.')

  const form = new FormData()
  form.append('model', opts.model)
  form.append('response_format', 'json')
  const iso = languageToIso(opts.language ?? 'auto')
  if (iso) form.append('language', iso)
  form.append('file', new Blob([new Uint8Array(bytes)], { type: 'audio/wav' }), 'utterance.wav')

  const res = await fetchWithConnectTimeout(
    opts.endpointOverride ?? TRANSCRIPTION_ENDPOINTS[opts.provider],
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${opts.apiKey}` },
      body: form
    },
    opts.signal,
    60_000
  )
  if (!res.ok) throw httpError(res.status, opts.provider, await readErrorBody(res))

  let json: unknown
  try {
    json = await res.json()
  } catch {
    throw new AppError('invalid_request', `${opts.provider} returned a malformed transcription response.`)
  }
  const text = typeof (json as { text?: unknown })?.text === 'string' ? (json as { text: string }).text.trim() : ''
  if (!text) throw new AppError('invalid_request', `${opts.provider} returned an empty transcription.`)
  return text
}
