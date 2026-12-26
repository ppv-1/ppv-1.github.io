# 7. Measurement framework

All baselines were taken on 2026-12-26 at `master` `3625598`, in one cloud container: 4 cores, 16 GB, Linux, Node 22.24.0, Chromium 1243 headless. Local numbers are for comparison with later runs on the same kind of machine, not predictions for Render or for a player's device.

## 7.1 Website

| Metric | Baseline | How | Target |
|---|---|---|---|
| Landing: requests, bytes | 4, 352,756 (font 328,636) | `vite preview` + Playwright resource timing | under 60 kB |
| `/tet/`: requests, bytes, canvas | 6, 626,067 raw, canvas at 102 ms | same | hold |
| `/farm/` menu: requests, bytes | 8, 1,672,609 raw (script 1,296,112) | same | script 300 kB gzip or less |
| Shared chunk | 497.69 kB, 155.81 kB gzip | `npm run build` | hold |
| Farm chunk | 757.26 kB, 210.73 kB gzip | same | 150 kB gzip or less with the co-op code split out |
| tet chunk | 84.25 kB, 29.90 kB gzip | same | hold |
| Firebase chunk (lazy) | 345.02 kB, 77.06 kB gzip | same | hold, stay lazy |
| Atlas JSON | 312.45 kB, 9.86 kB gzip, plus a second copy inside the farm script | same | one copy |
| Bitter font | 328.64 kB TTF | same | WOFF2 subset |
| Full-farm frame p99 | 66.8 ms in headless software rendering; the script itself says its 33 ms budget is not checked without a GPU | `node playtest/farm-perf.mjs` | measure once on a real GPU; then hold under 33 ms |

Not measured: the live site (cache headers, real network), any device with a GPU, mobile.

## 7.2 Multiplayer (local probe)

One `node farm-server/src/host.ts` process; clients in a second process on the same machine. Farm rooms hold 4 players who each send a turn 4 times a second; tet matches send an input batch every 50 ms per player. 15 s per level. The probe is not in the repo (it lives in the session scratchpad); 05-testing section 5.6 proposes it as the protocol-bot layer.

| Sockets | Farm rooms | tet matches | CPU (one core) | RSS | Farm patch interval p50 / p99 / max | tet relay delay p50 / p99 | Event-loop delay p99 |
|---|---|---|---|---|---|---|---|
| 0 | 0 | 0 | 2.9% | 103 MB | | | 8.2 ms |
| 48 | 8 | 8 | 10.3% | 112 MB | 50.2 / 68.9 / 262 ms | 0.7 / 5.0 ms | 7.3 ms |
| 100 | 17 | 16 | 13.2% | 116 MB | 50.1 / 51.3 / 53.9 ms | 0.5 / 1.5 ms | 6.0 ms |
| 200 | 34 | 32 | 21.2% | 126 MB | 50.2 / 51.7 / 54.7 ms | 0.6 / 2.1 ms | 6.1 ms |

Notes:
- The event-loop sampler's resolution is 5 ms, so its floor is about 5 ms.
- The 262 ms outlier at the first level and one 839 ms event-loop stall while the first rooms were created are cold-start effects (first room, first code paths); they did not recur at higher levels.
- Farms were new and small, and players only turned. Not measured: late-game farms near the 715,638-character save, day ends, saves to Firestore, real walking and tool use.

| KPI | Baseline | Target | Trigger for scale work |
|---|---|---|---|
| Farm patch interval p99 at 200 sockets | 51.7 ms | 60 ms or less | over 60 ms in real traffic |
| Server event-loop delay p99 | about 6 ms | 20 ms or less | over 20 ms |
| CPU per small active farm room | about 0.5% of a core (ESTIMATE) | measure large farms | |
| Memory per small farm room | about 0.6 MB (ESTIMATE) | bounded by a room cap | |
| Process deaths from bad input | 1 known way (F1) | 0 | any |
| Cold start of the free instance | about 1 minute (decisions log, not measured here) | plan limit | |

Load-test scenarios to run later, each needing your approval:
1. **Large farms:** 20 rooms loaded from a maximal save, 4 scripted players each using tools; measure step p99, save stringify time and event-loop delay.
2. **Day-end storm:** all rooms end the day in the same second.
3. **Churn:** 10 joins and leaves a second for 5 minutes; watch memory for growth.
4. **Abuse:** unlimited creates and oversized bodies after Phase 0; expect refusals and flat memory.
5. **Staging on Render's plan:** scenario 1 at 10, 20 and 40 rooms on a separate free service, never on the live one.

## 7.3 Verification pipeline

| Check | Baseline | Target |
|---|---|---|
| `npm ci` | 38.2 s | out of the session (setup script) |
| `npm run typecheck` | 32.4 s | hold; in parallel with lint and tests |
| `npm run lint` | 16.4 s | hold |
| `npm test` | 110.0 s wall; 2,973 tests, 256 files, 0 failed | 60 s or less |
| `npm run build` | 33.4 s | 20 s (no repeated `tsc`) |
| Fixed checks in sequence | about 192 s | under 40 s for a one-area change |
| `sprint` / `versus` / `farm-solo` / `farm-coop` / `farm-perf` / `production` / `farm-site` | 24.9 / 142.2 / 146.6 / 64.8 / 63.0 / 10.7 / 2.9 s | shared harness: minus start-up each |
| Playtests runnable in a fresh cloud session | 23 of the 54 files honour `PW_CHROMIUM`; the 4 core scripts fail | all |
| Verification reliability | 7 of 7 sampled playtests passed once; no repeat runs, so flakiness is unknown | 20 consecutive green runs of the PR gate |

## 7.4 Agent workflow

| Metric | Baseline | Source | Label |
|---|---|---|---|
| Main session first-request context | 105,794 tokens | transcript | CONFIRMED |
| Subagent first-request context | 26,428; 26,505 tokens | transcript | CONFIRMED |
| `CLAUDE.md` | 40,921 bytes, about 10,200 tokens | file | ESTIMATE (4 bytes per token) |
| Decisions log share | 23,935 bytes, 58% | file | CONFIRMED |
| Specs | 843,065 bytes, about 211,000 tokens | files | ESTIMATE |
| Skills | 37 folders, 341,638 bytes of `SKILL.md`; 12 named in `CLAUDE.md` | files | CONFIRMED |
| This audit, main thread (before the report was written) | 35 requests, 33,464 output tokens, 136,084 cache-write, 5,256,742 cache-read, peak context 193,034, 39 tool calls, 2 tool errors, 0 compactions | script | CONFIRMED |
| This audit, opus review 1 | 20,635 output, 242,133 cache-write, 2,058,912 cache-read, 78 tool calls, 179 s | script, harness | CONFIRMED |
| This audit, opus review 2 | 17,331 output, 263,499 cache-write, 727,995 cache-read, 79 tool calls, 143 s | script, harness | CONFIRMED |
| Handoffs | 20 files, mean 2.5 kB, almanac phase only | files | CONFIRMED |
| Commits, PRs, fix commits | 168, 43, 33 (20%) | git | CONFIRMED |
| Escalations recorded | 0 | logs | CONFIRMED as recorded |
| Historical tokens, time and tool calls per task | **not available here**: past transcripts are on the owner's machine | | missing data |
| Skill activation frequency | **not available here** | | missing data |

To fill the two missing rows, run on the machine that holds the history:

```
node specs/audit/scripts/agent-metrics.mjs            # table
node specs/audit/scripts/agent-metrics.mjs --json > runs.json
```

## 7.5 KPIs to track from now on

| KPI | Definition | Direction |
|---|---|---|
| Tokens per merged PR | sum over all threads of input + output + cache-write, and cache-read reported separately | down |
| Time per merged PR | first to last record of its sessions, minus waits for the user where the transcript shows them | down |
| First-request context | `firstContext` per thread kind | down |
| Verify time by category | from the verify script's log | down |
| Tool errors per session | failed tool results | down |
| Rework rate | fix commits within 7 days that touch files of a feature PR, per feature PR | flat or down |
| Review findings per PR | counted in the handoff's Metrics line | flat or down |
| Escapes | defects found after `verify` and CI passed | flat or down |
| Server: process restarts, event-loop p99, rooms, sockets | `/healthz` once it exists | within targets |

Rule for every optimisation: record the KPI before, change one thing, record it after over at least five comparable tasks. A token saving that raises the rework rate or the escapes is reverted.
