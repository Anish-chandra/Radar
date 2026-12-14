# Radar 0.2.0 - Final Implementation Report

Date: 2026-12-14 · Project: `D:\radar` · Version: 0.2.0
Target under reconstruction: `hope.exe` (read-only, never executed by this project).

Status labels used: **IMPLEMENTED**, **VERIFIED**, **PARTIALLY VERIFIED**, **BLOCKED**, **FAILED**.

## 0. Baseline and preservation

- `git status --short`: **not a git repository** in `D:\radar` (no VCS metadata exists). No user changes were reset, stashed or overwritten.
- Baseline before changes: typecheck pass, 57 unit tests pass, previous E2E 70 checks / 0 failed.
- The actual stack of this project is Electron + React + TypeScript + Vite (electron-vite) with custom CSS, React state and a JSON history store. It does **not** use Tailwind, Zustand or SQLite, and those were not introduced: the existing architecture was preserved (`ARCHITECTURE.md`).
- Ofradr's `hope.exe` was not used, modified or executed in this phase.

## 1. Screenshot capture bug - root cause and fix

**Root cause (observed in `src/main/dual-service.ts`):**
1. `sources()` returned every window, including Radar's own windows, so Radar itself was offered as a capture target.
2. `capture()` with no selection did `sources.find(s => s.id.startsWith('screen')) ?? sources[0]` - the first screen in enumeration order (not necessarily the primary display) and, if no screen matched, an arbitrary window (possibly Radar's).
3. Every thumbnail was requested at a hard-coded cap of 2560x1440 regardless of the display resolution and DPI scale, so captures were rescaled and could change aspect.
4. A selected source that disappeared produced a silent empty/failed capture, and the UI had no capture indicator.

**Exact fix (`dual-service.ts`):**
- Radar's own windows are excluded from the picker using `BrowserWindow.getMediaSourceId()`; an explicit request for one is rejected with "Radar's own windows cannot be captured."
- With no selection the target is the **primary display's** screen source (`display_id === String(primaryDisplay.id)`), falling back to any screen.
- The thumbnail is requested at the display's **physical** size (`display.size * display.scaleFactor`), preserving native resolution and aspect ratio; window captures request a large bound and keep their aspect.
- The capture result now carries `width`/`height`; the picker groups "Desktop / displays" and "Application windows" with display size in the label.
- A selected source that disappears raises a clear error; cancellation paths return cleanly.
- The UI shows a `capturing` indicator and a "Captured <source> (WxH) at HH:MM:SS" status.

**Verification:** E2E - Radar windows excluded (VERIFIED), default capture targets the desktop at native resolution (VERIFIED), explicit self-capture rejected (VERIFIED), invalid/disappeared source handled (VERIFIED), preview dimensions/aspect correct (VERIFIED), Dual Mode receives the image (VERIFIED), region cancel (VERIFIED).

## 2. Audio architecture (Interview)

**Renderer (`InterviewAudioTab.tsx`, `shared/audio.ts`):**
- One `AudioContext` at 16 kHz. Each source gets its own `MediaStreamSource -> ScriptProcessorNode` pipeline; streams are never merged before attribution.
- Microphone: `getUserMedia({audio:{deviceId}})`.
- Interviewer: Windows **system loopback** through Electron desktop capture - `getUserMedia` with `chromeMediaSource: 'desktop'` on a screen source, then the video track is dropped and only the audio track is kept. This uses Electron's existing capability, so **no native C++/WASAPI addon is needed** and the architecture is unchanged.
- Per-source energy segmentation: RMS, configurable silence threshold (1.0 / 1.8 / 2.5 / 3.5 s), speech-start detection, min utterance 400 ms, max 15 s, trailing-silence flush, empty-buffer handling.
- Each utterance is converted to **16 kHz mono 16-bit PCM WAV** and sent as base64 over IPC. Processing runs in the Web Audio callback, not on the React render path.
- Lifecycle: start/pause/resume/stop, device-disconnect listener (`devicechange`), tracks stopped, nodes disconnected, contexts closed on stop and on unmount.

**Main (`interview-service.ts`, `transcription-client.ts`):**
- Whisper-compatible multipart upload, language mapping, 60 s request timeout, typed errors, retry with backoff, empty/malformed response rejection.
- Provider chain: selected provider, plus the other **only** when the user enabled "Allow fallback" (prior consent). A notice is logged when a fallback happens.
- Deduplication: identical consecutive transcripts within 20 s are dropped; auto-answer has a 3 s cooldown and a last-question check.
- Rolling answer context (last 8 messages) and an optional candidate profile.

**Supported audio devices:** every Windows audio input exposed by `enumerateDevices` for the microphone; the default Windows output device for loopback. On this machine 1 microphone input (Realtek) was enumerated and mic access was VERIFIED.

## 3. Transcription providers

| Provider | Status | Notes |
|---|---|---|
| Groq Whisper (`api.groq.com/openai/v1/audio/transcriptions`) | IMPLEMENTED, mock-tested | Default model `whisper-large-v3-turbo`; needs the Groq key (encrypted store) |
| OpenAI Whisper (`api.openai.com/v1/audio/transcriptions`) | IMPLEMENTED, mock-tested | Reuses the existing OpenAI key; default model `whisper-1` |
| Gemini | NOT SUPPORTED | The existing Gemini adapter is chat-only; no supported transcription endpoint is implemented |

Live provider calls are **BLOCKED** in this environment (no API keys). Automated tests use a local mock HTTP server - they do not count as proof of live provider behavior.

## 4. Interviewer-only automatic AI answers

- `shared/interview-routing.ts` (pure, unit-tested): `shouldAutoAnswer(source, text, autoAnswers, lastSubmitted)` - true only for `interviewer`, non-empty, non-filler, non-duplicate.
- Interviewer utterance: transcribe -> `[Interviewer]` log entry -> submit to Radar's existing `AiService` (same chat engine) -> answer shown in the Interview **Chat** tab and kept in context.
- User microphone utterance: transcribe -> `[You]` log entry only. It never submits an AI question.
- Source attribution comes from the separate capture pipelines, so the mic can never be mistaken for loopback.
- Auto-answers can be disabled with a checkbox; when dual-source is off the single-source routing is explicit in the UI.

Verification: routing rules (UNIT VERIFIED), source separation and answer generation are **PARTIALLY VERIFIED** - they are exercised by unit tests and the real Ollama answer path, but not with real speech into the loopback device.

## 5. Global hotkey

- `Ctrl+Shift+L` is the default for the new `recordToggle` action in all three profiles; it is registered through the existing `globalShortcut` manager and persisted in `settings.json` + `hotkeys.json`.
- Behavior: starts recording when idle, stops when recording (including while paused), switches to Interview and shows the status.
- On this machine `Ctrl+Shift+L` is already owned by another application, so Radar reports the registration failure and lists it as a conflict (VERIFIED conflict reporting). Dispatch was VERIFIED by rebinding to a free combination (`Alt+Shift+F9`): the keystroke reached the app and triggered the record path.
- Configurable/disable-able in Settings -> Hotkeys; shortcuts are released on exit.

## 6. UI changes

- Radar's existing icon (`build/icon.png`, an original radar-scope design) is now used in the sidebar, window icon and packaged executable; the app title is unchanged.
- Responsive shell: collapsible icon rail at <= 980 px, compact spacing at <= 720 px, one-column cards, scrollable tables/logs, wrapped controls, capped message width.
- Minimum window size reduced from 940x620 to **720x480**; the native Windows frame keeps resize/maximize/minimize/close working.
- Interview is now a `Chat | Audio` tabbed view; the legacy Moonshine/Web Speech/manual bridge moved into a collapsible section to preserve it.
- New Audio tab, transcription log styles, answer feed, capture status, hotkey conflict display, disable button.
- Settings -> **AI Instructions**: three per-mode profiles (Ask AI / Audio / Interview Mode) with enable toggle, preset selector, bounded editor (4000 chars), character count, Save, Reset to default, saved-state indicator and a resolved-prompt preview.

## 6a. AI Instructions (per-mode custom instructions)

- Model: `InstructionProfile {enabled, text, presetId}` for `ask`, `audio`, `interview`, persisted in `settings.json` and validated over IPC (`sanitizeInstructions`, 4000-char bound, control characters stripped).
- Resolver (`shared/instructions.ts`) selects **exactly one** profile per request. Order: base system prompt -> provider requirements -> selected user profile -> application safety guard (always last).
- Integration: Ask AI in `AiService.streamChat`; Interview Mode in interviewer auto-answers and manual suggestions; Audio in the new AI transcript cleanup (`InterviewService.cleanTranscript`, derived view only - the source transcript is never modified).
- Verification (E2E, real `qwen3.5:4b`): each profile's marker token appears only in its own request type, the other profiles' markers never leak, a disabled profile is ignored, and profiles survive a restart. UI save/preview/reset/persistence are checked separately.

## 7. Responsive viewport results (E2E, real window resize)

| Viewport | Horizontal overflow | Sidebar | Other |
|---|---|---|---|
| 800x600 | none (VERIFIED) | 68 px rail | chat composer usable, audio controls usable |
| 1024x768 | none (VERIFIED) | 190 px | - |
| 1280x800 | none (VERIFIED) | 190 px | - |
| 1600x900 | none (VERIFIED) | 190 px | - |
| 1920x1080 | none (VERIFIED) | 190 px | - |

## 8. Release artifacts

| Artifact | Path | SHA-256 |
|---|---|---|
| Production executable | `dist\win-unpacked\Radar.exe` | `F98B80F71D80FC817378FD2DA49A57D35DEFED0087364D2A0DEBD408F76DEDF2` |
| Windows installer (NSIS) | `dist\Radar-Setup-0.2.0.exe` | `2298D19C9873511D28902E3052E256076A3DA5B47B4D124E2BBF1EC157A8F673` |
| Portable | `dist\Radar-Portable-0.2.0.exe` | `9EA15EFB32A5B2D8A87DAD218A052CDF4352553375E7CB1D5C4063665DB0F927` |

(The 0.2.0 artifacts were rebuilt after AI Instructions was added; the hashes above are the final ones. The installer and portable were re-verified after the rebuild.)

The 0.1.0 installer and portable builds are preserved in `dist\`.

## 9. Remaining limitations

- **BLOCKED:** live transcription through Groq/OpenAI (no API keys); live Moonshine transcription (no model downloaded; `moonshine_voice` itself is installed and the bridge is verified); authenticated Telegram.
- **PARTIALLY VERIFIED:** system-loopback capture with real speech (no automated playback/speech source); interviewer-triggered answer with real speech; agent write flow (model-dependent; it was VERIFIED in earlier runs and PARTIAL in the final run).
- `Ctrl+Shift+L` conflicts with another application on this machine.
- Builds are unsigned (no code-signing certificate).
- An intermittent E2E window close (3 of ~12 runs, no JS caller in the stack trace, app exits 0) remains unexplained; it never reproduced in the final run.
- The agent `run_command` executor is bounded by user approval, not an OS sandbox.

## 10. Files modified / added in 0.2.0

Added: `src/shared/audio.ts`, `src/shared/interview-routing.ts`, `src/main/transcription-client.ts`,
`src/renderer/src/components/InterviewAudioTab.tsx`, `src/renderer/src/assets/icon.png`,
`src/renderer/src/assets.d.ts`, `tests/audio.test.ts`, `tests/interview-routing.test.ts`,
`tests/transcription-client.test.ts`, `tests/e2e/package-check.mjs`, `docs/qa/*`,
`docs/RADAR_0_2_0_*.md`.

Modified: `package.json`, `electron-builder.yml`, `src/shared/{types,defaults,ipc,api}.ts`,
`src/main/{index,dual-service,interview-service,hotkeys,hotkey-file,settings-store,agent-service}.ts`,
`src/preload/index.ts`, `src/renderer/src/{App.tsx,styles.css}`,
`src/renderer/src/components/{InterviewView,DualView,SettingsView}.tsx`, `tests/agent.test.ts`,
`tests/e2e/qa.e2e.mjs`.

## 11. Acceptance criteria

| Criterion | Status |
|---|---|
| Screenshot selects the intended desktop/window instead of Radar | VERIFIED |
| Dual Mode receives the correct screenshot | VERIFIED |
| Interview Audio can capture the selected sources | PARTIALLY VERIFIED (mic verified; loopback path implemented, no speech source to test) |
| Real speech transcribed with a configured provider | BLOCKED (no API key / no Moonshine model) |
| Interviewer speech triggers AI responses | PARTIALLY VERIFIED (routing and AI answer path verified; not with real speech) |
| User microphone speech does not trigger automatic answers | VERIFIED (routing rules, unit tests) |
| Recording is visible and user-controlled | VERIFIED (indicator, controls, privacy gate) |
| Global hotkey works | PARTIALLY VERIFIED (default conflicts on this machine; dispatch verified after rebind) |
| Audio resources clean up | VERIFIED (stop/unmount closes nodes, tracks and contexts) |
| Interface responds to resizing | VERIFIED (5 viewport sizes) |
| Existing Radar features remain functional | VERIFIED (full regression E2E) |
| AI Instructions: 3 independent profiles, persistence, correct routing, disable, no leakage | VERIFIED (E2E markers with the local model + 9 unit tests) |
| Automated regression tests pass | VERIFIED (80 unit tests; 91 E2E checks, 0 failed) |
| Installer and portable builds launch | VERIFIED (0.2.0 installer install -> launch -> uninstall; portable window). The packaged build was also checked for the new features: screen capture `1920x1080 screen:0:0`, 68 px rail at 800x600, the Interview Audio tab and the three AI Instructions profiles. |
