# Tillwick: build plan

Status: live. The main session owns this file. A task is ticked only after the main session ran its check; the real output is quoted under "Check log".

Specs: [game](game.md), [sync](sync.md), [ui](ui.md), [art](art.md), [site](site.md), [design brief](design-brief.md). Task ids (`FE`, `FP`, `FS`, `FN`, `FR`, `FUS`, `FUI`, `FUH`, `FUX`, `FA`) are defined in the task breakdown of the spec that owns them; `S` tasks are defined here.

## Ownership (one writer per path)

| Agent | Model | Owns |
|---|---|---|
| farm-engine (skeleton, groups A to D, integration) | opus | `src/farm/engine/**` (`types.ts` is frozen) |
| farm-protocol (skeleton, A, B) | opus | `src/farm/protocol/**` |
| farm-server | sonnet | `farm-server/src/**` |
| farm-net | sonnet | `src/farm/net/**` |
| farm-art | opus | `tools/farm-art/**`, generated `src/farm/assets/**`, `specs/farm/art.md` |
| farm-render | sonnet | `src/farm/render/**` |
| farm-ui-session | opus | `src/farm/ui/session/**`, `ui/storage.ts`, `ui/dev.ts` |
| farm-ui-input | opus | `src/farm/ui/input/**`, `ui/camera.ts`, `ui/target.ts` |
| farm-ui-logic | opus | `src/farm/ui/{nav,messages,dev-seed}.ts`, the pure modules in `ui/hud/` and `ui/panels/` |
| farm-ui-hud | opus | components and CSS in `src/farm/ui/hud/**`, `src/farm/ui/panels/**` |
| farm-ui-shell | opus | `farm/index.html`, `src/farm/{main.tsx,App.tsx,style.css}`, `src/farm/ui/screens/**`, `ui/FarmView.tsx` |
| site | opus | `index.html`, `src/site/**`, `tet/index.html`, the "All games" link in tet |
| farm-playtest | sonnet | `playtest/farm-solo.mjs`, `playtest/farm-coop.mjs`, `playtest/farm-site.mjs` |
| main session (Fable) | n/a | root config, `CLAUDE.md`, `specs/farm/PLAN.md`, `specs/farm/site.md`, spec sign-off, `src/farm/ui/fonts/` |

## Phase 0: research and setup

- [x] P0.1 Research Colyseus, Render and Playwright MCP (haiku).
- [x] P0.2 Spike: Colyseus on Node 24 type stripping with the schema builder API, no decorators, no build step (sonnet).
- [x] P0.3 Exact pins in `package.json`; `eslint.config.js` zones for both games; `vitest.config.ts` includes; `farm-server/tsconfig.json`, `tools/tsconfig.json`.

## Phase 1: specs and frozen types

- [x] P1.1 `game.md` and `src/farm/engine/types.ts` (opus), signed off; types frozen 2026-12-19.
- [x] P1.2 `sync.md` (opus), `ui.md` (opus), `art.md` (opus), `site.md` (main session), signed off.
- [x] P1.3 This plan.

## Phase 2: design

- [x] P2.1 `design-brief.md` (opus).
- [x] P2.2 Three built directions (opus `design-explorer` x3): `playtest/out/farm-design/{a,b,c}/`.
- [x] P2.3 Captures in Claude in Chrome at 1440x900 and 800x700: `playtest/out/farm-design/chrome/` (18 files).
- [x] P2.4 Critique (opus `design-critic`), choice, `ui.md` rule 15, `site.md` rule 4.7 and 4.8.
- [x] P2.5 Font: `src/farm/ui/fonts/bitter-variable.ttf` with `OFL.txt`.

## Phase 3: solo game and landing page

- [x] FE1 to FE12 engine.
- [x] FA1 to FA8 art pipeline and the baked sheet.
- [x] FA9 Baked landing preview `src/farm/assets/preview.png` (A-AC-15).
- [x] FR1 to FR5 renderer.
- [x] FUS1 to FUS4 solo session, storage, probe, DEV handle.
- [x] FUI1 to FUI4 input, camera, target.
- [x] FUX1, FUH1 and the pure parts of FUH3 to FUH5.
- [x] FUH2 to FUH5 HUD and panel components.
- [x] FUX2, FUX3 page, App, menu, play screen, frame loop.
- [x] S1 Multi-page build: tet at `/tet/`, "All games" link, tet playtests on `/tet/` (ST-AC-4, 5).
- [x] S4 Final landing page (ST-AC-2, 3).
- [x] FUX5 `playtest/farm-solo.mjs`.
- [x] S5 `playtest/farm-site.mjs` on the built site (ST-AC-1, 2, 3, 7, 10).

Sign-off (2026-12-19): typecheck, lint, tests, build and `node playtest/farm-solo.mjs` pass (see the check log). S5 runs in Phase 5 on the final build.

## Phase 4: co-op

- [x] FP1 to FP4 protocol.
- [x] S2 Path gateway `farm-server/src/gateway.ts` (ST-AC-9).
- [x] FS1 to FS6 room, server, production host (S3 = FS6, ST-AC-8).
- [x] FN1 to FN4 net client and co-op session.
- [x] FUX4 co-op screen, room card, ended notice.
- [x] FN5 `playtest/farm-coop.mjs`.
- [x] Root config: `render.yaml` starts `farm-server/src/host.ts`; `.env.production` has `VITE_FARM_URL`.

- [x] FS7 Review fixes: reconnect after takeover, known-keys cap, host shutdown order (N-AC-31, 32, ST-AC-11).
- [x] FS8 The last move wins under the rate limit (sync.md rule 9.6, N-AC-33). Found in the Chrome review: a refused stop left the farmer walking.

Sign-off (2026-12-19): `node playtest/farm-coop.mjs` passes (see the check log).

## Phase 5: verification loops

- [x] V1 Scripted playtests: tet's four, `farm-solo`, `farm-coop`, `farm-site`.
- [x] V2 Exploratory play through Playwright MCP (installed Edge). Captures in `playtest/out/farm-explore/`.
- [x] V3 Claude in Chrome review: landing, farm menu, play screen, co-op room at 1440x900 and 800x700; one full in-game day per mode. Landing and menu at both sizes and a solo day at 800x700: `playtest/out/farm-review/chrome/loop2/` (17 files). After the user reconnected the extension: a solo day at 1440x900, the solo play screen at 800x700 and one co-op day with the host at 1440x900 and a guest at 800x700 in one visible tab, on the final build: `playtest/out/farm-review/chrome/loop3/` (45 files). Console errors: 0. It found one defect, fixed as FS8 and checked again in Chrome.
- [x] V4 Design critique (opus `design-critic`) and code review (opus `feature-dev:code-reviewer`); owners fix test-first; at most 3 loops per screen. Two loops ran.
- [x] V5 Every Done-when check of the brief, with output. Every check passes (see the last two lines of the check log).

## Phase 6: accounts and saved worlds ([accounts.md](accounts.md))

Owners: main session (spec, `src/farm/protocol/`, root config, `firestore.rules`); sonnet `farm-server/**`; sonnet `src/farm/account/**`, `src/farm/net/**`, `src/farm/ui/session/**`, `ui/storage.ts`; opus `src/farm/App.tsx`, `style.css`, `ui/nav.ts`, `ui/screens/**`, `ui/panels/**`, `ui/hud/**`; sonnet `playtest/**`.

- [x] AC1 Shared rules and wire types | W-AC-1 to 4 | `npx vitest run src/farm/protocol`
- [x] AC2 Access rules | W-AC-16 | `node playtest/farm-rules.mjs`
- [x] AC3 Server: identity and opening worlds | W-AC-5 to 7 | `npx vitest run farm-server`
- [x] AC4 Server: saving, rooms without a host, deletion | W-AC-8 to 12 | `npx vitest run farm-server`
- [x] AC5 Firestore backend of the server | W-AC-5 to 9, 12 on the emulator | `node playtest/farm-accounts-server.mjs`
- [x] AC6 Client accounts and solo sync | W-AC-13, 14 | `npx vitest run src/farm/account src/farm/ui/session`
- [x] AC6b The Firebase file of the client | W-AC-13 on the emulator | `node playtest/farm-account-client.mjs`
- [x] AC7 Co-op session for worlds | W-AC-15 | `npx vitest run src/farm/net`
- [x] AC8 Screens | ui.md rule 16 | `npx vitest run src/farm/ui` and `node playtest/farm-solo.mjs`
- [x] AC9 Browser playtest | W-AC-17 | `node playtest/farm-accounts.mjs`
- [x] AC10 Build, bundle sizes, secret search | W-AC-18 | `npm run build`

## Phase 7: hold the action key (ui.md rule 7.9)

Owners: lead (specs); sonnet `src/farm/ui/input/**`; sonnet `src/farm/ui/screens/PlayScreen.tsx`, `src/farm/ui/panels/control-rows.ts` and its test, `playtest/farm-solo.mjs`, `playtest/farm-coop.mjs`. Engine, `types.ts`, protocol and server unchanged; `PROTOCOL_VERSION` stays 3.

- [x] HA1 Router hold tracking and `actionUp` | FU-AC-50 | `npx vitest run src/farm/ui/input`
- [x] HA2 Repeater | FU-AC-51 to 53 | `npx vitest run src/farm/ui/input`
- [x] HA3 Play screen wiring and the Controls label "(hold to repeat)" | rule 7.9a | `npx tsc --noEmit` and `npx vitest run src/farm/ui/panels`
- [x] HA4 Playtests | FU-AC-54 | `node playtest/farm-solo.mjs`, `node playtest/farm-coop.mjs`

## Phase 8: guidance for new players ([ui.md](ui.md) rule 17)

Owners: opus lead (spec, review); sonnet A `src/farm/ui/hud/**`, `src/farm/ui/panels/**` except `control-rows.ts`; sonnet B `src/farm/ui/nav.ts`, `ui/storage.ts`, `ui/screens/**`, the prop wiring in `src/farm/App.tsx`; sonnet C `playtest/farm-solo.mjs`, `playtest/farm-coop.mjs`; haiku D read-only checks. No engine, protocol or save change.

- [x] G1 Spec: rules 2.8, 8, 9, 13.2 and 17 | FU-AC-55 to 63 | review
- [x] G2 Crop facts, planted-tile hints, summary notes | FU-AC-57, 58, 60 | `npx vitest run src/farm/ui/hud src/farm/ui/panels`
- [x] G3 How to play content and sheet, pause button | FU-AC-56 | `npx vitest run src/farm/ui/panels`
- [x] G4 Tips logic and card, Hud slot | FU-AC-59 (logic) | `npx vitest run src/farm/ui/hud`
- [x] G5 `guide` overlay, tips storage, wiring, menu button, midnight toast | FU-AC-55, 59 (storage), 61 | `npx vitest run src/farm/ui/nav.test.ts src/farm/ui/storage.test.ts src/farm/ui/screens`
- [x] G6 Playtests | FU-AC-62, 63 | `node playtest/farm-solo.mjs`, `node playtest/farm-coop.mjs`
- [x] G7 Full run: typecheck, test, lint, build, name search | all | haiku report

## Check log

- 2026-12-19 engine, protocol, server, net: `npx vitest run farm-server src/farm/net src/farm/engine src/farm/protocol` gave `Test Files 36 passed (36)`, `Tests 506 passed (506)`; `npx tsc --noEmit -p farm-server` exit 0; `npx eslint farm-server src/farm/net src/farm/engine src/farm/protocol` exit 0.
- 2026-12-19 art: `npx vitest run tools` gave 6 files, 29 tests; `npx tsc --noEmit -p tools` exit 0; `npx eslint tools` exit 0; `node tools/farm-art/bake.ts --check` printed `up to date: 512x234 px, 242 frames, plus preview.png`.
- 2026-12-19 renderer: `npx vitest run src/farm/render` gave 6 files, 28 tests; `npx eslint src/farm/render` exit 0; harness screenshots in `playtest/out/farm-render/shots/`.
- 2026-12-19 UI logic: `npx vitest run src/farm/engine src/farm/protocol src/farm/ui tools` gave `Test Files 44 passed (44)`, `Tests 508 passed (508)`; eslint exit 0.
- 2026-12-19 site S1 (agent run): tet's four playtests exit 0 on `/tet/`; re-run by the main session in Phase 5.

- 2026-12-19 Phase 3 and 4 sign-off, main session: `npm run typecheck` exit 0; `npm run lint` exit 0; `npm test` gave `Test Files 107 passed (107)`, `Tests 1060 passed (1060)`; `npm run build` built `docs/index.html`, `docs/tet/index.html`, `docs/farm/index.html`; the two name searches on `docs/` print nothing; `node playtest/farm-solo.mjs` ended `RESULT: PASS`, exit 0, with `0 console errors and 0 page errors`; `node playtest/farm-coop.mjs` ended `RESULT: PASS`, exit 0, with `0 unexpected console errors and 0 page errors (both players)`.
- 2026-12-19 Phase 5, loop 1: code reviews (opus x3) and a design critique of the built game (opus). Findings fixed test-first by their owners: save caps and the NEL name hole (engine, protocol); host shutdown order, reconnect after takeover, known-keys cap (server); the fix round for the HUD strip, menu, summary guard, fresh save reads (UI), the bin position and the house art (engine, art), the landing cards.
- 2026-12-19 Phase 5, exploratory play (Playwright MCP, installed Edge, 1440x900 and 800x700): closed shop, collisions, energy to 0, mouse out of reach, a bag move, Save and quit then reload then Continue, a resize mid-play, night, passing out at 02:00, a co-op room with a second player from another origin, and the same player key in a second tab (refused as `duplicate`). `browser_console_messages` gave `Errors: 0, Warnings: 0`. One defect found: the closed shop stated its hours four times.
- 2026-12-19 Phase 5, loop 2: second design critique (opus) confirmed 8 of the 9 first-loop items and found one major and six minor points. Fixed: opaque name plates that stack when they would overlap, two decorative tree rows above the map with a camera that may scroll up to them, `NIGHT_MAX_ALPHA` 0.6, a 16x32 shipping crate, the closed shop stating its hours once, one `E` Get up control on the waiting banner, Enter or E to start the day after the guard, no placeholder numbers in the strip.
- 2026-12-19 final run, main session, after loop 2: `npm run typecheck` exit 0; `npm run lint` exit 0; `npm test` gave `Test Files 112 passed (112)`, `Tests 1082 passed (1082)`; `node tools/farm-art/bake.ts --check` exit 0; `node playtest/farm-solo.mjs` exit 0 with 116 PASS and 0 FAIL; `node playtest/farm-coop.mjs` exit 0 with 40 PASS; `node playtest/sprint.mjs`, `versus.mjs`, `settings.mjs` exit 0 with `"consoleErrors":0`; `npm run build` exit 0; `node playtest/farm-site.mjs` exit 0 with 21 PASS; `node playtest/production.mjs` exit 0 with `"consoleErrors":0`; `grep -riE "stardew|pelican town|junimo|harvest moon" docs/` and `grep -rl "__farm" docs/` print nothing. Every command in `CLAUDE.md` was started and printed its ready line (`npm run dev`, `server`, `server:dev`, `farm:server`, `farm:server:dev`, `host`, `farm:art -- --check`).
- 2026-12-19 Phase 5, loop 3 (Claude in Chrome, after the user reconnected it): a solo day at 1440x900, the solo play screen at 800x700, and a co-op day with two players (host 1440x900, guest 800x700): host, join by code, plant, leave and rejoin (bag and energy restored), shared gold at the shop, the bin, the pause sheet, sleep, the waiting banner, Get up, night, the summary on both, day 3. Console errors: 0. Defect found: after a key burst above 30 messages a second, the refused stop left the farmer walking (reproduced: 42 acts in 4 ms, then `moveX` 1, `moveY` -1 for 1.5 s with no key held). Fixed as FS8 (sonnet, no escalation; the agent wrote the fix before the test and showed the test failing with the fix disabled). After the fix, main session: `npx vitest run farm-server` gave `Test Files 10 passed (10)`, `Tests 61 passed (61)`; the same burst in Chrome left `moveX` 0, `moveY` 0 and the position unchanged; `npm run typecheck` exit 0; `npm run lint` exit 0; `npm test` gave `Test Files 113 passed (113)`, `Tests 1085 passed (1085)`; `node playtest/farm-coop.mjs` exit 0 with 40 PASS, 0 FAIL and 0 console errors; `npm run host` on a spare port answered 426 on `/` and Colyseus's 522 on `/farm/matchmake/joinById/NOPE22`; the two name searches on `docs/` print nothing. No file under `src/` changed after the last build, so `docs/` and the other playtests of the line above still stand.
- 2026-12-19 Phase 7, hold the action key: `npx vitest run src/farm/ui/input` gave 6 files, 49 tests passed; `npx vitest run src/farm/ui` gave `Test Files 31 passed (31)`, `Tests 217 passed (217)`; then `npm run typecheck` exit 0; `npm run lint` exit 0; `npm test` gave `Test Files 137 passed (137)`, `Tests 1314 passed (1314)`; `npm run build` exit 0 with three pages (`docs/` restored, not committed); `node playtest/farm-solo.mjs` exit 0, `RESULT: PASS`, 0 console errors; `node playtest/farm-coop.mjs` exit 0, `RESULT: PASS`, 0 unexpected console errors.
- 2026-12-19 Phase 7, hold Shift to run (game.md rule 6.11, G-AC-55, FU-AC-64): `npm run typecheck` and `npm run lint` exit 0; `npm test` run as two shards gave 139 files, 1354 tests passed; `npm run build` exit 0 (`docs/` restored, not committed); `farm-solo`, `farm-coop`, `farm-site`, `production` and the four account playtests exit 0. Running is checked with real keys in solo; in co-op by unit tests and a real room, not in a browser.

## Escalations

None. No agent failed a task twice.

## Not verified

- Limits of the Claude in Chrome review (V3). The display is 1280x672 CSS px, so the captures were taken through `playtest/out/farm-design/frame.html` (one same-origin frame at the exact CSS size, scaled to fit) and `coop-frame.html` (host and guest frames in one tab; the guest is on `http://[::1]`, another origin, so it has its own player key). The extension can only tap keys, so in the co-op day the host's long walks used key events held by a script; every other action was a real click or key press. Two players were in the room, not four.
- Open nit, not fixed: the pause sheet says "Last saved at HH:MM" in wall-clock time next to the in-game clock, which uses the same format.
- SIGTERM shutdown of the host on Windows; the 120 s connect timeout with Retry (N-AC-30, behind `--full-timeout`); Render's idle wake; a renderer that fails to start (the Escape path was not reproducible in Edge); 200% zoom; reduced motion; widths under 800 px for the game; a real 4-player room in a browser (the cap has unit tests).
- There is no global cap on rooms or connections in the shared server process.

### Phase 6, accounts (2026-12-19)

- Static: `npm run typecheck` and `npm run lint` clean; `npm test` 1272 tests in 134 files; `npm run build` three pages.
- Emulators: `farm-rules` 77 checks, `farm-accounts-server` 60, `farm-account-client` 26, all PASS. `farm-accounts` PASS with 0 console errors.
- Unchanged games: `farm-solo`, `farm-coop`, `farm-site`, `production`, `sprint`, `versus`, `settings` exit 0.
- Bundles: the Firebase SDK is its own chunk, 345 kB (77 kB gzip), loaded on demand. tet's chunk is the same 84,252 bytes as before apart from hashed file names; the shared chunk gained one export name (9 bytes).
- Reviews: opus code review of both halves (21 findings) and a second look (5 more), opus design critique (10). All fixed. The server tests for the impersonation, slow open, closing and rejoin fixes were checked by removing each fix.
- Fix rounds wrote most tests with the fix, not before it; the five of the second look were run failing first.
- Not verified: a live Firebase project, the Google popup, sign-in mail, a deploy on Render, screen readers, 200% zoom. One of the main session's seven `farm-accounts` runs ended in an Edge tab crash on the start menu, with the machine low on memory; cause not proven. Another failed on a timing hole in the script, since closed; the four runs after that crash pass.
