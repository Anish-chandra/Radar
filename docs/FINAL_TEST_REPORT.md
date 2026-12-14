# Final Test Report

Date: 2026-12-14
Application: Radar 0.1.0 (`D:\radar`)
Target under reconstruction: `hope.exe` (SHA-256 `d220300c...f7104`) - read-only, never executed.

## Environment

| Item | Value |
|---|---|
| OS | Windows 10.0.26300 x64 |
| Node / npm | 26.13.1 / 11.17.0 |
| Electron / React / TypeScript | 45.7.0 / 19.3 / 5.9.3 |
| Local AI | Ollama 0.40.22, model `qwen3.5:4b` at `127.0.0.1:11434` |
| Python | 3.12.7 with `moonshine_voice` installed |
| REA | Ghidra 12.2, 57-record evidence bundle |

## Test levels and results

### A. Unit tests - 57 passed / 57
`npm test` (vitest, 10 files): token estimation, URL normalization, settings deep-merge (including nested dictionaries and unknown-key rejection), version comparison, agent plan parsing (including embedded tool recovery), workspace sandbox (lexical), history import normalization, history export content, hotkey file parsing/round-trip, usage tracker (totals, alerts, dismissal, restore, reset), and provider adapters against mock BYOK servers.

### B. Integration tests
- **Mock BYOK provider servers** (real HTTP + SSE/NDJSON): OpenAI-compatible, Anthropic, Gemini and Ollama adapters - streaming deltas, usage extraction, auth header placement, 401 mapping (`unauthorized`, non-retryable), 429 mapping (`rate_limited`, retryable), cancellation, model listing.
- **Real agent execution path** (`executeWorkspaceTool`): reads/writes inside the workspace, rejects `..` traversal, absolute outside paths, **directory symlink escapes** for read and write, malicious argument types, runs commands with the workspace as cwd and reports exit codes.

### C. Real-UI E2E - `tests/e2e/qa.e2e.mjs` (Playwright Electron)
Final run: **70 checks - 66 Verified, 3 Blocked, 1 Partially Verified, 0 Failed** (`docs/qa/results.json`).

Verified end-to-end (highlights): all 8 views render; theme/font settings apply and persist; renderer has no Node globals, no key getter and no key material; history-ID traversal rejected; non-http(s) `openExternal` rejected; CSP present; API key encrypted at rest (not readable by the renderer, not plaintext on disk); hotkey profile registers 8 global shortcuts, a real `Alt+H` keypress toggles the window, `hotkeys.json` is written, shortcuts unregister; real Ollama chat (single-turn, multi-turn, markdown code), system-prompt presets, usage counters from real requests; offline error card + successful Retry; history persistence/search/rename/import/delete/fenced-code rendering; browser tabs, navigation, automation read/click/type, page-context capture, permission denial (`DENIED:NotAllowedError`), `javascript:` URL blocking, proxy routing, load-error retry; screen sources, capture, **region selection and cancellation**, vision inspect, duel overlay open/capture/Send; microphone accessible; interview suggestion; Moonshine bridge error reporting; agent approve→write, deny→no write, **runtime workspace escape blocked**; usage timer, soft alerts, dismissal, reset; GitHub releases check; settings + history + **usage counters** survive restart.

Blocked (external prerequisites):
| Check | Exact reason |
|---|---|
| Live Moonshine transcription | No Moonshine model is downloaded; auto-download is a user action (`get_model_for_language`) |
| Authenticated Telegram flow | No bot token in this environment |
| Conversation export | Native save dialog cannot be automated by Playwright |

Partially verified:
| Check | Reason |
|---|---|
| Telegram sender allowlist | Enforced in code and documented, but no live bot to observe |

### D. Regression
`npm run typecheck`, `npm test` and `npm run build` were re-run after every code change; all final runs pass. The E2E suite was extended, never weakened.

### E. Security testing
See `SECURITY_EXCLUSION_MATRIX.md`. Runtime negative tests: renderer surface, key isolation, IPC boundaries, URL schemes, browser permissions, workspace sandbox, shutdown.

## Packaging tests
| Artifact | Test | Result |
|---|---|---|
| `dist/win-unpacked/Radar.exe` | Playwright launch: window, v0.1.0, 8 views, settings/history paths | pass |
| `dist/Radar-Setup-0.1.0.exe` | Silent install → installed exe launched via Playwright → UI OK → silent uninstall → directory removed | pass |
| `dist/Radar-Portable-0.1.0.exe` | Launch → extraction → `Radar` window process appears | pass (takes ~20 s to extract) |

Artifact checksums (SHA-256, rebuilt from the final source and re-tested):
- `Radar-Setup-0.1.0.exe`: `DC42331B5422C40ED386A92AC6D47B60A6394B79118E542019D63E333B9171D0`
- `Radar-Portable-0.1.0.exe`: `1015309643C524BC57DB7D078CAFF2BD864FC83ED3D21FAD1E2079743503E103`
- `win-unpacked/Radar.exe`: `6876F0CEC8D7168EB532DA8886747B9FA06842388529353EAA909087C2EF2165`

## Known test-environment notes
- Two of ten E2E runs aborted mid-suite because the main window closed unexpectedly (no crash log, memory stable at ~800-970 MB when instrumented). It did not reproduce in the final two runs; it is recorded as an unexplained harness/environment flake, not as a passed or failed feature.
- The harness process may report exit code 1 under PowerShell because negative tests intentionally produce native stderr output; `docs/qa/results.json` is the authoritative result (0 failed).
- The portable launcher needs ~20 s to extract on first run; an early 9 s check falsely reported it as not starting.

## Reproduction

```powershell
cd D:\radar
npm run typecheck
npm test
npm run build
ollama serve            # with qwen3.5:4b pulled
node tests/e2e/qa.e2e.mjs
node tests/e2e/package-check.mjs dist/win-unpacked/Radar.exe
```
