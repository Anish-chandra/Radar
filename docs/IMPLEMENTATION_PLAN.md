# Implementation Plan

## Phase 0 - Evidence & docs
- [x] Bind `hope.exe` in REA, record SHA-256 and inventory.
- [x] Feature keyword evidence across the binary.
- [x] Read `hotkeys.json` schema (credentials redacted).
- [x] Tracking docs created.

## Phase 1 - Scaffold
- [x] `package.json`, `electron-vite` config, TypeScript configs.
- [x] Shared types + IPC channel map.
- [x] Main window, preload bridge, React shell with navigation.
- [x] Settings store + secrets vault.

## Phase 2 - Core services
- [x] Provider adapters (OpenAI-compatible, Anthropic, Gemini, Ollama).
- [x] Streaming AI service, abort, retry/backoff, usage tracking.
- [x] History store (JSON, search/rename/export/import).
- [x] Hotkey manager with three profiles.
- [x] Error taxonomy + renderer error card.

## Phase 3 - Feature views
- [x] AI Chat (streaming markdown).
- [x] Browser mode (WebContentsView tabs, page context, proxy, automation panel).
- [x] Interview mode (Moonshine bridge / Web Speech fallback / manual, suggestions).
- [x] Agent mode (planner, sandboxed tools, approvals).
- [x] Dual mode + duel overlay + desktop capture.
- [x] Telegram remote (opt-in).
- [x] Updates (local badge + own GitHub releases check).

## Phase 4 - Initial verification
- [x] `npm run typecheck`
- [x] `npm run build`
- [x] `npm test` (24 tests)
- [x] Electron smoke launch of the built app (bounded capture, no target execution).
- [x] Fill `VERIFICATION_REPORT.md` and `RESIDUAL_UNKNOWNS.md`.

## Phase 5 - Full functional QA (Phase 2 of the QA request)
- [x] Read all eight documents; review the 57-record REA evidence bundle.
- [x] Independent code review of all 15 features.
- [x] Build a real-UI E2E harness (Playwright Electron) - `tests/e2e/qa.e2e.mjs`.
- [x] Real Ollama inference tests (`qwen3.5:4b`), browser, proxy, permissions, agent, dual, hotkeys, history, restart.
- [x] Security testing (renderer surface, key storage, IPC boundaries, URL schemes, workspace sandbox).
- [x] Fix defects found: settings dictionary merge, connect timeout, browser permissions, URL allowlist, history id validation, settings patch sanitization, quit-time teardown.
- [x] Re-run full E2E until green: 60 checks, 0 failed.
- [x] Update docs (`QA_REPORT.md`, `FEATURE_MATRIX.md`, `VERIFICATION_REPORT.md`, `RESIDUAL_UNKNOWNS.md`, `ARCHITECTURE.md`, `FEATURE_SPECIFICATIONS.md`, `REVERSE_ENGINEERING_REPORT.md`, `CHANGELOG.md`).
- [x] Closed spec deviations: system-prompt presets, Dual region selection, overlay Send, canonical `hotkeys.json` (+migration/conflicts/disable), usage alerts + persistence.
- [x] Security: symlink-aware agent sandbox with adversarial integration tests.
- [x] Packaging: NSIS installer + portable build + original icon; install → launch → uninstall verified.
- [x] Final reports: `FINAL_PRODUCT_REPORT.md`, `FINAL_TEST_REPORT.md`, `SECURITY_EXCLUSION_MATRIX.md`, `USER_GUIDE.md`, `INSTALLATION_GUIDE.md`.
- [ ] Cloud/Telegram/live-Moonshine flows (blocked by missing keys, token, model).

## Phase 6 - Radar 0.2.0
- [x] Screenshot capture root-cause fix (self-exclusion, primary display, native size, source groups, status).
- [x] Interview Audio tab (dual-source loopback + mic, devices, pause/resume, indicator, silence/language, transcript log).
- [x] Groq/OpenAI Whisper transcription client + explicit fallback consent.
- [x] Interviewer-only automatic AI answers (existing chat engine, context, profile).
- [x] `Ctrl+Shift+L` record toggle with conflict reporting.
- [x] Responsive UI, branding, `720x480` minimum window.
- [x] New unit/integration/E2E tests (80 unit, 91 E2E).
- [x] Version 0.2.0 packaging (installer + portable) with the 0.1.0 artifacts preserved.
- [x] `RADAR_0_2_0_FINAL_REPORT.md`, `RADAR_0_2_0_TEST_REPORT.md`, `RADAR_0_2_0_SECURITY_REVIEW.md`.
