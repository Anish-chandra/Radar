import { useEffect, useMemo, useState } from 'react'
import type {
  AppSettings,
  HotkeyAction,
  HotkeyMap,
  ProviderId,
  ProviderInfo,
  SecretName,
  SecretStatus,
  TelegramStatus,
  UpdateInfo
} from '@shared/types'
import { DEFAULT_INSTRUCTIONS, HOTKEY_PROFILES, INSTRUCTION_PRESETS, bindingToAccelerator, vkToString } from '@shared/defaults'
import type { HotkeyRegistrationSummary } from '@shared/api'
import type { InstructionProfile, InstructionProfileId } from '@shared/types'
import { BASE_SYSTEM_PROMPTS, MAX_INSTRUCTION_CHARS, resolveInstructions } from '@shared/instructions'

const INSTRUCTION_LABELS: Record<InstructionProfileId, string> = {
  ask: 'Ask AI',
  audio: 'Audio',
  interview: 'Interview Mode'
}

const INSTRUCTION_HINTS: Record<InstructionProfileId, string> = {
  ask: 'Applied to normal AI chat requests (response length, tone, formatting, code style).',
  audio: 'Applied to AI cleanup of audio transcripts. The source transcript is never altered.',
  interview: 'Applied to automatic interviewer-question answers and manual interview suggestions.'
}

const PROVIDER_IDS: ProviderId[] = ['openai', 'anthropic', 'gemini', 'deepseek', 'openrouter', 'ollama']

const HOTKEY_LABELS: Record<HotkeyAction, string> = {
  toggle: 'Show / hide Radar',
  inspect: 'Inspect screen',
  screenshot: 'Screenshot',
  send: 'Send',
  paste: 'Paste',
  quitDuel: 'Quit duel overlay',
  duel: 'Open duel overlay',
  duelCapture: 'Duel capture',
  recordToggle: 'Start/stop interview recording'
}

export default function SettingsView({
  settings,
  onChange,
  notify,
  version
}: {
  settings: AppSettings
  onChange: (patch: Record<string, unknown>) => Promise<AppSettings>
  notify: (text: string, kind?: 'info' | 'error') => void
  version: string
}): React.JSX.Element {
  const [providers, setProviders] = useState<ProviderInfo[]>([])
  const [secretStatus, setSecretStatus] = useState<SecretStatus[]>([])
  const [keyInputs, setKeyInputs] = useState<Record<string, string>>({})
  const [models, setModels] = useState<string[]>([])
  const [modelsFor, setModelsFor] = useState<ProviderId | null>(null)
  const [hotkeySummary, setHotkeySummary] = useState<HotkeyRegistrationSummary | null>(null)
  const [capturing, setCapturing] = useState<HotkeyAction | null>(null)
  const [telegram, setTelegram] = useState<TelegramStatus | null>(null)
  const [update, setUpdate] = useState<UpdateInfo | null>(null)
  const [checking, setChecking] = useState(false)
  const [instrMode, setInstrMode] = useState<InstructionProfileId>('ask')
  const [instrDrafts, setInstrDrafts] = useState<Record<InstructionProfileId, InstructionProfile>>(
    settings.instructions
  )
  const [instrDirty, setInstrDirty] = useState<Partial<Record<InstructionProfileId, boolean>>>({})
  const [instrSavedAt, setInstrSavedAt] = useState<Partial<Record<InstructionProfileId, number>>>({})

  const draft = instrDrafts[instrMode]
  const setDraft = (patch: Partial<InstructionProfile>): void => {
    setInstrDrafts((prev) => ({ ...prev, [instrMode]: { ...prev[instrMode], ...patch } }))
    setInstrDirty((prev) => ({ ...prev, [instrMode]: true }))
  }
  const saveProfile = async (): Promise<void> => {
    await onChange({ instructions: { ...settings.instructions, [instrMode]: instrDrafts[instrMode] } })
    setInstrDirty((prev) => ({ ...prev, [instrMode]: false }))
    setInstrSavedAt((prev) => ({ ...prev, [instrMode]: Date.now() }))
    notify(`${INSTRUCTION_LABELS[instrMode]} instructions saved.`)
  }
  const resetProfile = async (): Promise<void> => {
    const def = DEFAULT_INSTRUCTIONS[instrMode]
    setInstrDrafts((prev) => ({ ...prev, [instrMode]: { ...def } }))
    await onChange({ instructions: { ...settings.instructions, [instrMode]: { ...def } } })
    setInstrDirty((prev) => ({ ...prev, [instrMode]: false }))
    setInstrSavedAt((prev) => ({ ...prev, [instrMode]: Date.now() }))
    notify(`${INSTRUCTION_LABELS[instrMode]} instructions reset.`)
  }
  const instrPreview = resolveInstructions({
    mode: instrMode,
    baseSystem: BASE_SYSTEM_PROMPTS[instrMode],
    instructions: instrDrafts
  })

  const refreshSecrets = async (): Promise<void> => {
    setSecretStatus(await window.radar.secrets.status())
  }

  const refreshTelegram = async (): Promise<void> => {
    setTelegram(await window.radar.telegram.status())
  }

  useEffect(() => {
    void window.radar.providers.list().then(setProviders)
    void refreshSecrets()
    void refreshTelegram()
  }, [])

  const hasKey = (p: SecretName): boolean => secretStatus.some((s) => s.provider === p && s.hasKey)

  useEffect(() => {
    if (!capturing) return
    const handler = (e: KeyboardEvent): void => {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') {
        setCapturing(null)
        return
      }
      const vk = e.keyCode
      if (!vk) return
      const next: HotkeyMap = {
        ...settings.hotkeys,
        [capturing]: { vk, ctrl: e.ctrlKey, alt: e.altKey, shift: e.shiftKey }
      }
      setCapturing(null)
      void window.radar.hotkeys
        .set(next)
        .then((summary) => setHotkeySummary(summary))
        .then(() => onChange({ hotkeys: next, hotkeyProfile: 'custom' }))
        .catch((err) => notify(String(err), 'error'))
    }
    window.addEventListener('keydown', handler, true)
    return () => window.removeEventListener('keydown', handler, true)
  }, [capturing, settings.hotkeys, onChange, notify])

  const activeProvider = settings.activeProvider
  const activeModel = settings.models[activeProvider] ?? ''

  const providerCards = useMemo(
    () =>
      PROVIDER_IDS.map((id) => {
        const info = providers.find((p) => p.id === id)
        return { id, info }
      }),
    [providers]
  )

  const saveKey = async (p: SecretName): Promise<void> => {
    const value = keyInputs[p]?.trim()
    if (!value) return
    await window.radar.secrets.set(p, value)
    setKeyInputs((prev) => ({ ...prev, [p]: '' }))
    await refreshSecrets()
    await refreshTelegram()
    notify(`Saved key for ${p}.`)
  }

  const clearKey = async (p: SecretName): Promise<void> => {
    await window.radar.secrets.clear(p)
    await refreshSecrets()
    await refreshTelegram()
    notify(`Cleared key for ${p}.`)
  }

  const loadModels = async (provider: ProviderId): Promise<void> => {
    const res = await window.radar.providers.models(provider)
    setModels(res.models)
    setModelsFor(provider)
    if (res.error) notify(res.error, 'error')
  }

  return (
    <div className="view">
      <div className="view-head">
        <h1>Settings</h1>
        <span className="badge">v{version}</span>
        <span className="grow" />
        <button
          className="danger"
          onClick={async () => {
            await window.radar.settings.reset()
            const next = await window.radar.settings.get()
            await onChange(next as unknown as Record<string, unknown>)
            notify('Settings reset to defaults.')
          }}
        >
          Reset all settings
        </button>
      </div>
      <div className="scroll">
        <div className="col">
          {/* Providers */}
          <div className="card">
            <h3>Providers & API keys (BYOK)</h3>
            <div className="small muted">
              Keys are encrypted with the OS keyring (Electron safeStorage) and only ever sent to the provider you
              choose. Ollama needs no key.
            </div>
            <div className="cards" style={{ marginTop: 10 }}>
              {providerCards.map(({ id, info }) => (
                <div key={id} className="card">
                  <h3>
                    {info?.name ?? id} {hasKey(id) ? <span className="badge ok">key saved</span> : null}
                  </h3>
                  {id !== 'ollama' ? (
                    <>
                      <div className="row">
                        <input
                          type="password"
                          className="grow"
                          placeholder="API key"
                          value={keyInputs[id] ?? ''}
                          onChange={(e) => setKeyInputs((prev) => ({ ...prev, [id]: e.target.value }))}
                        />
                        <button className="tiny primary" onClick={() => void saveKey(id)}>
                          Save
                        </button>
                        <button className="tiny" onClick={() => void clearKey(id)}>
                          Clear
                        </button>
                      </div>
                      <div className="row" style={{ marginTop: 6 }}>
                        <button
                          className="tiny"
                          onClick={async () => {
                            const res = await window.radar.providers.test(id)
                            notify(res.detail, res.ok ? 'info' : 'error')
                          }}
                        >
                          Test connection
                        </button>
                        <button className="tiny" onClick={() => void loadModels(id)}>
                          Load models
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="small muted">Local runtime, free offline inference. No key required.</div>
                  )}
                </div>
              ))}
            </div>
            <label>Ollama base URL</label>
            <input
              value={settings.ollamaBaseUrl}
              onChange={(e) => void onChange({ ollamaBaseUrl: e.target.value })}
            />
          </div>

          {/* Active model */}
          <div className="card">
            <h3>Active provider & model</h3>
            <div className="row">
              <select
                value={activeProvider}
                onChange={(e) => void onChange({ activeProvider: e.target.value as ProviderId })}
              >
                {PROVIDER_IDS.map((p) => (
                  <option key={p} value={p}>
                    {providers.find((x) => x.id === p)?.name ?? p}
                  </option>
                ))}
              </select>
              <input
                className="grow"
                placeholder="Model name"
                value={activeModel}
                onChange={(e) => void onChange({ models: { ...settings.models, [activeProvider]: e.target.value } })}
              />
              <button className="tiny" onClick={() => void loadModels(activeProvider)}>
                Load
              </button>
            </div>
            {modelsFor === activeProvider && models.length > 0 && (
              <div className="row" style={{ marginTop: 8 }}>
                <span className="small muted">Available:</span>
                {models.slice(0, 20).map((m) => (
                  <button
                    key={m}
                    className="tiny"
                    onClick={() => void onChange({ models: { ...settings.models, [activeProvider]: m } })}
                  >
                    {m}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Hotkeys */}
          <div className="card">
            <h3>Hotkeys</h3>
            <div className="row">
              {(['classic', 'modern', 'universal'] as const).map((p) => (
                <button
                  key={p}
                  className={settings.hotkeyProfile === p ? 'primary' : ''}
                  onClick={async () => {
                    const summary = await window.radar.hotkeys.applyProfile(p)
                    setHotkeySummary(summary)
                    await onChange({ hotkeyProfile: p, hotkeys: { ...HOTKEY_PROFILES[p] } })
                  }}
                >
                  {p}
                </button>
              ))}
              <span className="badge">{settings.hotkeyProfile}</span>
            </div>
            <table className="grid" style={{ marginTop: 10 }}>
              <tbody>
                {(Object.keys(HOTKEY_LABELS) as HotkeyAction[]).map((action) => {
                  const b = settings.hotkeys[action]
                  return (
                    <tr key={action}>
                      <td>{HOTKEY_LABELS[action]}</td>
                      <td>
                        <span className="kbd">{b && b.vk ? bindingToAccelerator(b) : 'unset'}</span>
                      </td>
                      <td>
                        <button className="tiny" onClick={() => setCapturing(action)}>
                          {capturing === action ? 'Press keys…' : 'Set'}
                        </button>
                      </td>
                      <td>
                        <button
                          className="tiny"
                          disabled={!b || b.vk === 0}
                          onClick={async () => {
                            const next: HotkeyMap = { ...settings.hotkeys, [action]: { ...b, vk: 0 } }
                            const summary = await window.radar.hotkeys.set(next)
                            setHotkeySummary(summary)
                            await onChange({ hotkeys: next, hotkeyProfile: 'custom' })
                          }}
                        >
                          Disable
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {hotkeySummary && hotkeySummary.failed.length > 0 && (
              <div className="small" style={{ color: 'var(--warn)' }}>
                Could not register: {hotkeySummary.failed.map((f) => `${f.action} (${f.accelerator})`).join(', ')}
              </div>
            )}
            {hotkeySummary && hotkeySummary.conflicts.length > 0 && (
              <div className="small" style={{ color: 'var(--danger)' }}>
                Conflicts: {hotkeySummary.conflicts.join('; ')}
              </div>
            )}
            {capturing && <div className="small muted">Press the new key combination, or Esc to cancel.</div>}
          </div>

          {/* Appearance */}
          <div className="card">
            <h3>Appearance</h3>
            <div className="row">
              <label>Theme</label>
              <select value={settings.theme} onChange={(e) => void onChange({ theme: e.target.value })}>
                <option value="dark">Dark</option>
                <option value="light">Light</option>
                <option value="system">System</option>
              </select>
              <label>Overlay opacity</label>
              <input
                type="range"
                min={0.5}
                max={1}
                step={0.05}
                value={settings.opacity}
                onChange={(e) => void onChange({ opacity: Number(e.target.value) })}
              />
              <span className="badge">{Math.round(settings.opacity * 100)}%</span>
              <label>Chat font</label>
              <input
                type="number"
                min={11}
                max={22}
                value={settings.chatFontSize}
                onChange={(e) => void onChange({ chatFontSize: Number(e.target.value) })}
                style={{ width: 80 }}
              />
            </div>
          </div>

          {/* Storage */}
          <div className="card">
            <h3>Storage</h3>
            <label>Chat history folder</label>
            <div className="row">
              <input className="grow" value={settings.historyRoot} readOnly />
              <button
                className="tiny"
                onClick={async () => {
                  const folder = await window.radar.app.pickFolder(settings.historyRoot)
                  if (folder) await onChange({ historyRoot: folder })
                }}
              >
                Change…
              </button>
            </div>
            <label>Agent workspace</label>
            <div className="row">
              <input className="grow" value={settings.agent.workspace} readOnly />
              <button
                className="tiny"
                onClick={async () => {
                  const folder = await window.radar.app.pickFolder(settings.agent.workspace)
                  if (folder) await onChange({ agent: { ...settings.agent, workspace: folder } })
                }}
              >
                Change…
              </button>
            </div>
            <label className="row" style={{ marginTop: 8 }}>
              <input
                type="checkbox"
                checked={settings.agent.autoApproveReads}
                onChange={(e) => void onChange({ agent: { ...settings.agent, autoApproveReads: e.target.checked } })}
                style={{ width: 'auto' }}
              />
              <span>Auto-approve read-only agent tools</span>
            </label>
          </div>

          {/* Interview */}
          <div className="card">
            <h3>Interview</h3>
            <div className="row">
              <label>Engine</label>
              <select
                value={settings.interview.engine}
                onChange={(e) =>
                  void onChange({ interview: { ...settings.interview, engine: e.target.value } })
                }
              >
                <option value="moonshine">Moonshine (local)</option>
                <option value="webspeech">Web Speech</option>
                <option value="manual">Manual transcript</option>
              </select>
              <label>Python</label>
              <input
                value={settings.interview.pythonCommand}
                onChange={(e) =>
                  void onChange({ interview: { ...settings.interview, pythonCommand: e.target.value } })
                }
                style={{ width: 120 }}
              />
              <label>Model arch</label>
              <select
                value={settings.interview.modelArch}
                onChange={(e) =>
                  void onChange({ interview: { ...settings.interview, modelArch: e.target.value } })
                }
              >
                {['tiny', 'base', 'tiny-streaming', 'base-streaming', 'small-streaming', 'medium-streaming'].map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
            <label>Moonshine model folder</label>
            <div className="row">
              <input className="grow" value={settings.interview.modelPath} readOnly placeholder="Not set" />
              <button
                className="tiny"
                onClick={async () => {
                  const folder = await window.radar.app.pickFolder(settings.interview.modelPath || undefined)
                  if (folder) await onChange({ interview: { ...settings.interview, modelPath: folder } })
                }}
              >
                Choose…
              </button>
            </div>
            <label className="row" style={{ marginTop: 8 }}>
              <input
                type="checkbox"
                checked={settings.interview.autoDownload}
                onChange={(e) =>
                  void onChange({ interview: { ...settings.interview, autoDownload: e.target.checked } })
                }
                style={{ width: 'auto' }}
              />
              <span>Allow model auto-download (runs pip only when you start the bridge)</span>
            </label>
          </div>

          {/* Transcription providers for Interview Audio */}
          <div className="card">
            <h3>Transcription providers (Interview Audio)</h3>
            <div className="small muted">
              Whisper-compatible endpoints. Keys are encrypted with the OS keyring and only sent to the provider you
              choose.
            </div>
            <div className="row" style={{ marginTop: 8 }}>
              <span className={`badge ${hasKey('groq') ? 'ok' : ''}`}>
                Groq {hasKey('groq') ? 'key saved' : 'no key'}
              </span>
              <input
                type="password"
                className="grow"
                placeholder="Groq API key"
                value={keyInputs.groq ?? ''}
                onChange={(e) => setKeyInputs((prev) => ({ ...prev, groq: e.target.value }))}
              />
              <button className="tiny primary" onClick={() => void saveKey('groq')}>
                Save
              </button>
              <button className="tiny" onClick={() => void clearKey('groq')}>
                Clear
              </button>
            </div>
            <div className="small muted">OpenAI Whisper reuses the OpenAI key saved above.</div>
            <div className="row" style={{ marginTop: 8 }}>
              <label>Provider</label>
              <select
                value={settings.interview.transcriptionProvider}
                onChange={(e) =>
                  void onChange({
                    interview: { ...settings.interview, transcriptionProvider: e.target.value }
                  })
                }
              >
                <option value="groq">Groq Whisper</option>
                <option value="openai">OpenAI Whisper</option>
              </select>
              <label>Groq model</label>
              <input
                value={settings.interview.modelGroq}
                onChange={(e) =>
                  void onChange({ interview: { ...settings.interview, modelGroq: e.target.value } })
                }
                style={{ width: 170 }}
              />
              <label>OpenAI model</label>
              <input
                value={settings.interview.modelOpenAI}
                onChange={(e) =>
                  void onChange({ interview: { ...settings.interview, modelOpenAI: e.target.value } })
                }
                style={{ width: 130 }}
              />
            </div>
            <label className="row" style={{ marginTop: 8 }}>
              <input
                type="checkbox"
                checked={settings.interview.allowFallback}
                onChange={(e) =>
                  void onChange({ interview: { ...settings.interview, allowFallback: e.target.checked } })
                }
                style={{ width: 'auto' }}
              />
              <span>Allow fallback to the other configured provider (your audio would be sent there)</span>
            </label>
          </div>

          {/* AI Instructions */}
          <div className="card">
            <h3>AI Instructions</h3>
            <div className="small muted">
              Per-mode custom instructions. Each profile applies only to its own request type - after Radar's base
              prompt and provider requirements, and before the safety guard. Instructions can never override
              application safety rules.
            </div>
            <div className="segmented" style={{ marginTop: 10 }}>
              {(['ask', 'audio', 'interview'] as const).map((m) => (
                <button key={m} className={instrMode === m ? 'active' : ''} onClick={() => setInstrMode(m)}>
                  {INSTRUCTION_LABELS[m]}
                </button>
              ))}
            </div>
            <div className="small muted" style={{ marginTop: 8 }}>
              {INSTRUCTION_HINTS[instrMode]}
            </div>
            <label className="row" style={{ marginTop: 10 }}>
              <input
                type="checkbox"
                checked={draft.enabled}
                onChange={(e) => setDraft({ enabled: e.target.checked })}
                style={{ width: 'auto' }}
              />
              <span>Enable {INSTRUCTION_LABELS[instrMode]} instructions</span>
              <span className={`badge ${draft.enabled ? 'ok' : ''}`}>{draft.enabled ? 'enabled' : 'disabled'}</span>
            </label>
            <div className="row" style={{ marginTop: 8 }}>
              <label>Preset</label>
              <select
                value={draft.presetId}
                onChange={(e) => {
                  const preset = INSTRUCTION_PRESETS[instrMode].find((p) => p.id === e.target.value)
                  if (preset) setDraft({ presetId: preset.id, text: preset.text })
                }}
              >
                {INSTRUCTION_PRESETS[instrMode].map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
                <option value="custom">Custom</option>
              </select>
              <span className="grow" />
              <span className="badge">
                {draft.text.length} / {MAX_INSTRUCTION_CHARS}
              </span>
            </div>
            <textarea
              style={{ marginTop: 8, minHeight: 120 }}
              maxLength={MAX_INSTRUCTION_CHARS}
              value={draft.text}
              onChange={(e) => setDraft({ text: e.target.value, presetId: 'custom' })}
              placeholder="e.g. Keep answers short, always show a TypeScript example, and end with one follow-up question."
            />
            <div className="row" style={{ marginTop: 8 }}>
              <button className="primary" onClick={() => void saveProfile()}>
                Save
              </button>
              <button onClick={() => void resetProfile()}>Reset to default</button>
              <span className="small muted">
                {instrDirty[instrMode]
                  ? 'Unsaved changes'
                  : instrSavedAt[instrMode]
                    ? `Saved ${new Date(instrSavedAt[instrMode]!).toLocaleTimeString()}`
                    : 'Saved'}
              </span>
            </div>
            <details style={{ marginTop: 10 }}>
              <summary className="small muted" style={{ cursor: 'pointer' }}>
                Preview: how this affects AI behavior
              </summary>
              <div className="small muted" style={{ marginTop: 6 }}>
                {instrPreview.appliedProfile
                  ? `The ${INSTRUCTION_LABELS[instrMode]} profile is appended to the system prompt of ${instrMode} requests.`
                  : 'No custom instructions will be applied (profile disabled or empty).'}
              </div>
              <pre className="instruction-preview">{instrPreview.system.slice(0, 1400)}</pre>
            </details>
          </div>

          {/* Browser */}
          <div className="card">
            <h3>Browser</h3>
            <label>Home URL</label>
            <input
              value={settings.browser.homeUrl}
              onChange={(e) => void onChange({ browser: { ...settings.browser, homeUrl: e.target.value } })}
            />
            <label className="row" style={{ marginTop: 8 }}>
              <input
                type="checkbox"
                checked={settings.browser.proxyEnabled}
                onChange={(e) =>
                  void onChange({ browser: { ...settings.browser, proxyEnabled: e.target.checked } })
                }
                style={{ width: 'auto' }}
              />
              <span>Use proxy for the embedded browser only</span>
            </label>
            <div className="row">
              <input
                className="grow"
                placeholder="http://127.0.0.1:8080 or socks5://…"
                value={settings.browser.proxyServer}
                onChange={(e) => void onChange({ browser: { ...settings.browser, proxyServer: e.target.value } })}
              />
              <input
                placeholder="Bypass rules"
                value={settings.browser.proxyBypass}
                onChange={(e) => void onChange({ browser: { ...settings.browser, proxyBypass: e.target.value } })}
              />
            </div>
          </div>

          {/* Telegram */}
          <div className="card">
            <h3>Telegram remote (optional)</h3>
            <div className="small muted">
              Disabled by default. Use your own bot token; no credentials are bundled. Only the allowlisted chat ID can
              control Radar.
            </div>
            <label className="row" style={{ marginTop: 8 }}>
              <input
                type="checkbox"
                checked={settings.telegram.enabled}
                onChange={(e) => void onChange({ telegram: { ...settings.telegram, enabled: e.target.checked } })}
                style={{ width: 'auto' }}
              />
              <span>Enable Telegram remote</span>
            </label>
            <div className="row" style={{ marginTop: 8 }}>
              <input
                className="grow"
                placeholder="Allowed chat ID"
                value={settings.telegram.chatId}
                onChange={(e) => void onChange({ telegram: { ...settings.telegram, chatId: e.target.value } })}
              />
              <input
                type="password"
                className="grow"
                placeholder="Bot token"
                value={keyInputs.telegram ?? ''}
                onChange={(e) => setKeyInputs((prev) => ({ ...prev, telegram: e.target.value }))}
              />
              <button className="tiny primary" onClick={() => void saveKey('telegram')}>
                Save
              </button>
              <button className="tiny" onClick={() => void clearKey('telegram')}>
                Clear
              </button>
            </div>
            <div className="row" style={{ marginTop: 8 }}>
              <button
                className="tiny"
                onClick={async () => {
                  const s = await window.radar.telegram.start()
                  setTelegram(s)
                  notify(s.running ? 'Telegram remote started.' : s.error ?? 'Telegram did not start', s.running ? 'info' : 'error')
                }}
              >
                Start
              </button>
              <button
                className="tiny"
                onClick={async () => {
                  setTelegram(await window.radar.telegram.stop())
                  notify('Telegram remote stopped.')
                }}
              >
                Stop
              </button>
              <span className={`badge ${telegram?.running ? 'ok' : ''}`}>
                {telegram?.running ? 'running' : 'stopped'}
              </span>
              <span className="badge">{hasKey('telegram') ? 'token saved' : 'no token'}</span>
            </div>
          </div>

          {/* Updates */}
          <div className="card">
            <h3>Updates</h3>
            <div className="small muted">
              Checks only against your own GitHub releases. It never contacts the vendor update endpoint and never runs
              an auto-updater.
            </div>
            <div className="row" style={{ marginTop: 8 }}>
              <input
                className="grow"
                placeholder="owner/repo"
                value={settings.updatesRepo}
                onChange={(e) => void onChange({ updatesRepo: e.target.value })}
              />
              <button
                className="tiny primary"
                disabled={checking}
                onClick={async () => {
                  setChecking(true)
                  try {
                    setUpdate(await window.radar.updates.check())
                  } finally {
                    setChecking(false)
                  }
                }}
              >
                {checking ? 'Checking…' : 'Check for updates'}
              </button>
            </div>
            {update && (
              <div className="small" style={{ marginTop: 8 }}>
                Current v{update.currentVersion}
                {update.latestVersion ? ` · latest ${update.latestVersion}` : ''}
                {update.available ? ' · update available' : ''}
                {update.error ? ` · ${update.error}` : ''}
                {update.url && (
                  <>
                    {' '}
                    <button className="tiny" onClick={() => void window.radar.app.openExternal(update.url!)}>
                      Open release
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Usage alerts */}
          <div className="card">
            <h3>Usage soft alerts</h3>
            <div className="small muted">Non-blocking reminders only. Nothing is ever locked.</div>
            <label className="row" style={{ marginTop: 8 }}>
              <input
                type="checkbox"
                checked={settings.usageAlerts.enabled}
                onChange={(e) =>
                  void onChange({ usageAlerts: { ...settings.usageAlerts, enabled: e.target.checked } })
                }
                style={{ width: 'auto' }}
              />
              <span>Enable soft alerts</span>
            </label>
            <div className="row">
              <label>Messages</label>
              <input
                type="number"
                value={settings.usageAlerts.messages}
                onChange={(e) =>
                  void onChange({ usageAlerts: { ...settings.usageAlerts, messages: Number(e.target.value) } })
                }
                style={{ width: 100 }}
              />
              <label>Tokens</label>
              <input
                type="number"
                value={settings.usageAlerts.tokens}
                onChange={(e) =>
                  void onChange({ usageAlerts: { ...settings.usageAlerts, tokens: Number(e.target.value) } })
                }
                style={{ width: 120 }}
              />
              <label>Minutes</label>
              <input
                type="number"
                value={settings.usageAlerts.minutes}
                onChange={(e) =>
                  void onChange({ usageAlerts: { ...settings.usageAlerts, minutes: Number(e.target.value) } })
                }
                style={{ width: 100 }}
              />
            </div>
          </div>

          <div className="card small muted">
            Hotkey reference: {(['toggle', 'inspect', 'screenshot'] as HotkeyAction[])
              .map((a) => `${HOTKEY_LABELS[a]} = ${settings.hotkeys[a].vk ? vkToString(settings.hotkeys[a].vk) : 'unset'}`)
              .join(' · ')}
          </div>
        </div>
      </div>
    </div>
  )
}
