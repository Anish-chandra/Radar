# Radar User Guide

Radar is a local-first desktop AI assistant. Every mode is unlocked: there are no subscription
tiers, no 15-minute cutoffs and no feature gates. You bring your own API keys (BYOK) or use free
local models through Ollama.

## Quick start

1. Launch Radar (`Radar.exe`, the Start Menu shortcut, or the portable exe).
2. Open **Settings → Active provider & model**.
3. For free local use: start Ollama, pick **Ollama (local, free)** and a model you have pulled
   (e.g. `qwen3.5:4b`).
4. For cloud use: save an API key under **Providers & API keys**, pick the provider and model.
5. Go to **AI Chat** and type.

No account, sign-in or licence key is needed.

## Modes

### AI Chat
Multi-turn chat with streaming answers and Markdown/code rendering. The composer has a
**system-prompt preset** selector (Default, Concise, Code, Explain simply, Interview coach,
Code reviewer, Custom). **Stop** cancels a response; **Retry** appears on errors. **New chat**
starts a fresh conversation; history is saved automatically.

### Browser
An embedded Chromium browser with tabs, an address bar, back/forward/reload/stop.
- **Capture page → Chat** sends the page title, URL, selection and text into the chat.
- **Automate** (expandable) can read page text, click a CSS selector, or type into a field of the
  page you are viewing.
- The browser can use an optional proxy (Settings → Browser); websites cannot access your camera,
  microphone, location or notifications.
- `javascript:` and `data:` URLs are blocked in the address bar.

### Interview
Live interview helper:
- Choose **Moonshine** (local, needs a model), **Web Speech** (browser speech recognition) or
  **Manual**.
- Pick the microphone, press **Start listening**. A red ● Recording badge (or ⏸ Paused) shows the
  state. Pause/Resume and Stop are always visible.
- The transcript appears live. **Suggest answer** (or auto-suggest) asks the active model for a
  concise answer using the transcript.
- **Clear** empties the transcript. Audio is processed locally; only the transcript is sent when
  you request a suggestion.
- **Transcript cleanup (AI)** produces a readable copy using the Audio instructions; the original
  transcript stays untouched.

### Agent
Give it a task. It plans steps, then executes them. File reads/lists are auto-approved by default;
every file **write** and terminal **command** shows an **Approve / Deny** prompt with the exact
arguments. Everything is confined to the workspace folder (Settings → Storage → Agent workspace).
The step log shows status and output; **Stop** cancels.

### Dual / Overlay
- **Capture** a screen or window, or **Select region…** to drag a rectangle on a frozen screenshot
  (Esc or right-click cancels).
- Type an optional question and press **Inspect** to get AI vision analysis.
- **Send to chat** moves the analysis into the conversation.
- **Show duel overlay** opens an always-on-top mini panel with Capture / Inspect / Send / Hide.
  It never blocks closing and never respawns the app.

### Hotkeys
| Profile | Show/hide | Inspect | Screenshot |
|---|---|---|---|
| Classic | Alt+H | Alt+I | Alt+S |
| Modern | Alt+\ | Alt+] | Alt+/ |
| Universal | Alt+P | Alt+Shift+P | Alt+Shift+S |

Other actions (send, paste, duel, duel capture, quit duel) have their own bindings. In
Settings → Hotkeys you can switch profiles, press **Set** and then a key combination to rebind,
or **Disable** a binding. Bindings are stored in `hotkeys.json` (and mirrored in `settings.json`);
conflicts and registration failures are reported in the UI.

### History
All conversations are saved as JSON under `Documents/Radar-chat-history`. Search, open, rename,
export to Markdown/JSON, delete, or import a folder of conversations (including an Ofradr-style
history folder).

### Usage
A transparent local session timer, message counter and estimated token count (per provider).
You can enable soft alerts for messages, tokens or minutes; they are non-blocking and can be
dismissed. **Nothing is ever locked.**

### Settings
Providers and keys, active model, hotkeys, appearance (theme, overlay opacity, chat font),
storage paths, Interview, Browser proxy, Telegram, Updates and usage alerts. All settings persist
across restarts; **Reset all settings** restores defaults.

### AI Instructions (Settings → AI Instructions)
Three independent instruction profiles - **Ask AI**, **Audio** and **Interview Mode** - each with an
enable toggle, a multiline editor, presets, a character count (max 4000), Save, Reset to default and
a preview of the system prompt that will be sent.

- **Ask AI** applies to normal chat requests only (length, tone, formatting, code style, ...).
- **Audio** applies to AI transcript cleanup in Interview → Audio. The transcription log and the
  original transcript are never modified; the cleaned copy is shown separately.
- **Interview Mode** applies to automatic interviewer-question answers and manual interview
  suggestions.

Only the profile for the request type is applied - the three are never concatenated. Instructions
are appended after Radar's base prompt and provider requirements, and the application safety guard
always comes last, so custom instructions cannot override it. Disabled or empty profiles are ignored.

### Telegram remote (optional)
Off by default. Save your own bot token and the allowed chat ID, enable it and press Start.
Commands from the allowlisted chat: `/status`, `/send <text>`, `/screenshot`, `/quit`. Messages
from any other chat are ignored.

### Updates
The sidebar shows the local version. Settings → Updates can check your own configured GitHub
releases repository and open the release page. Radar never auto-downloads or runs an updater.

## Data locations

- Settings and hotkeys: `%APPDATA%\radar-desktop\settings.json`, `hotkeys.json`
- Encrypted keys: `%APPDATA%\radar-desktop\secrets.enc.json` (OS keyring / DPAPI)
- Chat history: `Documents\Radar-chat-history`
- Agent workspace: `%USERPROFILE%\RadarWorkspace` by default

## Privacy

No telemetry. Network traffic only goes to the provider you chose, your local Ollama, GitHub when
you press "Check for updates", Telegram when you enable it, and websites you open in the browser.
