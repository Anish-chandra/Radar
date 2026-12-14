# Feature Specifications

All features run unlocked in free/local mode. No tier gating, no session cutoff. Paid cloud providers are optional and use user-supplied keys (BYOK); Ollama is the free local default.

## 1. AI Chat
- Multi-turn conversation, streaming tokens, stop/regenerate.
- Markdown rendering with fenced code blocks, copy button, no raw HTML execution.
- System prompt presets; model + provider picker; token estimate per message.
- Local history persistence shared with feature 8.

## 2. Browser Mode
- Embedded Chromium via Electron `WebContentsView` (one view per tab), tab strip, URL bar, back/forward/reload/stop.
- Page-context capture: title, URL, selected text, readable page text (bounded), sent into chat as context.
- Optional per-profile proxy (`session.setProxy`) for the browser partition only.
- Bounds are synced from renderer layout; the view is hidden when another mode is active.

## 3. Interview Mode
- Mic capture in renderer; transcription via a pluggable engine:
  1. Local Moonshine bridge (spawns a small Python bridge using `moonshine_voice` if installed; model dir configurable).
  2. Web Speech API fallback.
  3. Manual transcript entry as last resort.
- Rolling transcript; AI answer suggestions from the active provider, triggered manually or on pause.
- Model download is user-initiated; no silent pip installs.

### 3a. Interview Audio tab (0.2.0)
- `Chat | Audio` tabs. The Audio tab captures the microphone and (optionally, in dual-source mode) Windows
  system output via Electron desktop loopback, in separate pipelines that are never mixed.
- Controls: device selection + refresh, dual-source checkbox with the explanation that only interviewer
  speech auto-answers, auto-answer toggle, record/pause/resume/stop, visible `● Recording` indicator and
  duration, clear log, silence threshold (1.0/1.8/2.5/3.5 s), language (en-US/en-IN/hi/auto).
- Utterances are segmented by RMS energy, converted to 16 kHz mono 16-bit WAV and transcribed by the
  configured Whisper provider (Groq or OpenAI; Gemini is not supported). Fallback to another provider
  requires explicit consent.
- The timestamped log distinguishes `[Interviewer]` from `[You]`. Only interviewer text is submitted to the
  existing AI chat engine for an automatic answer; microphone text is logged only.
- `Ctrl+Shift+L` starts/stops recording (configurable, conflict-reporting).

## 4. Agent Mode
- Task input -> structured plan (numbered steps) -> execution loop.
- Tools: `list_dir`, `read_file`, `write_file`, `run_command` inside a workspace root.
- Every mutating tool call requires explicit Approve/Deny; `run_command` always requires approval and shows the exact command.
- Path sandbox: workspace root only; `..` escapes rejected.
- Step log with status, output, and stop button.

## 5. Dual Mode
- Capture a screen or window via `desktopCapturer`, or a region via a selection overlay.
- Preview thumbnail; `Inspect` sends the image to a vision-capable provider; `Send` appends the answer to chat.
- Duel overlay: always-on-top, frameless, semi-transparent helper window with Inspect/Send/Quit buttons.

## 6. Hotkeys
- Profiles: Classic (`Alt+H` toggle, `Alt+S` screenshot), Modern (`Alt+\` toggle, `Alt+/` screenshot), Universal (`Alt+P` toggle).
- Custom bindings editable in Settings and persisted in `settings.json` (a standalone `hotkeys.json` is a known gap, see acceptance notes).
- Registered with Electron `globalShortcut`; registration failures surfaced as errors.

## 7. Provider Management
- Providers: OpenAI, Anthropic, Gemini, DeepSeek, OpenRouter, Ollama.
- Keys encrypted at rest with Electron `safeStorage` (DPAPI on Windows); never logged or sent anywhere except the provider's own endpoint.
- Ollama base URL default `http://localhost:11434`, model list from `/api/tags`, offline status surfaced.
- Per-provider model list and active model selection.

## 8. Chat History
- JSON store: one file per conversation plus an index, under a configurable root (`Radar-chat-history` by default; import from an external history folder supported).
- Search by title/content, rename, delete, export (Markdown/JSON).

## 9. Settings
- Sections: Providers & keys, Models, Hotkeys, Appearance (theme, opacity), Storage paths, Interview, Telegram, Updates, Usage alerts.
- Atomic JSON persistence; schema versioned; reset to defaults.

## 10. Usage & Token Tracker
- Local session timer, message counter, estimated token counts (input/output) per provider/model.
- Optional soft alerts (message count, token estimate, elapsed minutes); alerts are non-blocking.
- Replaces tier paywalls: no feature is ever locked.

## 11. Error Handling & Retry
- Typed errors: missing key, unauthorized, rate limit, offline provider, timeout, browser load failure, transcription error.
- Inline error cards with one-click Retry, exponential backoff for retryable errors, and provider fallback suggestion.

## 12. Updates
- Local version badge from `package.json`.
- Optional check against **our own** GitHub releases (`releases/latest`); opens the release page in the browser. No auto-updater execution, no vendor endpoint.

## 13. Telegram Remote (merged)
- Optional, **disabled by default**, user-configured bot token + allowlisted chat ID. No shipped credentials.
- Long-poll `getUpdates`; allowed commands: `status`, `send <text>`, `screenshot`, `quit`.
- Unknown senders ignored; token stored via safeStorage.

## 14. Duel Overlay (merged)
- Overlay window with Inspect / Send / Hide / Quit; auto-capture option.
- Global quit/capture hotkeys mirror `quitDuel` / `duelCapture` semantics.
- No window-close blocking, no process respawn.

## 15. Browser Proxy/Automation (merged)
- Proxy configuration for the browser session (`setProxy`) with auth support.
- Automation helpers exposed to Agent Mode: navigate, read page text, click by selector, type text - all require user confirmation and stay within the embedded browser.

## 16. AI Instructions (0.2.0+)
- Settings → AI Instructions holds three independent profiles (`ask`, `audio`, `interview`) with
  `{enabled, text (max 4000), presetId}`.
- A single resolver (`shared/instructions.ts`) selects exactly one profile per request:
  - Ask AI: normal chat requests (`AiService.streamChat`).
  - Interview: interviewer auto-answers and manual interview suggestions (`InterviewService`).
  - Audio: AI transcript cleanup (`InterviewService.cleanTranscript`), which never alters the source.
- Prompt order is base system prompt → provider requirements → selected user profile → application
  safety guard. The guard is always last and states that it outranks custom instructions.
- Profiles are persisted in `settings.json`, validated on IPC (`sanitizeInstructions`), and merged
  with defaults for existing users (disabled/empty by default).

## Final acceptance notes (master run)

Final E2E: **70 checks - 66 Verified, 3 Blocked, 1 Partially Verified, 0 Failed** (`docs/qa/results.json`).

- **1 AI Chat** - real streaming, multi-turn, markdown, system-prompt presets, usage and retry verified with Ollama. Cloud providers blocked (no keys); Stop/Copy not E2E-asserted; regenerate exists as Retry after an error.
- **2 Browser** - all criteria verified (tabs, navigation, page context, proxy, automation, permission denial, load-error retry, `javascript:` blocking).
- **3 Interview** - microphone access, manual mode, AI suggestion and the Moonshine bridge error path verified with the real `moonshine_voice` package. Live transcription blocked: no Moonshine model is downloaded (auto-download is a user action).
- **4 Agent** - plan, Approve→`write_file`, Deny→no write, runtime escape rejection verified; the executor is adversarially integration-tested (traversal, absolute paths, symlinks, malicious args). `run_command` approval and cancellation not exercised E2E.
- **5 Dual** - capture, region selection, cancellation, Inspect, overlay window, overlay capture and overlay Send verified.
- **6 Hotkeys** - profile registration, a real `Alt+H` toggle, standalone `hotkeys.json` and unregistration verified. Custom key capture and live conflict resolution not exercised.
- **7 Providers** - Ollama verified live; all six adapters exercised against mock BYOK servers; key storage verified encrypted and renderer-inaccessible. Live cloud auth blocked.
- **8 History** - persistence, content search, rename, import, delete, fenced-code reopen, restart verified. Export blocked by the native save dialog; export content is unit-tested.
- **9 Settings** - apply/persist/sanitize/restart verified.
- **10 Usage** - session timer, real counters, soft alert threshold, dismissal, reset and persistence across restart verified.
- **11 Errors** - offline error card + successful retry verified; other error classes are unit-tested mappings.
- **12 Updates** - own GitHub releases check verified; vendor endpoint never contacted; nothing is downloaded or executed.
- **13 Telegram** (extra) - start refusal without token verified; authenticated flow blocked; allowlist code-reviewed.
- **14 Duel overlay** (extra) - opens, captures, hides, sends.
- **15 Proxy/Automation** (extra) - proxy routing and automation verified end-to-end.
