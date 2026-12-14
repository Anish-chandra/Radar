// Shared types across main, preload and renderer.

export type ProviderId = 'openai' | 'anthropic' | 'gemini' | 'deepseek' | 'openrouter' | 'ollama'

export type SecretName = ProviderId | 'telegram' | 'groq'

export type TranscriptionProvider = 'groq' | 'openai'

export type InterviewSpeaker = 'interviewer' | 'user'

export type ProviderKind = 'openai-compatible' | 'anthropic' | 'gemini' | 'ollama'

export interface ProviderInfo {
  id: ProviderId
  name: string
  kind: ProviderKind
  baseUrl: string
  requiresKey: boolean
  supportsVision: boolean
  defaultModels: string[]
}

export interface HotkeyBinding {
  vk: number
  ctrl: boolean
  alt: boolean
  shift: boolean
}

export type HotkeyAction =
  | 'toggle'
  | 'inspect'
  | 'screenshot'
  | 'send'
  | 'paste'
  | 'quitDuel'
  | 'duel'
  | 'duelCapture'
  | 'recordToggle'

export type HotkeyMap = Record<HotkeyAction, HotkeyBinding>

export type HotkeyProfileName = 'classic' | 'modern' | 'universal' | 'custom'

export interface InterviewSettings {
  engine: 'moonshine' | 'webspeech' | 'manual'
  modelPath: string
  modelArch: string
  autoDownload: boolean
  autoSuggest: boolean
  pythonCommand: string
  transcriptionProvider: TranscriptionProvider
  modelGroq: string
  modelOpenAI: string
  allowFallback: boolean
  autoAnswers: boolean
  silenceThreshold: number
  language: string
  profileContext: string
  dualSource: boolean
}

export interface BrowserSettings {
  proxyEnabled: boolean
  proxyServer: string
  proxyBypass: string
  homeUrl: string
}

export interface TelegramSettings {
  enabled: boolean
  chatId: string
}

export interface UsageAlertSettings {
  enabled: boolean
  messages: number
  tokens: number
  minutes: number
}

export interface AgentSettings {
  workspace: string
  autoApproveReads: boolean
}

export type InstructionProfileId = 'ask' | 'audio' | 'interview'

export interface InstructionProfile {
  enabled: boolean
  text: string
  presetId: string
}

export type InstructionSettings = Record<InstructionProfileId, InstructionProfile>

export interface TranscriptCleanupResult {
  sourceLength: number
  cleaned: string
  at: number
  error?: string
}

export interface AppSettings {
  version: number
  activeProvider: ProviderId
  models: Record<string, string>
  ollamaBaseUrl: string
  theme: 'dark' | 'light' | 'system'
  opacity: number
  chatFontSize: number
  hotkeyProfile: HotkeyProfileName
  hotkeys: HotkeyMap
  historyRoot: string
  interview: InterviewSettings
  browser: BrowserSettings
  telegram: TelegramSettings
  usageAlerts: UsageAlertSettings
  updatesRepo: string
  checkUpdatesOnStart: boolean
  agent: AgentSettings
  instructions: InstructionSettings
}

export type ChatRole = 'system' | 'user' | 'assistant'

export interface ChatMessage {
  id: string
  role: ChatRole
  content: string
  images?: string[]
  createdAt: number
  provider?: ProviderId
  model?: string
  tokens?: number
}

export interface Conversation {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  messages: ChatMessage[]
}

export interface ConversationMeta {
  id: string
  title: string
  updatedAt: number
  messageCount: number
  preview: string
}

export type ErrorCode =
  | 'missing_api_key'
  | 'unauthorized'
  | 'rate_limited'
  | 'provider_offline'
  | 'timeout'
  | 'network'
  | 'browser_load_failed'
  | 'transcription_failed'
  | 'invalid_request'
  | 'aborted'
  | 'unknown'

export interface SerializedError {
  code: ErrorCode
  message: string
  retryable: boolean
  provider?: string
  status?: number
  hint?: string
}

export interface TokenUsage {
  inputTokens: number
  outputTokens: number
}

export interface ChatRequest {
  requestId: string
  conversationId?: string
  messages: ChatMessage[]
  provider?: ProviderId
  model?: string
  systemPrompt?: string
  images?: string[]
}

export type ChatStreamEvent =
  | { requestId: string; type: 'chunk'; delta: string }
  | { requestId: string; type: 'done'; usage: TokenUsage; content: string }
  | { requestId: string; type: 'error'; error: SerializedError }

export interface UsageSnapshot {
  sessionStartedAt: number
  messages: number
  requests: number
  inputTokens: number
  outputTokens: number
  byProvider: Record<string, TokenUsage & { messages: number }>
  alerts: string[]
}

export interface BrowserTabInfo {
  id: number
  url: string
  title: string
  loading: boolean
}

export interface BrowserContext {
  url: string
  title: string
  selectedText: string
  text: string
}

export interface AgentToolCall {
  name: 'list_dir' | 'read_file' | 'write_file' | 'run_command'
  args: Record<string, unknown>
}

export type AgentStepStatus = 'pending' | 'running' | 'awaiting_approval' | 'done' | 'error' | 'denied'

export interface AgentStep {
  id: string
  index: number
  title: string
  detail: string
  status: AgentStepStatus
  tool?: AgentToolCall
  output?: string
}

export interface AgentStartRequest {
  task: string
  provider?: ProviderId
  model?: string
}

export interface AgentApprovalRequest {
  stepId: string
  approved: boolean
}

export interface ScreenshotSource {
  id: string
  name: string
  thumbnail: string
  kind?: 'screen' | 'window'
  displayId?: string
  width?: number
  height?: number
}

export interface DualCaptureResult {
  imageDataUrl: string
  sourceId: string
  sourceName: string
  capturedAt: number
  width?: number
  height?: number
}

export interface UpdateInfo {
  currentVersion: string
  latestVersion?: string
  available?: boolean
  url?: string
  error?: string
}

export interface TelegramStatus {
  enabled: boolean
  configured: boolean
  running: boolean
  lastUpdateAt?: number
  error?: string
}

export interface TranscriptEvent {
  text: string
  final: boolean
  at: number
  speaker?: InterviewSpeaker
  error?: string
}

export interface UtteranceRequest {
  source: InterviewSpeaker
  wavBase64: string
  language?: string
}

export interface InterviewAnswer {
  question: string
  answer: string
  at: number
  error?: string
}

export interface InterviewStatus {
  running: boolean
  engine: InterviewSettings['engine']
  detail?: string
  error?: SerializedError
}

export interface ProviderModelList {
  provider: ProviderId
  models: string[]
  error?: string
}

export interface SecretStatus {
  provider: SecretName
  hasKey: boolean
}

export interface AppPaths {
  userData: string
  historyRoot: string
  workspace: string
}

export interface BrowserAutomationRequest {
  action: 'navigate' | 'read_text' | 'click' | 'type'
  url?: string
  selector?: string
  text?: string
}

export interface BrowserAutomationResult {
  ok: boolean
  detail: string
}
