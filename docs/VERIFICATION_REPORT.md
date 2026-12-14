# Verification Report

> **0.2.0 update:** the final 0.2.0 verification is in `RADAR_0_2_0_TEST_REPORT.md`:
> typecheck pass, **90 unit tests**, **101 E2E checks (96 Verified, 3 Blocked, 2 Partially Verified,
> 0 Failed)**, installer round-trip and portable launch. The sections below describe the 0.1.0
> REA/reconstruction baseline and remain valid.

Environment: Windows, Node 26.13.1, npm 11.17.0, Electron 45.7.0, React 19.3, Ollama `qwen3.5:4b` at
`http://localhost:11434`, Python 3.12.7 with `moonshine_voice`, Ghidra 12.2 via REA.

## Evidence verification
- REA bound `hope.exe` (PE x86_64) with SHA-256 `d220300c255481866a8d9dac47d45bab45f97c6c1a0b4bc2f7b176e9ccef7104`.
- Inventory: 2,595 procedures, 2,888 defined strings, image base `0x140000000`.
- String evidence collected for all 15 reconstructed modules; see `FEATURE_MATRIX.md` and `REVERSE_ENGINEERING_REPORT.md`.
- `hotkeys.json` schema read; credentials redacted and never copied.
- 57-record evidence bundle exported, re-imported and reviewed (57 records, 55 direct links, 0 unknowns).

## Automated verification
| Check | Command | Result |
|---|---|---|
| Typecheck (main/preload/shared) | `tsc --noEmit -p tsconfig.node.json` | pass |
| Typecheck (renderer/shared) | `tsc --noEmit -p tsconfig.web.json` | pass |
| Unit tests | `npm test` (vitest) | 10 files, **57 tests**, all pass |
| Production build | `npm run build` (electron-vite) | pass |
| Real-UI E2E | `node tests/e2e/qa.e2e.mjs` (Playwright Electron) | **70 checks: 66 Verified, 3 Blocked, 1 Partially Verified, 0 Failed** |
| Electron smoke launch | built app, bounded run with `RADAR_DEBUG=1` | app alive; renderer ready; no errors |
| Quit check | `node tests/e2e/quit-check.mjs` | clean exit |
| Packaged app | `node tests/e2e/package-check.mjs dist/win-unpacked/Radar.exe` | window, v0.1.0, 8 views, paths OK |
| Installer round-trip | silent install → launch installed exe → silent uninstall | pass, install dir removed |
| Portable build | launch `Radar-Portable-0.1.0.exe` | `Radar` window process appears after extraction |

## Blocked checks (external prerequisites)
- Live Moonshine transcription: no Moonshine model downloaded (auto-download is a user action).
- Authenticated Telegram flow: no bot token.
- Conversation export: native save dialog cannot be automated.
- Live cloud provider authentication: no API keys.
- Browser restart persistence: the embedded browser is intentionally ephemeral.

## Notes
- Two of ten E2E runs aborted when the main window closed mid-run without a crash log; memory was
  stable (~800-970 MB) in the instrumented run and the final two runs passed completely. Recorded
  as an unexplained harness/environment flake.
- PowerShell may report exit code 1 for the E2E command because negative tests intentionally write
  to native stderr; `docs/qa/results.json` is authoritative.

## Workflow command mapping
The `/rea:*` commands are not registered tools in this environment; each was executed as its underlying work:
- `investigate_feature` → REA `open_binary` + `binary_overview` + `search_strings` + local strings triage.
- `prepare_bounded_process_capture` → bounded Playwright capture of the **reconstruction** (target execution declined for safety).
- `verify_reconstruction` → per-feature spec comparison in `FINAL_PRODUCT_REPORT.md`, backed by `FINAL_TEST_REPORT.md` and the evidence bundle.
- `audit_residual_unknowns` → `RESIDUAL_UNKNOWNS.md` updated with final outcomes.
- `compare_application_versions` → only one Ofradr build is available; no comparison sample exists.
- `trace_crash` → no reproducible crash; the quit-time exception found earlier was fixed and re-verified.
