# GitHub Security Audit - Radar 0.2.0

Audit date: 2026-12-14 · Project: `D:\radar` · Intended remote: `https://github.com/Anish-chandra/Radar.git`
Auditor: automated source audit + manual review during the publication workflow.

## Scope

Every file that could enter the Git repository: tracked files, untracked files, hidden files,
nested directories, documentation, tests and configuration. `node_modules`, build output and local
caches were scanned only to rule them out.

## Working-tree secret scan

Patterns searched (case-sensitive regex/literal, excluding `node_modules/`, `out/`, `dist/`,
`.electron-cache/`):

| Pattern | Matches in project files |
|---|---|
| `sk-[A-Za-z0-9_-]{20,}` (OpenAI-style) | 0 |
| `ghp_...`, `github_pat_...` | 0 |
| `AKIA[0-9A-Z]{16}` (AWS) | 0 |
| `<digits>:AA[A-Za-z0-9_-]{30,}` (Telegram bot token) | 0 |
| `AIza[0-9A-Za-z_-]{35}` (Google API key) | 0 |
| `xox[baprs]-` (Slack) | 0 |
| `-----BEGIN ... PRIVATE KEY-----` | 0 (outside third-party packages) |
| Known Ofradr token prefix / chat id | 0 |
| `supabase`, `api.ofradr` | 0 |
| `C:\Users\anish` | 2 docs - **sanitized** to `C:\Users\<user>` |

No `.env`, `.pem`, `.key`, `.pfx`, `.p12`, `.sqlite`, `.db` or certificate files exist in the
project (outside `node_modules`).

## Excluded from publication

| Path | Reason |
|---|---|
| `docs/qa/` | QA logs, screenshots and JSON results contain machine-specific paths and screen-derived content |
| `hope.exe.strings.txt` | Third-party binary-derived strings, not ours to redistribute |
| `docs/rea-evidence-bundle.json` | RE evidence with local paths and target-derived content |
| `dist/`, `out/`, `.electron-cache/` | Generated build output; installers belong in GitHub Releases |
| `node_modules/` | Dependencies |
| `secrets.enc.json`, `hotkeys.json`, `.env*` | Local secrets/configuration (`.env.example` is kept) |

All of the above are covered by `.gitignore`.

## Git history review

There is **no existing Git repository** in `D:\radar` (no `.git` directory), so there is no history
that could already contain a leaked credential. The repository will be initialized fresh, and the
first commit is reviewed file by file.

## Dependency audit

`npm audit` on 2026-12-14:

| Scope | Result |
|---|---|
| Production dependencies (`--omit=dev`) | **0 vulnerabilities** (the app ships no runtime npm dependencies) |
| Dev dependencies | 11 moderate + 1 high, all inside the `electron-builder` packaging toolchain (`tar`, `minimatch`, `glob`, `rimraf`, `app-builder-lib`, ...) |

The dev-toolchain advisories affect build-time tooling that is not distributed in the application.
They should be revisited when electron-builder publishes a compatible fix; downgrading to the
suggested 25.1.0 would risk breaking the verified packaging pipeline.

## Remaining concerns

- The installer and executables are unsigned (no code-signing certificate), so SmartScreen may warn.
  This is a distribution trust issue, not a secret leak.
- Git credentials for pushing are provided by the local Git credential manager; they are not part
  of the repository.
- Documentation references the original application name (`Ofradr`) as the clean-room subject; no
  vendor code, credentials or update endpoints are included.

## Publication decision

**PASS** - no credentials or private data are being published. Publication proceeded with the
exclusions above.
