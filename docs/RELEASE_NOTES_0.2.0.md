# Radar 0.2.0 — First Public Release

Radar is a Windows desktop AI assistant combining AI chat, browser workflows, interview assistance, and agent capabilities in one application.

## Features

- AI Chat and provider management
- Embedded Browser Mode
- Interview Mode and Interview Audio
- Agent Mode and Dual Mode
- AI Instructions profiles
- Chat history and usage tracking
- Keyboard shortcuts and application settings
- Error handling and retry support

## System requirements

- Windows 10 or Windows 11
- x64 application architecture
- Internet connection and provider credentials for cloud-based AI features

## Downloads

**Radar-Setup-0.2.0.exe**

Standard Windows installer.

**Radar-Portable-0.2.0.exe**

Portable Windows distribution.

**SHA256SUMS.txt**

SHA-256 checksums for verifying the release executables.

## Security and transparency

- Windows binaries are unsigned. Windows SmartScreen may display a warning.
- Radar uses a Bring Your Own Key (BYOK) approach for supported AI providers.
- Cloud-based features require the relevant provider credentials.
- Some integrations require additional configuration, credentials, or downloaded models.
- This application does not claim to provide an OS-level security sandbox.

## Verification

- TypeScript typecheck: passed.
- Unit tests: 90/90 passed.
- End-to-end checks: 101 total.
  - 97 verified.
  - 3 blocked by unavailable external dependencies or native dialogs.
  - 1 partially verified.
  - 0 failed.

Some live cloud transcription, Moonshine model, and Telegram integration flows remain unverified without their required credentials or models.

## Build provenance

Release assets were built and verified from commit:

`ad35838de05a60ed44271457fb0cb8a1bd2863d3`

The immutable `v0.2.0` tag points to commit `3e6038f4f662e560cabc16c8a5e14d72484e4a0a`.

The build commit contains documentation, CI, testing, and packaging changes after the tagged commit. Runtime application source changes between these commits are comments only. The packaging configuration excludes unnecessary TypeScript incremental-build metadata.

## SHA-256 checksums

**Installer**

`A79C0023903DBB73C2432B14C0C5BC665EEA089C263FCF656A2FADD0DFAEA1F9`

**Portable**

`775F1C2DB0CD6853F19B56052407B34E94E7EA48371B1529014ABF419A5D07A8`

The included `SHA256SUMS.txt` provides the checksums for verification.

---

Thank you for checking out Radar. Feedback, bug reports, and contributions are welcome.
