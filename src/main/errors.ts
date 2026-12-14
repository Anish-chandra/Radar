import type { ErrorCode, SerializedError } from '@shared/types'

export class AppError extends Error {
  code: ErrorCode
  retryable: boolean
  provider?: string
  status?: number
  hint?: string

  constructor(
    code: ErrorCode,
    message: string,
    opts: { retryable?: boolean; provider?: string; status?: number; hint?: string } = {}
  ) {
    super(message)
    this.name = 'AppError'
    this.code = code
    this.retryable = opts.retryable ?? defaultRetryable(code)
    this.provider = opts.provider
    this.status = opts.status
    this.hint = opts.hint
  }

  toJSON(): SerializedError {
    return {
      code: this.code,
      message: this.message,
      retryable: this.retryable,
      provider: this.provider,
      status: this.status,
      hint: this.hint
    }
  }
}

function defaultRetryable(code: ErrorCode): boolean {
  return ['rate_limited', 'provider_offline', 'timeout', 'network'].includes(code)
}

export function serializeError(err: unknown): SerializedError {
  if (err instanceof AppError) return err.toJSON()
  if (err instanceof Error) {
    if (err.name === 'AbortError') {
      return { code: 'aborted', message: 'Request was cancelled.', retryable: false }
    }
    return { code: 'unknown', message: err.message || String(err), retryable: false }
  }
  return { code: 'unknown', message: String(err), retryable: false }
}

export function httpError(status: number, provider: string, bodyText?: string): AppError {
  const detail = bodyText ? `: ${bodyText.slice(0, 500)}` : ''
  if (status === 401 || status === 403) {
    return new AppError('unauthorized', `${provider} rejected the API key (HTTP ${status})${detail}`, {
      provider,
      status,
      retryable: false,
      hint: 'Check the key in Settings > Providers.'
    })
  }
  if (status === 429) {
    return new AppError('rate_limited', `${provider} rate limit reached (HTTP 429)${detail}`, {
      provider,
      status,
      retryable: true,
      hint: 'Wait a moment and retry, or switch provider.'
    })
  }
  if (status >= 500) {
    return new AppError('provider_offline', `${provider} server error (HTTP ${status})${detail}`, {
      provider,
      status,
      retryable: true
    })
  }
  return new AppError('invalid_request', `${provider} request failed (HTTP ${status})${detail}`, {
    provider,
    status,
    retryable: false
  })
}

export function isRetryable(err: unknown): boolean {
  if (err instanceof AppError) return err.retryable
  if (err instanceof Error) {
    return ['TimeoutError', 'TypeError'].includes(err.name) || /fetch failed|ECONN|ETIMEDOUT/i.test(err.message)
  }
  return false
}

export async function withRetry<T>(
  fn: (attempt: number) => Promise<T>,
  opts: { retries?: number; baseDelayMs?: number; onRetry?: (err: unknown, attempt: number) => void } = {}
): Promise<T> {
  const retries = opts.retries ?? 2
  const base = opts.baseDelayMs ?? 800
  let lastErr: unknown
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn(attempt)
    } catch (err) {
      lastErr = err
      if (attempt === retries || !isRetryable(err)) throw err
      opts.onRetry?.(err, attempt + 1)
      await sleep(base * Math.pow(2, attempt))
    }
  }
  throw lastErr
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
