import { app, dialog } from 'electron'
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { ChatMessage, Conversation, ConversationMeta } from '@shared/types'
import { normalizeImported } from '@shared/history-import'
import { buildExport } from '@shared/history-export'

interface HistoryIndex {
  version: 1
  conversations: ConversationMeta[]
}

/**
 * Conversation persistence: one JSON file per conversation plus an index.
 * Root is configurable (default Documents/Radar-chat-history). A read-only
 * import from Desktop/Ofradr-chat-history is supported for migration.
 */
export class HistoryStore {
  private root: string
  private index: HistoryIndex = { version: 1, conversations: [] }
  private loaded = false

  constructor(root: string) {
    this.root = root
  }

  setRoot(root: string): void {
    this.root = root
    this.loaded = false
  }

  getRoot(): string {
    return this.root
  }

  private dir(): string {
    return join(this.root, 'conversations')
  }

  private indexPath(): string {
    return join(this.root, 'index.json')
  }

  async ensureLoaded(): Promise<void> {
    if (this.loaded) return
    await mkdir(this.dir(), { recursive: true })
    try {
      this.index = JSON.parse(await readFile(this.indexPath(), 'utf8')) as HistoryIndex
    } catch {
      this.index = { version: 1, conversations: [] }
      await this.rebuildIndex()
    }
    this.loaded = true
  }

  private async rebuildIndex(): Promise<void> {
    const metas: ConversationMeta[] = []
    try {
      for (const f of await readdir(this.dir())) {
        if (!f.endsWith('.json')) continue
        try {
          const conv = JSON.parse(await readFile(join(this.dir(), f), 'utf8')) as Conversation
          metas.push(toMeta(conv))
        } catch {
          // skip malformed files
        }
      }
    } catch {
      // empty directory
    }
    metas.sort((a, b) => b.updatedAt - a.updatedAt)
    this.index = { version: 1, conversations: metas }
    await this.saveIndex()
  }

  private async saveIndex(): Promise<void> {
    await mkdir(this.root, { recursive: true })
    const tmp = `${this.indexPath()}.tmp`
    await writeFile(tmp, JSON.stringify(this.index, null, 2), 'utf8')
    await rename(tmp, this.indexPath())
  }

  /** Conversation ids come from the renderer over IPC: never allow path separators. */
  private fileFor(id: string): string {
    if (!/^[0-9a-fA-F-]{36}$/.test(id)) throw new Error('Invalid conversation id')
    return join(this.dir(), `${id}.json`)
  }

  private async saveConversation(conv: Conversation): Promise<void> {
    await mkdir(this.dir(), { recursive: true })
    const file = this.fileFor(conv.id)
    const tmp = `${file}.tmp`
    await writeFile(tmp, JSON.stringify(conv, null, 2), 'utf8')
    await rename(tmp, file)
  }

  async list(): Promise<ConversationMeta[]> {
    await this.ensureLoaded()
    return [...this.index.conversations].sort((a, b) => b.updatedAt - a.updatedAt)
  }

  async get(id: string): Promise<Conversation | null> {
    await this.ensureLoaded()
    try {
      return JSON.parse(await readFile(this.fileFor(id), 'utf8')) as Conversation
    } catch {
      return null
    }
  }

  async create(title = 'New chat'): Promise<Conversation> {
    await this.ensureLoaded()
    const now = Date.now()
    const conv: Conversation = { id: randomUUID(), title, createdAt: now, updatedAt: now, messages: [] }
    await this.saveConversation(conv)
    this.index.conversations.unshift(toMeta(conv))
    await this.saveIndex()
    return conv
  }

  async append(id: string, message: ChatMessage): Promise<Conversation | null> {
    const conv = await this.get(id)
    if (!conv) return null
    conv.messages.push(message)
    conv.updatedAt = Date.now()
    if (conv.title === 'New chat' && message.role === 'user') {
      conv.title = message.content.slice(0, 60) || 'New chat'
    }
    await this.saveConversation(conv)
    this.upsertMeta(conv)
    await this.saveIndex()
    return conv
  }

  async setMessages(id: string, messages: ChatMessage[]): Promise<Conversation | null> {
    const conv = await this.get(id)
    if (!conv) return null
    conv.messages = messages
    conv.updatedAt = Date.now()
    await this.saveConversation(conv)
    this.upsertMeta(conv)
    await this.saveIndex()
    return conv
  }

  async rename(id: string, title: string): Promise<boolean> {
    const conv = await this.get(id)
    if (!conv) return false
    conv.title = title.trim() || conv.title
    conv.updatedAt = Date.now()
    await this.saveConversation(conv)
    this.upsertMeta(conv)
    await this.saveIndex()
    return true
  }

  async delete(id: string): Promise<boolean> {
    await this.ensureLoaded()
    try {
      await rm(this.fileFor(id))
    } catch {
      return false
    }
    this.index.conversations = this.index.conversations.filter((c) => c.id !== id)
    await this.saveIndex()
    return true
  }

  async search(query: string): Promise<ConversationMeta[]> {
    const metas = await this.list()
    const q = query.trim().toLowerCase()
    if (!q) return metas
    const out: ConversationMeta[] = []
    for (const m of metas) {
      const conv = await this.get(m.id)
      const haystack = `${m.title}\n${conv?.messages.map((x) => x.content).join('\n') ?? ''}`.toLowerCase()
      if (haystack.includes(q)) out.push(m)
    }
    return out
  }

  async exportConversation(id: string, format: 'markdown' | 'json'): Promise<string | null> {
    const conv = await this.get(id)
    if (!conv) return null
    const content = buildExport(conv, format)
    const ext = format === 'json' ? 'json' : 'md'
    const safeTitle = conv.title.replace(/[^\w\- ]+/g, '').slice(0, 60) || 'conversation'
    const res = await dialog.showSaveDialog({
      title: 'Export conversation',
      defaultPath: join(app.getPath('documents'), `${safeTitle}.${ext}`),
      filters: [{ name: format === 'json' ? 'JSON' : 'Markdown', extensions: [ext] }]
    })
    if (res.canceled || !res.filePath) return null
    await writeFile(res.filePath, content, 'utf8')
    return res.filePath
  }

  /** Import JSON conversations from an Ofradr-style history folder (read-only). */
  async importFrom(folder: string): Promise<{ imported: number; skipped: number }> {
    await this.ensureLoaded()
    let imported = 0
    let skipped = 0
    let files: string[] = []
    try {
      files = await readdir(folder, { recursive: true })
    } catch {
      return { imported: 0, skipped: 0 }
    }
    for (const f of files) {
      if (!f.toLowerCase().endsWith('.json')) continue
      try {
        const raw = JSON.parse(await readFile(join(folder, f), 'utf8')) as unknown
        const conv = normalizeImported(raw)
        if (!conv) {
          skipped++
          continue
        }
        await this.saveConversation(conv)
        this.upsertMeta(conv)
        imported++
      } catch {
        skipped++
      }
    }
    await this.saveIndex()
    return { imported, skipped }
  }

  private upsertMeta(conv: Conversation): void {
    const meta = toMeta(conv)
    this.index.conversations = this.index.conversations.filter((c) => c.id !== conv.id)
    this.index.conversations.unshift(meta)
  }
}

function toMeta(conv: Conversation): ConversationMeta {
  const last = conv.messages[conv.messages.length - 1]
  return {
    id: conv.id,
    title: conv.title,
    updatedAt: conv.updatedAt,
    messageCount: conv.messages.length,
    preview: (last?.content ?? '').slice(0, 120)
  }
}


