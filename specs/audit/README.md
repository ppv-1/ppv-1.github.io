# Platform, multiplayer and agent-workflow audit

Date: 2026-12-26. Base: `master` at `3625598`. Scope: read-only audit plus local measurements. No production code was changed, and the Render server and Firebase were never contacted.

## How to read this

| File | Deliverable |
|---|---|
| [01-architecture.md](01-architecture.md) | Product architecture, multiplayer, scalability |
| [02-agent-workflow.md](02-agent-workflow.md) | Map of instructions, skills, tools, agents and gates |
| [03-context.md](03-context.md) | Context and token audit, proposed layering |
| [04-observability.md](04-observability.md) | Tracing, metrics and dashboard design |
| [05-testing.md](05-testing.md) | Risk-based verification pipeline and the game verification harness |
| [06-roadmap.md](06-roadmap.md) | Findings in full (P0 to P3) and the phased plan |
| [07-measurement.md](07-measurement.md) | Baselines, how each was taken, KPIs and targets |
| [08-target-architecture.md](08-target-architecture.md) | Target platform and workflow |
| [scripts/agent-metrics.mjs](scripts/agent-metrics.mjs) | Transcript parser: tokens, time, tools per session and subagent |

Labels used everywhere: **CONFIRMED** (read in the code or measured here), **HYPOTHESIS** (reasoned, not measured), **ESTIMATE** (computed from a measured number with a stated assumption).

## The ten findings that matter most

| # | Pri | Finding | Evidence |
|---|---|---|---|
| F1 | P0 | One unauthenticated HTTP request stops the server process, and with it both games. Reproduced on a local host process (exit code 1). The request is not written here because this repo is public | 06-roadmap F1 |
| F2 | P0 | The farm server has no cap on request body size at matchmaking and no global cap on rooms; each unauthenticated create runs a 20 Hz room | `farm-server/src/room.ts:201,224`, `open-world.ts:27` |
| F3 | P1 | Nothing checks a PR except the agent that wrote it: no typecheck, lint or test in CI. 43 PRs merged this way | `.github/workflows/` has only the manual deploy |
| F4 | P1 | The server redeploys on every merge to `master`; the page is deployed by hand (intended). A protocol step merged without a page deploy locks every co-op player out, and "reload" does not help | `render.yaml` `autoDeploy: true`; `PROTOCOL_VERSION` 53 |
| F5 | P1 | A cloud session cannot follow `CLAUDE.md`: no dependencies, Node 22 not 24, no Edge (the four core playtests hard-code it), and none of the repo's skills or subagents load | `playtest/lib.mjs:109`; `.claude/` absent |
| F6 | P1 | Every session and every subagent loads 41 kB of `CLAUDE.md`, 58% of it a decisions log. A main session starts at 105,794 tokens before any work | measured from the transcript |
| F7 | P1 | Three client faults lose progress or the page: two tabs overwrite the solo save, one exception freezes Tillwick's loop for good, no error boundary | `src/farm/ui/storage.ts:85`, `play-loop.ts:147` |
| F8 | P1 | Firestore free quota is the first hard ceiling: an open world writes every 60 s with no dirty check (about 13 always-open worlds use the daily writes), and each solo cloud save downloads the whole old save | `world-session.ts:226`, `src/farm/account/firebase.ts:250` |
| F9 | P1 | Verification has no selection: every change runs all 2,973 unit tests (110 s) and whichever of 42 playtest scripts the agent picks; seven of them took 455 s | 07-measurement |
| F10 | P2 | Tillwick's first load is 1.67 MB (about 367 kB gzip of script), with the co-op SDK in the solo path and the atlas data shipped twice. The landing page downloads a 329 kB font | build output, 07-measurement |

What is in good shape (CONFIRMED): engine purity and determinism, the import boundaries ESLint enforces, server-side validation of farm intents, account authorization and Firestore rules, save migration and corrupt-save handling, the structured handoff notes, and steady-state server latency (patch interval p99 51.7 ms at 200 local sockets).

## Recommended order

1. **Phase 0, hours:** harden the server (F1, F2).
2. **Phase 1, 1 to 2 days:** workflow foundations: PR checks, a cloud setup script and Chromium fallback, split `CLAUDE.md`, prune skills, start recording metrics (F3, F5, F6).
3. **Phase 2:** player-facing reliability and quota (F4, F7, F8).
4. **Phase 3:** change-based verification and a faster playtest harness (F9).
5. **Phase 4:** seams for a third game and bundle work (F10 and the shared layer).
6. **Phase 5:** scale-out, only when the measurements in 07 say so.

Each phase has success criteria in [06-roadmap.md](06-roadmap.md). Nothing is implemented until you approve a phase.
