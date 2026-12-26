# 5. Testing optimization plan

## 5.1 What exists (measured on a 4-core, 16 GB container, Node 22.24)

| Gate | Command | Time | Result |
|---|---|---|---|
| Install | `npm ci` | 38 s | 647 packages |
| Typecheck (4 projects in sequence) | `npm run typecheck` | 32 s | clean |
| Lint with import boundaries | `npm run lint` | 16 s | clean |
| Unit and server tests | `npm test` | 110 s wall, 198 s of file time | 2,973 pass in 256 files |
| Build | `npm run build` | 33 s (repeats the client typecheck) | 3 pages |
| Browser playtests | 42 scripts in `playtest/` (4 of them account scripts) | 7 sampled: 455 s | all 7 pass |
| Account playtests | 4 scripts on the Firebase emulators | not run (emulator download) | |
| Visual regression | none; scripts save screenshots that a person or agent looks at | | |
| Security checks | none (`npm audit` noted by hand in the log) | | |
| Deployment check | `playtest/production.mjs`, `farm-site.mjs` after a build | 11 s, 3 s | pass |
| CI | none | | |

Where unit time goes:

| Directory | File time | Files | Tests |
|---|---|---|---|
| `src/farm/engine` | 84.5 s | 68 | 1,284 |
| `farm-server/src` | 73.2 s | 28 | 181 |
| `src/farm/render` | 18.2 s | 18 | 102 |
| `tools/farm-art` | 8.3 s | 6 | 33 |
| `src/farm/ui` | 6.5 s | 83 | 728 |
| everything else (all of tet, net, protocol, account) | 7.2 s | 53 | 645 |

Slowest files: `fishing-catch.test.ts` 23.8 s, `objects.test.ts` 11.6 s, `room-late-move.test.ts` 10.6 s, `room-play.test.ts` 8.8 s, `chest.test.ts` 7.9 s, `caches-sweep.test.ts` 7.2 s, `room-reconnect.test.ts` 7.0 s. Ten files are 47% of the time.

Sampled playtests: `sprint` 25 s (for a 10.4 s game), `versus` 142 s, `farm-solo` 147 s, `farm-coop` 65 s, `farm-perf` 63 s, `production` 11 s, `farm-site` 3 s. ESTIMATE for all 42 in series: 40 to 90 minutes.

## 5.2 Problems

| # | Problem | Label |
|---|---|---|
| T1 | No gate outside the agent: a PR can merge with failing tests | CONFIRMED |
| T2 | No selection: a CSS change to tet runs 84 s of farm engine tests; the choice of playtests is left to the agent | CONFIRMED |
| T3 | `playtest/lib.mjs:109` hard-codes Edge; 31 of 54 files never read `PW_CHROMIUM`, so the four core scripts cannot run in the cloud or in CI | CONFIRMED |
| T4 | Each playtest starts its own dev server, game server and browser, then exits; start-up is paid once per script | CONFIRMED |
| T5 | Server tests wait on real time (20 steps/s, reconnect windows): 73 s for 181 tests. `StepClock` exists in `farm-server/src/step.ts` and `FAST_WORLD` in the helpers, so a faster clock is already half there | CONFIRMED time, HYPOTHESIS on cause per file |
| T6 | Engine sweeps iterate many seeds or days in single tests (`fishing-catch`, `caches-sweep`) | HYPOTHESIS from names and times |
| T7 | `npm run build` repeats `tsc` that `typecheck` already ran | CONFIRMED |
| T8 | No fuzz or malformed-input test at the HTTP layer; F1 lived there | CONFIRMED |
| T9 | No check that the page's protocol version matches the server's before a deploy | CONFIRMED |
| T10 | The perf test notes it cannot check its frame budget without a GPU, so the budget is unguarded in headless runs | CONFIRMED (`farm-perf` output) |

## 5.3 Risk-based selection

One deterministic script (`npm run verify -- --changed [base]`) maps changed paths to checks. It replaces the run-and-report agent. The import boundaries make the map safe: a folder that cannot import another cannot break it.

| Changed path | Typecheck | Lint | Unit tests | Playtests |
|---|---|---|---|---|
| `specs/**`, `*.md` | no | no | no | no |
| `src/site/**`, `index.html` | client | yes | none | `farm-site` (after build) |
| `src/ui/**`, `src/render/**`, `tet/**` | client | yes | `src/ui`, `src/render` | `sprint`, `settings` |
| `src/engine/**` | client, server | yes | `src/engine`, `src/ui`, `src/net`, `server` | `sprint`, `versus` |
| `src/net/**`, `server/**` | client, server | yes | `src/net`, `server`, `src/ui/session` | `versus` |
| `src/farm/ui/**` (no session) | client | yes | `src/farm/ui` | `farm-solo` + the script named for the panel |
| `src/farm/render/**`, `src/farm/assets/**`, `tools/farm-art/**` | client, tools | yes | `src/farm/render`, `tools` | `farm-solo`, `farm-perf` |
| `src/farm/engine/**` | client, farm-server | yes | all `src/farm`, `farm-server` | `farm-solo`, `farm-coop` + the feature's script |
| `src/farm/protocol/**`, `src/farm/net/**`, `farm-server/**` | client, farm-server | yes | `src/farm/protocol`, `src/farm/net`, `farm-server` | `farm-coop`, the account scripts if `accounts/` changed |
| `farm-server/src/gateway.ts`, `host.ts`, `server/src/relay.ts` | both servers | yes | both servers | `versus` **and** `farm-coop` (shared process) |
| `src/farm/account/**`, `firestore.rules` | client | yes | `src/farm/account` | the four account scripts |
| Root config, `package*.json`, `eslint.config.js`, `vite.config.ts` | all | yes | all | `production`, `farm-site`, `sprint`, `farm-solo` |

The script fails closed: a path that matches no row runs everything.

| Stage | Runs | Budget |
|---|---|---|
| While implementing | the one test file being changed (`npx vitest run <file>`) | seconds |
| Before a handoff or commit | `verify --changed`: typecheck + lint + selected unit tests | under 90 s for one area |
| Before a PR | the same plus the selected playtests | 2 to 6 minutes |
| On the PR (CI) | typecheck, lint, all unit tests, build: the full set, in parallel jobs | about 3 minutes |
| Before a release | everything, all playtests, account scripts, protocol-pair check | 20 to 40 minutes, sharded |

Selection is for speed during work. The full set still runs in CI on every PR, so a wrong map cannot let a regression merge.

## 5.4 Pipeline

```mermaid
flowchart LR
  E[Edit] --> F["Focused test file"]
  F --> V["verify --changed<br/>typecheck | lint | selected vitest (parallel)"]
  V --> P["Selected playtests<br/>shared servers, one browser"]
  P --> PR[Open PR]
  PR --> CI["CI: typecheck | lint | all vitest | build"]
  CI --> MG[Merge]
  MG --> RL["Release check (manual trigger):<br/>all playtests in 4 shards, account scripts,<br/>protocol pair, fuzz"]
  RL --> DP["Deploy page and server together"]
```

## 5.5 Speed-ups, by return

| Change | Expected gain | Risk |
|---|---|---|
| CI on PR with three parallel jobs (typecheck, lint, test) and the npm cache | A gate that does not depend on an agent; about 3 minutes; free for a public repo | None to the product |
| `verify --changed` | A tet or UI change drops from about 160 s of checks to under 40 s (ESTIMATE from the table in 5.1) | A wrong map; covered by CI |
| Chromium fallback in `playtest/lib.mjs` (`channel: 'msedge'` unless `PW_CHROMIUM` is set) | All playtests runnable in the cloud and in CI | None |
| One harness that starts servers once and reuses one browser with a fresh context per script | Saves the start-up of about 40 scripts; ESTIMATE 5 to 15 s each | Shared state between scripts: use a fresh context and a fresh room per script |
| Shard playtests across processes (they already pick free ports) | Release run divided by the shard count, up to the CPU count | Timing-sensitive checks (`farm-perf`) must run alone |
| Virtual clock in the slow server tests | Up to 73 s to a fraction (HYPOTHESIS until profiled) | Tests that exist to prove real-time behaviour must keep the real clock |
| Split or trim the seed sweeps in the 6 slowest engine files; keep the full sweep under a `release` tag | Up to 70 s of file time | Lower day-to-day coverage of rare seeds; the tagged run keeps it |
| `build` without the repeated `tsc` when typecheck already ran | 10 to 15 s | None |

## 5.6 Reusable game verification harness

Most of it exists and only needs a name and a contract. Build on `playtest/lib.mjs` (already shared), the DEV handles (`src/ui/dev.ts`, `src/farm/ui/dev.ts`), `farm-server/src/test-helpers.ts` and `server/src/test-helpers.ts`.

| Layer | Contract each game implements | Exists today |
|---|---|---|
| Boot | `startServers()` returns URLs on free ports; `openGame(page, slug)` waits for the DEV handle | yes, per script |
| DEV handle | one object on `window` (DEV builds only): `ready`, `state()`, `seed(n)`, `setTimeScale(n)`, `errors` | yes in both games, with different shapes |
| Smoke | Page loads, canvas draws non-blank pixels, 0 console errors, at three viewport sizes | yes (`createChecks`, `SIZES`) |
| Core loop | A scripted player reaches a known end state from a fixed seed | tet autoplayer; farm scripts |
| Multiplayer | N browser contexts in one room; assert every client's state hash converges | `versus`, `farm-coop` |
| Protocol bots (no browser) | Headless clients that join and act, for sync and load | farm server tests; this audit's probe did it for both games in 60 lines |
| Faults | Kill and restart the server mid-session; `context.setOffline(true)`; throttled network; a hidden tab | **missing**: listed as "not checked" in the log |
| Budget | Bundle size per page, frame time, patch interval p99 | `farm-perf` only |

New work for the harness, in order: the fault layer (it covers the gaps the log has carried since 2026-12-18), a state-hash convergence helper, bundle-size budgets in `production.mjs`, and an HTTP fuzz test for the gateway and both servers (malformed requests, oversized bodies, bad upgrade headers) that asserts the process is still alive.

Browser compatibility: Playwright ships Firefox and WebKit builds, but this environment has Chromium only and the rule is "never download a browser". A second engine is a decision for you; a release-only Firefox smoke run is the smallest useful step.

## 5.7 Success measures

- Median time from edit to verified handoff, by task category (from the metrics log).
- CI time on a PR: target 4 minutes or less.
- Unit suite wall time: target 60 s or less (from 110 s).
- Escapes: defects found by review or by you after `verify` passed. This must not rise; if it does, widen the map row that missed it.
