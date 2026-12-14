# Phase 2 QA Report

> Historical QA snapshot. The final master-run results supersede this report:
> **70 checks - 66 Verified, 3 Blocked, 1 Partially Verified, 0 Failed** (`FINAL_TEST_REPORT.md`).

Environment: Windows, Node 26.13.1, npm 11.17.0, Electron 45.7.0, React 19.3, local Ollama at
`http://localhost:11434` with model `qwen3.5:4b`. Target under reconstruction: `hope.exe`
(SHA-256 `d220300c...f7104`).

## Method

- Repository inspected end to end; all eight project documents re-read.
- The 57-record REA evidence bundle was re-imported (`import_evidence_bundle`) and reviewed
  (57 records, 55 direct links, all bound to the same target digest).
- Real UI automation with Playwright's Electron driver: `tests/e2e/qa.e2e.mjs` drives the built
  app (clicks, typing, native views, second windows) against a real local Ollama model, a local
  HTTP test page, a recording HTTP proxy, and the real filesystem.
- Static security review by grep over `src/` plus runtime probes from the renderer.
- Unit tests: `npm test` (26 tests), typecheck, production build.

Artifacts: `docs/qa/results.json` (machine-readable per-check results), `docs/qa/screenshots/*.png`
(00-chat.png and 01-settings.png were both taken while the shell loop was on Settings; the rest map
to their feature), `tests/e2e/qa.e2e.mjs` (repeatable: `npm run build && node tests/e2e/qa.e2e.mjs`).

## Summary

Final run: **60 checks - 55 Verified, 2 Partially Verified, 3 Blocked, 0 Failed.**

| Status | Count |
|---|---|
| Verified | 55 |
| Partially Verified | 2 |
| Blocked | 3 |
| Failed | 0 |
| Not Tested | (sub-criteria noted per feature) |

## Feature-by-feature results

| # | Feature | Status | Verified in this environment | Not verified / blocked |
|---|---------|--------|------------------------------|------------------------|
| 1 | AI Chat | Partially Verified | Real Ollama streaming, multi-turn, markdown + code rendering, token usage recorded | Stop and regenerate not E2E-tested; system-prompt presets from the spec are not implemented |
| 2 | Browser Mode | Verified | Tab create/close, navigation, automation read/click/type, page-context capture, proxy routing, load-error retry, `javascript:` blocked | - |
| 3 | Interview Mode | Partially Verified | Manual transcript mode, AI suggestion from transcript (real model) | Microphone capture, Moonshine bridge, Web Speech fallback (no mic automation, no Moonshine model installed) |
| 4 | Agent Mode | Partially Verified | Plan -> Approve -> `write_file` executed; Deny prevented execution | Runtime workspace escape not exercised by the model (path sandbox is unit-tested: 3 tests) |
| 5 | Dual Mode / Duel Overlay | Partially Verified | Screen sources, capture image, Inspect with active model, overlay window opens, overlay capture | Region-selection overlay is not implemented; overlay Send path not exercised |
| 6 | Hotkeys | Verified | Classic profile registers 8 global shortcuts; real `Alt+H` keypress toggles window visibility; unregister works | Custom key-capture UI not E2E-tested |
| 7 | Provider Management | Partially Verified | Ollama real inference and model use; encrypted key storage; no key exposure | Cloud provider auth/streaming (OpenAI/Anthropic/Gemini/DeepSeek/OpenRouter) needs user API keys |
| 8 | Chat History | Partially Verified | Persistence, listing, content search, rename, import, delete, fenced-code reopen, survives restart | Export (native save dialog, not automatable) |
| 9 | Settings | Verified | Theme and numeric settings apply and persist; sanitized patches; survives restart | - |
| 10 | Usage Tracker | Partially Verified | Session timer ticks, counters accumulate from real requests, reset, no tier gating | Soft alerts not exercised |
| 11 | Error Handling & Retry | Partially Verified | Unreachable provider -> retryable error card; one-click Retry succeeds after fixing URL | 401/429/timeout error paths need cloud keys or fault injection |
| 12 | Updates | Verified | GitHub releases check returns latest version and release link; never contacts the vendor endpoint | - |
| 13 | Telegram Remote | Blocked | Start refused without token/config; allowlist enforced in code | Authenticated bot flow (no bot token available) |
| 14 | Duel Overlay | Partially Verified | Overlay window opens, capture button works, Hide works | Inspect/Send from overlay not asserted end-to-end |
| 15 | Browser Proxy/Automation | Verified | Proxy received `GET http://example.com/ HTTP/1.1`; automation actions verified | - |

## Security test results

| Check | Status | Evidence |
|---|---|---|
| No renderer access to raw API keys | Verified | `window.radar.secrets` = `status,set,clear` only; saved dummy key absent from renderer and from `secrets.enc.json` plaintext (safeStorage/DPAPI) |
| No Node globals in renderer | Verified | `require`, `process`, `module` undefined; contextIsolation on |
| No raw `ipcRenderer`/`electron` exposed | Verified | API surface probe |
| IPC validation | Verified | History IDs reject path traversal (canary test); `openExternal` rejects non-http(s); browser bounds sanitized; settings patch sanitized |
| CSP present | Verified | `default-src 'self'` meta policy |
| Workspace path restrictions | Partially Verified | 3 unit tests (parent escapes, absolute outside paths); model did not produce an escaping tool call at runtime in the final run |
| No unauthorized process manipulation | Verified (static) | `child_process` only in user-approved agent commands and the user-started Moonshine bridge; no respawn, no `WM_CLOSE` interception, no hooks |
| No hidden recording | Verified (static + runtime) | Screen capture only from explicit capture buttons; mic only after explicit Interview start; no background capture timers |
| No unauthorized remote commands | Verified (static) | Telegram off by default, allowlisted chat ID, four commands, token encrypted |
| Browser permission restrictions | Verified | Embedded page's `getUserMedia` -> `DENIED:NotAllowedError`; all permissions denied by session handler |
| No vendor credential reuse | Verified | No Ofradr token, endpoint or credential in `src/` |
| No unauthorized network communication | Verified (static) | Endpoints: provider APIs, local Ollama, api.github.com (user-triggered update check), api.telegram.org (user-enabled), DuckDuckGo default home |

## Defects found and fixed during QA

1. **Nested dictionary settings were dropped** - `mergeSettings` ignored keys not present in the base object, so `models.<provider>` could never be saved (model selection silently fell back to the default). Found by real inference tests. Fixed + unit test.
2. **No connect timeout for provider requests** - a hung endpoint stalled the UI. Added a header-arrival timeout (120 s; cold local models can be slow).
3. **30 s connect timeout too short for cold Ollama models** - raised to 120 s after observing a cold-start timeout.
4. **Embedded browser inherited default permissions** - camera/mic/geolocation/notifications could be requested by any site. Fixed: permission request and check handlers deny everything in the browser session.
5. **`javascript:`/`data:` URLs could be loaded** through the URL bar. Fixed: scheme allowlist (`http`, `https`, `file`, `about`).
6. **Chat-history IPC accepted traversal IDs** (`history.get('../../...')`). Fixed: UUID validation in `HistoryStore.fileFor`; canary E2E test.
7. **Settings patches were not runtime-validated** - added `sanitizeSettingsPatch` (absolute paths, provider ids, numeric clamps).
8. **Uncaught "Object has been destroyed" on quit** when tearing down browser views after the window closed. Fixed with destroyed-state guards; quit check passes cleanly.

## Remaining defects and spec deviations

- AI Chat: system-prompt presets (spec item) are not implemented; "regenerate" exists only as Retry after an error.
- Dual Mode: region-selection overlay is not implemented (whole screen/window capture only).
- Hotkey bindings persist in `settings.json`; a separate `hotkeys.json` is not the canonical store (the observed Ofradr schema is documented, not mirrored).
- Overlay Send uses the last analysis produced by the overlay; an Inspect done in the main Dual view does not populate it.
- Vision Inspect quality depends on the active model's vision capability.
- Cloud provider flows are implemented but unverified without keys.

## Remaining unknowns

- Cloud provider authentication and streaming (no keys).
- Microphone/Moonshine transcription (no mic automation, no Moonshine model).
- Telegram authenticated command flow (no bot token).
- Native export dialog.
- Runtime sandbox escape (model never emitted an escaping call that executed; enforcement is unit-tested).
- Whether the target's tier system maps to any other behavior (evidence is strings only).

## Reproduction steps for non-Verified items

- Cloud providers: Settings -> Providers, add a real key, select model, chat.
- Interview mic: Interview -> Start listening with a Moonshine model path configured, or Web Speech engine.
- Telegram: save a bot token + allowed chat ID, Start, send `/status` from that chat.
- Export: History -> MD/JSON opens a native dialog.
- Runtime sandbox: Agent task that emits `read_file` with an absolute path outside the workspace.
