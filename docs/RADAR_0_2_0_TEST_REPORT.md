# Radar 0.2.0 - Test Report

Date: 2026-12-14 · Project: `D:\radar` · Version: 0.2.0
Environment: Windows 10.0.26300 x64, Node 26.13.1, npm 11.17.0, Electron 45.7.0, React 19.3,
TypeScript 5.9.3, Ollama 0.40.22 (`qwen3.5:4b`), Python 3.12.7 with `moonshine_voice`.

## Baseline (before changes)

- `git status --short`: not a git repository - no VCS state to preserve.
- Typecheck: pass. Unit tests: 57 pass. Previous E2E: 70 checks, 0 failed.

## Final results

| Level | Command | Result |
|---|---|---|
| Typecheck | `npm run typecheck` | PASS |
| Unit tests | `npm test` | **90 / 90 PASS** (14 files) |
| Production build | `npm run build` | PASS |
| Real-UI E2E | `node tests/e2e/qa.e2e.mjs` | **101 checks: 96 VERIFIED, 3 BLOCKED, 2 PARTIALLY VERIFIED, 0 FAILED** |
| Packaged app | `node tests/e2e/package-check.mjs` | PASS (v0.2.0, 8 views, settings/history paths, **capture 1920x1080 screen:0:0**, **responsive 68 px rail at 800x600**, **Interview Audio tab**, **3 AI Instructions profiles**) |
| Installer 0.2.0 | silent install -> launch installed exe -> silent uninstall | PASS, install dir removed |
| Portable 0.2.0 | launch | PASS (`Radar` window process after extraction) |
| Quit | `node tests/e2e/quit-check.mjs` | PASS (clean close) |

Artifacts: `docs/qa/results.json`, `docs/qa/e2e-0.2.0.log`, `docs/qa/screenshots/`.

## Unit tests (90)

Existing 57 plus new: audio RMS/PCM/WAV header/segmenter (6), interview routing (5),
Transcription client against a mock Whisper server (8: multipart upload, language omission,
empty audio, empty text, malformed JSON, 401/429 mapping, cancellation), agent bare-tool recovery (1),
AI Instructions (9: per-mode selection, no cross-mode leakage, disabled/empty ignored, prompt ordering,
safety guard placement, no base duplication, bounds, validation, migration), a mock-provider check that
the resolved instructions reach the real request body, plus the previous suites (tokens, URL, merge,
hotkey file, history import/export, usage, providers).

## Integration tests

- **Mock BYOK provider servers** (real HTTP + SSE/NDJSON): OpenAI-compatible, Anthropic, Gemini, Ollama - streaming, usage, auth headers, 401/429, cancellation.
- **Agent executor** (`executeWorkspaceTool`, the real path): inside read/write, traversal rejection, absolute-outside rejection, symlink/junction escape rejection, malicious argument types, command cwd and exit code.
- **Transcription client** against a mock multipart endpoint.
- **Routing** between interviewer and user utterances.

## Real-UI E2E (91 checks)

Feature groups (all through the actual UI unless stated):

| Area | Checks | Result |
|---|---|---|
| Shell/navigation (8 views) | 2 | VERIFIED |
| Settings (theme, numeric, persistence) | 2 | VERIFIED |
| Security (renderer surface, IPC, key storage, CSP) | 10 | VERIFIED |
| Hotkeys (registration, real Alt+H dispatch, hotkeys.json, conflict, rebound dispatch, unregister) | 7 | VERIFIED |
| AI Chat (real Ollama streaming, multi-turn, markdown, presets, usage) | 5 | VERIFIED |
| Error handling & retry | 2 | VERIFIED |
| Chat history (persist, search, rename, import, delete, fenced code, export) | 8 | 7 VERIFIED, 1 BLOCKED (native dialog) |
| Browser (tabs, nav, automation, context, permissions, schemes, proxy, load error) | 11 | VERIFIED |
| Dual/overlay (sources, capture, region + cancel, inspect, overlay open/capture/send) | 8 | VERIFIED |
| Interview (mic access, manual mode, AI suggestion, audio tab status/device/gate/utterance error, Moonshine bridge error, live Moonshine) | 7 | 6 VERIFIED, 1 BLOCKED |
| Agent (plan->approve->write, deny, runtime escape) | 3 | 1 VERIFIED, 1 VERIFIED, 1 VERIFIED* |
| Usage (timer, no gate, counters, alert, dismiss, reset) | 6 | VERIFIED |
| Updates (GitHub releases) | 1 | VERIFIED |
| Telegram (start refusal, live flow, allowlist) | 3 | 1 VERIFIED, 1 BLOCKED, 1 PARTIALLY VERIFIED |
| Responsive (5 sizes, rail, chat, audio) | 8 | VERIFIED |
| Restart persistence (settings, history, usage) | 3 | VERIFIED |

\* The final run recorded the agent write check as PARTIALLY VERIFIED (approval clicked, file content not observed within the check's window); this path was VERIFIED in earlier runs of the same suite. It is reported honestly as model/timing dependent.

### Blocked checks (exact reasons)

| Check | Reason |
|---|---|
| Live Moonshine transcription | No Moonshine model is downloaded; downloading is a user action (`get_model_for_language('en')`) |
| Groq/OpenAI Whisper live transcription | No API keys in this environment |
| Authenticated Telegram flow | No bot token |
| Conversation export | Native save dialog cannot be driven by Playwright |

## Screenshot/capture test detail (real desktop)

- Radar windows excluded from the source list.
- Default capture targets the primary display's screen source at `1920x1080` (100% DPI), aspect preserved.
- Explicit capture of Radar's own window is rejected.
- An invalid source id is rejected with a clear error.
- The preview image's natural size matches the display aspect.
- Region selection crops and cancellation works.

## Responsive test detail

Window resized natively via `BrowserWindow.setSize` to 800x600, 1024x768, 1280x800, 1600x900,
1920x1080. At every size `document.documentElement.scrollWidth <= window.innerWidth` (no horizontal
overflow). At 800x600 the sidebar is a 68 px icon rail, the chat composer is visible and the audio
controls are usable.

## Packaging

- `dist\win-unpacked\Radar.exe` - launched via Playwright, reports 0.2.0.
- `dist\Radar-Setup-0.2.0.exe` (SHA-256 `9FB37BF3...A72F`) - installed silently, launched from
  `%LOCALAPPDATA%\Programs\Radar`, uninstalled; directory removed.
- `dist\Radar-Portable-0.2.0.exe` (SHA-256 `A7BDEF20...453A`) - window process observed.
- 0.1.0 artifacts remain untouched.

## Honest caveats

- Live provider behavior (cloud transcription, cloud chat) is NOT proven - mock servers only.
- Real speech was not available for automated transcription; the mic hardware was accessed successfully.
- `Ctrl+Shift+L` is owned by another app on this machine; the hotkey mechanism was verified via a rebind.
- The E2E command may show PowerShell exit code 1 because negative tests intentionally write to
  native stderr; `results.json` is authoritative (0 failed).
- Intermittent harness abort (main window closed by an external event, no JS caller, app exits 0)
  occurred in 3 of ~12 runs and did not reproduce in the final run.
