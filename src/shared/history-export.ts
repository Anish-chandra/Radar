import type { Conversation } from './types'

/** Pure export content used by the save dialog and by unit tests. */
export function buildExport(conv: Conversation, format: 'markdown' | 'json'): string {
  if (format === 'json') return JSON.stringify(conv, null, 2)
  return (
    `# ${conv.title}\n\n` +
    conv.messages
      .map((m) => `**${m.role}** (${new Date(m.createdAt).toLocaleString()}):\n\n${m.content}`)
      .join('\n\n---\n\n')
  )
}
