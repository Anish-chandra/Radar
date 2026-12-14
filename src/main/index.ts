import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { isAbsolute, join } from 'node:path'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { IPC } from '@shared/ipc'
import { PROVIDERS, HOTKEY_PROFILES } from '@shared/defaults'
import type {
  AgentApprovalRequest,
  AgentStartRequest,
  AppSettings,
  BrowserAutomationRequest,
  BrowserSettings,
  ChatMessage,
  ChatRequest,
  HotkeyMap,
  HotkeyProfileName,
  ProviderId,
  SecretName,
  UtteranceRequest
} from '@shared/types'
import { SettingsStore } from './settings-store'
import { SecretStore } from './secrets'
import { HistoryStore } from './history-store'
import { UsageTracker } from './usage-tracker'
import { AiService } from './ai-service'
import { BrowserService } from './browser-service'
import { InterviewService } from './interview-service'
import { AgentService } from './agent-service'
import { DualService, type OverlayEvent } from './dual-service'
import { HotkeyManager } from './hotkeys'
import { TelegramService } from './telegram-service'
import { checkForUpdates } from './updater'
import { serializeError } from './errors'
import { loadHotkeyFile, saveHotkeyFile } from './hotkey-file'
import { sanitizeInstructions } from '@shared/instructions'

let mainWindow: BrowserWindow | null = null

const settingsStore = new SettingsStore()
const secretStore = new SecretStore()
const usage = new UsageTracker()
let historyStore: HistoryStore
let ai: AiService
let browserService: BrowserService
let interviewService: InterviewService
let agentService: AgentService
let dualService: DualService
const hotkeys = new HotkeyManager()
let telegramService: TelegramService

function send(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload)
}

function createWindow(): void {
  const iconPath = app.isPackaged
    ? join(process.resourcesPath, 'icon.png')
    : join(__dirname, '../../build/icon.png')
  app.setAppUserModelId('com.radar.desktop')
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 720,
    minHeight: 480,
    show: false,
    title: 'Radar',
    icon: existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: '#0f1216',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  mainWindow.on('ready-to-show', () => mainWindow?.show())
  if (process.env['RADAR_DEBUG']) {
    mainWindow.on('close', () => {
      console.error(`MAIN WINDOW CLOSE REQUESTED\n${new Error('close').stack ?? ''}`)
    })
  }
  mainWindow.on('closed', () => {
    mainWindow = null
  })
  if (process.env['RADAR_DEBUG']) {
    const wc = mainWindow.webContents as unknown as {
      on(ev: string, cb: (...args: unknown[]) => void): void
    }
    wc.on('console-message', (...args) => {
      // Electron versions differ: the details may be the first or second arg.
      const detail = args.find(
        (a) => typeof a === 'object' && a !== null && 'message' in (a as Record<string, unknown>)
      ) as { message?: string; level?: string; sourceId?: string; lineNumber?: number } | undefined
      if (detail?.message) console.log(`[renderer:${detail.level ?? ''}] ${detail.message}`)
    })
    mainWindow.webContents.on('render-process-gone', (_e, details) => {
      console.error('[renderer gone]', details.reason, details.exitCode)
    })
    mainWindow.webContents.on('did-fail-load', (_e, code, desc, url) => {
      console.error('[did-fail-load]', code, desc, url)
    })
  }
  if (process.env['ELECTRON_RENDERER_URL']) {
    void mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function rendererUrl(): string | null {
  return process.env['ELECTRON_RENDERER_URL'] ?? null
}

function rendererFile(): string | null {
  return process.env['ELECTRON_RENDERER_URL'] ? null : join(__dirname, '../renderer/index.html')
}

/** Runtime validation of settings patches received over IPC. */
export function sanitizeSettingsPatch(patch: unknown): Record<string, unknown> {
  if (typeof patch !== 'object' || patch === null || Array.isArray(patch)) return {}
  const p = { ...(patch as Record<string, unknown>) }
  if ('historyRoot' in p && (typeof p.historyRoot !== 'string' || !isAbsolute(p.historyRoot))) delete p.historyRoot
  if ('theme' in p && !['dark', 'light', 'system'].includes(String(p.theme))) delete p.theme
  if ('opacity' in p) p.opacity = Math.min(1, Math.max(0.2, Number(p.opacity) || 1))
  if ('chatFontSize' in p) p.chatFontSize = Math.min(22, Math.max(11, Number(p.chatFontSize) || 14))
  if ('activeProvider' in p && !PROVIDERS.some((x) => x.id === p.activeProvider)) delete p.activeProvider
  if ('instructions' in p) {
    const clean = sanitizeInstructions(p.instructions)
    if (clean) p.instructions = clean
    else delete p.instructions
  }
  if (typeof p.agent === 'object' && p.agent !== null) {
    const a = { ...(p.agent as Record<string, unknown>) }
    if ('workspace' in a && (typeof a.workspace !== 'string' || !isAbsolute(a.workspace))) delete a.workspace
    p.agent = a
  }
  return p
}

function hotkeyFilePath(): string {
  return join(app.getPath('userData'), 'hotkeys.json')
}

function usageFilePath(): string {
  return join(app.getPath('userData'), 'usage.json')
}

async function restoreUsage(): Promise<void> {
  try {
    usage.restore(JSON.parse(await readFile(usageFilePath(), 'utf8')))
  } catch {
    // no persisted usage yet
  }
}

async function saveUsage(): Promise<void> {
  try {
    const file = usageFilePath()
    const tmp = `${file}.tmp`
    await writeFile(tmp, JSON.stringify(usage.snapshot(), null, 2), 'utf8')
    await rename(tmp, file)
  } catch (err) {
    console.error('Could not persist usage:', serializeError(err))
  }
}

/** Mirror the current hotkey bindings to the standalone hotkeys.json. */
async function persistHotkeys(): Promise<void> {
  const s = settingsStore.get()
  await saveHotkeyFile(hotkeyFilePath(), s.hotkeyProfile, s.hotkeys)
}

function applyHotkeys(settings: AppSettings): void {
  hotkeys.apply(settings.hotkeys, (action) => {
    switch (action) {
      case 'toggle':
        if (mainWindow?.isVisible()) mainWindow?.hide()
        else mainWindow?.show()
        return
      case 'duel':
        dualService.showOverlay()
        send(IPC.overlayEvent, { type: 'hotkey', action } satisfies OverlayEvent)
        return
      case 'quitDuel':
        dualService.hideOverlay()
        send(IPC.overlayEvent, { type: 'hotkey', action } satisfies OverlayEvent)
        return
      case 'duelCapture':
        void dualService.handleOverlayAction('capture')
        send(IPC.overlayEvent, { type: 'hotkey', action } satisfies OverlayEvent)
        return
      case 'recordToggle':
        mainWindow?.show()
        send(IPC.overlayEvent, { type: 'hotkey', action } satisfies OverlayEvent)
        return
      default:
        mainWindow?.show()
        send(IPC.overlayEvent, { type: 'hotkey', action } satisfies OverlayEvent)
    }
  })
}

function registerIpc(): void {
  // ---- settings ----
  ipcMain.handle(IPC.settingsGet, () => settingsStore.get())
  ipcMain.handle(IPC.settingsUpdate, async (_e, patch: unknown) => {
    const before = settingsStore.get()
    const next = await settingsStore.update(sanitizeSettingsPatch(patch))
    if (JSON.stringify(before.hotkeys) !== JSON.stringify(next.hotkeys)) {
      applyHotkeys(next)
      await persistHotkeys()
    }
    if (before.historyRoot !== next.historyRoot) historyStore.setRoot(next.historyRoot)
    usage.setAlertSettings(next.usageAlerts)
    if (JSON.stringify(before.browser) !== JSON.stringify(next.browser)) {
      await browserService.setProxy(next.browser)
    }
    return next
  })
  ipcMain.handle(IPC.settingsReset, async () => {
    const next = await settingsStore.reset()
    historyStore.setRoot(next.historyRoot)
    usage.setAlertSettings(next.usageAlerts)
    applyHotkeys(next)
    await persistHotkeys()
    return next
  })

  // ---- secrets ----
  ipcMain.handle(IPC.secretsStatus, () => secretStore.status())
  ipcMain.handle(IPC.secretsSet, async (_e, name: SecretName, key: string) => {
    await secretStore.setKey(name, key)
    return secretStore.status()
  })
  ipcMain.handle(IPC.secretsClear, async (_e, name: SecretName) => {
    await secretStore.clearKey(name)
    return secretStore.status()
  })

  // ---- providers ----
  ipcMain.handle(IPC.providersList, () => PROVIDERS)
  ipcMain.handle(IPC.providersModels, async (_e, provider: ProviderId) => ai.listModels(provider))
  ipcMain.handle(IPC.providersTest, async (_e, provider: ProviderId) => ai.testProvider(provider))

  // ---- chat ----
  ipcMain.handle(IPC.chatStream, (_e, req: ChatRequest) => {
    void ai.streamChat(req)
    return true
  })
  ipcMain.handle(IPC.chatAbort, (_e, requestId: string) => {
    ai.abort(requestId)
    return true
  })

  // ---- history ----
  ipcMain.handle(IPC.historyList, async (_e, query?: string) =>
    query ? historyStore.search(query) : historyStore.list()
  )
  ipcMain.handle(IPC.historyGet, (_e, id: string) => historyStore.get(id))
  ipcMain.handle(IPC.historyCreate, (_e, title?: string) => historyStore.create(title))
  ipcMain.handle(IPC.historySave, (_e, id: string, messages: ChatMessage[]) => historyStore.setMessages(id, messages))
  ipcMain.handle(IPC.historyRename, (_e, id: string, title: string) => historyStore.rename(id, title))
  ipcMain.handle(IPC.historyDelete, (_e, id: string) => historyStore.delete(id))
  ipcMain.handle(IPC.historyExport, (_e, id: string, format: 'markdown' | 'json') =>
    historyStore.exportConversation(id, format)
  )
  ipcMain.handle(IPC.historyImport, async (_e, folder: string) => historyStore.importFrom(folder))

  // ---- usage ----
  ipcMain.handle(IPC.usageGet, () => usage.snapshot())
  ipcMain.handle(IPC.usageReset, () => usage.reset())
  ipcMain.handle(IPC.usageDismiss, () => usage.dismissAlerts())

  // ---- hotkeys ----
  ipcMain.handle(IPC.hotkeysGet, () => settingsStore.get().hotkeys)
  ipcMain.handle(IPC.hotkeysSet, async (_e, map: HotkeyMap) => {
    const next = await settingsStore.update({ hotkeys: map, hotkeyProfile: 'custom' })
    applyHotkeys(next)
    await persistHotkeys()
    return hotkeys.getLastResult()
  })
  ipcMain.handle(IPC.hotkeysApplyProfile, async (_e, profile: HotkeyProfileName) => {
    if (profile === 'custom') return hotkeys.getLastResult()
    const map = { ...HOTKEY_PROFILES[profile] }
    const next = await settingsStore.update({ hotkeys: map, hotkeyProfile: profile })
    applyHotkeys(next)
    await persistHotkeys()
    return hotkeys.getLastResult()
  })

  // ---- browser ----
  ipcMain.handle(IPC.browserCreateTab, (_e, url?: string) => browserService.createTab(url))
  ipcMain.handle(IPC.browserCloseTab, (_e, id: number) => browserService.closeTab(id))
  ipcMain.handle(IPC.browserActivateTab, (_e, id: number) => browserService.activateTab(id))
  ipcMain.handle(IPC.browserTabs, () => browserService.listTabs())
  ipcMain.handle(IPC.browserNavigate, (_e, url: string) => browserService.navigate(url))
  ipcMain.handle(IPC.browserBack, () => browserService.back())
  ipcMain.handle(IPC.browserForward, () => browserService.forward())
  ipcMain.handle(IPC.browserReload, () => browserService.reload())
  ipcMain.handle(IPC.browserStop, () => browserService.stop())
  ipcMain.handle(IPC.browserSetBounds, (_e, b: { x: number; y: number; width: number; height: number }) =>
    browserService.setBounds(b)
  )
  ipcMain.handle(IPC.browserCaptureContext, () => browserService.captureContext())
  ipcMain.handle(IPC.browserSetProxy, async (_e, s: BrowserSettings) => {
    await browserService.setProxy(s)
    return true
  })
  ipcMain.handle(IPC.browserAutomate, (_e, req: BrowserAutomationRequest) => browserService.automate(req))

  // ---- interview ----
  ipcMain.handle(IPC.interviewStart, () => interviewService.start())
  ipcMain.handle(IPC.interviewStop, () => interviewService.stop())
  ipcMain.handle(IPC.interviewChunk, (_e, base64: string) => interviewService.writeAudio(base64))
  ipcMain.handle(IPC.interviewSuggest, (_e, transcript: string) => {
    void interviewService.suggest(transcript)
    return true
  })
  ipcMain.handle(IPC.interviewUtterance, (_e, req: UtteranceRequest) => {
    void interviewService.utterance(req)
    return true
  })
  ipcMain.handle(IPC.interviewClear, () => {
    interviewService.clearContext()
    return true
  })
  ipcMain.handle(IPC.interviewCleanup, (_e, text: string) => {
    void interviewService.cleanTranscript(text)
    return true
  })

  // ---- agent ----
  ipcMain.handle(IPC.agentStart, (_e, req: AgentStartRequest) => {
    void agentService.start(req)
    return true
  })
  ipcMain.handle(IPC.agentApprove, (_e, req: AgentApprovalRequest) => {
    agentService.approve(req.stepId, req.approved)
    return true
  })
  ipcMain.handle(IPC.agentStop, () => {
    agentService.stop()
    return true
  })

  // ---- dual / overlay ----
  ipcMain.handle(IPC.dualSources, () => dualService.sources())
  ipcMain.handle(IPC.dualCapture, (_e, sourceId?: string) => dualService.capture(sourceId))
  ipcMain.handle(IPC.dualSelectRegion, () => dualService.selectRegion())
  ipcMain.handle(IPC.dualInspect, (_e, imageDataUrl: string, question?: string) =>
    dualService.inspect(imageDataUrl, question)
  )
  ipcMain.handle(IPC.dualShowOverlay, () => dualService.showOverlay())
  ipcMain.handle(IPC.dualHideOverlay, () => dualService.hideOverlay())
  ipcMain.handle(IPC.overlayAction, (_e, action: string, payload?: unknown) =>
    dualService.handleOverlayAction(action, payload)
  )

  // ---- app / updates ----
  ipcMain.handle(IPC.appVersion, () => app.getVersion())
  ipcMain.handle(IPC.appPaths, () => ({
    userData: app.getPath('userData'),
    historyRoot: historyStore.getRoot(),
    workspace: settingsStore.get().agent.workspace
  }))
  ipcMain.handle(IPC.appOpenExternal, async (_e, url: string) => {
    if (!/^https?:\/\//i.test(url)) throw new Error('Only http(s) links are allowed')
    await shell.openExternal(url)
    return true
  })
  ipcMain.handle(IPC.appPickFolder, async (_e, defaultPath?: string) => {
    const res = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'], defaultPath })
    return res.canceled ? null : res.filePaths[0]
  })
  ipcMain.handle(IPC.updateCheck, () => checkForUpdates(settingsStore.get().updatesRepo))

  // ---- telegram ----
  ipcMain.handle(IPC.telegramStart, () => telegramService.start())
  ipcMain.handle(IPC.telegramStop, () => telegramService.stop())
  ipcMain.handle(IPC.telegramStatus, () => telegramService.status())
}

async function initServices(): Promise<void> {
  await settingsStore.load()
  await secretStore.load()
  // Backward-compatible hotkeys.json: import it when present (file wins),
  // otherwise create it from the current settings.
  const hkFile = await loadHotkeyFile(hotkeyFilePath())
  if (hkFile) {
    // Merge so older files (missing newer actions) never lose existing bindings.
    await settingsStore.update({
      hotkeys: { ...settingsStore.get().hotkeys, ...hkFile.bindings },
      hotkeyProfile: hkFile.profile
    })
  } else {
    await persistHotkeys()
  }
  const settings = settingsStore.get()
  await mkdir(settings.historyRoot, { recursive: true }).catch(() => undefined)
  historyStore = new HistoryStore(settings.historyRoot)
  usage.setAlertSettings(settings.usageAlerts)
  await restoreUsage()
  usage.on('changed', () => {
    void saveUsage()
  })
  ai = new AiService(settingsStore, secretStore, usage, (event) => send(IPC.chatEvent, event))

  interviewService = new InterviewService(
    () => settingsStore.get(),
    ai,
    (e) => send(IPC.interviewTranscript, e),
    (s) => send(IPC.interviewStatus, s),
    (text) => send(IPC.interviewSuggestion, text),
    (name) => secretStore.getKey(name),
    (answer) => send(IPC.interviewAnswer, answer),
    (result) => send(IPC.interviewCleanupResult, result)
  )

  agentService = new AgentService(
    ai,
    () => settingsStore.get(),
    (step) => send(IPC.agentStep, step),
    (payload) => send(IPC.agentDone, payload)
  )

  dualService = new DualService(
    ai,
    () => mainWindow,
    join(__dirname, '../preload/index.js'),
    rendererUrl(),
    rendererFile(),
    (e) => send(IPC.overlayEvent, e)
  )

  telegramService = new TelegramService(
    () => settingsStore.get().telegram,
    () => secretStore.getKey('telegram'),
    {
      onMessage: (text) => send(IPC.overlayEvent, { type: 'send-to-chat', text } satisfies OverlayEvent),
      onScreenshot: async () => {
        const capture = await dualService.capture()
        const base64 = capture.imageDataUrl.replace(/^data:image\/png;base64,/, '')
        const file = join(tmpdir(), `radar-shot-${Date.now()}.png`)
        await writeFile(file, Buffer.from(base64, 'base64'))
        return file
      },
      onQuit: () => app.quit()
    },
    (s) => send(IPC.telegramIncoming, s)
  )
}

app.whenReady().then(async () => {
  await initServices()
  createWindow()
  browserService = new BrowserService(
    mainWindow!,
    settingsStore.get().browser,
    (tabs, activeId) => send(IPC.browserTabsChanged, { tabs, activeId }),
    (tabId, url, code, description) => send(IPC.browserLoadError, { tabId, url, code, description })
  )
  registerIpc()
  applyHotkeys(settingsStore.get())

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  if (process.env['RADAR_DEBUG']) console.error(`APP BEFORE-QUIT\n${new Error('quit').stack ?? ''}`)
})

app.on('will-quit', () => {
  hotkeys.dispose()
  ai?.abortAll()
  browserService?.destroy()
  telegramService?.stop()
  dualService?.quitOverlay()
})

process.on('uncaughtException', (err) => {
  console.error('Uncaught exception:', serializeError(err))
})

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) app.quit()
