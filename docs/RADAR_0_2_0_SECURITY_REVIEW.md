# Radar 0.2.0 - Security Review

Date: 2026-12-14 · Project: `D:\radar` · Version: 0.2.0
Status labels: **VERIFIED**, **PARTIALLY VERIFIED**, **BLOCKED**, **FAILED**.

## Scope and method

Source audit of `src/` (Electron main, preload, renderer), dependency review, and runtime negative
tests from the Playwright E2E (`docs/qa/results.json`). Radar is a local-first desktop assistant
with no third-party executable material.

## Trust boundaries

| Boundary | Control | Status |
|---|---|---|
| Renderer -> main | `contextIsolation: true`, `nodeIntegration: false`, sandboxed renderer, narrow `window.radar` preload API | VERIFIED (no `require`/`process`/raw `ipcRenderer`; E2E) |
| Renderer -> secrets | Only `secrets.status/set/clear`; there is no getter; keys are never returned to the renderer | VERIFIED (E2E API-surface probe; a saved dummy key was absent from the renderer and from disk plaintext) |
| Secrets at rest | Electron `safeStorage` (DPAPI on Windows) in `secrets.enc.json` | VERIFIED on Windows; plaintext fallback exists only if the OS keyring is unavailable (documented) |
| Filesystem (agent) | `resolveInsideReal`: lexical check + nearest-existing-ancestor `realpath`, symlink/junction escapes rejected | VERIFIED by adversarial integration tests (traversal, absolute outside, junction escape for read and write, malicious arg types) |
| Command execution | `run_command` always requires explicit Approve with the exact command; cwd = workspace | PARTIALLY VERIFIED - the approval/denial gate was verified in the E2E for `write_file` (same gate), and command execution (cwd, exit code) is integration-tested; a `run_command` approval was not exercised end-to-end |
| Embedded web content | Separate persistent session, no preload, sandbox, all permission requests denied, `javascript:`/`data:` navigation blocked, popups become tabs | VERIFIED (E2E: `getUserMedia` -> `DENIED:NotAllowedError`; `javascript:` -> `about:blank`) |
| Screen capture | Only after an explicit action; Radar's own windows excluded; visible capture status | VERIFIED (E2E source/exclusion/dimension checks) |
| Microphone | Only after an explicit Record/Start action; visible indicator | PARTIALLY VERIFIED - microphone access was verified in the E2E and the indicator is implemented, but the recording indicator was not E2E-asserted (recording needs a configured transcription provider) |
| Remote control | Telegram off by default, own token, chat-ID allowlist, four commands | PARTIALLY VERIFIED (allowlist and refusal without token; no live bot) |
| Updates | Own GitHub releases only, opens the release page, no download/execution | VERIFIED (no auto-updater code exists) |

## 0.2.0-specific privacy analysis

- **System loopback capture** records everything played through the default output while the user is recording. This is inherent to the feature. Mitigations: explicit user start, persistent red indicator, pause/stop, no background start, no disk writes - audio exists only in memory and is sent per utterance to the user-selected transcription provider.
- **Audio transmission**: utterances are uploaded to Groq or OpenAI Whisper only when a key is configured and the user is recording. Provider selection is explicit and fallback requires a separate opt-in. The UI states this; keys are never logged.
- **No hidden recording**: no capture is started by timers, hotkeys without the user's configured action, or remote commands. Telegram commands do not start audio recording.
- **No audio persistence**: WAV utterances are not written to disk by Radar.
- **Transcripts** (text) are shown in the log, can be cleared, and interviewer questions plus answers are sent to the AI chat service the user configured.

## Network inventory (all destinations)

| Destination | When | User control |
|---|---|---|
| `api.openai.com`, `api.anthropic.com`, `generativelanguage.googleapis.com`, `api.deepseek.com`, `openrouter.ai` | Chat when that provider is selected | Explicit provider selection |
| `127.0.0.1:11434` (Ollama) | Chat when Ollama is selected | Local only |
| `api.groq.com`, `api.openai.com` (audio) | Transcription per utterance | Explicit provider + key + recording |
| `api.github.com` | Update check | Explicit button |
| `api.telegram.org` | Telegram remote | Off by default, user token |
| Any site opened in the embedded browser | Browsing | User navigation |

No telemetry, analytics or vendor update endpoints exist.

## Credential hygiene

- No vendor credentials are present in source or docs.
- API keys are masked inputs in the UI and are never included in screenshots, logs or test reports.
- Test artifacts use fake keys (`sk-qa-dummy-...`) only, and they are cleared after the test.
- Telegram tokens are stored in the same encrypted vault; error messages redact bot tokens.

## New dependencies in 0.2.0

`playwright` (E2E driver) and `electron-builder` (packaging) are **devDependencies** only; neither is
bundled into the application. No new runtime dependency was added.

## Prohibited behaviors

The 27-item audit (injection, hooks, keylogging, hidden recording, persistence, AV evasion,
close-blocking, respawn, etc.) is in `SECURITY_EXCLUSION_MATRIX.md`: all ABSENT or CONTROLLED. The
0.2.0 additions (loopback capture, global record hotkey, transcription upload) are user-initiated and
do not change that assessment.

## AI Instructions (prompt-injection considerations)

- Custom instructions are user-authored text; they are bounded (4000 chars), stripped of control characters and validated over IPC.
- They are appended **after** the base prompt and provider requirements, and the application safety guard is appended **after** them, explicitly stating that it outranks custom instructions.
- Only one mode profile is ever included per request, so an Audio instruction cannot influence Ask AI requests (verified by unit tests and real-request markers).
- Prompt text is not a hard security boundary: real restrictions (key isolation, sandbox, approvals, workspace limits) are enforced in code and cannot be overridden by any instruction text. The E2E confirms the guard placement, not model obedience.
- No credentials are accepted or stored in instruction settings.

## Residual risks

1. An approved `run_command` executes with the user's full account privileges - approval is the boundary, not an OS sandbox.
2. TOCTOU between the sandbox check and the file operation (small window, requires local write access inside the workspace).
3. `safeStorage` fallback to base64 if the OS keyring is unavailable (recorded in the vault).
4. Unsigned executables and installer (SmartScreen may warn; no code-signing certificate).
5. Audio is transmitted to the selected transcription provider by design - a third-party data exposure the user opts into.
6. The embedded browser runs arbitrary web content; it is sandboxed without Node or permissions, but Chromium itself is the boundary.
7. Ollama and other local services are unauthenticated on localhost by design.
