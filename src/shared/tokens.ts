// Rough, provider-agnostic token estimate: ~4 characters per token for prose,
// with a small surcharge for non-ASCII. Deterministic and testable.

export function estimateTokens(text: string): number {
  if (!text) return 0
  let ascii = 0
  let other = 0
  for (const ch of text) {
    if (ch.codePointAt(0)! < 128) ascii++
    else other++
  }
  return Math.ceil(ascii / 4) + other
}

export function estimateMessagesTokens(messages: { content: string }[]): number {
  // ~4 tokens of per-message overhead, as commonly used.
  return messages.reduce((sum, m) => sum + estimateTokens(m.content) + 4, 0)
}

export function formatTokens(n: number): string {
  if (n < 1000) return String(n)
  if (n < 1_000_000) return `${(n / 1000).toFixed(1)}k`
  return `${(n / 1_000_000).toFixed(2)}M`
}
