import { useCallback, useEffect, useState } from 'react'
import type { ConversationMeta } from '@shared/types'

export default function HistoryView({
  onOpen,
  notify
}: {
  onOpen: (id: string) => void
  notify: (text: string, kind?: 'info' | 'error') => void
}): React.JSX.Element {
  const [items, setItems] = useState<ConversationMeta[]>([])
  const [query, setQuery] = useState('')
  const [renaming, setRenaming] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')

  const refresh = useCallback(async (q?: string) => {
    setItems(await window.radar.history.list(q))
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    const t = setTimeout(() => void refresh(query || undefined), 250)
    return () => clearTimeout(t)
  }, [query, refresh])

  const doRename = async (id: string): Promise<void> => {
    await window.radar.history.rename(id, renameValue)
    setRenaming(null)
    await refresh(query || undefined)
  }

  const doExport = async (id: string, format: 'markdown' | 'json'): Promise<void> => {
    const path = await window.radar.history.export(id, format)
    if (path) notify(`Exported to ${path}`)
  }

  const doImport = async (): Promise<void> => {
    const folder = await window.radar.app.pickFolder()
    if (!folder) return
    const res = await window.radar.history.import(folder)
    notify(`Imported ${res.imported} conversation(s), skipped ${res.skipped}.`)
    await refresh()
  }

  return (
    <div className="view">
      <div className="view-head">
        <h1>Chat History</h1>
        <span className="badge">{items.length}</span>
        <span className="grow" />
        <button onClick={() => void doImport()}>Import folder…</button>
      </div>
      <div className="row">
        <input
          className="grow"
          placeholder="Search titles and messages…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className="scroll">
        <div className="col">
          {items.length === 0 && <div className="muted small">No conversations yet.</div>}
          {items.map((c) => (
            <div key={c.id} className="list-item">
              <div className="grow" style={{ minWidth: 0 }}>
                {renaming === c.id ? (
                  <div className="row">
                    <input
                      autoFocus
                      value={renameValue}
                      onChange={(e) => setRenameValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void doRename(c.id)
                        if (e.key === 'Escape') setRenaming(null)
                      }}
                    />
                    <button className="tiny primary" onClick={() => void doRename(c.id)}>
                      Save
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="title" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {c.title}
                    </div>
                    <div className="sub">
                      {new Date(c.updatedAt).toLocaleString()} · {c.messageCount} messages · {c.preview}
                    </div>
                  </>
                )}
              </div>
              <button className="tiny" onClick={() => onOpen(c.id)}>
                Open
              </button>
              <button
                className="tiny"
                onClick={() => {
                  setRenaming(c.id)
                  setRenameValue(c.title)
                }}
              >
                Rename
              </button>
              <button className="tiny" onClick={() => void doExport(c.id, 'markdown')}>
                MD
              </button>
              <button className="tiny" onClick={() => void doExport(c.id, 'json')}>
                JSON
              </button>
              <button
                className="tiny danger"
                onClick={async () => {
                  await window.radar.history.delete(c.id)
                  await refresh()
                }}
              >
                Delete
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
