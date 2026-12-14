import { contextBridge, ipcRenderer } from 'electron'
import { IPC } from '@shared/ipc'
import type { RadarApi } from '@shared/api'
import type {
  AgentApprovalRequest,
  AgentStartRequest,
  BrowserAutomationRequest,
  BrowserSettings,
  ChatRequest,
  HotkeyMap,
  HotkeyProfileName,
  ProviderId,
  SecretName
} from '@shared/types'

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_e: Electron.IpcRendererEvent, payload: T): void => cb(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: RadarApi = {
  settings: {
    get: () => ipcRenderer.invoke(IPC.settingsGet),
    update: (patch) => ipcRenderer.invoke(IPC.settingsUpdate, patch),
    reset: () => ipcRenderer.invoke(IPC.settingsReset)
  },
  secrets: {
    status: () => ipcRenderer.invoke(IPC.secretsStatus),
    set: (name: SecretName, key: string) => ipcRenderer.invoke(IPC.secretsSet, name, key),
    clear: (name: SecretName) => ipcRenderer.invoke(IPC.secretsClear, name)
  },
  providers: {
    list: () => ipcRenderer.invoke(IPC.providersList),
    models: (provider: ProviderId) => ipcRenderer.invoke(IPC.providersModels, provider),
    test: (provider: ProviderId) => ipcRenderer.invoke(IPC.providersTest, provider)
  },
  chat: {
    stream: (req: ChatRequest) => ipcRenderer.invoke(IPC.chatStream, req),
    abort: (requestId: string) => ipcRenderer.invoke(IPC.chatAbort, requestId),
    onEvent: (cb) => subscribe(IPC.chatEvent, cb)
  },
  history: {
    list: (query?: string) => ipcRenderer.invoke(IPC.historyList, query),
    get: (id: string) => ipcRenderer.invoke(IPC.historyGet, id),
    create: (title?: string) => ipcRenderer.invoke(IPC.historyCreate, title),
    save: (id: string, messages) => ipcRenderer.invoke(IPC.historySave, id, messages),
    rename: (id: string, title: string) => ipcRenderer.invoke(IPC.historyRename, id, title),
    delete: (id: string) => ipcRenderer.invoke(IPC.historyDelete, id),
    export: (id: string, format: 'markdown' | 'json') => ipcRenderer.invoke(IPC.historyExport, id, format),
    import: (folder: string) => ipcRenderer.invoke(IPC.historyImport, folder)
  },
  usage: {
    get: () => ipcRenderer.invoke(IPC.usageGet),
    reset: () => ipcRenderer.invoke(IPC.usageReset),
    dismiss: () => ipcRenderer.invoke(IPC.usageDismiss)
  },
  hotkeys: {
    get: () => ipcRenderer.invoke(IPC.hotkeysGet),
    set: (map: HotkeyMap) => ipcRenderer.invoke(IPC.hotkeysSet, map),
    applyProfile: (profile: HotkeyProfileName) => ipcRenderer.invoke(IPC.hotkeysApplyProfile, profile)
  },
  browser: {
    createTab: (url?: string) => ipcRenderer.invoke(IPC.browserCreateTab, url),
    closeTab: (id: number) => ipcRenderer.invoke(IPC.browserCloseTab, id),
    activateTab: (id: number) => ipcRenderer.invoke(IPC.browserActivateTab, id),
    tabs: () => ipcRenderer.invoke(IPC.browserTabs),
    navigate: (url: string) => ipcRenderer.invoke(IPC.browserNavigate, url),
    back: () => ipcRenderer.invoke(IPC.browserBack),
    forward: () => ipcRenderer.invoke(IPC.browserForward),
    reload: () => ipcRenderer.invoke(IPC.browserReload),
    stop: () => ipcRenderer.invoke(IPC.browserStop),
    setBounds: (b) => ipcRenderer.invoke(IPC.browserSetBounds, b),
    captureContext: () => ipcRenderer.invoke(IPC.browserCaptureContext),
    setProxy: (s: BrowserSettings) => ipcRenderer.invoke(IPC.browserSetProxy, s),
    automate: (req: BrowserAutomationRequest) => ipcRenderer.invoke(IPC.browserAutomate, req),
    onTabsChanged: (cb) => subscribe(IPC.browserTabsChanged, cb),
    onLoadError: (cb) => subscribe(IPC.browserLoadError, cb)
  },
  interview: {
    start: () => ipcRenderer.invoke(IPC.interviewStart),
    stop: () => ipcRenderer.invoke(IPC.interviewStop),
    chunk: (base64Pcm: string) => ipcRenderer.invoke(IPC.interviewChunk, base64Pcm),
    suggest: (transcript: string) => ipcRenderer.invoke(IPC.interviewSuggest, transcript),
    utterance: (req) => ipcRenderer.invoke(IPC.interviewUtterance, req),
    clear: () => ipcRenderer.invoke(IPC.interviewClear),
    cleanup: (text: string) => ipcRenderer.invoke(IPC.interviewCleanup, text),
    onCleanup: (cb) => subscribe(IPC.interviewCleanupResult, cb),
    onTranscript: (cb) => subscribe(IPC.interviewTranscript, cb),
    onStatus: (cb) => subscribe(IPC.interviewStatus, cb),
    onSuggestion: (cb) => subscribe(IPC.interviewSuggestion, cb),
    onAnswer: (cb) => subscribe(IPC.interviewAnswer, cb)
  },
  agent: {
    start: (req: AgentStartRequest) => ipcRenderer.invoke(IPC.agentStart, req),
    approve: (req: AgentApprovalRequest) => ipcRenderer.invoke(IPC.agentApprove, req),
    stop: () => ipcRenderer.invoke(IPC.agentStop),
    onStep: (cb) => subscribe(IPC.agentStep, cb),
    onDone: (cb) => subscribe(IPC.agentDone, cb)
  },
  dual: {
    sources: () => ipcRenderer.invoke(IPC.dualSources),
    capture: (sourceId?: string) => ipcRenderer.invoke(IPC.dualCapture, sourceId),
    selectRegion: () => ipcRenderer.invoke(IPC.dualSelectRegion),
    inspect: (imageDataUrl: string, question?: string) => ipcRenderer.invoke(IPC.dualInspect, imageDataUrl, question),
    showOverlay: () => ipcRenderer.invoke(IPC.dualShowOverlay),
    hideOverlay: () => ipcRenderer.invoke(IPC.dualHideOverlay),
    action: (action: string, payload?: unknown) => ipcRenderer.invoke(IPC.overlayAction, action, payload),
    onEvent: (cb) => subscribe(IPC.overlayEvent, cb)
  },
  app: {
    version: () => ipcRenderer.invoke(IPC.appVersion),
    paths: () => ipcRenderer.invoke(IPC.appPaths),
    openExternal: (url: string) => ipcRenderer.invoke(IPC.appOpenExternal, url),
    pickFolder: (defaultPath?: string) => ipcRenderer.invoke(IPC.appPickFolder, defaultPath)
  },
  updates: {
    check: () => ipcRenderer.invoke(IPC.updateCheck)
  },
  telegram: {
    start: () => ipcRenderer.invoke(IPC.telegramStart),
    stop: () => ipcRenderer.invoke(IPC.telegramStop),
    status: () => ipcRenderer.invoke(IPC.telegramStatus),
    onStatus: (cb) => subscribe(IPC.telegramIncoming, cb)
  }
}

contextBridge.exposeInMainWorld('radar', api)
