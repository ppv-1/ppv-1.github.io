# 6. Prioritized findings and roadmap

Complexity: S (under half a day), M (1 to 2 days), L (more). Evidence labels as in the README.

## P0: critical

### F1. One unauthenticated request stops the server
1. **Problem:** a single malformed HTTP request, with no sign-in, ends the Node process. Both games go down until Render restarts it.
2. **Evidence:** CONFIRMED by reproduction on a local `npm run host` process: the process printed an uncaught `TypeError` and exited with code 1; the next request got no answer. The exact request is given to the owner outside this public file. Code path: the gateway forwards requests unfiltered; a library handler behind it is called without a catch; no `unhandledRejection` handler exists in `server/` or `farm-server/`, and `farm-server/src/server.ts:58` turns Colyseus's own off. Whether Render's edge filters the request first: not tested (production was not touched).
3. **Root cause:** no process-level guard, and the gateway passes input to a library that throws on it. Related: schema sync, events and snapshots run outside the try block of `runStep` (`room.ts:806-820, 253`), and a throw in `build()` is an unhandled rejection (`world-session.ts:228, 255`).
4. **Impact:** total outage of both games from one request; every tet match forfeits, every guest farm falls back to its last host snapshot.
5. **Solution:** (a) the gateway refuses request shapes the games never send, before proxying; (b) `process.on('unhandledRejection')` and `('uncaughtException')` in `host.ts` that log and keep serving (or exit cleanly after closing rooms); (c) widen the try block in `room.ts` so one room's fault disposes that room only; (d) an HTTP fuzz test that asserts the process is alive.
6. **Complexity:** S.
7. **Expected improvement:** a class of whole-process failures becomes a logged 4xx or one lost room.
8. **Risks:** a catch-all handler can hide real bugs: it must log the stack and count it in `/healthz`.
9. **Success measure:** the reproduction request is refused and the process answers the next request; the fuzz test passes in CI.

### F2. No body limit and no room cap on the farm server
1. **Problem:** matchmaking requests have no size limit, and nothing caps the number of rooms or connections.
2. **Evidence:** CONFIRMED in code. No `bodySizeLimit` is passed (`node_modules/@colyseus/better-call/dist/node.mjs:6-9`); `MAX_SAVE_CHARS` is checked only after parsing (`src/farm/protocol/messages.ts:259-267`); `maxClients` is unlimited (`farm-server/src/room.ts:201`); no cap near `room.ts:224` or `open-world.ts:27`. Each unauthenticated create runs a 20 Hz room for about 15 s without a socket. tet caps rooms at 500 but not connections.
3. **Root cause:** limits were designed per message and per room, not per process.
4. **Impact:** memory or CPU exhaustion of a small shared instance by one script; again both games.
5. **Solution:** reject bodies over a fixed size at the gateway before proxying (the legal maximum is known: 917,504 characters plus an envelope); a global farm room cap and a per-IP connection cap in the gateway (it already tracks every socket); disconnect a client that stays over the message rate (`rate-limit.ts:15` only drops).
6. **Complexity:** S to M.
7. **Expected improvement:** bounded memory and CPU under abuse.
8. **Risks:** a per-IP cap can hit several players behind one address: set it well above 4.
9. **Success measure:** a local script that opens rooms without limit is refused at the cap; RSS stays under a stated bound in the load probe.

## P1: high impact

### F3. No machine gate on pull requests
1. **Problem:** the only check of a change is the session that made it.
2. **Evidence:** CONFIRMED. `.github/workflows/` holds only `pages.yaml`; 43 PRs merged.
3. **Root cause:** verification was designed as an agent duty in `CLAUDE.md`.
4. **Impact:** a wrong claim of "tests pass" merges, and `master` auto-deploys the server (F4). It also forces agents to rerun everything to trust the base.
5. **Solution:** a `checks.yaml` workflow on `pull_request`: three parallel jobs (typecheck, lint, `npm test`) and a build. It does not deploy; the manual page deploy stays as it is.
6. **Complexity:** S.
7. **Expected improvement:** a full gate in about 3 minutes (ESTIMATE from 32 s + 16 s + 110 s + 33 s plus install); agents can run the selected subset locally and leave the full set to CI.
8. **Risks:** slow or flaky tests block merges: `tools/farm-art` A-AC-12 already timed out under load once (decisions log).
9. **Success measure:** every PR shows the four checks; zero merges with a red check.

### F4. Server and page release separately
1. **Problem:** a merge that changes `PROTOCOL_VERSION` redeploys the server at once; the page changes only when you run the deploy.
2. **Evidence:** CONFIRMED. `render.yaml` has `autoDeploy: true` on `master`; `pages.yaml` is manual (intended); the client treats a version mismatch as final and says to reload (`coop-session.ts:394`), which cannot help while the page is the older side. Every redeploy also forfeits running tet matches (`relay.ts:415`) and ends farm sessions with 4001.
3. **Root cause:** two deploy triggers for one versioned pair.
4. **Impact:** co-op is closed to everyone between a merge and the page deploy; any merge at all, even of documents, restarts the server and drops live games.
5. **Solution (keeps the manual page deploy):** set `autoDeploy: false` and add one step to `pages.yaml` that calls the Render deploy hook, so one button releases both. Also: the server sends its version in the refusal, and the page says "the game is being updated, try again in a few minutes" when it is the older side.
6. **Complexity:** S.
7. **Expected improvement:** no version gap; no restarts from unrelated merges.
8. **Risks:** a deploy-hook URL is a secret (Actions secret); a server-only fix then also needs the button.
9. **Success measure:** server restarts per week equal page deploys per week.

### F5. Cloud sessions cannot follow the documented workflow
1. **Problem:** a cloud session starts without dependencies, on Node 22, without Edge, and without the repo's skills or subagents.
2. **Evidence:** CONFIRMED here: `node_modules` empty at start; `node -v` 22.24.0; `sprint`, `versus`, `farm-solo`, `farm-coop` exit 1 in 5 s (`playtest/lib.mjs:109`); the session's skill list has none of the 37; `.claude/` is absent.
3. **Root cause:** the workflow was built on one local Windows machine; `.claude/` is excluded from git.
4. **Impact:** each cloud session spends its first minutes and tokens rediscovering this, then skips or fakes around the playtests. Verification items 4 and 6 of `CLAUDE.md` cannot be met.
5. **Solution:** an environment setup script (`npm ci`); `lib.mjs` uses `PW_CHROMIUM` when set and Edge otherwise; track `.claude/skills` links and `.claude/agents/` in git (settings stay untracked); correct the Node line in `CLAUDE.md`.
6. **Complexity:** S.
7. **Expected improvement:** 38 s of install moved out of every session; all playtests runnable in the cloud and in CI.
8. **Risks:** tracking `.claude/skills` changes a recorded decision ("local only"): your call.
9. **Success measure:** `node playtest/sprint.mjs` exits 0 in a fresh cloud session with no manual step.

### F6. Always-loaded context is twice what it needs to be
1. **Problem:** `CLAUDE.md` is 40,921 bytes; 58% is a dated decisions log.
2. **Evidence:** CONFIRMED sizes; a main session's first request is 105,794 tokens and a subagent's about 26,400 (transcript).
3. **Root cause:** one file serves as rules, map and history.
4. **Impact:** about 6,000 tokens (ESTIMATE) re-read on every request of every thread; rules get harder to find, and the file breaks its own 200-line limit.
5. **Solution:** move the log to `specs/decisions.md`; keep in `CLAUDE.md` only decisions that change daily behaviour; add `specs/INDEX.md` and four directory notes (03-context section 3.5).
6. **Complexity:** S.
7. **Expected improvement:** about 6,000 fewer tokens per request per thread; in a session like this one, roughly 200,000 fewer cache-read tokens in the main thread alone.
8. **Risks:** a rule that lived only in the log gets missed. Mitigation: move, never delete, and link it.
9. **Success measure:** `firstContext` in the metrics script before and after; fix-commit rate does not rise.

### F7. Three client faults that lose progress
1. **Problem:** (a) two tabs on the solo farm overwrite each other's save; (b) one exception in Tillwick's frame stops the loop for good; (c) a render error blanks the page.
2. **Evidence:** CONFIRMED in code, not reproduced in a browser. (a) `src/farm/ui/storage.ts:85-87` writes with no revision check; tabs write on hide and pagehide (`src/farm/App.tsx:196-206`). (b) `src/farm/ui/screens/play-loop.ts:147-151` runs `step()` before scheduling; tet schedules first. (c) no error boundary in `src/`.
3. **Root cause:** the cloud path got revision checks; the device path did not. The loop order differs between the games.
4. **Impact:** silent loss of hours of play for (a); a frozen game with no message for (b).
5. **Solution:** a save revision counter checked before write, plus a `storage` listener that tells the older tab; schedule the next frame before `step()` and show an error panel on throw; one error boundary per game root.
6. **Complexity:** S to M.
7. **Expected improvement:** no silent overwrite; faults become visible and recoverable.
8. **Risks:** the save format must not change without a migration: keep the counter outside the save text.
9. **Success measure:** a two-tab playtest that fails today and passes after.

### F8. Firestore free quota is the first hard ceiling
1. **Problem:** writes and downloads scale with open time, not with change.
2. **Evidence:** CONFIRMED in code and arithmetic. The 60 s world write has no dirty check (`farm-server/src/world-session.ts:226`): 1,440 writes a day per open world, so about 13 always-open worlds use 20,000 writes. Each solo cloud save reads the whole old document (`src/farm/account/firebase.ts:250`; the server uses a field mask at `accounts/firebase.ts:174`). The world list downloads every full save to show a date (`firebase.ts:195`). Repeated day ends by a lone sleeper trigger a write each (`room.ts:808-816`).
3. **Root cause:** the budget in `specs/farm/accounts.md:17` counts writes only, per save, not per idle hour.
4. **Impact:** past the quota, saves fail for every account until the next day.
5. **Solution:** skip the interval write when nothing changed since the last one; a minimum gap between day-end writes; read only the revision field in the client transaction; store the date label beside the save so the list needs no save text.
6. **Complexity:** M (touches the save document shape: needs the spec first).
7. **Expected improvement:** idle worlds cost zero writes; list reads drop from megabytes to bytes.
8. **Risks:** a wrong dirty flag loses progress: derive it from the engine's state hash, already used for replay tests.
9. **Success measure:** emulator playtest counts writes for a 10-minute idle world: from 10 to 0 or 1.

### F9. Verification has no selection and no shared harness
1. **Problem:** every change pays the full unit run; playtests are chosen by judgement and each boots its own stack.
2. **Evidence:** CONFIRMED timings in 05-testing section 5.1.
3. **Root cause:** one `npm test`, one script per feature, no path map.
4. **Impact:** about 160 s of fixed checks per verification, plus minutes per playtest, repeated by each lane and again by the main session.
5. **Solution:** `npm run verify -- --changed`, the shared harness and the slow-test work in 05-testing sections 5.3 to 5.5.
6. **Complexity:** M.
7. **Expected improvement:** small changes verify in under 40 s; a release run in 20 to 40 minutes sharded (ESTIMATE).
8. **Risks:** a wrong map; CI runs the full set regardless.
9. **Success measure:** median edit-to-handoff time by category; escapes do not rise.

## P2: medium

| # | Finding | Evidence | Solution | Cx | Measure |
|---|---|---|---|---|---|
| F10 | Tillwick first load 1.67 MB raw, about 367 kB gzip script | build output; `App.tsx:9`; `icon-frame.ts:3-4` | Dynamic-import the co-op session; one atlas source; WOFF2 subset of Bitter; drop the font from the landing | M | farm script 300 kB gzip or less; landing under 60 kB |
| F11 | Skills: 25 of 37 unused, 3 duplicates, 7 stale pins | 03-context 3.4 | Prune to 16, fix the lock and the count in `CLAUDE.md` | S | lock entries equal folders |
| F12 | No record of agent cost | 02 W9 | Metrics hook + `runs.jsonl` + static dashboard (04) | S to M | a line per merged PR |
| F13 | Redeploy ends live games: tet forfeits both players, farm does not rejoin | `relay.ts:415`, `versus-state.ts:175`, `coop-session.ts:394` | "Server restarting" result with no forfeit; farm auto-rejoin after 4001 with the last snapshot | M | restart playtest in the fault layer |
| F14 | Guest seats can be taken with a key the room publishes | `schema.ts:179`, `room.ts:470-481` | Sync a hash of the key, or a per-room secret returned only to its owner | M | takeover test with a peer's public id fails |
| F15 | WebGL context loss never recovers; a co-op session with failed graphics stops ticking | `PlayScreen.tsx:255, 387` | Handle `webglcontextrestored`; tick the session outside the renderer | M | context-loss playtest |
| F16 | No health route or structured logs | 04 section 4.6 | `/healthz` + JSON log lines | S | uptime history exists |
| F17 | Agents run deterministic checks | `PLAN.md:122,167` | `verify` script; delete the haiku "run and report" role | S | no agent whose only tools are test commands |
| F18 | `/world/delete` lets a signed-in non-member force a full save of a running world | `room.ts:588`, `delete-account.ts:33,114` | Check membership before `writeNow`; rate-limit the route | S | unit test |
| F19 | Cloud autosave rewrites `localStorage` three times; an unresolved conflict re-parses both saves every 500 ms | `solo-world.ts:286,229,245`; `App.tsx:444-450` | One persist per save; parse once per conflict | S | main-thread time in `farm-perf` |
| F20 | `docs/` is committed but unused by the deploy, and stale | 40 tracked files; farm chunk 348 kB there, 757 kB built | Untrack after confirming Pages uses the Actions source | S | `git ls-files docs` is empty |

## P3: nice to have

| # | Finding | Solution |
|---|---|---|
| F21 | `shadcn` MCP server starts every session, unpinned, unused | Remove from `.mcp.json` |
| F22 | `WorldRegistry.deleted` never pruned (`world-session.ts:88-94`) | Prune on a timer |
| F23 | The solo intent log grows all session and only tests read it (`solo.ts:61,99,178`) | Keep it in DEV builds only |
| F24 | CORS reflects any origin (`http-util.ts:10`) | Allowlist the Pages origin and localhost |
| F25 | tet clients can cheat (accepted in `protocol.md`) | Leave until ranked play exists; then replay-verify on the server with the shared engine |
| F26 | Shared client layer and server kit for game 3 | Extract when game 3 starts (01 section 1.2) |
| F27 | Version-mismatch text always says "reload" | Covered by F4's message change |
| F28 | `README.md` and `public/vite.svg` are template leftovers | Replace and delete, with your approval |

## Phased plan

| Phase | Contents | Success criteria | Verification |
|---|---|---|---|
| **0 Server hardening** (hours) | F1, F2, F18 | Reproduction request is refused and the process stays up; room cap refuses the N+1th room; body over the limit gets 413 | New fuzz and cap tests in `farm-server/`; both server suites; `versus` and `farm-coop` playtests; load probe unchanged at 200 sockets |
| **1 Workflow foundations** (1 to 2 days) | F3, F5, F6, F11, F12, F17, F21 | PR checks run; a fresh cloud session passes `sprint` unaided; `CLAUDE.md` 16 kB or less; first-request tokens down about 6,000; metrics line per session | Metrics script before and after; one trial task run under the new layout with its rework counted |
| **2 Player reliability and quota** | F4, F7, F8, F13, F15, F16, F19 | One button releases both; two-tab test passes; idle world writes 0 to 1 per 10 minutes; restart does not forfeit | New fault-layer playtests; emulator write counts; `/healthz` live |
| **3 Faster verification** | F9 and 05 sections 5.5, 5.6 | Small-change verify under 40 s; unit suite 60 s or less; release run 40 minutes or less | Timings from the verify script's own log; escapes tracked for 2 weeks |
| **4 Platform seams** | F10, F14, F20, F26 | Farm script 300 kB gzip or less; landing under 60 kB; a third game needs no gateway edit | Bundle budget in `production.mjs`; boundary lint rules for `src/shared/` |
| **5 Scale-out** (only on evidence) | Paid instance, then one service per game, then shared presence | Triggered by `/healthz`: event-loop delay p99 over 20 ms, or patch interval p99 over 60 ms, in real traffic | Approved load test on a staging service |

Phases 0 and 1 do not depend on each other and can run in parallel. Each phase's first step is its spec change (spec-first rule), and each ends with a handoff and a metrics line.
