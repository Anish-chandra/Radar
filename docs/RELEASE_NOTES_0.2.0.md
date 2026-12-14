# Radar 0.2.0

**First public release.** Radar is a local-first Windows desktop AI assistant built with Electron,
React and TypeScript. Every feature is unlocked: no subscription tiers, no session cutoffs.

## Highlights

- **AI Instructions** - three independent custom-instruction profiles (Ask AI, Audio, Interview
  Mode), each with enable/disable, presets, a 4000-character editor, character count, save/reset,
  and a preview of the resolved prompt. A central resolver applies exactly one profile per request,
  after the base prompt and before the safety guard.
- **Interview Audio** - dual-source capture (Windows system loopback + microphone) with separate
  pipelines, device selection, pause/resume, recording indicator and duration, silence threshold and
  language settings, and a timestamped `[Interviewer]` / `[You]` transcript log. Only interviewer
  speech can trigger an automatic AI answer.
- **Transcription** - Groq and OpenAI Whisper (BYOK) with multipart WAV upload, retry and typed
  errors; Moonshine local bridge via `moonshine_voice`.
- **Screenshot capture fix** - Radar's own windows are excluded, the primary display is the default
  target, captures are at native resolution/DPI, and source metadata is shown in the picker.
- **Responsive UI** - collapsible sidebar, adaptive layouts, `720x480` minimum window, and the Radar
  logo used throughout.

## Also included

AI Chat with streaming and Markdown, an embedded browser with page-context capture and proxy
support, an approval-gated agent confined to a workspace, screen/window/region capture with vision
inspection, duel overlay, global hotkeys, six chat providers plus Ollama, JSON chat history,
settings, a usage tracker with soft alerts, and GitHub Releases update checks.

## Security

- Keys are encrypted with the OS keyring and never exposed to the renderer.
- The embedded browser denies all web permissions and blocks `javascript:`/`data:` URLs.
- Agent file access is workspace-confined (symlink-aware); commands require explicit approval.
- No telemetry, no vendor update servers, no hidden capture.

See [SECURITY.md](https://github.com/Anish-chandra/Radar/blob/main/SECURITY.md) and
[docs/SECURITY_EXCLUSION_MATRIX.md](https://github.com/Anish-chandra/Radar/blob/main/docs/SECURITY_EXCLUSION_MATRIX.md).

## Verification

- Typecheck: pass. Unit/integration tests: 90 passed. Production build: pass.
- Real-UI E2E: 101 checks - 97 verified, 3 blocked, 1 partially verified, 0 failed.
- Windows installer: install, launch, and uninstall verified. Portable build: launch verified.

## Known limitations

- Live cloud transcription/chat needs your API keys (not tested without them).
- Live Moonshine transcription needs a downloaded model.
- Telegram remote needs your bot token (off by default).
- Conversation export uses a native dialog and is not covered by automated tests.
- `Ctrl+Shift+L` may conflict with another app (Radar reports the conflict).
- The builds are unsigned.

## Install

Download `Radar-Setup-0.2.0.exe` (installer) or `Radar-Portable-0.2.0.exe` (portable) below.
Requires Windows 10/11 x64. Free local AI needs [Ollama](https://ollama.com).

> These builds are **unsigned** (no code-signing certificate), so Windows SmartScreen may warn.
> Verify the checksums below after downloading.

## Checksums (SHA-256)

```
A79C0023903DBB73C2432B14C0C5BC665EEA089C263FCF656A2FADD0DFAEA1F9  Radar-Setup-0.2.0.exe
775F1C2DB0CD6853F19B56052407B34E94E7EA48371B1529014ABF419A5D07A8  Radar-Portable-0.2.0.exe
```

Verify in PowerShell: `Get-FileHash .\Radar-Setup-0.2.0.exe -Algorithm SHA256`

**Full changelog:** [CHANGELOG.md](https://github.com/Anish-chandra/Radar/blob/main/docs/CHANGELOG.md)
