import { useEffect, useState } from 'react'
import type { AppSettings, UsageSnapshot } from '@shared/types'
import { formatTokens } from '@shared/tokens'

function hms(ms: number): string {
  const total = Math.floor(ms / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':')
}

export default function UsageView({
  usage,
  onRefresh,
  settings,
  onChange
}: {
  usage: UsageSnapshot | null
  onRefresh: () => void
  settings: AppSettings
  onChange: (patch: Record<string, unknown>) => Promise<AppSettings>
}): React.JSX.Element {
  const [, tick] = useState(0)

  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    onRefresh()
    // refresh once when opening the view
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const elapsed = usage ? Date.now() - usage.sessionStartedAt : 0
  const totalTokens = usage ? usage.inputTokens + usage.outputTokens : 0

  return (
    <div className="view">
      <div className="view-head">
        <h1>Usage</h1>
        <span className="badge ok">all features unlocked</span>
        <span className="grow" />
        <button onClick={onRefresh}>Refresh</button>
        <button
          onClick={async () => {
            await window.radar.usage.reset()
            onRefresh()
          }}
        >
          Reset session
        </button>
      </div>

      <div className="cards">
        <div className="card">
          <h3>Session timer</h3>
          <div className="mono" style={{ fontSize: 26 }}>
            {hms(elapsed)}
          </div>
          <div className="small muted">No cutoff - this is informational only.</div>
        </div>
        <div className="card">
          <h3>Messages</h3>
          <div style={{ fontSize: 26 }}>{usage?.messages ?? 0}</div>
          <div className="small muted">{usage?.requests ?? 0} requests</div>
        </div>
        <div className="card">
          <h3>Estimated tokens</h3>
          <div style={{ fontSize: 26 }}>{formatTokens(totalTokens)}</div>
          <div className="small muted">
            in {formatTokens(usage?.inputTokens ?? 0)} · out {formatTokens(usage?.outputTokens ?? 0)}
          </div>
        </div>
        <div className="card">
          <h3>Soft alerts</h3>
          <div className="small muted">
            {settings.usageAlerts.enabled
              ? `${settings.usageAlerts.messages} msgs · ${settings.usageAlerts.tokens} tokens · ${settings.usageAlerts.minutes} min`
              : 'Disabled'}
          </div>
          <button
            className="tiny"
            style={{ marginTop: 8 }}
            onClick={() =>
              void onChange({ usageAlerts: { ...settings.usageAlerts, enabled: !settings.usageAlerts.enabled } })
            }
          >
            {settings.usageAlerts.enabled ? 'Disable' : 'Enable'}
          </button>
        </div>
      </div>

      {usage && usage.alerts.length > 0 && (
        <div className="card" style={{ borderColor: 'var(--warn)' }}>
          <div className="row">
            <h3 className="grow" style={{ margin: 0 }}>
              Alerts
            </h3>
            <button
              className="tiny"
              onClick={async () => {
                await window.radar.usage.dismiss()
                onRefresh()
              }}
            >
              Dismiss
            </button>
          </div>
          {usage.alerts.map((a) => (
            <div key={a} className="small">
              ⚠ {a}
            </div>
          ))}
        </div>
      )}

      <div className="card">
        <h3>Per provider</h3>
        <table className="grid">
          <thead>
            <tr>
              <th>Provider</th>
              <th>Messages</th>
              <th>Input</th>
              <th>Output</th>
            </tr>
          </thead>
          <tbody>
            {usage && Object.entries(usage.byProvider).length > 0 ? (
              Object.entries(usage.byProvider).map(([p, v]) => (
                <tr key={p}>
                  <td>{p}</td>
                  <td>{v.messages}</td>
                  <td>{formatTokens(v.inputTokens)}</td>
                  <td>{formatTokens(v.outputTokens)}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={4} className="muted">
                  No requests yet this session.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <div className="small muted" style={{ marginTop: 8 }}>
          Token counts are estimates (chars/4) unless the provider reports exact usage. Everything stays local.
        </div>
      </div>
    </div>
  )
}
