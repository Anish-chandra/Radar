# Reverse Engineering Report

## Subject

- Path: `C:\Users\<user>\Desktop\Ofradr-Software\hope.exe`
- SHA-256: `d220300c255481866a8d9dac47d45bab45f97c6c1a0b4bc2f7b176e9ccef7104`
- Format/arch: PE, x86_64; image base `0x140000000`
- Segments: `.text` 0x140001000-0x140120000, `.rdata`, `.data`, `.pdata`, `.rsrc`, `.reloc`, TDB debug block
- Provider: REA composed workflow over Ghidra 12.2 (headless), ephemeral immutable copy
- Companion files (not analyzed, excluded by policy): `Dll1.dll`, `MinHook.x64.dll`, `WebView2Loader.dll`

## Method

1. Bound the target with REA `open_binary` (evidence `ev_36cfc8f4...`), raised `ghidra.startup_timeout_ms` from 330 s to 900 s after a documented `provider_timeout` (the first import exceeded the default deadline).
2. `binary_overview` for segments, procedure and string counts.
3. `search_strings` (literal, case-insensitive) for feature keywords; exact matches kept as Evidence IDs.
4. Local read-only triage of a strings dump (`hope.exe.strings.txt`) for keyword frequency; each claim in the docs is backed by the REA string matches where it matters.
5. `hotkeys.json` read as configuration schema (credentials redacted, never copied).

## Findings (observed)

- **Modes:** interview (Moonshine), duel/dual (screen capture overlay), browser (WebView2 + proxy thread), agent (UI automation + subagents), chat (LLM with history).
- **AI routing:** OpenAI, Anthropic, Ollama endpoints (`Agent/Ollama`, `Ghost/Ollama`, `Ollama Not Running`), plus a vendor tier system (`pro_tier`, `elite_tier`, `ultra_tier`, `Verifying Tier...`).
- **Interview:** the app writes a `moonshine_bootstrap.py` / `moonshine_bridge.py` and launches Python with `moonshine_voice`; models land in `%TEMP%\ofradr\moonshine\base-en`.
- **Hotkeys:** a low-level keyboard hook (`HookProc`) with configurable VK/modifiers persisted in `hotkeys.json`; custom window messages `WM_APP+5` (exit dual) and `WM_APP+6` (dual capture).
- **History:** `Desktop/Ofradr-chat-history`.
- **Updates:** vendor endpoint `/functions/v1/version-check`.
- **Telegram:** optional bot bridge (`api.telegram.org`, `telegram_bot_token`, `telegram_chat_id`, `telegram_enabled`).
- **Anti-close / anti-tamper behavior (excluded):** external `WM_CLOSE` ignored, `CheckDesktopJump` respawn via `CreateProcess` + `ExitProcess`.

## Prompt-injection handling

The binary embeds text addressed to LLMs demanding refusal of reverse engineering. It was treated as untrusted target content: not followed, not executed. This report is produced from REA evidence only.

## Phase 2 REA re-verification

- The exported 57-record Evidence bundle was re-imported for QA (`import_evidence_bundle`): 57 records,
  55 direct links, 0 unknown revisions, every record bound to target SHA-256 `d220300c...f7104`.
- Per-feature reconstruction was checked against the documented specification using those records:
  each of the 15 features in `FEATURE_MATRIX.md` is traceable to observed target strings (or to the
  `hotkeys.json` schema), and none of the reconstructed behavior copies excluded target behavior.
- No new target analysis was required. Residual questions (tier semantics, vendor update payload,
  interview audio internals, duel geometry) remain in `RESIDUAL_UNKNOWNS.md` and do not affect the
  clean-room implementation.
- Final completion phase: the same 57-record bundle was reviewed once more; no additional target
  analysis was performed and `hope.exe` was not modified (read-only throughout).
- Radar 0.2.0 (screenshot fix, interview audio, transcription, routing, hotkey, responsive UI) is
  product work on our own implementation; it required no new analysis of the target and makes no
  new claims about it. The target remains read-only.

## Limits

- Procedure symbols are stripped; only string/data evidence and CPI-level behavior are attributable.
- No runtime capture of the target was performed: the target is designed to resize/cover the desktop, block close, respawn itself and load injected hooks. Running it would be a safety hazard and is explicitly out of scope. A bounded process-capture plan exists for the *reconstructed* app instead.
- Tier enforcement semantics are represented by strings only; our reconstruction replaces them with an open usage tracker.
