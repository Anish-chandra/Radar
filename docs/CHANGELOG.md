# Changelog

## [0.2.0] - 2026-12-14
### Added
- Screenshot capture source picker: desktop/window distinction, Radar self-exclusion, native-resolution captures, multi-monitor/DPI-aware sizing and visible capture status.
- Interview **Audio** tab: dual-source capture (system loopback + microphone), device selection, pause/resume, recording indicator and duration, silence-threshold and language settings, timestamped `[Interviewer]` / `[You]` transcript log.
- Whisper transcription client for Groq and OpenAI (multipart WAV upload, language mapping, retry, typed errors) with explicit fallback consent and no silent provider switching.
- Interviewer-only automatic AI answers through the existing chat engine, with rolling context and an optional candidate profile.
- `Ctrl+Shift+L` record toggle (configurable, disableable, conflict-reporting).
- Responsive UI: collapsible sidebar rail, adaptive layout, `720x480` minimum window, Radar logo in the sidebar/window/package.
- AI Instructions: three independent per-mode profiles (Ask AI, Audio, Interview Mode) with presets, enable toggles, character limits, preview, and a centralized resolver that applies exactly one profile per request after the base prompt and before the safety guard.
- AI transcript cleanup in the Interview Audio tab (derived view only; the source transcript is preserved).
- Playwright Electron QA harness and Windows packaging (`electron-builder` NSIS + portable).

### Changed
- Moonshine bridge updated to the installed `moonshine_voice` API (`add_audio(List[float])`, `on_line_completed`).
- `hotkeys.json` now includes `recordToggle`; registration summaries report conflicts; bindings can be disabled.
- Agent plan parser recovers bare tool items and tool calls embedded in step text.
- Windows packaging ships the original Radar icon.

### Fixed
- Settings deep-merge dropped new keys in nested dictionaries (provider model selection could not be saved).
- Screenshots could target Radar itself or the wrong display, and were rescaled to a fixed `2560x1440` cap.
- Provider requests could wait forever on a dead endpoint (120 s connect timeout).
- Cold local models timed out after 30 s (now 120 s).
- Embedded browser granted default web permissions; camera, mic, geolocation, notifications etc. are now denied.
- `javascript:` and `data:` URLs could be loaded in the embedded browser; navigation is scheme-allowlisted.
- Chat-history IPC accepted path-traversal conversation IDs; IDs are UUID-validated.
- Settings patches are runtime-sanitized (absolute paths, known providers, numeric clamps).
- Uncaught "Object has been destroyed" when quitting with browser views open.
- Moonshine bridge errors were overwritten by the process-exit status.

### Verified
- 90 unit tests, 101 real-UI E2E checks (96 Verified, 3 Blocked, 2 Partially Verified, 0 Failed), installer install→launch→uninstall, portable launch. See `RADAR_0_2_0_TEST_REPORT.md`.

### Removed
- Tier gating and session cutoffs (replaced by an open usage tracker).
- Injection/respawn/close-blocking behavior (never implemented).

## [0.1.0] - 2026-12-14
### Added
- Reverse-engineering evidence pass over `hope.exe` (REA/Ghidra) and tracking docs.
- Clean-room Electron + React + TypeScript reconstruction of Ofradr's user-facing feature set:
  AI Chat, Browser, Interview, Agent, Dual/Duel overlay, Hotkeys, Providers,
  Chat History, Settings, Usage Tracker, Error/Retry, Updates, Telegram Remote,
  Browser Proxy/Automation.
### Verified
- Typecheck, production build, 24 unit tests and a bounded Electron smoke launch (see `VERIFICATION_REPORT.md`).
