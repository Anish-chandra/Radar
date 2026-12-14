import type {
  AgentApprovalRequest,
  AgentStartRequest,
  ChatMessage,
  AppPaths,
  AppSettings,
  BrowserAutomationRequest,
  BrowserAutomationResult,
  BrowserContext,
  BrowserSettings,
  BrowserTabInfo,
  ChatRequest,
  ChatStreamEvent,
  Conversation,
  ConversationMeta,
  DualCaptureResult,
  HotkeyMap,
  HotkeyProfileName,
  InterviewAnswer,
  InterviewStatus,
  ProviderId,
  ProviderInfo,
  ProviderModelList,
  ScreenshotSource,
  SecretName,
  SecretStatus,
  TelegramStatus,
  TranscriptCleanupResult,
  TranscriptEvent,
  UpdateInfo,
  UtteranceRequest,
  UsageSnapshot,
  AgentStep
} from './types'

export interface HotkeyRegistrationSummary {
  registered: { action: string; accelerator: string }[]
  failed: { action: string; accelerator: string }[]
  conflicts: string[]
}

export interface BrowserTabsPayload {
  tabs: BrowserTabInfo[]
  activeId: number | null
}

export interface BrowserLoadError {
  tabId: number
  url: string
  code: number
  description: string
}

export type OverlayEventPayload =
  | { type: 'captured'; capture: DualCaptureResult }
  | { type: 'analysis'; text: string }
  | { type: 'status'; text: string }
  | { type: 'send-to-chat'; text: string; image?: string }
  | { type: 'hotkey'; action: string }
  | { type: 'region-image'; image: string; width: number; height: number }

export interface RadarApi {
  settings: {
    get(): Promise<AppSettings>
    update(patch: Partial<AppSettings> | Record<string, unknown>): Promise<AppSettings>
    reset(): Promise<AppSettings>
  }
  secrets: {
    status(): Promise<SecretStatus[]>
    set(name: SecretName, key: string): Promise<SecretStatus[]>
    clear(name: SecretName): Promise<SecretStatus[]>
  }
  providers: {
    list(): Promise<ProviderInfo[]>
    models(provider: ProviderId): Promise<ProviderModelList>
    test(provider: ProviderId): Promise<{ ok: boolean; detail: string }>
  }
  chat: {
    stream(req: ChatRequest): Promise<boolean>
    abort(requestId: string): Promise<boolean>
    onEvent(cb: (e: ChatStreamEvent) => void): () => void
  }
  history: {
    list(query?: string): Promise<ConversationMeta[]>
    get(id: string): Promise<Conversation | null>
    create(title?: string): Promise<Conversation>
    save(id: string, messages: ChatMessage[]): Promise<Conversation | null>
    rename(id: string, title: string): Promise<boolean>
    delete(id: string): Promise<boolean>
    export(id: string, format: 'markdown' | 'json'): Promise<string | null>
    import(folder: string): Promise<{ imported: number; skipped: number }>
  }
  usage: {
    get(): Promise<UsageSnapshot>
    reset(): Promise<UsageSnapshot>
    dismiss(): Promise<UsageSnapshot>
  }
  hotkeys: {
    get(): Promise<HotkeyMap>
    set(map: HotkeyMap): Promise<HotkeyRegistrationSummary>
    applyProfile(profile: HotkeyProfileName): Promise<HotkeyRegistrationSummary>
  }
  browser: {
    createTab(url?: string): Promise<BrowserTabInfo>
    closeTab(id: number): Promise<void>
    activateTab(id: number): Promise<void>
    tabs(): Promise<BrowserTabsPayload>
    navigate(url: string): Promise<void>
    back(): Promise<void>
    forward(): Promise<void>
    reload(): Promise<void>
    stop(): Promise<void>
    setBounds(b: { x: number; y: number; width: number; height: number }): Promise<void>
    captureContext(): Promise<BrowserContext>
    setProxy(s: BrowserSettings): Promise<boolean>
    automate(req: BrowserAutomationRequest): Promise<BrowserAutomationResult>
    onTabsChanged(cb: (p: BrowserTabsPayload) => void): () => void
    onLoadError(cb: (e: BrowserLoadError) => void): () => void
  }
  interview: {
    start(): Promise<InterviewStatus>
    stop(): Promise<void>
    chunk(base64Pcm: string): Promise<void>
    suggest(transcript: string): Promise<boolean>
    utterance(req: UtteranceRequest): Promise<void>
    clear(): Promise<void>
    cleanup(text: string): Promise<boolean>
    onCleanup(cb: (r: TranscriptCleanupResult) => void): () => void
    onTranscript(cb: (e: TranscriptEvent) => void): () => void
    onStatus(cb: (s: InterviewStatus) => void): () => void
    onSuggestion(cb: (text: string) => void): () => void
    onAnswer(cb: (a: InterviewAnswer) => void): () => void
  }
  agent: {
    start(req: AgentStartRequest): Promise<boolean>
    approve(req: AgentApprovalRequest): Promise<boolean>
    stop(): Promise<boolean>
    onStep(cb: (step: AgentStep) => void): () => void
    onDone(cb: (p: { stopped: boolean; summary: string }) => void): () => void
  }
  dual: {
    sources(): Promise<ScreenshotSource[]>
    capture(sourceId?: string): Promise<DualCaptureResult>
    selectRegion(): Promise<DualCaptureResult | null>
    inspect(imageDataUrl: string, question?: string): Promise<string>
    showOverlay(): Promise<void>
    hideOverlay(): Promise<void>
    action(action: string, payload?: unknown): Promise<void>
    onEvent(cb: (e: OverlayEventPayload) => void): () => void
  }
  app: {
    version(): Promise<string>
    paths(): Promise<AppPaths>
    openExternal(url: string): Promise<boolean>
    pickFolder(defaultPath?: string): Promise<string | null>
  }
  updates: {
    check(): Promise<UpdateInfo>
  }
  telegram: {
    start(): Promise<TelegramStatus>
    stop(): Promise<TelegramStatus>
    status(): Promise<TelegramStatus>
    onStatus(cb: (s: TelegramStatus) => void): () => void
  }
}
