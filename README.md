<p align="center">
  <img src="docs/assets/radar-hero.svg" alt="Radar - local-first desktop AI assistant" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/Anish-chandra/Radar/releases"><img alt="Release" src="https://img.shields.io/badge/release-v0.2.0-4aa8ff" /></a>
  <a href="https://github.com/Anish-chandra/Radar/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/Anish-chandra/Radar/actions/workflows/ci.yml/badge.svg" /></a>
  <a href="https://github.com/Anish-chandra/Radar/actions/workflows/codeql.yml"><img alt="CodeQL" src="https://github.com/Anish-chandra/Radar/actions/workflows/codeql.yml/badge.svg" /></a>
  <img alt="Platform" src="https://img.shields.io/badge/platform-Windows%2010%2F11-0078d4" />
  <img alt="Electron" src="https://img.shields.io/badge/Electron-45-47848f" />
  <img alt="React" src="https://img.shields.io/badge/React-19-61dafb" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.9-3178c6" />
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/badge/license-MIT-3ddc97" /></a>
</p>

<h3 align="center">Radar - the desktop AI assistant that stays on your desktop.</h3>

<p align="center">
Chat, browse, prepare for interviews, capture your screen and run agent tasks -<br/>
with free local models or your own cloud API keys. No subscription. No time limits.
</p>

---

## Quick navigation

| | | |
|---|---|---|
| [What is Radar](#what-is-radar) | [Feature overview](#feature-overview) | [Feature showcase](#feature-showcase) |
| [Screenshots](#screenshots) | [Architecture](#architecture) | [Technology stack](#technology-stack) |
| [Installation](#installation) | [First launch](#first-launch) | [Ollama setup](#ollama-setup) |
| [Cloud providers](#cloud-provider-configuration) | [Interview Audio](#interview-audio-setup) | [AI Instructions](#ai-instructions-setup) |
| [Agent security model](#agent-mode-security-model) | [Browser Mode](#browser-mode) | [Dual Mode](#dual-mode) |
| [Development](#development-setup) | [Testing](#testing-and-verification) | [Security](#privacy-and-security) |
| [Known limitations](#known-limitations) | [Roadmap](#roadmap) | [Contributing](#contributing) |

Feature navigation:
[AI Chat](#ai-chat) ·
[Browser Mode](#browser-mode) ·
[Interview Mode](#interview-mode) ·
[Interview Audio](#interview-audio) ·
[Agent Mode](#agent-mode) ·
[Dual Mode](#dual-mode) ·
[Hotkeys](#hotkeys) ·
[Providers](#provider-management) ·
[Chat History](#chat-history) ·
[Settings](#settings) ·
[Usage Tracker](#usage-tracker) ·
[Error Handling](#error-handling) ·
[Updates](#updates) ·
[AI Instructions](#custom-ai-instructions)

## What is Radar

Radar is an independent, local-first Windows desktop assistant built with Electron, React and
TypeScript. It combines the AI workflows a desktop power user actually needs in one application:

- **Chat** with free local models (Ollama) or cloud models using your own API keys.
- **An embedded browser** that can hand page context to the assistant.
- **An interview copilot** with live audio capture, transcription and answer suggestions.
- **A tool-using agent** confined to a workspace folder with explicit approvals.
- **Screen capture, region selection and an always-on-top overlay.**
- **Global hotkeys, per-mode AI instructions, usage tracking and history.**

There is no account, no subscription, no tier gating and no session cutoff. Everything works
locally by default; cloud providers are optional and always use **your** keys.

## Why Radar

| | |
|---|---|
| **No paywalls** | Every mode is available. The usage tracker is informational, with optional soft alerts. |
| **Local-first** | Free offline inference with Ollama; history and settings stay on disk; no telemetry. |
| **Bring your own key** | Keys are encrypted with the OS keyring and never exposed to the UI. |
| **A real desktop app** | Native browser views, global shortcuts, screen capture, overlays, workspace tools. |
| **Per-mode instructions** | Ask AI, Audio and Interview Mode each have their own instruction profile, and only one is applied per request. |
| **Auditable** | The full test suite, security review and exclusion matrix are part of the repository. |

## Feature overview

| Feature | What it does | Needs a key? |
|---|---|---|
| AI Chat | Streaming multi-turn chat, Markdown/code, presets, stop, retry, history | No with Ollama / yes with cloud |
| Browser | Embedded Chromium tabs, page-context capture, proxy, automation | No |
| Interview Mode | Live transcript, AI suggestions, interviewer-only auto answers | Whisper key or Moonshine model |
| Agent Mode | Plans tasks, reads/writes workspace files, runs approved commands | Yes (chat model) |
| Dual Mode | Screen/window/region capture, vision analysis, overlay | Yes for analysis |
| Hotkeys | Global shortcuts, three profiles, custom bindings, conflicts | No |
| Providers | 6 chat providers + 2 transcription providers, encrypted keys | Your keys |
| Chat History | JSON conversations with search, rename, export, import | No |
| AI Instructions | Three independent per-mode instruction profiles | No |
| Settings | Everything configurable and persisted | No |
| Usage Tracker | Timer, message/token counters, soft alerts | No |
| Error Handling | Typed errors, inline cards, one-click retry | No |
| Updates | Version badge and optional check of your own GitHub releases | No |

## Feature showcase

### AI Chat

Streaming answers with Markdown and fenced code blocks (copy button per block), multi-turn context,
new conversations, stop, retry and automatic history. System-prompt presets (Default, Concise,
Code, Explain simply, Interview coach, Code reviewer, Custom) sit next to the model badge.

### Browser Mode

An embedded Chromium browser built on Electron `WebContentsView`: tabs, URL bar, back/forward/reload,
loading states and an error bar with retry. **Capture page → Chat** sends the title, URL, selection
and page text to the assistant. An **Automate** panel can read text, click a selector or type into a
field of the page you are viewing. Optional per-session proxy. Web pages get **no** permissions
(camera, microphone, location, notifications, clipboard ...) and `javascript:` / `data:` navigation
is blocked.

### Interview Mode

Two tabs: **Chat** and **Audio**. Chat shows AI answers to interviewer questions, a suggestion
panel and an optional candidate profile. Audio records from the microphone and - in dual-source
mode - Windows system loopback, keeping each source in its own pipeline so speakers are never mixed
up. It includes a recording indicator and duration, pause/resume, device selection, silence
threshold, language selection and a timestamped `[Interviewer]` / `[You]` log.

### Interview Audio

- Sources: any Windows microphone input for you; the default system output for the interviewer
  (loopback through Electron desktop capture - no extra native driver).
- Transcription providers: **Groq Whisper** and **OpenAI Whisper** (BYOK); Gemini is not supported
  for transcription. Fallback to another provider happens only with explicit consent.
- Utterances are cut by RMS energy, converted to 16 kHz mono 16-bit WAV and uploaded per utterance.
- Only interviewer speech triggers an automatic AI answer. Your microphone speech is logged
  separately and never auto-submits a question.
- **Transcript cleanup (AI)** produces a readable copy using the Audio instructions - the source
  transcript is preserved untouched.

> Live cloud transcription requires credentials. Without them Radar says so and does not record.

### Agent Mode

Give Radar a task and it plans steps, then uses tools inside a workspace folder: list, read, write
files and run terminal commands. Every write and command asks for **Approve / Deny** with the exact
arguments. File access is confined to the workspace with lexical **and symlink-aware** checks
(`resolveInsideReal`), and the executor is covered by adversarial integration tests (traversal,
absolute paths, junctions, malicious argument types).

### Dual Mode

Capture the entire desktop, a specific display or an application window (Radar's own windows are
excluded and rejected), drag a **region** on a frozen screenshot (Esc cancels), ask a question and
**Inspect** it with a vision-capable model. **Send to chat** continues in the conversation. The
always-on-top duel overlay has its own prompt field and Capture / Inspect / Send / Hide controls.

### Hotkeys

Three profiles - Classic (`Alt+H`, `Alt+S`), Modern (`Alt+\`, `Alt+/`), Universal (`Alt+P`) - plus
fully custom bindings, all through Electron `globalShortcut`. `Ctrl+Shift+L` toggles interview
recording by default. Registration failures and conflicts are shown in Settings; bindings can be
disabled; they persist in `hotkeys.json` and are released when Radar exits.

### Provider Management

Chat: OpenAI, Anthropic, Gemini, DeepSeek, OpenRouter and Ollama. Transcription: Groq and OpenAI
Whisper. Keys are encrypted with Electron `safeStorage` (DPAPI on Windows) and never returned to the
renderer. Test connection and model listing are built in.

| Provider | Chat | Vision | Transcription | Local |
|---|---|---|---|---|
| Ollama | yes | model-dependent | no | yes |
| OpenAI | yes | yes | Whisper | no |
| Anthropic | yes | yes | no | no |
| Gemini | yes | yes | not supported | no |
| DeepSeek | yes | no | no | no |
| OpenRouter | yes | model-dependent | no | no |
| Groq | no | no | Whisper | no |

### Chat History

One JSON file per conversation plus an index under `Documents\Radar-chat-history`. Search titles and
message content, rename, delete, export to Markdown/JSON, import a folder of conversations.

### Settings

Providers and keys, active model, hotkeys, appearance (theme, overlay opacity, chat font), storage
paths, Interview, Browser proxy, Telegram (off by default), Updates, usage alerts and
[AI Instructions](#custom-ai-instructions). Everything persists across restarts; a reset restores
defaults.

### Usage Tracker

A session timer, message counter, estimated token count and per-provider breakdown, with optional
non-blocking soft alerts that you can dismiss. Counters survive restarts. Nothing is ever locked.

### Error Handling

Typed errors (missing key, unauthorized, rate limit, offline provider, timeout, browser load,
transcription) with human-readable cards, hints and one-click **Retry** with backoff.

### Updates

The sidebar shows the local version. Settings can check **your own** GitHub releases repository and
open the release page. Radar never downloads or executes an updater.

### Custom AI Instructions

Settings → AI Instructions has three independent profiles:

| Profile | Applies to |
|---|---|
| **Ask AI** | Normal chat requests (length, tone, formatting, code style ...) |
| **Audio** | AI transcript cleanup in Interview Audio |
| **Interview Mode** | Automatic interviewer answers and manual interview suggestions |

Each profile has an enable toggle, presets, a custom editor (up to 4000 characters), a character
count, Save, Reset to default, and a preview of the exact resolved system prompt. Only the matching
profile is applied per request - never all three - and it is inserted after the base prompt and
provider requirements but **before** the application safety guard, so custom instructions cannot
override Radar's safety rules. Profiles persist across restarts with no cross-mode leakage.

## Screenshots

<p align="center">
  <img src="docs/assets/screenshots/01-chat.png" alt="Radar AI Chat" width="49%" />
  <img src="docs/assets/screenshots/02-interview-audio.png" alt="Radar Interview Audio tab" width="49%" />
</p>
<p align="center">
  <img src="docs/assets/screenshots/03-ai-instructions.png" alt="Radar AI Instructions settings" width="80%" />
</p>

These are real captures of the running application with empty demonstration data.

## Architecture

```mermaid
flowchart LR
  UI[React Renderer] -->|window.radar| PRE[Preload Bridge]
  PRE -->|typed IPC| MAIN[Electron Main]
  MAIN --> PROV[Provider Adapters]
  PROV --> OLL[Ollama local]
  PROV --> CLOUD[BYOK Cloud APIs]
  MAIN --> TR[Whisper Transcription]
  MAIN --> AG[Agent Tools]
  AG --> WS[(Workspace folder)]
  MAIN --> HIS[(JSON Chat History)]
  MAIN --> SET[(Settings + Encrypted Keys)]
  MAIN --> BR[WebContentsView Browser]
  MAIN --> CAP[Screen Capture / Overlay]
  UI --> INS[Instruction Resolver]
  INS -->|one profile per request| PROV
```

The renderer is sandboxed with context isolation and talks to the main process through a narrow
preload API. All privileged work - filesystem, network, keys, capture, shortcuts - happens in main.
Full details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Technology stack

| Layer | Technology |
|---|---|
| Runtime | Electron 45 |
| UI | React 19, TypeScript 5.9, custom CSS |
| Build | Vite 8 via electron-vite |
| Tests | Vitest (unit/integration), Playwright Electron (real-UI E2E) |
| Packaging | electron-builder (NSIS installer + portable) |
| Local AI | Ollama |
| Speech | Groq/OpenAI Whisper (BYOK), Moonshine via Python bridge |
| Browser | Electron `WebContentsView` |
| Storage | JSON files, OS-keyring-encrypted secrets |

## Installation

<details>
<summary><strong>Windows installer (recommended)</strong></summary>

1. Download `Radar-Setup-0.2.0.exe` from the [Releases page](https://github.com/Anish-chandra/Radar/releases).
2. Run it - per-user install, no administrator rights needed.
3. Launch **Radar** from the Start Menu.

The builds are unsigned, so Windows SmartScreen may show a warning.
</details>

<details>
<summary><strong>Portable build</strong></summary>

Download `Radar-Portable-0.2.0.exe` and run it. It unpacks to a temporary folder first, so the first
start takes a few seconds.
</details>

<details>
<summary><strong>From source</strong></summary>

```powershell
git clone https://github.com/Anish-chandra/Radar.git
cd Radar
npm install
npm run build
npm start
```
Requires Node.js 20+ (developed with Node 26) and Windows 10/11.
</details>

## First launch

1. Open **Settings**.
2. Pick a provider under **Active provider & model**.
3. Without any key, choose **Ollama (local, free)** and a model you have pulled.

## Ollama setup

```powershell
# install Ollama from https://ollama.com, then
ollama pull qwen3.5:4b
ollama serve
```

In Radar: provider **Ollama (local, free)**, model `qwen3.5:4b`, base URL `http://localhost:11434`.
Press **Load models** to see what is installed.

## Cloud provider configuration

| Provider | Get a key from |
|---|---|
| OpenAI | platform.openai.com |
| Anthropic | console.anthropic.com |
| Google Gemini | aistudio.google.com |
| DeepSeek | platform.deepseek.com |
| OpenRouter | openrouter.ai |

Paste the key in **Settings → Providers & API keys**, press **Save**, then **Test connection**. Keys
are stored encrypted and only sent to that provider's official endpoint.

## Interview Audio setup

1. Add a **Groq** key (Settings → Transcription providers) or reuse your **OpenAI** key.
2. Open **Interview → Audio** and choose your microphone, silence threshold and language.
3. Dual-source mode is on by default: interviewer audio comes from system output, your voice from
   the microphone.
4. Press **Tap to Record** (or `Ctrl+Shift+L`).

For local transcription: `pip install --user moonshine-voice` and configure a model folder in
Settings → Interview (or enable auto-download). Full guide:
[docs/INSTALLATION_GUIDE.md](docs/INSTALLATION_GUIDE.md).

## AI Instructions setup

1. Settings → AI Instructions.
2. Pick **Ask AI**, **Audio** or **Interview Mode**.
3. Enable the profile, choose a preset or write your own instructions, and check the preview.
4. Press **Save**.

## Agent Mode security model

- Workspace confinement: lexical path check plus symlink resolution of the nearest existing ancestor.
- Writes and terminal commands require explicit approval; the exact command/arguments are shown.
- Commands run with your Windows account's privileges - approval is the boundary, not an OS sandbox.
- A TOCTOU window remains between the path check and the file operation (documented).

## Browser Mode

- One `WebContentsView` per tab, sandboxed with no preload and no Node integration.
- All web permissions denied; `javascript:`/`data:` URLs blocked; popups become tabs.
- Proxy applies only to the embedded browser session.

## Dual Mode

- Whole desktop, a display or a window; Radar's own windows are never offered.
- Region selection, AI vision inspect and an always-on-top overlay.
- All captures are user-initiated and shown in the UI.

## Project structure

```
radar/
├─ src/
│  ├─ main/        Electron main: services, providers, capture, agent, hotkeys
│  ├─ preload/     contextBridge API (window.radar)
│  ├─ shared/      types, IPC names, resolver, pure helpers
│  └─ renderer/    React UI (views, tabs, overlay, region picker)
├─ tests/          Vitest suites + Playwright Electron E2E
├─ docs/           architecture, security, verification and release reports
├─ build/          application icon
└─ electron-builder.yml
```

## Development setup

```powershell
npm install
npm run dev        # Electron with hot reload
npm run typecheck
npm test
npm run build
npm start
```

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Testing and verification

| Suite | Command | Latest result |
|---|---|---|
| Unit/integration | `npm test` | **90 passed** |
| Typecheck | `npm run typecheck` | pass |
| Production build | `npm run build` | pass |
| Real-UI E2E | `node tests/e2e/qa.e2e.mjs` | **101 checks: 97 verified, 3 blocked, 1 partially verified, 0 failed** |

The E2E suite drives the real app with real Ollama inference, screen capture, a proxy and the
filesystem. It needs Windows, a desktop session and Ollama. Blocked and partially verified checks
are listed honestly in [docs/RADAR_0_2_0_TEST_REPORT.md](docs/RADAR_0_2_0_TEST_REPORT.md).

## Privacy and security

- No telemetry, analytics or vendor update servers.
- API keys are encrypted with the OS keyring and never reach the renderer.
- The embedded browser denies every permission and blocks script URLs.
- Agent file access is workspace-confined; commands require approval.
- Screen and audio capture always require an explicit action and show an indicator.

Read [SECURITY.md](SECURITY.md) for private vulnerability reporting and
[docs/SECURITY_EXCLUSION_MATRIX.md](docs/SECURITY_EXCLUSION_MATRIX.md) for the prohibited-behavior audit.

## Known limitations

- Live cloud chat/transcription requires your API keys (not verified without them).
- Live Moonshine transcription requires a downloaded model.
- Telegram remote requires your own bot token (off by default).
- Conversation export uses a native dialog and is not covered by automated tests.
- `Ctrl+Shift+L` may conflict with another application (Radar reports the conflict).
- Builds are unsigned; Windows may show SmartScreen warnings.
- Windows is the only supported platform.

## Roadmap

Ideas, not commitments:

- Signed Windows builds.
- Verified live cloud transcription tests with contributor keys.
- Moonshine model setup helper.
- Multi-monitor region selection improvements.

## Contributing

Issues and pull requests are welcome - see [CONTRIBUTING.md](CONTRIBUTING.md) and the
[Code of Conduct](CODE_OF_CONDUCT.md). Please run `npm run typecheck` and `npm test` before a PR.

## License

[MIT](LICENSE) © Radar contributors.

## Acknowledgements

Built on the excellent open-source work of [Electron](https://www.electronjs.org/),
[React](https://react.dev/), [Vite](https://vite.dev/), [Ollama](https://ollama.com),
[Moonshine](https://github.com/moonshine-ai) and [Playwright](https://playwright.dev/).

## Support

- Bugs and ideas: [GitHub Issues](https://github.com/Anish-chandra/Radar/issues)
- Security: see [SECURITY.md](SECURITY.md) - please do not open public issues for vulnerabilities.
