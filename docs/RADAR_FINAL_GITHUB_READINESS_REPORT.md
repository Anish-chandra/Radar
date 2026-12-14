# Radar Final GitHub Readiness Report

Date: 2026-12-14 · Repository: https://github.com/Anish-chandra/Radar · Branch: `main`
Application version: 0.2.0 · Tag: `v0.2.0` (annotated `1fe535d` → `3e6038f`, unchanged) · MIT

Status labels: **PASS**, **PARTIAL**, **BLOCKED**, **FAIL**, **NOT RUN**.

## 1. Executive summary

The repository is healthy and the latest CI run is green. The one failing run (#6) was a real but
environmental test timeout, fixed with an explicit per-test timeout without changing any assertion.
Release artifacts were independently re-verified (hashes match, packaged app launches with all
features, installer installs/launches/uninstalls). The remaining repository-administration tasks
(description/topics, branch protection, security features, Release publication, code signing) need
authenticated GitHub write access or a certificate, which this environment does not provide.

**Overall: READY WITH DOCUMENTED LIMITATIONS.**

## 2. Recovery point and backup verification

| Item | Result |
|---|---|
| `.git-backups/radar-all-refs-20261214.bundle` (at `48062ca`) | PASS - `git bundle verify`: "is okay"; refs: main, origin/main, tag v0.2.0 |
| `.git-backups/radar-all-refs-7f3ed4d.bundle` (at `7f3ed4d`, created now) | PASS - "is okay"; lists `refs/heads/main`, `refs/remotes/origin/main`, `refs/tags/v0.2.0`, HEAD |

The earlier valid backup was preserved, not overwritten. Working tree was clean before changes.

## 3. Latest CI failure - root cause and fix

- Failing run: #6, https://github.com/Anish-chandra/Radar/actions/runs/49335733706, commit `7f3ed4d`.
- Exact annotation: `tests/workspace-tools.test.ts > workspace sandbox (real execution path) > requires a command and runs it with the workspace as cwd` - **`TestTimeoutError: Test timed out in 5000ms`**.
- Root cause: the test starts a real PowerShell process (`(Get-Location).Path`). On a cold/loaded
  GitHub runner that exceeded Vitest's default 5 s timeout. It is a timeout, not an assertion
  failure - the same test passed on runs #4 and #5.
- Fix (commit `df510c6`): explicit `{ timeout: 30_000 }` on the two tests that spawn a shell.
  No assertion, expected value or test was changed, skipped or removed.
- Result: run #7 on `df510c6` - **PASS**, https://github.com/Anish-chandra/Radar/actions/runs/49338679887

## 4. Local test results (after the fix)

| Check | Result |
|---|---|
| `npm run typecheck` | PASS |
| `npm test` | PASS - 14 files, **90/90 tests** |
| `npm run build` | PASS |
| `npx vitest run tests/workspace-tools.test.ts` | PASS - 10/10 |

`npm ci` was not re-run (node_modules already matches the committed lockfile and the dependency
tree was verified with `npm audit`/`npm ls`); `npm install` was last used for the audited patch
update.

## 5. Application feature verification

| Check | Result |
|---|---|
| Packaged app launches | PASS - Playwright: title "Radar", version 0.2.0, 8 views |
| Desktop capture | PASS - `1920x1080 screen:0:0` |
| Responsive layout | PASS - 68 px rail at 800x600 |
| Interview Audio tab | PASS |
| AI Instructions profiles | PASS - 3 profiles |
| Full real-UI E2E | **PASS** - 101 checks: 97 verified, 3 blocked, 1 partially verified, **0 failed** (`docs/qa/results.json`, `docs/qa/e2e-final-session.log`). The first run this session had 1 failure caused by an over-broad harness assertion (another app's window is titled "radar · OpenCode"); it was replaced with a precise media-source-ID check and the suite re-ran green. |
| Cloud providers / Telegram / Moonshine | BLOCKED - no keys, bot token or model |
| Key isolation, browser permissions, agent approvals, workspace confinement | PASS - covered by the last E2E run and the unit/integration suites (`SECURITY_EXCLUSION_MATRIX.md`) |

## 6. Release artifacts

| Artifact | Size | SHA-256 | Expected | Signature |
|---|---|---|---|---|
| `dist\Radar-Setup-0.2.0.exe` | 121,833,512 B | `2298D19C...A8F673` | match | NotSigned |
| `dist\Radar-Portable-0.2.0.exe` | 110,778,541 B | `9EA15EFB...B0F927` | match | NotSigned |
| `dist\win-unpacked\Radar.exe` | 250,802,688 B | `F98B80F7...6DEDF2` | match | NotSigned |

Hashes were recalculated independently with `Get-FileHash -Algorithm SHA256`; full values are in
`GITHUB_PUBLICATION_REPORT.md` and the release notes.

## 7. `app.asar` inspection

PASS - `app.asar` contains only `out/**` (main, preload, renderer assets) and `package.json`.
No `.env`, secrets, settings, logs, databases, QA output or personal data (search for
`settings.json|secrets|hotkeys.json|.env|.key|.pem|sqlite|docs/qa|.log` returned nothing).

## 8. Installer / portable verification

| Check | Result |
|---|---|
| Installer install (silent) | PASS - exit 0 |
| Installed executable launch | PASS - full feature check |
| Uninstall (silent) | PASS - exit 0, `%LOCALAPPDATA%\Programs\Radar` removed |
| Portable build | PASS (earlier run of the identical artifact, hash unchanged) - Radar window appears after extraction |

## 9. Dependency security audit

| Scope | Result |
|---|---|
| Production (`npm audit --omit=dev`) | PASS - 0 vulnerabilities (no runtime npm dependencies) |
| Development tree | PARTIAL - 12 advisories remain in the electron-builder packaging chain |

Remaining advisories (all transitive/dev-only, none in `app.asar`): `tar` (high, multiple
extraction-path advisories, installed 7.5.24), `glob` (moderate, ≤14.0.5), `minimatch` (moderate,
7.0.0-11.0.7), plus the dependent `@electron/asar`, `@electron/universal`, `app-builder-lib`,
`dmg-builder`, `electron-builder`, `electron-builder-squirrel-windows`, `electron-winstaller`,
`rimraf`, `temp` entries.

- Used only when packaging/building locally, on our own trusted application files - not at runtime,
  not shipped.
- The only offered fix downgrades `electron-builder` to 25.1.0 (major). Not applied; the safe patch
  update (26.18.1) was already applied and re-verified (typecheck, 90 tests, build, packaging smoke).
- Recommendation: upgrade when electron-builder ships patched dependencies; until then, only
  package trusted inputs.

## 10. GitHub description and topics

**BLOCKED** - no GitHub write credentials. Current state: description `null`, topics `[]`.
Manual steps: repository → About (gear) → set the agreed description; add topics
`electron, react, typescript, desktop-assistant, ai-assistant, ollama, interview-preparation,
speech-to-text, desktop-automation, windows, open-source, ai-tools`.

## 11. Branch protection

**BLOCKED** - requires admin access. Exact CI check name (job): **`Typecheck, tests and build`**
(workflow `CI`). Recommended: require a PR, require that check, require up-to-date branches, block
force pushes and deletions, keep owner admin bypass. Steps: Settings → Branches → Add branch ruleset
for `main`.

## 12. GitHub security settings

| Setting | Status | Evidence |
|---|---|---|
| CodeQL | **PASS** (code-side) | `.github/workflows/codeql.yml` (codeql-action v4, `javascript-typescript`, least-privilege permissions) pushed in `940b098`; run #1 concluded **success**: https://github.com/Anish-chandra/Radar/actions/runs/49342606624 |
| Dependabot version updates | **PASS** (code-side) | `.github/dependabot.yml` (npm weekly, grouped; Actions monthly) - Dependabot immediately ran successfully for npm and Actions on `940b098` |
| Dependabot alerts / security updates | **BLOCKED** | Repository settings toggle; cannot be read or set without admin auth |
| Secret scanning / push protection | **BLOCKED** | Repository settings (plan dependent) |
| Private vulnerability reporting | **BLOCKED** | Repository settings |

Manual steps for the blocked toggles: Settings → Code security and analysis → enable Dependabot
alerts, Dependabot security updates, Secret scanning, Push protection, Private vulnerability
reporting. Code scanning already receives CodeQL results from the committed workflow.

## 13. GitHub Release publication

**BLOCKED** - no release exists (`GET /releases` → `[]`) and no write credentials are available.
Assets and notes are ready:
- Notes: `docs/RELEASE_NOTES_0.2.0.md` (with checksums and the unsigned-build warning).
- Assets: the installer and portable exe listed above.
- Tag: `v0.2.0` → `3e6038f` (unchanged; the later commits only changed docs/tests/CI, so the tag
  still represents the 0.2.0 application).
Manual steps: Releases → Draft a new release → tag `v0.2.0` → title
`Radar 0.2.0 — Independent Desktop AI Assistant` → paste notes → upload both assets → publish.

## 14. Code-signing assessment

**BLOCKED** - all three binaries verify as `NotSigned` (Authenticode). Options: OV/EV code-signing
certificate from a CA (EV gives immediate SmartScreen reputation, OV builds reputation over time),
or Azure Trusted Signing. Store the certificate in a hardware token/HSM or Azure Key Vault - never in
the repository or GitHub secrets as a PFX without hardening. Sign in CI with `signtool` plus RFC 3161
timestamping, then verify with `signtool verify /pa /v`. No certificate was purchased or requested.

## 15. Clean-room history review

- Current tree: the four research documents are **absent** (`git ls-files` shows none).
- History: they were added in `3e6038f` (root, tagged `v0.2.0`) and removed in `45af2bf`. They contain
  research text (third-party executable descriptions, observed strings, hashes) - no credentials,
  personal data, proprietary source code, decompiled code, binaries or confidential assets.
- No secret was ever committed → no credential action required.
- Recommendation: **retain history**. Rewriting would change every commit hash (the files are in the
  root commit) and require moving `v0.2.0`, which is prohibited without approval. Not performed.

## 16. README and documentation validation

PASS - `node scripts/check-readme-links.mjs`: 10 relative links, 36 anchors, 0 unresolved. Hero SVG,
static fallback and three real screenshots exist and are committed. README claims were reviewed:
no OS-level sandbox claim, no signed-build claim, cloud integrations marked as needing keys,
Windows-only platform stated.

## 17. Latest commit

`a64a2777fbe06aa1ae9eed3691b07d03917d4d6b` (local = `origin/main`, working tree clean at the start
of this audit); this report is committed afterwards.

## 18. GitHub Actions

- CI run #14: **PASS** - https://github.com/Anish-chandra/Radar/actions/runs/49350245155 (commit `a64a277`)
- CodeQL run #6: **PASS** - https://github.com/Anish-chandra/Radar/actions/runs/49350244845
- Previous CI: #13 PASS (`518a54b`), #9 PASS (`940b098`), #8 PASS, #7 PASS, #6 FAIL (`7f3ed4d`,
  timeout - fixed), #5 PASS, #4 PASS, #3 PASS.

## 18a. Open pull requests (Dependabot)

Three open PRs, all created by Dependabot after `dependabot.yml` was added. None were merged (no
GitHub write access, and merging requires review):

| PR | Update | Assessment |
|---|---|---|
| #1 | `actions/checkout` 5 → 7 | Major action bump. Radar uses `pull_request` (not `pull_request_target`), so the v7 unsafe-checkout change does not affect it. Merge only after the PR's CI run is green. |
| #2 | `actions/setup-node` 5 → 7 | Major action bump; Radar uses only `node-version` + npm cache. Merge after a green PR run. |
| #3 | dev-dependencies group: `@types/node` 24 → 26 and `typescript` 5.9 → **7.0.2** | **Do not merge blindly.** TypeScript 7 is a major (typescript-go) change that may need tsconfig changes; the group also bundles an unrelated types bump. Recommend closing or holding until the TS 7 migration is planned. |

Manual action for the owner: review each PR on GitHub, let CI run, and merge/close accordingly.

## 19. Remaining limitations

- Unsigned Windows binaries.
- Dev-toolchain advisories without a non-breaking fix.
- Release/metadata/security settings not configured (no write credentials).
- Cloud, Telegram and live Moonshine flows unverified without credentials or models.
- The full real-UI E2E suite **was re-run** in this session: 101 checks - 97 verified, 3 blocked,
  1 partially verified, 0 failed (`docs/qa/results.json`). One harness assertion was corrected
  (capture-source self-exclusion now checks the media-source ID) before the green run.

## 20. Manual tasks requiring owner action

1. Create GitHub Release `v0.2.0` with the two assets and the prepared notes.
2. Set the repository description and topics.
3. Configure branch protection for `main` requiring `Typecheck, tests and build`.
4. Enable Dependabot, secret scanning/push protection, private vulnerability reporting, CodeQL.
5. Obtain and configure a code-signing certificate if signed builds are wanted.
6. Decide whether a history rewrite for the old research text is desired (not recommended).
