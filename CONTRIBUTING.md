# Contributing to Radar

Thanks for helping improve Radar. This guide keeps contributions easy to review.

## Getting started

```powershell
git clone https://github.com/Anish-chandra/Radar.git
cd Radar
npm install
npm run dev
```

Requirements: Windows 10/11 and Node.js 20+ (developed with Node 26).

## Before you open a pull request

Run all three checks locally:

```powershell
npm run typecheck
npm test
npm run build
```

The real-UI E2E suite (`node tests/e2e/qa.e2e.mjs`) needs a Windows desktop session and Ollama;
run it when your change touches UI, capture, audio, browser, agent or IPC code.

## Guidelines

- Keep changes focused; avoid unrelated refactors.
- Follow the existing code style (TypeScript strict mode, no `any` unless justified).
- Every fix should come with a test when practical.
- Do not include API keys, tokens, personal paths, screenshots of private screens or model files.
- Preserve the security model: renderer stays sandboxed, new privileged work goes in the main
  process behind a narrow IPC handler, and file access stays inside the workspace.
- Never weaken a test or delete a failing check to get a green build.

## Commit messages

Short imperative subject, e.g. `fix: exclude Radar windows from capture sources`.
Add a body when the reason is not obvious.

## Pull request process

1. Fill in the PR template (summary, changes, tests, security notes).
2. Link the related issue when there is one.
3. A maintainer reviews and may ask for changes.
4. CI must pass (typecheck, unit tests, build).

## Reporting bugs and security issues

- Bugs and feature ideas: GitHub Issues (templates are provided).
- Security problems: **do not open a public issue** - follow [SECURITY.md](SECURITY.md).

## Code of Conduct

Participation is governed by [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
