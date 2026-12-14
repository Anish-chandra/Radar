export function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function mergeObject(base: object, patch: unknown, strictKeys: boolean): object {
  if (!isPlainObject(patch)) return base
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) }
  for (const [k, v] of Object.entries(patch)) {
    // Only known top-level settings sections are accepted over IPC; nested
    // dictionaries (e.g. models per provider) may add new keys.
    if (strictKeys && !(k in base)) continue
    const cur = (base as Record<string, unknown>)[k]
    if (isPlainObject(cur) && isPlainObject(v)) out[k] = mergeObject(cur, v, false)
    else if (v !== undefined) out[k] = v
  }
  return out
}

/** Deep-merge a patch into a typed settings object. */
export function mergeSettings<T extends object>(base: T, patch: unknown): T {
  return mergeObject(base, patch, true) as T
}
