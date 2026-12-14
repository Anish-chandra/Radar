# Architecture

## Runtime

Electron (main + preload + renderer), React 19, TypeScript, Vite via `electron-vite`.

```
radar/
  src/
    main/            Electron main process (Node)
      index.ts       lifecycle, windows, IPC wiring
      ipc.ts         typed IPC registration
      settings-store.ts
      secrets.ts     safeStorage-encrypted key vault
      history-store.ts
      usage-tracker.ts
      hotkeys.ts
      updater.ts
      telegram-service.ts
      duel-overlay.ts
      providers/     openai-compatible, anthropic, gemini, ollama, factory
      ai-service.ts  streaming chat orchestration + retry
      browser-service.ts
      interview-service.ts  routing + answers + local bridge lifecycle
      transcription-client.ts  Whisper multipart upload (Groq/OpenAI)
      agent-service.ts
      workspace-tools.ts  sandboxed agent tool executor (lexical + symlink checks)
      dual-service.ts     capture, duel overlay, region selection overlay
      hotkey-file.ts      hotkeys.json load/save + schema validation
      errors.ts
    preload/index.ts contextBridge API (window.radar)
    shared/          types + IPC channel constants (main/preload/renderer)
      audio.ts       RMS, PCM/WAV encoding, utterance segmenter (pure)
      interview-routing.ts  interviewer/user routing rules (pure)
    renderer/
      index.html
      src/
        main.tsx     routes ?mode=overlay to DuelOverlay
        App.tsx
        components/  ChatView, BrowserView, InterviewView, InterviewAudioTab,
                     AgentView, DualView, HistoryView, SettingsView, UsageView,
                     OverlayView (duel), RegionSelectView (region picker),
                     Markdown, ErrorCard
        styles.css
  tests/             vitest unit tests
    e2e/             Playwright Electron QA harness (real UI, real Ollama)
  docs/              project docs + qa/ (results.json, screenshots)
```

## Security model

- `contextIsolation: true`, `nodeIntegration: false`, sandboxed renderer; all privileged work in main via a narrow preload API.
- API keys encrypted at rest (safeStorage/DPAPI), never returned to the renderer in plaintext after save.
- Agent workspace sandbox resolves real paths (including symlinks/junctions) and rejects escapes;
  the executor lives in `workspace-tools.ts` so adversarial integration tests hit the real path.
- Telegram and browser proxy are opt-in and off by default.
- No window-close interception, no process respawn, no hook DLLs.
- Embedded browser content runs sandboxed with no preload, and the browser session denies every permission
  request (camera, mic, geolocation, notifications, clipboard, ...).
- Navigation is limited to `http(s)`, `file` and `about` URLs; `javascript:`/`data:` are blocked.
- IPC hardening: conversation IDs are UUID-validated before touching the filesystem, settings patches are
  runtime-sanitized (absolute paths, known providers, numeric clamps), browser bounds are clamped, and
  `openExternal` accepts only http(s).
- Provider requests use a header-arrival (connect) timeout so a dead endpoint cannot hang a request forever.

## Interview audio flow (0.2.0)

```
mic (getUserMedia) ─┐
                    ├─> per-source MediaStreamSource -> ScriptProcessor (16 kHz)
system loopback ────┘        -> UtteranceSegmenter (RMS, silence, max length)
                             -> 16 kHz mono WAV (base64)
                             -> IPC interview:utterance {source}
main: transcription-client (Groq/OpenAI) -> transcript event [Interviewer]/[You]
      interviewer only -> AiService.complete -> answer event -> Interview Chat tab
```

Sources are never mixed before attribution; only interviewer text can auto-submit an AI question.

## Data flow (chat)

renderer `sendMessage` -> preload `chat:stream` -> main `ai-service` -> provider adapter (fetch/SSE) -> `chat:chunk` events -> renderer store -> markdown render. Usage tracker observes every request/response.

## Storage

- `userData/settings.json` - settings, including the hotkey bindings (versioned).
- `userData/hotkeys.json` - standalone hotkey file (canonical mirror, imported on startup when present).
- `userData/secrets.enc.json` - safeStorage-encrypted provider/Telegram keys (plaintext is only used when the
  OS keyring is unavailable).
- `Documents/Radar-chat-history/` - one JSON file per conversation in `conversations/`, plus `index.json`.
- The usage tracker is in-memory for the current session (nothing is written to disk).
