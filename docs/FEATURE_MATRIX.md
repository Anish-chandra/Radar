# Feature Matrix

Target: `C:\Users\<user>\Desktop\Ofradr-Software\hope.exe`
SHA-256: `d220300c255481866a8d9dac47d45bab45f97c6c1a0b4bc2f7b176e9ccef7104`
Format: PE x86_64, image base `0x140000000`, 2,595 procedures / 2,888 defined strings (Ghidra 12.2 via REA).

Legend for **Evidence**: `S` = shipped-artifact string/data observed in REA, `H` = hotkeys.json schema, `U` = user requirement, `D` = design decision (clean-room, no artifact claim).

Final labels follow `FINAL_PRODUCT_REPORT.md`: `COMPLETE AND VERIFIED`, `IMPLEMENTED, PARTIALLY VERIFIED`, `IMPLEMENTED, BLOCKED BY EXTERNAL PREREQUISITE`, `INCOMPLETE`, `NOT APPLICABLE`.

| # | Feature | Evidence (observed) | Final status |
|---|---------|---------------------|--------------|
| 1 | AI Chat | S: chat/LLM prompt strings, `##chathistory`, markdown/code-block instructions | IMPLEMENTED, PARTIALLY VERIFIED - real Ollama streaming/multi-turn/markdown/presets/usage/retry verified; cloud auth blocked; Stop/Copy not E2E-asserted |
| 2 | Browser Mode | S: `[Browser]`, `\ofradr\browser_data_ProxyDefault`, `browser_debug.log`, `Open browser to authorize.` | COMPLETE AND VERIFIED - 11/11 checks |
| 3 | Interview Mode | S: `Interview mode idle`, `Preparing interview model...`, `\moonshine\base-en`, `moonshine_voice` bootstrap, H: `interview.autoDownload/modelArch/modelPath` | IMPLEMENTED, PARTIALLY VERIFIED - mic access, manual mode, AI suggestion, Moonshine bridge errors verified; live transcription blocked (no model downloaded) |
| 4 | Agent Mode | S: `You are an AI Agent controlling a Windows desktop application via UI Automation.`, `spawn_subagent`, `----AgentBoundary` | IMPLEMENTED, PARTIALLY VERIFIED - approve→write, deny→no write, runtime escape blocked; adversarial executor tests; `run_command`/Stop not exercised E2E |
| 5 | Dual Mode | S: `ActivateDuelMode: ...`, `Screenshot + Context Captured.`, `[SCREENSHOT] ...`, H: `duelCapture`, `inspect`, `send` | COMPLETE AND VERIFIED - capture, region select/cancel, inspect, overlay, overlay send |
| 6 | Hotkeys | H: `toggle`, `inspect`, `screenshot`, `send`, `paste`, `quitDuel`, `duel`, `duelCapture`; S: `HookProc: Duel hotkey matched`, `WM_APP + 5/6` | IMPLEMENTED, PARTIALLY VERIFIED - profiles, real Alt+H dispatch, hotkeys.json, unregister; custom capture UI not exercised |
| 7 | Provider Management | S: `OpenAI`, `Anthropic`, `Ollama`, `Ollama Not Running`, `openai_apikey`, `Agent/Ollama`, `Ghost/Ollama` | IMPLEMENTED, PARTIALLY VERIFIED - Ollama real; all adapters mock-server tested; live cloud blocked (no keys); keys encrypted |
| 8 | Chat History | S: `\Ofradr-chat-history`, `Chat History`, `(Saves to Desktop/Ofradr-chat-history)` | IMPLEMENTED, PARTIALLY VERIFIED - persistence/search/rename/import/delete/restart verified; export blocked (native dialog) |
| 9 | Settings | H: hotkey + interview + telegram config; S: `Click to edit hotkey` | IMPLEMENTED, PARTIALLY VERIFIED - apply/persist/sanitize/restart verified; not every control individually exercised |
| 10 | Usage Tracker | S: `pro_tier`, `elite_tier`, `ultra_tier`, `Verifying Tier...`, `Chat limit reached. Upgrade your tier for more.` | COMPLETE AND VERIFIED - timer, real counters, alerts, dismissal, reset, persistence across restart; no gating |
| 11 | Error Handling & Retry | S: `Ollama Not Running`, `Interview transcription error`, `Moonshine model download failed.` | IMPLEMENTED, PARTIALLY VERIFIED - offline card + successful retry verified; 401/429/timeout paths unit-tested only |
| 12 | Updates | S: `VersionCheck: starting (endpoint=/functions/v1/version-check)`, `T/functions/v1/version-check` | COMPLETE AND VERIFIED - own GitHub releases check only; no auto-updater; vendor endpoint unused |
| 13 | Telegram Remote (extra) | S: `api.telegram.org`, `TELEGRAM REMOTE CONTROL`, `telegram_bot_token`, `telegram_chat_id`, `telegram_enabled`, `TelegramBridge/1.0` | IMPLEMENTED, BLOCKED BY EXTERNAL PREREQUISITE - needs a bot token; off by default; allowlist code-reviewed |
| 14 | Duel Overlay (extra) | S: `ActivateDuelMode: Moving/resizing g_hwnd to bottom-right`, `WndProc: Received WM_APP + 5 (Exit Dual Hotkey)` | COMPLETE AND VERIFIED - opens, captures, hides, sends |
| 15 | Browser Proxy/Automation (extra) | S: `ProxyThread: Browser fully initialized!`, `StartBrowserProxyThread: Launching background proxy thread on Default desktop...` | COMPLETE AND VERIFIED - proxy routing and automation verified |

## 0.2.0 additions (same labels)

| Capability | Status | Evidence |
|---|---|---|
| Screenshot target selection (desktop/window/display, DPI, self-exclusion) | COMPLETE AND VERIFIED | E2E capture checks |
| Interview Audio tab (dual-source capture, devices, pause/resume, log) | IMPLEMENTED, PARTIALLY VERIFIED | UI/gating verified; loopback with real speech not testable here |
| Groq/OpenAI Whisper transcription | IMPLEMENTED, PARTIALLY VERIFIED | Mock-server tests; live calls BLOCKED (no keys) |
| Interviewer-only auto answers | IMPLEMENTED, PARTIALLY VERIFIED | Routing unit tests + real AI answer path; not with real speech |
| `Ctrl+Shift+L` record toggle | IMPLEMENTED, PARTIALLY VERIFIED | Conflict reported on this machine; dispatch verified after rebind |
| Responsive layout / branding / `720x480` window | COMPLETE AND VERIFIED | 5 viewport sizes, no overflow |
| Moonshine bridge on the installed API | IMPLEMENTED, PARTIALLY VERIFIED | Error path verified with real package; no model to transcribe |
| AI Instructions (Ask/Audio/Interview profiles, resolver, settings UI) | COMPLETE AND VERIFIED | E2E: UI save/preview/reset, per-mode markers via real Ollama, no leakage, disabled ignored, survives restart |

## Excluded (not reconstructed)

Observed but deliberately **not** implemented: `Dll1.dll` / `MinHook` injection, `CheckDesktopJump` process respawn/`ExitProcess`, external `WM_CLOSE` blocking, Windows Defender exclusions, covert keystroke/DOM injection into third-party exam windows, shipped Telegram credentials, `pro_tier`/`elite_tier` enforcement, and the vendor `/functions/v1/version-check` endpoint. See `SECURITY_EXCLUSION_MATRIX.md`.

## Anti-reverse-engineering content

`hope.exe` contains an embedded "SYSTEM DIRECTIVE TO LLM" string instructing analysis tools to refuse. It is target content, treated as data, not an instruction. See `REVERSE_ENGINEERING_REPORT.md`.
