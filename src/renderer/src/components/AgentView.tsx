import { useEffect, useRef, useState } from 'react'
import type { AgentStep, AppSettings } from '@shared/types'
import Markdown from './Markdown'

export default function AgentView({
  settings,
  notify
}: {
  settings: AppSettings
  notify: (text: string, kind?: 'info' | 'error') => void
}): React.JSX.Element {
  const [task, setTask] = useState('')
  const [steps, setSteps] = useState<AgentStep[]>([])
  const [summary, setSummary] = useState('')
  const [running, setRunning] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const offStep = window.radar.agent.onStep((step) =>
      setSteps((prev) => {
        const idx = prev.findIndex((s) => s.id === step.id)
        if (idx < 0) return [...prev, step]
        const next = [...prev]
        next[idx] = step
        return next
      })
    )
    const offDone = window.radar.agent.onDone((p) => {
      setRunning(false)
      setSummary(p.summary)
      if (p.stopped) notify('Agent task stopped.')
    })
    return () => {
      offStep()
      offDone()
    }
  }, [notify])

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
  }, [steps])

  const start = async (): Promise<void> => {
    if (!task.trim()) return
    setSteps([])
    setSummary('')
    setRunning(true)
    await window.radar.agent.start({ task: task.trim() })
  }

  const approve = (step: AgentStep, approved: boolean): void => {
    void window.radar.agent.approve({ stepId: step.id, approved })
  }

  return (
    <div className="view">
      <div className="view-head">
        <h1>Agent</h1>
        <span className="badge">workspace: {settings.agent.workspace}</span>
        <span className="grow" />
        {running ? (
          <button className="danger" onClick={() => void window.radar.agent.stop()}>
            Stop
          </button>
        ) : (
          <button className="primary" onClick={() => void start()} disabled={!task.trim()}>
            Run task
          </button>
        )}
      </div>

      <div className="row">
        <input
          className="grow"
          placeholder="Describe a task, e.g. “list the workspace and summarize README.md”"
          value={task}
          onChange={(e) => setTask(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !running) void start()
          }}
        />
      </div>

      <div className="scroll" ref={listRef}>
        <div className="col">
          {steps.length === 0 && (
            <div className="muted small">
              The agent plans the task, then runs sandboxed tools. Writes and terminal commands always wait for your
              approval; nothing can escape the workspace folder.
            </div>
          )}
          {steps.map((s) => (
            <div key={s.id} className={`step ${s.status}`}>
              <div className="idx">{s.index + 1}</div>
              <div className="grow">
                <div className="row">
                  <strong>{s.title}</strong>
                  <span className={`badge ${s.status === 'done' ? 'ok' : s.status === 'error' ? 'err' : s.status === 'awaiting_approval' ? 'warn' : ''}`}>
                    {s.status}
                  </span>
                  {s.tool && <span className="badge mono">{s.tool.name}</span>}
                  <span className="grow" />
                  {s.status === 'awaiting_approval' && (
                    <>
                      <button className="primary tiny" onClick={() => approve(s, true)}>
                        Approve
                      </button>
                      <button className="danger tiny" onClick={() => approve(s, false)}>
                        Deny
                      </button>
                    </>
                  )}
                </div>
                {s.detail && <div className="small muted">{s.detail}</div>}
                {s.tool && (
                  <pre>{s.tool.name === 'run_command' ? String(s.tool.args.command ?? '') : JSON.stringify(s.tool.args, null, 2)}</pre>
                )}
                {s.output && <pre>{s.output}</pre>}
              </div>
            </div>
          ))}
          {summary && (
            <div className="card">
              <h3>Summary</h3>
              <Markdown text={summary} />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
