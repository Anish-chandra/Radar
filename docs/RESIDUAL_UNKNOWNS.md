# Residual Unknowns

Updated after the final completion phase. Statuses: `resolved`, `partially answered`, `unresolved`, `blocked`, `out of scope`.

| Question | Status | Why it stays open | Next probe |
|---|---|---|---|
| Exact tier semantics (`pro_tier`, `elite_tier`, `ultra_tier`) | out of scope | Strings only; gating intentionally not replicated | none - replaced by usage tracker |
| Vendor update protocol payload | out of scope | Endpoint string observed, network never contacted | none - own GitHub releases used |
| Full interview audio pipeline (VAD, chunk sizes) | partially answered | Bridge now matches the installed API and consumes raw PCM; no model downloaded to hear a real transcript | download an English Moonshine model and speak into the mic |
| Duel window geometry logic | partially answered | Target runtime observation declined (safety); our overlay is our own design | none |
| Browser proxy implementation | resolved | Proxy routing proven end-to-end (`GET http://example.com/ HTTP/1.1` reached the test proxy) | - |
| Telegram command set | partially answered | Our allowlisted set is `/status`, `/send`, `/screenshot`, `/quit`; target's set is not statically enumerable | live bot test |
| `CheckDesktopJump` trigger | out of scope | Deliberately not reconstructed | - |
| Version comparison against another Ofradr build | unresolved | Only one build is installed | provide a second `hope.exe` sample |
| Crash behavior of the target | unresolved | No crash dump; target execution declined | provide a crash dump for `inspect_recorded_crash` |
| Cloud provider authentication/streaming | blocked | No API keys; adapters are mock-tested | add user keys and run the chat flow |
| Live Moonshine transcription | blocked | No model downloaded; `moonshine_voice` is installed and the bridge is verified | enable auto-download or set the model folder |
| Web Speech fallback | blocked | Requires a Chromium speech backend, not available/verifiable headlessly | test in a normal desktop session |
| Telegram authenticated command flow | blocked | No bot token | configure token + chat ID |
| Native export dialog | blocked | Not automatable via Playwright | manual check |
| Intermittent E2E window close | unresolved | 3 of ~12 runs aborted; stack trace shows no JS caller, app exits 0; memory stable (~800-970 MB); final run clean | keep the harness telemetry and rerun if it recurs |
| System loopback audio with real speech | partially answered | Loopback capture implemented via Electron desktop audio; no automated audio playback/speech to verify a transcript | play known speech and compare the transcript |
| Live Groq/OpenAI Whisper transcription | blocked | No API keys; mock-server tests pass | add a key and record a sentence |
| Interviewer-triggered AI answer from real speech | partially answered | Routing rules and the AI answer path are verified; source separation with real audio is not | dual-source recording with a second speaker |
| `Ctrl+Shift+L` availability | blocked on this machine | Another application owns the combination; Radar reports the conflict | choose a free combination or close the owning app |
| Web Speech fallback | blocked | Requires a Chromium speech backend that cannot be verified headlessly | test in a normal desktop session |

Boundary: procedure symbols in the target are stripped, and no runtime capture of `hope.exe` was performed
because it resizes/overlays the desktop, blocks close and respawns itself. Claims about the target are
static-evidence only; claims about Radar come from the E2E, integration and unit results.
