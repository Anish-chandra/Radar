# Development

## Prerequisites

- Windows 10/11 (the only supported platform).
- Node.js 20+ (developed with Node 26) and npm.
- Optional for real-AI testing: [Ollama](https://ollama.com) with a pulled model.
- Optional for Moonshine: Python 3.10+ with `moonshine-voice`.

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Electron with hot reload (electron-vite) |
| `npm run build` | Production bundles into `out/` |
| `npm start` | Run the production build |
| `npm run typecheck` | `tsc --noEmit` for main/preload and renderer |
| `npm test` | Vitest unit + integration tests |
| `node tests/e2e/qa.e2e.mjs` | Full real-UI E2E (needs desktop + Ollama) |
| `node tests/e2e/package-check.mjs [exe]` | Verify a packaged executable |
| `node scripts/make-icon.mjs` | Regenerate `build/icon.png` |

## Layout

- `src/main` - Electron main process. Each feature has a service (`ai-service`, `browser-service`,
  `interview-service`, `agent-service`, `dual-service`, `hotkeys`, ...) wired in `index.ts`.
- `src/preload` - the only bridge to the renderer (`window.radar`).
- `src/shared` - types, IPC channel names, defaults and pure helpers (`instructions`, `audio`,
  `interview-routing`, `merge`, `tokens`, `version`, `url`, export/import).
- `src/renderer` - React UI. Views in `components/`, chat state in `hooks/useChat.ts`.

## Conventions

- TypeScript strict mode; no `any` unless justified.
- Privileged work belongs in the main process behind an explicit IPC handler; validate inputs
  (`sanitizeSettingsPatch`, `sanitizeInstructions`, UUID checks, URL allowlists).
- Never return secrets to the renderer.
- Keep the three instruction profiles isolated - use `resolveInstructions` instead of concatenating
  prompts.
- Pure logic goes into `src/shared` so it can be unit-tested without Electron.

## Testing

```powershell
npm run typecheck
npm test
npm run build
node tests/e2e/qa.e2e.mjs   # Windows desktop + Ollama required
```

The E2E harness launches the real app with Playwright, drives the UI, uses real Ollama inference,
real screen capture, a local proxy and the real filesystem. Results are written to
`docs/qa/results.json` (git-ignored).

## Debugging

Set `RADAR_DEBUG=1` before launching to forward renderer console output and window lifecycle events
to the terminal.

## Packaging

```powershell
npm run build
npx electron-builder --win nsis portable
```

Artifacts land in `dist/` (installer, portable exe, `win-unpacked/`). The 0.1.0 artifacts are kept.
