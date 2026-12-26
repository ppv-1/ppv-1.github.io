# Tillwick: build plan

> History. Paths are as they were before 2026-12-27: tet's `src/{engine,render,net,ui}` is now in `src/tet/`, its specs in `specs/tet/`, `playtest/farm-x.mjs` is `playtest/farm/x.mjs`, and the rules of `CLAUDE.md` are in `specs/guide/`.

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

## Phase 9: almanac update ([almanac.md](almanac.md))

The user approved the build and its `types.ts` change on 2026-12-19, and asked for a split by model and effort, handoffs in `asd-ste100`, a game or technical skill per agent, and `ponytail` for every coding agent. **Each spec opens one PR** (user decision, 2026-12-19), so the main session commits and pushes these feature branches. It never pushes `master` and never merges.

**Status (2026-12-20): all nine branches are built.** PRs 32 to 39 are merged; the mystery seeds PR is the last one. As built, the PRs are one stack in table order, joined by merges and not by rebases. S1 and S2 were one agent. The main session did V1 and V2 itself. No escalation.

### Pull requests

The eight specs of almanac.md share types, one save change and one spritesheet. Those go first, in a foundation PR that changes nothing a player sees. Each later PR has the branch above it in this table as its base, so its diff shows one spec only. Merge them from top to bottom.

| # | Branch | Spec (almanac.md) | Built on | Covers (AL-AC) |
|---|---|---|---|---|
| 0 | `feat/farm-almanac-base` | Rules 1, 10, 11, 13: types, save 2, protocol, seeded modules, all art | `master` | 1, 6, 15, 18, 20 to 22, 31, 32, 35, 39, 43, 44, 47 |
| 1 | `feat/farm-upgrades` | Rule 4 | 0 | 10 to 13 |
| 2 | `feat/farm-weather` | Rule 2 | 0 | 2 to 4, 27, 33 |
| 3 | `feat/farm-orders` | Rule 3 | 0 | 7 to 9, 16, 26, 34 |
| 4 | `feat/farm-world-settings` | Rule 14 | 0 | 36 to 38, 45 |
| 5 | `feat/farm-channels` | Rule 5 | 2 | 5, 14 |
| 6 | `feat/farm-rarity` | Rule 15 | 3 | 40 to 42, 46 |
| 7 | `feat/farm-recap` | Rules 6, 7 | 3 | 17, 23 to 25, 29 |
| 8 | `feat/farm-mystery-seeds` | Rule 17 | 2, 6 | 48 to 55 |

AL-AC-19, 28 and 30 hold for every PR: replay covers its new intents, its browser check passes, and the full run is clean. Each PR adds its own part of How to play, the day summary and the playtest. A PR that changes a rule raises `PROTOCOL_VERSION` and `ACCOUNT_PROTOCOL_VERSION` by 2, because each can ship alone.

### Agents

| Task | Agent | Model, effort | Skills |
|---|---|---|---|
| AM0 | main session: types, constants, plan, rebases, commits, PRs | n/a | `ponytail`, `asd-ste100` |
| AM1 | base: existing engine files, `settings.ts` | opus, medium | `ponytail`, `save-systems` |
| AM2 | base: `stream.ts`, `weather.ts`, `board.ts`, `rarity.ts`, `packs.ts`, `channels.ts` | sonnet, medium | `ponytail`, `procedural-gen` |
| AM3 | base: `src/farm/protocol/**` | sonnet, high | `ponytail`, `save-systems` |
| AM4 | base: `tools/farm-art/**`, `src/farm/assets/**`, `art.md` | opus, medium | `ponytail`, `create-game-assets` |
| AM5 | base: server and net code (about 20 lines, so the main session did it) | n/a | `ponytail` |
| U1, U2 | upgrades: rules, then interface | opus high, opus medium | `rpg`; `game-ui-ux`, `no-ai-slop` |
| W1, W2 | weather: rules and canvas, then interface | sonnet high, opus low | `pixijs`, `pixijs-rendering`; `game-ui-ux` |
| O1, O2 | orders: rules, then board overlay | opus medium, opus medium | `survival-crafting`; `game-ui-ux`, `impeccable` |
| S1, S2 | world settings: create options and server, then sheet | sonnet medium, opus medium | `save-systems`; `game-ui-ux`, `no-ai-slop` |
| C1, C2 | channels: rules, then canvas and shop row | opus medium, sonnet medium | `survival-crafting`; `pixijs`, `game-ui-ux` |
| R1, R2 | rarity: rules, then markers and texts | opus high, sonnet high | `rpg`; `pixijs`, `game-ui-ux` |
| T1, T2 | recap: tallies and pings, then interface | sonnet high, opus medium | `input-systems`; `game-ui-ux`, `game-feel` |
| M1, M2 | mystery seeds: effects and shop, then opening | opus high, opus medium | `procedural-gen`; `game-ui-ux`, `game-feel` |
| V1 | review of each PR, read only | opus, medium | `ponytail-review` |
| V2 | full run of each PR, read only | haiku, low | none: it only runs commands |

Every coding agent also loads `ponytail`, and `web-game-playtest` if it edits a playtest. Opus has the rules that interact and the design work. Sonnet has work that a vector, a type or a round trip checks. Haiku only runs commands.

### Waves

1. AM1 to AM4 at the same time, then AM5. The main session opens PR 0.
2. PRs 1 to 4 at the same time, each in its own git worktree. In a PR, the second agent starts from the first agent's handoff.
3. PRs 5 to 7 at the same time.
4. PR 8.

The main session rebases each finished branch on the branch above it, solves the conflicts, runs V1 and V2, and opens the PR.

### Contract between the new engine modules

AM0 fixes these signatures, so an agent can write a call before the other file exists. Only the main session changes them.

```ts
// settings.ts (AM1)
isWorldSettings(value: unknown): value is WorldSettings
copySettings(settings: WorldSettings): WorldSettings            // the eight fields only
msPerGameMinute(settings): number; msPerDay(settings): number; moveSpeedUnits(settings): number
// stream.ts (AM2): the result works with nextInt of rng.ts
stream(seed: number, index: number, salt: number): { rng: number }
// weather.ts (AM2)
seasonIndexOf(date: FarmDate): number; dayIndexOf(date: FarmDate, settings): number
weatherOn(seed: number, dayIndex: number, settings): Weather
weatherToday(state): Weather; weatherTomorrow(state): Weather
// board.ts (AM2): five orders, or [] when settings.orders is 'off'
boardOf(seed: number, year: number, season: Season, size: number, settings): Order[]
// rarity.ts (AM2): luck 1 is no luck; the caller multiplies, the function caps at MAX_LUCK
rarityOf(thing: { rarity?: Rarity }): Rarity
withRarity<T extends object>(thing: T, rarity: Rarity): T & { rarity?: Rarity }   // leaves the key out for 'common'
rollRarity(seed: number, dayIndex: number, tileIndex: number, luck: number): Rarity
settingsLuck(settings): number                                  // 0 for 'off' (always common), 1, or 2
// packs.ts (AM2)
bagOf(seed: number, bag: number): SeedId[]
drawSeeds(seed: number, packDraws: number, size: PackSize): SeedId[]
bagLeft(state): Record<PackCropId, number>
// channels.ts (AM2): reads only
hasChannel(state, tile: number): boolean
canHoldChannel(tile: number): boolean                           // soil, or path that is not a spawn tile
fedChannels(state): number[]
wateredByChannels(state): number[]                              // plot tiles beside a fed channel, ascending
// swath.ts (U1)
actionTiles(state, playerId: string, tx: number, ty: number): TileXY[]
// tallies: AM1 puts in common.ts
zeroTally(): Tally; addTally(record: PlayerRecord, field: keyof Tally, amount: number): void   // both tallies, capped
```

### Handoffs

When an agent finishes, it writes `specs/farm/handoffs/<task>.md` in Simplified Technical English, strict mode of the `asd-ste100` skill, at most 40 lines. It checks the note with `python .claude/skills/asd-ste100/scripts/ste-lint.py <file>`. The next agent reads only the notes of the tasks it needs. The note has these headings:

1. **Result**: what now works, with each check command and its last output line.
2. **Interfaces**: each exported name that another task uses, with its file.
3. **Open**: what is not done, and who must do it.
4. **Do not**: traps for the next agent.

An agent that needs a change in a path it does not own writes it under "Open" and does not edit that path.

### Tasks

- [x] AM0 Types, constants and this split
- [x] AM1 engine
- [x] AM2 seeded modules
- [x] AM3 protocol
- [x] AM4 art
- [x] AM5 server, net, account
- [x] PR 0 base
- [ ] PR 1 upgrades
- [ ] PR 2 weather
- [ ] PR 3 orders
- [ ] PR 4 world settings
- [ ] PR 5 channels
- [ ] PR 6 rarity
- [ ] PR 7 recap
- [ ] PR 8 mystery seeds

## Phases 10 to 13: roadmap ([roadmap.md](roadmap.md))

Approved by the user on 2026-12-25. Each phase is built like phase 9: spec, sign-off of the spec and its `types.ts` change, a base PR, then one stacked PR per feature. Ownership is the table at the top of this file.

- [x] Phase 10, "Clearing" (built and tested 2026-12-26; reviews and balance still open) ([clearing.md](clearing.md)): larger map and performance budget, overgrowth, clearing tools, storage and bag, audio, balance
  - [x] Roadmap and scope change logged in CLAUDE.md
  - [x] Spec drafted (opus); [x] `types.ts` diff of rule 11 approved by the user on 2026-12-25, with `cutsOff` added
  - [ ] PRs as listed in clearing.md
  - [ ] Built by the parallel plan below
- [x] Phase 11, "Stock" (spec approved 2026-12-25): animals, orchard trees, compost, fence and gate. Art started; contract after the Clearing checkpoint
- [x] Phase 12, "Pond and pantry" (spec approved 2026-12-25): fishing, processing machines. Art started; contract after Stock's
- [x] Phase 13, "Ledger" (spec approved 2026-12-25): skills, collection log, year goals, coats. Art started; contract after Pantry's
- [x] Draft specs for phases 11 to 13 (opus, one agent each): [stock.md](stock.md), [pantry.md](pantry.md), [ledger.md](ledger.md). Not signed off.
- [x] Perf baseline of today's build: `playtest/farm-perf.mjs`, `playtest/farm-perf-baseline.json` (software rendering, median 50 ms; record again on a quiet machine before the base PR).
- [x] Design proposals, three variants each, sprites and UI for all four updates (8 opus agents; skills game-ui-ux, game-visuals, procedural-gen, create-game-assets): `playtest/out/farm-design/roadmap/` (git-ignored). [x] The user chose (2026-12-25; table in roadmap.md). [ ] The choices, the gaps the designs found and the wild seeds feature go into the four specs (4 opus agents), then one cross-check of versions, codes and totals.

### Phase 10 parallel plan (user, 2026-12-25: everything that can run in parallel does)

The stacked PRs of clearing.md say in which order work is **released**. This plan says in which order it is **built**. The two differ: a small contract task lands first, then every path owner builds all seven PRs' worth of its own path at once, each feature behind the switch clearing.md's task breakdown names ("until PR n ..."). The main session then cuts the PR branches in stack order by turning the switches on.

Rules that make it safe: one writer per path set; a lane writes only its own files; shared files are changed only in wave 1; every lane works against the signed `types.ts` and never changes it; each lane ends with typecheck, lint and its own tests.

**Wave 0, needs no sign-off (running or done):** renderer performance on today's map (sonnet, `src/farm/render/**`); save loader cut (opus, done); perf baseline (done); reconciling the four specs (opus).

**Gate:** the user signs clearing.md and its `types.ts` diff.

**Wave 1, the contract (two agents, short, blocks everything else):**

| Lane | Model | Writes | Result |
|---|---|---|---|
| C1 engine contract | opus | `src/farm/engine/{types,constants,index,intents,actions,day-end}.ts` | The signed types; every new constant, table row, item and crop code; `MAP_ROWS` 96x64; one empty module per feature (`objects.ts`, `caches.ts`, `clearing.ts`, `chest.ts`, `materials.ts`) with its exported signatures, already called from the shared dispatch files behind its switch. After this, no lane touches a shared engine file |
| C2 protocol contract | opus | `src/farm/protocol/{constants,schema,messages}.ts` | New schema fields and codes, message names, version numbers, validators as stubs that refuse |

**Wave 2, all at once (17 lanes, disjoint paths):**

| Lane | Model | Writes | Builds |
|---|---|---|---|
| E1 map and save | opus | engine `map.ts`, `save.ts`, `movement.ts`, `channels.ts`, `rarity.ts` and tests | Save 3 migration, index move, blocking, recounted reach numbers |
| E2 overgrowth | opus | engine `objects.ts`, `settings.ts` and tests | `objectAt`, deviations, regrowth, the setting |
| E3 tools and materials | opus | engine `clearing.ts`, `materials.ts`, `upgrades.ts`, `swath.ts`, `economy.ts`, `tallies.ts` and tests | Hits, drops, two upgrade lines, counter prices, `grantTools` |
| E4 wild seeds | opus | engine `caches.ts`, `crops.ts` and tests | Caches, rings, four crops, seed back |
| E5 storage | opus | engine `chest.ts`, `inventory.ts` and tests | Chest, `store`, `sortBag`, the cut-off rule |
| P protocol | opus | the rest of `src/farm/protocol/**` | Converters, real validators, save size |
| S server | sonnet | `farm-server/src/**` | Room rules, rate limits, account save size; the `firestore.rules` number goes to the main session |
| N net | sonnet | `src/farm/net/**` | Prediction with blocking objects, chests, fences later |
| A1 art, objects and items | opus | `tools/farm-art/art/{objects,items-clearing}.ts` (new) | Variant A objects, tools, materials, chest, mound |
| A2 art, crops and scenes | opus | `tools/farm-art/art/{crops-wild,scenes}.ts` (new) | Four wild crops, the three Overgrowth pictures |
| R render | sonnet | `src/farm/render/**` (after wave 0 ends) | Object and chest layers in the chunk containers, hit shake |
| U1 ui session | opus | `src/farm/ui/session/**`, `ui/storage.ts`, `ui/dev.ts` | Session plumbing, DEV seeds for the playtests |
| U2 ui input and camera | opus | `src/farm/ui/input/**`, `ui/camera.ts`, `ui/target.ts` | Hold to clear, M key, camera on the big map |
| U3 ui logic | opus | `ui/{nav,messages}.ts`, pure modules in `ui/hud/`, `ui/panels/` | Texts, notices, shop tabs model, map panel model |
| U4 ui panels | opus | components and CSS in `ui/hud/**`, `ui/panels/**` | Chest sheet, "Farm supplies" with tabs, map panel, world settings cards, sound controls, the picked-slot fix |
| U5 audio | opus | `src/farm/ui/audio/**` (new) | `soundsFor`, synthesis, mute and volume |
| T playtests | sonnet x2 | `playtest/farm-{overgrowth,clearing,wild}.mjs`; `playtest/farm-{storage,audio,balance,perf}.mjs` | One script per PR, written against the spec, run in wave 3 |

The manifest and index of the art tools, `src/farm/{App,main}.tsx` and root config are the main session's during this wave; lanes send it the lines they need added.

**Release plan, final (user, 2026-12-25): ONE release for all four updates**, from the tip of the build branch, at the protocol numbers the code has then (51/52 now). The paragraph below describes the earlier choice of one release per update, which the user replaced the same day because cutting four release branches out of history carried more risk. Integration is still done update by update (Clearing, then Stock, then Pond and pantry, then Ledger), so a failure points at one update, but only the last state is released, with every switch on.

**Earlier plan, replaced: one release per update.** The four updates were all built before any was released, so the PR tables in the specs are a description of the parts, not a release order, and their per-PR protocol numbers are void. Each update is one release with all of its switches on and one protocol step: Clearing 25/26, Stock 37/38, Pond and pantry 49/50, Ledger 51/52. Integration is therefore done update by update: switch on, run every playtest of that update and of the ones before it, review, cut one branch.

**Wave 3, integration (main session; originally planned PR by PR, now update by update, see above):** switch on, bake art, full typecheck, lint, tests, build, that PR's playtest plus `farm-solo`, `farm-coop` and `farm-perf`; cut the branch. A failure goes back to the lane that owns the file.

**Wave 4, all at once after PR 5:** three opus code reviews (engine and protocol; server and net; render and UI), two opus design critiques at both sizes (the five mixes nobody drew come first), then the balance PR.

**Alongside waves 1 to 4, not blocked by them:** the user's sign-off of stock.md, pantry.md and ledger.md, and the art of updates 2 to 4 (three opus art agents, new files under `tools/farm-art/art/`), since art needs only names and sizes. Their code waits: each update migrates the save once, on top of the one before.

Phases 11 to 13 use the same waves: contract, lanes by path, integration in PR order, reviews.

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

- 2026-12-19 Phase 9, PR 0 base, main session: `npm run typecheck` exit 0; `npm run lint` exit 0; `npx vitest run` gave `Test Files 147 passed (147)`, `Tests 1486 passed (1486)`; the build (outside `docs/`) gave the three pages and the name search found nothing; `bake.ts --check` up to date, 318 frames; `node playtest/farm-solo.mjs` and `node playtest/farm-coop.mjs` RESULT: PASS with 0 unexpected console errors. Opus review: no blocking finding, 2 small ones fixed. Found on the way: the dev server watched every worktree under `.claude/`, so the first load took over 25 s; `vite.config.ts` skips that folder now. Not run: the account playtests.
- 2026-12-20 Phase 9, last branch (all eight specs together), main session: typecheck, lint and `bake.ts --check` exit 0; `npx vitest run` gave 1766 passed; the build gave three pages and the name search found nothing; `farm-mystery`, `farm-recap`, `farm-rarity`, `farm-channels`, `farm-settings`, `farm-orders`, `farm-weather`, `farm-upgrades`, `farm-solo`, `farm-coop`, `farm-site`, `production` and the four account playtests RESULT: PASS. Found on the way and fixed: the co-op strip was up to 36 px too wide with a room code of wide letters (short forms now start below 1260 px, words from 1410 px). Not verified: a screen reader, windows under 800 px, three or four players in a browser, a slow connection, the recap modes "top earner only" and "off" in a browser.

- 2026-12-26 Roadmap build, all four updates (clearing.md, stock.md, pantry.md, ledger.md), every switch on, main session, on a quiet machine: `npm run typecheck` exit 0; `npm run lint` exit 0; `npx vitest run` gave `Test Files 250 passed (250)`, `Tests 2911 passed (2911)`; `npm run farm:art -- --check` up to date, 735 frames; the build (outside `docs/`) gave the three pages, and neither the name search nor a search for the DEV handle found anything. Browser playtests on the installed Chromium (the Edge launch path points at it; Edge itself not run): all 35 of `sprint`, `versus`, `settings`, the ten older farm scripts and the 22 new ones RESULT: PASS in one run in order. Account playtests on the Firebase emulators: `farm-rules` 77 checks, `farm-accounts-server` 60, `farm-account-client` 26, `farm-accounts` 52, all PASS. `farm-perf` against a baseline re-recorded from 0a54d10 in the same sitting (software rendering): home lap median 33.4 ms in three runs against 50 ms; engine day 5.9, 6.1, 5.9 ms against 5 ms and a limit of 6.0, so at the limit, not clearly inside it; full farm (1,500 plots, `wild`) median 50, 50, 67 ms. Found on the way and fixed: the co-op local player was drawn up to a tile behind at low frame rates (sync.md rule 13.4); a speed-perk lookup made the engine day three times slower; no focus ring on the Overgrowth pictures; How to play named rarity on a `rarity` off farm; the cut-off message was over the 60-character limit; the emulator helper left emulators running on Linux. Not done: code reviews, design critiques and the balance pass of wave 4; Edge; a real GPU; anyone hearing the sounds or judging the fishing timing; `production.mjs` and `farm-site.mjs`, which need a build into `docs/`.
- 2026-12-26 Wave 4 (reviews and critiques), after the build. Three opus code reviews found 12 defects (1 critical: a `requestSave` flood on the shared server; 1 exploit: tend, crate, move in, tend again), all fixed, most test-first. Two opus design critiques (349 captures at 1280x720 and 800x700) gave 5 must-fix and about 23 should-fix items; all must-fix and all but three should-fix are done (left: Spruce and Dusk coats, the name plate over the trough in solo, the rarity marker on the hotbar label). User decisions built the same day: overgrowth in patches on tall grass, a moved-in animal starts at 22 happiness, a late co-op stop takes back the step (protocol 53/54), the zoom cap follows screen density, engine day 4.9 ms. The dead switched-off UI is deleted (918 lines). Final run on `cb4b07e`, quiet machine, Chromium through the Edge path: typecheck and lint clean; 2,971 tests in 256 files; art up to date, 743 frames; 36 of 36 browser playtests exit 0 before the clean-up merge and the 12 that cover its screens again after it; `farm-perf` 9 of 9 (home lap median 33.4 ms, engine day 4.9 ms, load 1,041 ms, full farm median 50 ms, first frame 940 ms); the four account playtests pass (77, 60, 26, 52 checks) and leave no emulator running. Not verified: Edge, a GPU, real network latency and the Render server, a real four-player recap (simulated), a screen reader, the end-of-day freeze and the chest's lost answer in a browser (unit tests only), `production.mjs` and `farm-site.mjs`. Open: the balance decisions (`docs/farm-balance-report`), running with a round trip above about 140 ms can still walk one tile on, crating an animal below 22 raises it to 22, name plates are 6.5 CSS px on a 2x screen, an older playtest helper ignores `PW_CHROMIUM`.
- 2026-12-26 Balance, after wave 4. Six numbers of `balance-report.md` applied before the release (`7b1a0c6`): 2,971 tests, 36 of 36 browser playtests, `farm-perf` with engine day 4.2 ms, the account playtests (one `farm-accounts` run timed out on a walk and passed three reruns; cause not found). TODO, user decision 2026-12-26, both left for a later update: (1) the year goal "earn gold" (`YEAR_EARN` 25,000) is too high for a casual solo player, who finishes 1.3 goals in year 1 against a target of 3 to 4 (careful solo 3.1, four players 4.5): lower it for a farm of size 1 only; (2) check whether the rare-items goal (`YEAR_FINE` 70) also blocks that player, and lower it for size 1 if so. After the release a goal amount must change from the next year on or with a protocol step, because a farm in mid-year would see its goal move. Later updates, specified and not approved: `spending.md` (branch `docs/farm-spending-spec`), `endless.md` (branch `docs/farm-endless-upgrade`).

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
