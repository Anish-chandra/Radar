/** Minimal SSE line reader over a fetch Response body. */
export async function* sseLines(res: Response, signal?: AbortSignal): AsyncGenerator<string> {
  if (!res.body) return
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  try {
    while (true) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let idx: number
      while ((idx = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, idx).replace(/\r$/, '')
        buffer = buffer.slice(idx + 1)
        yield line
      }
    }
    if (buffer.trim()) yield buffer
  } finally {
    reader.releaseLock()
  }
}

/** Minimal NDJSON line reader (Ollama). */
export async function* ndjsonLines(res: Response, signal?: AbortSignal): AsyncGenerator<string> {
  if (!res.body) return
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  try {
    while (true) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let idx: number
      while ((idx = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, idx).trim()
        buffer = buffer.slice(idx + 1)
        if (line) yield line
      }
    }
    if (buffer.trim()) yield buffer.trim()
  } finally {
    reader.releaseLock()
  }
}

/**
 * fetch with a connect timeout: aborts if response headers do not arrive in
 * time, but leaves the body stream alone afterwards. The caller's abort
 * signal still cancels the whole request.
 */
export async function fetchWithConnectTimeout(
  url: string,
  init: RequestInit,
  external?: AbortSignal,
  // Local models can take a long time to cold-start before headers arrive.
  connectMs = 120_000
): Promise<Response> {
  const controller = new AbortController()
  const onAbort = (): void => controller.abort(external?.reason)
  if (external) {
    if (external.aborted) controller.abort(external.reason)
    else external.addEventListener('abort', onAbort)
  }
  const timer = setTimeout(
    () => controller.abort(new DOMException('Connection timed out', 'TimeoutError')),
    connectMs
  )
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

export async function readErrorBody(res: Response): Promise<string> {
  try {
    return (await res.text()).slice(0, 800)
  } catch {
    return ''
  }
}
