# Installation

The detailed installation and troubleshooting guide is
[INSTALLATION_GUIDE.md](INSTALLATION_GUIDE.md). This page is a short index only, so the two never
diverge.

## Quick start

1. **Installer:** run `Radar-Setup-0.2.0.exe` from the GitHub Releases page (per-user, no admin
   rights needed), then launch Radar from the Start Menu.
2. **Portable:** run `Radar-Portable-0.2.0.exe` (unpacks to a temp folder, takes a few seconds).
3. **From source:** `npm install && npm run build && npm start` (Node 20+).

## Requirements

- Windows 10/11 x64.
- No account or subscription.
- Optional: Ollama (free local AI), Python + `moonshine-voice` (local speech), or API keys for
  cloud providers.

## After installing

Open **Settings**, choose a provider and model. Without keys, use Ollama with a model you have
pulled. Full walkthroughs (Ollama, Moonshine, BYOK keys) are in
[INSTALLATION_GUIDE.md](INSTALLATION_GUIDE.md) and the [User Guide](USER_GUIDE.md).

> The Windows builds are unsigned, so SmartScreen may show a warning.
