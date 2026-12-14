# Security Policy

## Supported versions

| Version | Supported |
|---|---|
| 0.2.x | Yes |
| < 0.2 | No |

## Reporting a vulnerability

Please **do not open a public issue** for security problems.

Use GitHub's private reporting on the repository:

1. Go to https://github.com/Anish-chandra/Radar/security/advisories
2. Choose **Report a vulnerability** (private advisory).

Include: what you found, how to reproduce it, affected version, and the impact you expect.
You will get an acknowledgement and a coordinated fix and disclosure.

## What Radar does with your data

- API keys and Telegram tokens are encrypted with the operating system keyring
  (`safeStorage` / DPAPI) and never returned to the renderer.
- Chat history and settings stay in local JSON files. No telemetry is collected.
- Network requests go only to the provider you selected, local Ollama, GitHub (when you press
  "Check for updates"), Telegram (only if you enable it), and sites you open in the embedded browser.
- The embedded browser denies all web permissions (camera, microphone, location, notifications,
  clipboard, ...) and blocks `javascript:`/`data:` navigation.
- Agent file access is confined to the workspace folder with symlink-aware checks; terminal
  commands require explicit approval.
- Screen capture and audio recording are always user-initiated with a visible indicator.

## In scope

- Renderer escape / Node access in the renderer.
- Key material reaching the renderer, logs or disk in plaintext.
- IPC handlers reachable from untrusted web content.
- Workspace sandbox escapes (traversal, absolute paths, symlinks).
- Browser permission or navigation bypasses.
- Unapproved command or file execution.
- Hidden capture or recording.

## Out of scope

- An approved `run_command` doing what the user asked (approval is the boundary; it runs with the
  user's OS privileges).
- Vulnerabilities in third-party dependencies without a practical exploit in Radar.
- Local attackers who already have your Windows account or can read your user profile.
- Unsigned-binary SmartScreen warnings (known limitation).

## Security documentation

- [docs/SECURITY_EXCLUSION_MATRIX.md](docs/SECURITY_EXCLUSION_MATRIX.md) - prohibited behaviors audit.
- [docs/RADAR_0_2_0_SECURITY_REVIEW.md](docs/RADAR_0_2_0_SECURITY_REVIEW.md) - trust boundaries,
  residual risks.
- [docs/SECURITY.md](docs/SECURITY.md) - index.
