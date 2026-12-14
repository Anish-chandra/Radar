import { app } from 'electron'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { AppSettings } from '@shared/types'
import { DEFAULT_INSTRUCTIONS, HOTKEY_PROFILES } from '@shared/defaults'
import { mergeSettings } from '@shared/merge'

export function defaultSettings(): AppSettings {
  const docs = app.getPath('documents')
  return {
    version: 1,
    activeProvider: 'ollama',
    models: {},
    ollamaBaseUrl: 'http://localhost:11434',
    theme: 'dark',
    opacity: 1,
    chatFontSize: 14,
    hotkeyProfile: 'classic',
    hotkeys: { ...HOTKEY_PROFILES.classic },
    historyRoot: join(docs, 'Radar-chat-history'),
    interview: {
      engine: 'moonshine',
      modelPath: '',
      modelArch: 'base',
      autoDownload: false,
      autoSuggest: true,
      pythonCommand: 'python',
      transcriptionProvider: 'groq',
      modelGroq: 'whisper-large-v3-turbo',
      modelOpenAI: 'whisper-1',
      allowFallback: false,
      autoAnswers: true,
      silenceThreshold: 1.8,
      language: 'en-US',
      profileContext: '',
      dualSource: true
    },
    browser: {
      proxyEnabled: false,
      proxyServer: '',
      proxyBypass: '',
      homeUrl: 'https://duckduckgo.com'
    },
    telegram: { enabled: false, chatId: '' },
    usageAlerts: { enabled: false, messages: 100, tokens: 50000, minutes: 60 },
    updatesRepo: '',
    checkUpdatesOnStart: false,
    agent: { workspace: join(app.getPath('home'), 'RadarWorkspace'), autoApproveReads: true },
    instructions: structuredClone(DEFAULT_INSTRUCTIONS)
  }
}

export class SettingsStore {
  private file: string
  private settings: AppSettings

  constructor() {
    this.file = join(app.getPath('userData'), 'settings.json')
    this.settings = defaultSettings()
  }

  async load(): Promise<AppSettings> {
    try {
      const raw = await readFile(this.file, 'utf8')
      this.settings = mergeSettings(defaultSettings(), JSON.parse(raw))
    } catch {
      this.settings = defaultSettings()
    }
    return this.settings
  }

  get(): AppSettings {
    return this.settings
  }

  async update(patch: unknown): Promise<AppSettings> {
    this.settings = mergeSettings(this.settings, patch)
    await this.save()
    return this.settings
  }

  async reset(): Promise<AppSettings> {
    this.settings = defaultSettings()
    await this.save()
    return this.settings
  }

  private async save(): Promise<void> {
    await mkdir(dirname(this.file), { recursive: true })
    const tmp = `${this.file}.tmp`
    await writeFile(tmp, JSON.stringify(this.settings, null, 2), 'utf8')
    await rename(tmp, this.file)
  }
}
