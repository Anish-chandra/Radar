# Radar Installation Guide

## Requirements

- Windows 10/11 (x64). The build was tested on Windows 10.0.26300 x64.
- No account, subscription or licence key.
- Optional: [Ollama](https://ollama.com) for free local AI.
- Optional: Python 3.10+ with `moonshine-voice` for local interview transcription.
- Optional: API keys for OpenAI, Anthropic, Gemini, DeepSeek or OpenRouter.
- Developers only: Node.js 20+ (tested with Node 26) and npm.

## Install (Windows)

1. Run `Radar-Setup-0.1.0.exe` (from `dist/`).
2. Choose the installation folder (per-user install; no admin rights required) and install.
3. Launch **Radar** from the Start Menu or the desktop shortcut.

Portable alternative: run `Radar-Portable-0.1.0.exe` - it extracts to a temporary folder and starts.

Uninstall: Settings → Apps → Radar, or `Uninstall Radar.exe` in the install folder.

## First launch

1. Open **Settings**.
2. Choose a provider under **Active provider & model**.

## Free local AI with Ollama

```powershell
# install Ollama, then:
ollama pull qwen3.5:4b
ollama serve
```
In Radar: provider **Ollama (local, free)**, model `qwen3.5:4b`, Ollama base URL
`http://localhost:11434` (default). Press **Load models** to see what is installed.

## Moonshine (interview transcription)

```powershell
python -m pip install --user moonshine-voice
# optional: pre-download the English model
python -c "from moonshine_voice import get_model_for_language; print(get_model_for_language('en'))"
```
In Radar → Settings → Interview: choose engine **Moonshine**, set the model folder (or enable
auto-download), the model architecture (default `base`) and the Python command. Then go to
**Interview**, pick a microphone and press **Start listening**. Web Speech and Manual modes work
without any model.

## BYOK cloud providers

| Provider | Where to get a key |
|---|---|
| OpenAI | platform.openai.com |
| Anthropic | console.anthropic.com |
| Google Gemini | aistudio.google.com |
| DeepSeek | platform.deepseek.com |
| OpenRouter | openrouter.ai |

Paste the key in Settings → Providers & API keys and press **Save**. It is encrypted with the OS
keyring (DPAPI on Windows) and never shown again; only the provider you select receives it.
Press **Test connection** / **Load models** to validate.

## Update check

Settings → Updates → enter your own GitHub repository (`owner/repo`) and press **Check for
updates**. Radar never contacts the original product's servers and never runs an auto-updater.

## Troubleshooting

| Symptom | Fix |
|---|---|
| "Ollama is not reachable" | Start Ollama (`ollama serve`) and check the base URL. |
| "model not found" | `ollama pull <model>` or pick an installed model. |
| "No API key configured" | Save the key for that provider, or switch to Ollama. |
| 401/403 from a provider | The key is wrong or expired; replace it. |
| 429 rate limit | Wait, retry, or switch provider. |
| Interview: "Could not load Moonshine model" | Install `moonshine-voice`, set the model folder or enable auto-download, check the Python command. |
| No microphone | Allow microphone access in Windows Settings → Privacy → Microphone. |
| Browser page won't load | Check the URL/proxy; press Retry in the error bar. |
| Hotkey doesn't work | Another app may own the combination; the conflict is listed in Settings → Hotkeys. |
| Global shortcuts do nothing | Some apps (or a locked screen) capture keys first; try another combination. |

Diagnostics: launch from a terminal with `RADAR_DEBUG=1` to print renderer console output. Logs and
settings live in `%APPDATA%\radar-desktop`.
