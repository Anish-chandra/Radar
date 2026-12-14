# Security Documentation Index

Reporting a vulnerability: see the repository's [SECURITY.md](../SECURITY.md).
Do not open a public issue for security problems.

## Documents

| Document | Contents |
|---|---|
| [GITHUB_SECURITY_AUDIT.md](GITHUB_SECURITY_AUDIT.md) | Pre-publication secret scan, excluded files, dependency audit, decision |
| [SECURITY_EXCLUSION_MATRIX.md](SECURITY_EXCLUSION_MATRIX.md) | 27 prohibited behaviors audited (injection, hooks, keylogging, hidden capture, persistence, close-blocking, ...) |
| [RADAR_0_2_0_SECURITY_REVIEW.md](RADAR_0_2_0_SECURITY_REVIEW.md) | Trust boundaries, 0.2.0 privacy analysis, residual risks |
| [QA_REPORT.md](QA_REPORT.md) | Functional and security QA with results |

## Security model in one paragraph

Radar is a sandboxed Electron app: the renderer has context isolation, no Node integration and only
a narrow preload API. Secrets never leave the main process - they are encrypted with the OS keyring
and only sent to the provider's official endpoint. The embedded browser denies all web permissions
and blocks script URLs. Agent file operations are workspace-confined with symlink-aware checks and
terminal commands require explicit approval. Screen and audio capture only ever start from an
explicit user action with a visible indicator. There is no telemetry and no vendor update channel.

## Known residual risks

1. Approved terminal commands run with the user's privileges.
2. A small TOCTOU window exists between the sandbox check and a file operation.
3. `safeStorage` falls back to base64 when no OS keyring is available (recorded in the vault).
4. The Windows builds are unsigned.
5. Audio utterances are sent to the selected transcription provider by design.
