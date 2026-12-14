<p align="center">
  <img src="build/icon.png" width="112" alt="Radar logo" />
</p>

<h1 align="center">Radar</h1>

<p align="center"><strong>A local-first desktop AI assistant for Windows.</strong><br/>
Chat, browse, prepare for interviews, capture your screen, and run agent tasks - with free local models or your own cloud API keys.</p>

<p align="center">
  <img alt="Version" src="https://img.shields.io/badge/version-0.2.0-4aa8ff" />
  <img alt="Platform" src="https://img.shields.io/badge/platform-Windows%2010%2F11-0078d4" />
  <img alt="Electron" src="https://img.shields.io/badge/Electron-45-47848f" />
  <img alt="React" src="https://img.shields.io/badge/React-19-61dafb" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.9-3178c6" />
  <img alt="License" src="https://img.shields.io/badge/license-MIT-green" />
</p>

---

## Table of contents

- [What is Radar?](#what-is-radar)
- [Why Radar?](#why-radar)
- [Feature overview](#feature-overview)
- [Detailed features](#detailed-features)
  - [AI Chat](#ai-chat)
  - [Browser](#browser)
  - [Interview Mode](#interview-mode)
  - [Agent Mode](#agent-mode)
  - [Dual Mode and overlay](#dual-mode-and-overlay)
  - [Global hotkeys](#global-hotkeys)
  - [Provider management](#provider-management)
  - [Chat history](#chat-history)
  - [AI Instructions](#ai-instructions)
  - [Settings](#settings)
  - [Usage tracker](#usage-tracker)
  - [Error handling and retry](#error-handling-and-retry)
  - [Updates](#updates)
- [Architecture overview](#architecture-overview)
- [Technology stack](#technology-stack)
- [Installation](#installation)
- [First-time setup](#first-time-setup)
- [Local Ollama setup](#local-ollama-setup)
- [Cloud provider setup](#cloud-provider-setup)
- [Interview Audio setup](#interview-audio-setup)
- [AI Instructions configuration](#ai-instructions-configuration)
- [Development setup](#development-setup)
- [Project structure](#project-structure)
- [Testing](#testing)
- [Security and privacy](#security-and-privacy)
- [Known limitations](#known-limitations)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License](#license)
- [Acknowledgements](#acknowledgements)
- [Support](#support)

---

## What is Radar?

Radar is an independent Windows desktop assistant built with Electron, React and TypeScript. It
bundles the everyday AI workflows of a desktop power user into one app:

- a chat client for local (Ollama) and cloud (BYOK) models,
- an embedded browser that can feed page context to the assistant,
- an interview copilot with live audio capture and answer suggestions,
- a tool-using agent confined to a workspace folder,
- screen capture, region selection and an always-on-top overlay,
- global hotkeys, per-mode custom instructions, usage tracking and history.

Everything runs locally by default. Cloud providers are optional and always use **your own API
keys**. There is no subscription, no tier gating and no session cutoff.

## Why Radar?

- **No paywalls or time limits.** Every feature is available; usage is tracked transparently.
- **Local-first.** Free offline inference with Ollama, local history, local settings, no telemetry.
- **Bring your own key.** OpenAI, Anthropic, Gemini, DeepSeek, OpenRouter - keys are encrypted with
  the OS keyring and never exposed to the UI.
- **Actually a desktop app.** Native browser views, global shortcuts, screen capture, overlays and
  an agent that can work in a real folder - with explicit approvals.
- **Per-mode instructions.** Ask AI, Audio and Interview Mode each have their own instruction
  profile, and only one is ever applied per request.

## Feature overview

| Feature | What it does | Needs a key? |
|---|---|---|
| AI Chat | Streaming multi-turn chat with Markdown/code rendering, presets, history | No (Ollama) / Yes (cloud) |
| Browser | Embedded Chromium tabs, page-context capture, proxy, automation | No |
| Interview Mode | Live transcript from mic + system audio, AI suggestions, interviewer-only auto answers | Whisper key or Moonshine model |
| Agent Mode | Plans tasks, reads/writes workspace files, runs approved commands | Yes (a chat model) |
| Dual Mode | Screen/window/region capture, vision analysis, overlay window | Yes for analysis |
| Hotkeys | Global shortcuts with profiles, conflict detection and custom bindings | No |
| Providers | Six chat providers + two transcription providers, encrypted keys | User keys |
| History | JSON conversation store with search, rename, export, import | No |
| AI Instructions | Three independent per-mode instruction profiles with a central resolver | No |
| Settings | Everything configurable, persisted across restarts | No |
| Usage tracker | Session timer, message and token counters, optional soft alerts | No |
| Error handling | Typed errors, inline cards, one-click retry | No |
| Updates | Local version badge and an optional check of your own GitHub releases | No |

## Detailed features

<details>
<summary><strong>AI Chat</strong></summary>

- Streaming responses with Markdown and fenced code blocks (copy button per block).
- Multi-turn context, new conversation, stop, retry after errors.
- System-prompt presets (Default, Concise, Code, Explain simply, Interview coach, Code reviewer,
  Custom).
- Provider/model picker; conversations are saved automatically.
</details>

<details>
<summary><strong>Browser</strong></summary>

- Embedded Chromium via Electron `WebContentsView`, one view per tab.
- Tabs, URL bar, back/forward/reload/stop, loading states and error bars with retry.
- **Capture page → Chat** sends the title, URL, selection and page text into the conversation.
- **Automate** panel: read page text, click a CSS selector, type into a field.
- Optional per-session proxy (HTTP/SOCKS), `javascript:`/`data:` navigation blocked, and every web
  permission (camera, microphone, location, notifications, ...) denied.
</details>

<details>
<summary><strong>Interview Mode</strong></summary>

- **Chat** tab: AI answers to interviewer questions, suggestion panel, optional candidate profile.
- **Audio** tab: record from the microphone and, in dual-source mode, Windows system loopback -
  kept in separate pipelines so speaker attribution is never mixed up.
- Provider status for Groq and OpenAI Whisper (Gemini is not supported for transcription),
  device selection, pause/resume, recording indicator and duration, silence threshold and language.
- Timestamped `[Interviewer]` / `[You]` log. Only interviewer speech can trigger an automatic AI
  answer; your own speech is logged separately.
- AI transcript cleanup produces a readable copy without ever altering the source transcript.
</details>

<details>
<summary><strong>Agent Mode</strong></summary>

- Plans a task, then executes steps with tools: `list_dir`, `read_file`, `write_file`, `run_command`.
- File writes and terminal commands require explicit **Approve/Deny**; the exact command is shown.
- Paths are confined to the workspace with lexical and symlink-aware checks.
- Live step log, status, output and a stop button.
</details>

<details>
<summary><strong>Dual Mode and overlay</strong></summary>

- Capture the entire desktop, a specific display, or any application window - Radar's own windows
  are excluded and cannot be captured.
- **Select region…** freezes a screenshot and lets you drag a crop (Esc/right-click cancels).
- Ask a question and **Inspect** with a vision-capable model; **Send to chat** continues in chat.
- Always-on-top duel overlay with its own prompt box, Capture / Inspect / Send / Hide controls.
</details>

<details>
<summary><strong>Global hotkeys</strong></summary>

- Three profiles - **Classic**, **Modern**, **Universal** - plus fully custom bindings.
- Default record toggle: `Ctrl+Shift+L`.
- Conflict detection and registration failures are reported in Settings; bindings can be disabled.
- Bindings persist in `hotkeys.json` (mirrored in settings) and are released when Radar exits.
</details>

<details>
<summary><strong>Provider management</strong></summary>

- Chat: OpenAI, Anthropic, Google Gemini, DeepSeek, OpenRouter, Ollama (local, free).
- Transcription: Groq Whisper, OpenAI Whisper.
- API keys are encrypted with Electron `safeStorage` (DPAPI on Windows) and never returned to the
  renderer. **Test connection** and **Load models** are built in.
</details>

<details>
<summary><strong>Chat history</strong></summary>

- One JSON file per conversation plus an index under `Documents\Radar-chat-history`.
- Search across titles and message content, rename, delete, export to Markdown/JSON, and import a
  folder of conversations (including an Ofradr-style history folder).
</details>

<details>
<summary><strong>AI Instructions</strong></summary>

- Three independent profiles: **Ask AI**, **Audio**, **Interview Mode**.
- Enable/disable, presets, custom text (4000 chars), character count, Save, Reset, and a preview of
  the resolved system prompt.
- A centralized resolver applies exactly one profile per request, after the base prompt and
  provider requirements, and before the application safety guard - so custom instructions can
  never replace Radar's safety rules.
</details>

<details>
<summary><strong>Settings, usage and updates</strong></summary>

- Theme, overlay opacity, chat font, storage paths, interview, browser proxy, Telegram (off by
  default), update repository and usage alerts - all persisted across restarts.
- Usage: session timer, message count, estimated tokens, per-provider breakdown, soft alerts with
  dismissal, and a reset button. Counters persist across restarts.
- Updates: local version badge and an optional check of **your own** GitHub releases; Radar never
  runs an auto-updater and never contacts a vendor update server.
</details>

## Architecture overview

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

The renderer is sandboxed with context isolation; only a narrow preload API is exposed. All
privileged work (filesystem, network, keys, capture, shortcuts) happens in the main process.
More detail in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Technology stack

| Layer | Technology |
|---|---|
| Runtime | Electron 45 |
| UI | React 19, TypeScript 5.9, custom CSS |
| Build | Vite 8 via electron-vite |
| Tests | Vitest (unit/integration), Playwright Electron (real-UI E2E) |
| Packaging | electron-builder (NSIS installer + portable) |
| Local AI | Ollama |
| Speech | Groq/OpenAI Whisper (BYOK), Moonshine via a Python bridge |
| Browser | Electron `WebContentsView` |
| Storage | JSON files (settings, history), OS-keyring-encrypted secrets |

## Installation

<details>
<summary><strong>Windows installer (recommended)</strong></summary>

1. Download `Radar-Setup-0.2.0.exe` from the GitHub Releases page.
2. Run it (per-user install, no admin required) and launch **Radar** from the Start Menu.

The installer and executables are currently **unsigned**, so Windows SmartScreen may warn.
</details>

<details>
<summary><strong>Portable build</strong></summary>

Download `Radar-Portable-0.2.0.exe` and run it - it unpacks to a temporary folder and starts. The
first start takes a few seconds.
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

## First-time setup

1. Launch Radar and open **Settings**.
2. Pick a provider under **Active provider & model**.
3. Without any API key, use **Ollama (local, free)** with a model you have pulled.
4. Optionally add keys under **Providers & API keys** (encrypted locally).

## Local Ollama setup

```powershell
# install Ollama from https://ollama.com, then
ollama pull qwen3.5:4b
ollama serve
```

In Radar: provider **Ollama (local, free)**, model `qwen3.5:4b`, base URL `http://localhost:11434`.
Use **Load models** to list what is installed. No account or key is needed.

## Cloud provider setup

| Provider | Key from |
|---|---|
| OpenAI | platform.openai.com |
| Anthropic | console.anthropic.com |
| Google Gemini | aistudio.google.com |
| DeepSeek | platform.deepseek.com |
| OpenRouter | openrouter.ai |

Paste the key into **Settings → Providers & API keys → Save**, then **Test connection**. Keys are
stored encrypted and only sent to that provider's official endpoint.

## Interview Audio setup

1. Add a **Groq** key (Settings → Transcription providers) or use your existing **OpenAI** key.
2. Open **Interview → Audio**, choose your microphone, pick a silence threshold and language.
3. For dual-source mode, keep "Distinguish interviewer's voice from mine (2 sources)" enabled:
   interviewer audio comes from Windows system output (loopback), your voice from the microphone.
4. Press **Tap to Record** (or `Ctrl+Shift+L`). Interviewer questions are answered automatically in
   the **Chat** tab; your own speech is only logged.

> Cloud transcription requires credentials. Without them Radar refuses to record and tells you why.
> Moonshine (local) needs `pip install moonshine-voice` and a downloaded model; see
> [docs/INSTALLATION_GUIDE.md](docs/INSTALLATION_GUIDE.md).

## AI Instructions configuration

Open **Settings → AI Instructions** and choose **Ask AI**, **Audio** or **Interview Mode**:

1. Enable the profile.
2. Pick a preset or write your own instructions (up to 4000 characters).
3. Use the preview to see the resolved system prompt.
4. **Save** - the profile persists across restarts.

Only the profile for the current request type is applied. Instructions cannot override the
application safety guard, which is always appended last.

## Development setup

```powershell
npm install
npm run dev        # Electron with hot reload
npm run typecheck  # tsc for main/preload and renderer
npm test           # Vitest unit + integration tests
npm run build      # production bundles in out/
npm start          # run the production build
```

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Project structure

```
radar/
├─ src/
│  ├─ main/        Electron main: services, providers, capture, agent, hotkeys
│  ├─ preload/     contextBridge API (window.radar)
│  ├─ shared/      types, IPC names, resolver, pure audio/routing helpers
│  └─ renderer/    React UI (views, tabs, overlay, region picker)
├─ tests/          Vitest suites + Playwright Electron E2E
├─ docs/           architecture, security, verification and release reports
├─ build/          application icon
└─ electron-builder.yml
```

## Testing

| Suite | Command | Result on 2026-12-14 |
|---|---|---|
| Unit/integration (Vitest) | `npm test` | **90 passed** |
| Typecheck | `npm run typecheck` | pass |
| Production build | `npm run build` | pass |
| Real-UI E2E (Playwright Electron) | `node tests/e2e/qa.e2e.mjs` | **101 checks: 96 verified, 3 blocked, 2 partially verified, 0 failed** |

The E2E suite drives the real app with real Ollama inference, real screen capture, a real proxy and
the real filesystem. It requires Windows, a desktop session and Ollama with a model. Blocked checks
are documented in [docs/RADAR_0_2_0_TEST_REPORT.md](docs/RADAR_0_2_0_TEST_REPORT.md).

## Security and privacy

- No telemetry, analytics or vendor update servers.
- Keys are encrypted at rest and never exposed to the renderer.
- The embedded browser denies all permissions and blocks `javascript:`/`data:` URLs.
- Agent file access is workspace-confined (symlink-aware) and commands need approval.
- All capture and recording is user-initiated with a visible indicator.

Read [SECURITY.md](SECURITY.md) for reporting and the full model, and
[docs/SECURITY_EXCLUSION_MATRIX.md](docs/SECURITY_EXCLUSION_MATRIX.md) for the prohibited-behavior audit.

## Known limitations

- Live cloud transcription/chat requires your API keys; it is not verified without them.
- Live Moonshine transcription requires a downloaded model.
- Telegram remote is optional and requires your own bot token.
- Conversation export opens a native dialog and is not covered by automated tests.
- `Ctrl+Shift+L` may conflict with another app on some machines (Radar reports the conflict).
- Builds are unsigned; Windows may show SmartScreen warnings.
- Windows is the only supported platform.

## Roadmap

Ideas, not commitments:

- Signed Windows builds.
- Verified live cloud transcription tests with contributor-provided keys.
- Bundled Moonshine model setup helper.
- Region selection for multi-monitor layouts.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) and the
[Code of Conduct](CODE_OF_CONDUCT.md). Please run `npm run typecheck` and `npm test` before opening a PR.

## License

Released under the [MIT License](LICENSE).

## Acknowledgements

Radar is an independent application. It builds on the excellent open-source work of
[Electron](https://www.electronjs.org/), [React](https://react.dev/),
[Vite](https://vite.dev/), [Ollama](https://ollama.com),
[Moonshine](https://github.com/moonshine-ai) and [Playwright](https://playwright.dev/).

## Support

- Bugs and feature requests: [GitHub Issues](https://github.com/Anish-chandra/Radar/issues)
- Security reports: see [SECURITY.md](SECURITY.md) - please do not open public issues for vulns.
