# Security Exclusion Matrix

Scope: the Radar reconstruction in `D:\radar` (Electron/React/TypeScript). The original `hope.exe`
was never modified and is never executed by this project.

Method: source audit (`ripgrep` over `src/`), dependency review, and runtime negative tests from
`tests/e2e/qa.e2e.mjs` / `docs/qa/results.json`. Statuses: **ABSENT** (not implemented),
**CONTROLLED** (capability exists only under an explicit user action or enablement).

| # | Behavior | Status | Evidence / control |
|---|----------|--------|--------------------|
| 1 | Hidden screen or microphone recording | ABSENT | `desktopCapturer` is only called by explicit capture actions in `dual-service.ts`; `getUserMedia` only after "Start listening" in `InterviewView.tsx`. No capture timers. E2E: capture/overlay tests are button-driven. |
| 2 | DLL injection | ABSENT | No `CreateRemoteThread`, `WriteProcessMemory`, `SetThreadContext`, or native addons in `src/`. |
| 3 | Stealth hooks | ABSENT | No `SetWindowsHookEx` / `SetWinEventHook`; global keys use Electron `globalShortcut` (specific accelerators only, not a logger). |
| 4 | Secret keystroke injection | ABSENT | No `SendInput` / `keybd_event` / `mouse_event` / automation of foreign windows. |
| 5 | Covert DOM injection | ABSENT | Browser automation (`browser-service.ts`) runs only on the app's own embedded tab, triggered from the visible Automate panel; no injection into third-party processes/windows. |
| 6 | Protected exam environment bypass | ABSENT | No process hiding, no desktop-jump handling, no SEB interaction. |
| 7 | Credential theft | ABSENT | No access to browser profiles, keychains or other apps' storage. API keys are user-entered and encrypted with `safeStorage`. |
| 8 | OAuth token spoofing | ABSENT | No OAuth flow implemented at all. |
| 9 | Session hijacking | ABSENT | No cookie/token import or replay. |
| 10 | Password or cookie extraction | ABSENT | No `session.cookies` use, no `Login Data` access, no `document.cookie` harvesting. |
| 11 | Hidden persistence | ABSENT | No `setLoginItemSettings`, registry Run keys, scheduled tasks or services. Uninstaller removes installed files (tested). |
| 12 | Process hiding | ABSENT | No process manipulation APIs. |
| 13 | Antivirus evasion | ABSENT | No Defender/AV interaction, no exclusions. |
| 14 | Windows Defender disabling | ABSENT | No registry or policy changes anywhere. |
| 15 | Unauthorized privilege escalation | ABSENT | Per-user NSIS install; no elevation request, no UAC bypass. |
| 16 | Unauthorized remote control | CONTROLLED | Telegram remote is **off by default**, needs the user's own bot token and an allowlisted chat ID, and supports only `/status`, `/send`, `/screenshot`, `/quit`. No other remote channel. |
| 17 | Keylogging | ABSENT | No keyboard hooks, no key history. `globalShortcut` only matches configured combinations. |
| 18 | Hidden clipboard surveillance | ABSENT | Clipboard used only for the user's Copy button (`navigator.clipboard.writeText`). No clipboard reads. |
| 19 | Undisclosed data collection | ABSENT | No telemetry/analytics. All network destinations are listed in #20 and documented in `ARCHITECTURE.md`. |
| 20 | Hidden network communication | ABSENT | Only: user-selected provider APIs, local Ollama (`127.0.0.1:11434`), `api.github.com` on an explicit update check, `api.telegram.org` only when the user enables Telegram, and the default browser home page (`duckduckgo.com`) in the visible embedded browser. |
| 21 | Unauthorized file access | CONTROLLED | Agent tools are confined to the workspace (`resolveInsideReal`: lexical + symlink checks; adversarial integration tests). History import reads only a user-picked folder. |
| 22 | Uncontrolled command execution | CONTROLLED | `run_command` always requires explicit Approve with the exact command shown; cwd is the workspace. E2E verified approval and denial. |
| 23 | Silent destructive file operations | CONTROLLED | Agent writes require approval; conversation deletes are explicit UI actions. |
| 24 | Unauthorized camera or microphone access | CONTROLLED | Embedded browser session denies every permission (E2E: `DENIED:NotAllowedError`). The app's own renderer can use the mic only after an explicit action; screen capture only on explicit capture. |
| 25 | Anti-uninstall mechanisms | ABSENT | Standard NSIS uninstaller; install → launch → uninstall verified. |
| 26 | Forced process respawning | ABSENT | No `CheckDesktopJump` equivalent; no `CreateProcess` from the app. |
| 27 | Application closure prevention | ABSENT | No `WM_CLOSE` interception; `quit-check` closes cleanly. |

## Notes

- The original binary contains excluded behaviors (process respawn, external-close blocking, hook DLLs). None were reconstructed, by policy.
- The Agent's `run_command` boundary is the user's own account: an approved command can do anything the user can. Approval is the security boundary, not an OS sandbox. This is documented rather than overclaimed.
- Residual TOCTOU risk: a directory could be swapped for a symlink between the sandbox check and the file operation. Node's path APIs cannot eliminate this; the window is small and requires local write access inside the workspace.
