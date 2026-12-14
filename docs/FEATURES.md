# Features

This page is a quick index. The authoritative behavior descriptions are in
[FEATURE_SPECIFICATIONS.md](FEATURE_SPECIFICATIONS.md) and the measured status is in
[FEATURE_MATRIX.md](FEATURE_MATRIX.md) / [RADAR_0_2_0_TEST_REPORT.md](RADAR_0_2_0_TEST_REPORT.md).

## Core

| # | Feature | Status (0.2.0) |
|---|---|---|
| 1 | AI Chat - streaming, multi-turn, Markdown/code, presets, stop, retry | Implemented, partially verified (cloud auth blocked) |
| 2 | Browser - WebContentsView tabs, navigation, context capture, proxy, automation, permissions | Verified |
| 3 | Interview - Chat/Audio tabs, dual-source capture, Whisper/Moonshine, suggestions, interviewer-only auto answers | Implemented, partially verified (live transcription blocked without keys/model) |
| 4 | Agent - planning, workspace tools, approvals, denial, sandbox | Implemented, partially verified (model-dependent E2E) |
| 5 | Dual - screen/window/region capture, vision inspect, overlay | Verified |
| 6 | Hotkeys - 3 profiles, custom bindings, conflicts, `Ctrl+Shift+L` record toggle | Implemented, partially verified (conflict on the test machine) |
| 7 | Providers - OpenAI, Anthropic, Gemini, DeepSeek, OpenRouter, Ollama; Groq/OpenAI Whisper | Implemented, partially verified (no cloud keys here) |
| 8 | Chat history - JSON store, search, rename, delete, export, import | Implemented, partially verified (native export dialog) |
| 9 | Settings - appearance, paths, interview, browser, telegram, updates, alerts | Verified |
| 10 | Usage tracker - timer, messages, tokens, per provider, alerts, reset, persistence | Verified |
| 11 | Error handling & retry - typed errors, cards, retry | Implemented, partially verified |
| 12 | Updates - version badge, own GitHub releases check | Verified |

## Extras

- **AI Instructions** (0.2.0): three independent profiles (Ask AI, Audio, Interview Mode) with a
  central resolver - verified per-mode routing, isolation, disable and restart persistence.
- **Telegram remote** (opt-in, off by default): blocked in tests without a bot token.
- **Transcript cleanup**: AI-derived readable copy; the source transcript is preserved.

## Safety boundaries

No tier gating, no session cutoffs, no hidden capture, no injection or process respawn, no vendor
update servers. See [SECURITY_EXCLUSION_MATRIX.md](SECURITY_EXCLUSION_MATRIX.md).
