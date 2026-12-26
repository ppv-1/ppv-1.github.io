# Build plan

> History. Paths are as they were before 2026-12-27: tet's `src/{engine,render,net,ui}` is now in `src/tet/`, its specs in `specs/tet/`, `playtest/farm-x.mjs` is `playtest/farm/x.mjs`, and the rules of `CLAUDE.md` are in `specs/guide/`.

Status: Phase 1 draft for sign-off. Specs: [engine](engine.md), [protocol](protocol.md), [sprint](sprint.md), [versus](versus.md), [ui](ui.md). Rules: [CLAUDE.md](../../CLAUDE.md).

## Purpose

One ordered task list for the whole build. Each task is about 200 changed lines at most, has its own check, and names the acceptance criteria it proves. Engine tasks (E) are copied from engine.md, net and server tasks (N) from protocol.md.

## Ownership

One writer per path. Agents write only inside the paths they own. Every agent gets an explicit model.

| Paths | Agent | Model |
|---|---|---|
| `src/engine/` | engine | opus |
| `src/render/` | render | sonnet |
| `src/net/`, `server/` | net | sonnet |
| `src/ui/` except `src/ui/session/` and `src/ui/dev.ts`, plus `src/main.tsx`, `src/App.tsx`, `src/style.css`, `index.html` | ui | sonnet |
| `src/ui/session/`, `src/ui/dev.ts`, `playtest/` (integration) | integration | sonnet |
| Root config: `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `eslint.config.js`, `server/tsconfig.json` | main session only | fable |
| Read-only review (specs and CLAUDE.md) | `feature-dev:code-reviewer` | opus |
| Run typecheck, tests, build, commands; report output | verify | haiku |
| Fix failing checks; browser playtest (`web-game-playtest` skill, Playwright on installed Edge, `channel: 'msedge'`) | fixer | sonnet |

Escalate one tier only after 2 failed attempts at the same task and record it (CLAUDE.md).

## Rules for the build

1. **Parallel build rule.** While several agents build at once, a typecheck error in a path you do not own is another agent's work in progress. Your check is your own tests plus `npx tsc --noEmit` filtered to your own paths: `tsc-own <dir>` below means `npx tsc --noEmit | grep "^<dir>/"` and it must print nothing. Never edit another agent's path to silence an error. `npm run typecheck` is run whole only in V1 and V5.
2. One task at a time per agent: write the failing test, make it pass, run the check, tick the box with the real output.
3. `src/engine/types.ts` is frozen. A needed change is reported as a type gap and goes to the user.
4. Root config is main-session only. Needs are listed in Prerequisites; an agent that hits another one stops and asks.
5. Pure logic goes in modules that import neither Pixi nor React nor the DOM, so it is unit-testable with Vitest in a Node environment (React and Pixi code is proven by playtest).
6. No commercial game name, logo, layout, colour, sound or art anywhere (CLAUDE.md original-IP rule); the reviewer checks.
7. Screens are presentational. Each screen takes plain props and callbacks that it defines in its own file, and never imports from `src/ui/session/`. The integration agent adapts the sessions to those props.
8. `npm run build` rewrites the tracked `docs/` folder. Do not run it during the parallel build (Phase 2). It runs from Phase 3 on.
9. Playtest priority. Required: the three checks of the definition of done (item 4 below). Every other [playtest] criterion is checked where the script can do it cheaply; any that is not run is listed as unverified in the final report, never reported as passed.
10. The autoplayer in `playtest/` is a test driver only. It is never imported by `src/` and never ships. The game has no bots.

## Prerequisites (main session, before wave 1)

- [x] P0 (done 2026-12-18: `npm run typecheck` exit 0, `npm run lint` exit 0, vitest 5.1.2 runs, `vite/client` types cover `*.png?inline`; the first `npm run build` is in Phase 3, rule 8) Confirm `vitest.config.ts` includes `src/**/*.test.ts` and `server/**/*.test.ts` and runs in a Node environment; `eslint.config.js` enforces the dependency rules; `src/vite-env.d.ts` types `*.png` imports; `npm run typecheck`, `npm test`, `npm run lint`, `npm run build` run on the current tree.

## Task list

Format: `- [ ] ID Title | files | covers: AC ids | check: command | model`. All `src/...` paths are relative to the repo root.

### Engine (engine.md; copied)

- [x] E1 Stubs: constants and every public function typed, bodies throw | src/engine/constants.ts, src/engine/index.ts | covers: API surface | check: npx tsc --noEmit | opus
- [x] E2 RNG and 7-bag | src/engine/rng.ts, bag.ts, rng.test.ts, bag.test.ts | covers: E-AC-5, E-AC-6, E-AC-7 | check: npx vitest run src/engine/rng.test.ts src/engine/bag.test.ts | opus
- [x] E3 Shapes and kick tables | src/engine/pieces.ts, kicks.ts, pieces.test.ts | covers: E-AC-1, E-AC-2 | check: npx vitest run src/engine/pieces.test.ts | opus
- [x] E4 Board: collision, ghost, line clear, garbage rows, hash | src/engine/board.ts, board.test.ts | covers: E-AC-31, E-AC-46, E-AC-56, E-AC-59 | check: npx vitest run src/engine/board.test.ts | opus
- [x] E5 Game core: create, spawn, queue, gravity, shift, hard drop, hold, lock, top-out | src/engine/game.ts, index.ts, game.test.ts | covers: E-AC-3, E-AC-4, E-AC-8, E-AC-15, E-AC-22, E-AC-24, E-AC-25, E-AC-26, E-AC-32, E-AC-33, E-AC-55, E-AC-60 | check: npx vitest run src/engine/game.test.ts | opus
- [x] E6 Rotation with kicks | src/engine/rotate.ts, rotate.test.ts | covers: E-AC-9 to E-AC-14 | check: npx vitest run src/engine/rotate.test.ts | opus
- [x] E7 Handling: DAS, ARR, SDF | src/engine/handling.ts, handling.test.ts | covers: E-AC-16 to E-AC-21, E-AC-23 | check: npx vitest run src/engine/handling.test.ts | opus
- [x] E8 Lock delay and reset cap | src/engine/game.ts, lock.test.ts | covers: E-AC-27 to E-AC-30 | check: npx vitest run src/engine/lock.test.ts | opus
- [x] E9 T-spin detection | src/engine/tspin.ts, tspin.test.ts | covers: E-AC-34 to E-AC-39 | check: npx vitest run src/engine/tspin.test.ts | opus
- [x] E10 Combo, B2B, attack, cancel, garbage entry | src/engine/attack.ts, attack.test.ts | covers: E-AC-40 to E-AC-47 | check: npx vitest run src/engine/attack.test.ts | opus
- [x] E11 Stats, Sprint finish, PPS, finesse | src/engine/finesse.ts, stats.test.ts, finesse.test.ts | covers: E-AC-48, E-AC-49, E-AC-50 | check: npx vitest run src/engine/finesse.test.ts src/engine/stats.test.ts | opus
- [x] E12 Events, replay, determinism, lint | src/engine/replay.ts, replay.test.ts | covers: E-AC-51 to E-AC-54, E-AC-57 | check: npx vitest run src/engine/replay.test.ts && npx eslint src/engine | opus

### Net and server (protocol.md; copied)

- [x] N1 Wire types, constants, validators | src/net/protocol.ts, protocol.test.ts | covers: P-AC-22 | check: npx vitest run src/net/protocol.test.ts | sonnet
- [x] N2 Room codes and registry (pure) | server/src/rooms.ts, rooms.test.ts | covers: code format, MAX_ROOMS | check: npx vitest run server/src/rooms.test.ts | sonnet
- [x] N3 Relay: startRelay, connect, welcome, create, join, leave, version | server/src/relay.ts, index.ts, relay.test.ts | covers: P-AC-1 to P-AC-5, P-AC-13, P-AC-18 | check: npx vitest run server/src/relay.test.ts | sonnet
- [x] N4 Ready, start, countdown, relay of inputs and attacks, result, rematch, disconnect | server/src/relay.ts, match.test.ts | covers: P-AC-6 to P-AC-12, P-AC-14 | check: npx vitest run server/src/match.test.ts | sonnet
- [x] N5 Limits: invalid frames, size, rate, stall, idle, heartbeat | server/src/relay.ts, limits.test.ts | covers: P-AC-15 to P-AC-17, P-AC-19 to P-AC-21 | check: npx vitest run server/src/limits.test.ts | sonnet
- [x] N6 Client socket wrapper | src/net/client.ts, client.test.ts | covers: P-AC-25; P-AC-1, P-AC-3 (client side) | check: npx vitest run src/net/client.test.ts | sonnet
- [x] N7 Stream helper: batching, watermark, garbage stamping, remote game feeding | src/net/stream.ts, stream.test.ts | covers: P-AC-23, P-AC-26, P-AC-27 | check: npx vitest run src/net/stream.test.ts | sonnet

### Render (ui.md rules 3 to 9)

- [x] R1 Strip slots, rects, cell-to-slot map, Vite asset import | src/render/slices.ts, assets.ts, slices.test.ts | covers: U-AC-3, U-AC-4 | check: npx vitest run src/render/slices.test.ts && tsc-own src/render | sonnet
- [x] R2 Layout maths: LAYOUT, fitCell, positions, miniPx, previewOffset, meterRows, alpha constants | src/render/layout.ts, layout.test.ts | covers: U-AC-6, U-AC-7, U-AC-8, U-AC-11 | check: npx vitest run src/render/layout.test.ts && tsc-own src/render | sonnet
- [x] R3 Board encoder with change flag | src/render/diff.ts, diff.test.ts | covers: U-AC-12 | check: npx vitest run src/render/diff.test.ts && tsc-own src/render | sonnet
- [x] R4 Effects, pure: flash pool, shake triggers and offsets, reduced motion | src/render/effects.ts, effects.test.ts | covers: U-AC-15 to U-AC-19 | check: npx vitest run src/render/effects.test.ts && tsc-own src/render | sonnet
- [x] R5 Playfield boot: Application, strip textures, sprite pools, panels, destroy (idempotent, StrictMode-safe) | src/render/playfield.ts | covers: U-AC-10, U-AC-24 (enables) | check: npx eslint src/render && tsc-own src/render | sonnet
- [x] R6 Board, active, ghost, hold, next and meter layers with diffing | src/render/layers.ts | covers: U-AC-13, U-AC-14 (enables) | check: npx eslint src/render && tsc-own src/render | sonnet
- [x] R7 Flash and shake layers, topped-out recolour and marker | src/render/fx-layer.ts | covers: U-AC-20, U-AC-21 (enables) | check: npx eslint src/render && tsc-own src/render | sonnet
- [x] R8 Mini view | src/render/mini.ts | covers: U-AC-21 (mini), V-AC-26, V-AC-27 (enables) | check: npx eslint src/render && tsc-own src/render | sonnet
- [x] R9 Public API: createPlayfield, fitCell, resize, setReducedMotion, render, reset, debugCounts, backend | src/render/index.ts | covers: U-AC-9, U-AC-22, U-AC-23 (enables) | check: npx eslint src/render && tsc-own src/render && ! grep -rE "from 'react" src/render | sonnet

### UI (ui.md rules 1, 2, 9 to 14; sprint.md; versus.md)

- [x] U1 Settings model: defaults, load, save, bindKey, swapKey, clampHandling, resets | src/ui/settings.ts, settings.test.ts | covers: U-AC-25 to U-AC-30, U-AC-31 (settings) | check: npx vitest run src/ui/settings.test.ts && tsc-own src/ui | sonnet
- [x] U2 Safe storage wrapper and best run (load, validate, isNewBest, save) | src/ui/storage.ts, best.ts, best.test.ts | covers: S-AC-11, S-AC-12, U-AC-31 (best) | check: npx vitest run src/ui/best.test.ts && tsc-own src/ui | sonnet
- [x] U3 Pure helpers: formatTime, formatPps, linesLeft, countdownLabel, newSeed, devSeed, wsUrl | src/ui/format.ts, seed.ts, config.ts, format.test.ts | covers: S-AC-1 to S-AC-4, S-AC-10, U-AC-41 | check: npx vitest run src/ui/format.test.ts && tsc-own src/ui | sonnet
- [x] U4 Key router (pure) and DOM binder | src/ui/input/keys.ts, keys.test.ts | covers: U-AC-34 to U-AC-37 | check: npx vitest run src/ui/input/keys.test.ts && tsc-own src/ui | sonnet
- [x] U5 Nav reducer, App shell with StrictMode, menu screen, global styles, own favicon in index.html (inline data URI, no third-party logo) | src/ui/nav.ts, nav.test.ts, src/App.tsx, src/main.tsx, src/style.css, index.html, src/ui/screens/Menu.tsx | covers: U-AC-1, U-AC-2 | check: npx vitest run src/ui/nav.test.ts && npx eslint src/ui src/App.tsx src/main.tsx && tsc-own src | sonnet
- [x] U6 Settings screen: rows, rebinding flow with swap banner, sliders, instant, reduce motion, resets | src/ui/screens/Settings.tsx | covers: U-AC-32, U-AC-33 (enables) | check: npx eslint src/ui && tsc-own src/ui | sonnet
- [x] U7 PlayfieldView component (effect with cancelled flag, ResizeObserver, context-lost) | src/ui/PlayfieldView.tsx | covers: U-AC-24, U-AC-45 (enables) | check: npx eslint src/ui && tsc-own src/ui | sonnet
- [x] U8 Loop helpers: GameClock, InputQueue, frame step (Sprint clamp, Versus chunks), held-at-start | src/ui/loop/clock.ts, queue.ts, frame.ts, frame.test.ts | covers: U-AC-38, U-AC-39, U-AC-40 | check: npx vitest run src/ui/loop && tsc-own src/ui | sonnet
- [x] U9 Sprint screen: stats panel, timer node, countdown, finish and top-out panels | src/ui/screens/Sprint.tsx, SprintPanels.tsx | covers: S-AC-19 to S-AC-23 (enables), U-AC-46 (enables) | check: npx eslint src/ui && tsc-own src/ui | sonnet
- [x] U10 Versus screens: entry, room (waiting, lobby), result | src/ui/screens/VersusEntry.tsx, VersusRoom.tsx, VersusResult.tsx | covers: V-AC-24, V-AC-30, V-AC-32 (enables) | check: npx eslint src/ui && tsc-own src/ui | sonnet
- [x] U11 Versus play screen: HUD, tab notice, leave dialog, error panel | src/ui/screens/VersusPlay.tsx, LeaveDialog.tsx, ErrorPanel.tsx | covers: V-AC-26, V-AC-29 (enables) | check: npx eslint src/ui && tsc-own src/ui | sonnet

### Integration (sprint.md, versus.md, ui.md rules 12, 13)

- [x] I1 Sprint session controller | src/ui/session/sprint.ts, sprint.test.ts | covers: S-AC-5 to S-AC-9, S-AC-13 to S-AC-18 | check: npx vitest run src/ui/session/sprint.test.ts && tsc-own src/ui/session | sonnet
- [x] I2 Wire Sprint end to end: menu, session, PlayfieldView, HUD, best run, restart, Escape | src/ui/session/use-sprint.ts, src/App.tsx (wiring lines) | covers: S-AC-19 to S-AC-24 (enables) | check: npm run build && npx vitest run src/ui | sonnet
- [x] I3 Versus session reducer: phases, errors, result text, join validation, ready, leave | src/ui/session/versus-state.ts, versus-state.test.ts | covers: V-AC-1 to V-AC-5, V-AC-15, V-AC-18 to V-AC-20, V-AC-23 | check: npx vitest run src/ui/session/versus-state.test.ts && tsc-own src/ui/session | sonnet
- [x] I4 Versus controller: start, two games, countdown, batches, garbage stamping, attack send, top-out, result, hidden-tab catch-up | src/ui/session/versus.ts, versus.test.ts | covers: V-AC-6 to V-AC-14, V-AC-16, V-AC-17, V-AC-21, V-AC-22 | check: npx vitest run src/ui/session/versus.test.ts && tsc-own src/ui/session | sonnet
- [x] I5 Wire Versus end to end: entry, room, play, result, rematch, leave | src/ui/session/use-versus.ts, src/App.tsx (wiring lines) | covers: V-AC-24 to V-AC-33 (enables) | check: npm run build && npx vitest run src/ui | sonnet
- [x] I6 Dev hooks: `?seed=`, read-only `window.__tet`, dynamic import in main | src/ui/dev.ts, src/ui/dev.test.ts, src/main.tsx (one line) | covers: U-AC-42, U-AC-43 (enables) | check: npx vitest run src/ui/dev.test.ts && npm run build && ! grep -rl "__tet" docs | sonnet
- [x] I7 Playtest helpers and Sprint script: launch Edge, read `__tet`, a test-only autoplayer that picks placements and sends real key presses, finish 40 lines, screenshot | playtest/lib.mjs, autoplay.mjs, sprint.mjs | covers: S-AC-19 to S-AC-24 (script) | check: node --check playtest/sprint.mjs playtest/autoplay.mjs playtest/lib.mjs | sonnet
- [x] I8 Versus script: server start, two pages, create, join, ready, garbage both ways, screenshots of both, top-out, console check | playtest/versus.mjs | covers: V-AC-24 to V-AC-33 (script) | check: node --check playtest/versus.mjs | sonnet

### Review and verify

- [x] RV1 (done 2026-12-18, opus: 3 findings, all in src/ui; none in engine, net or server) Read-only review of all code against specs and CLAUDE.md: original-IP rule, dependency rules, determinism, per-frame allocation, F1 to F8, spec drift | none (reads everything) | covers: all rules | check: report with file and line per finding, no edits | opus
- [x] V1 (done 2026-12-18 by the main session before the fixes: 9 of 9 commands pass) Run `npx tsc --noEmit`, `npx tsc --noEmit -p server`, `npm run typecheck`, `npm test`, `npm run lint`, `npm run build`, and every command in CLAUDE.md; report real output | none | covers: CLAUDE.md verification 1, 2, 3, 5 | check: all exit 0 | haiku
- [x] V2 Fix failures from RV1 and V1 inside the owning paths; rerun the failing check | per finding | covers: findings | check: the failing command passes | sonnet
- [x] V3 Browser playtest, Sprint, with `web-game-playtest`: finish 40 lines through the menu, screenshots (menu, play, finish, top-out), timer and restart checks, `__tet` and production-build checks, 5 s fps sample, render counts | playtest/ outputs | covers: S-AC-19 to S-AC-24, U-AC-5, U-AC-9, U-AC-10, U-AC-13, U-AC-14, U-AC-20 to U-AC-24, U-AC-32, U-AC-33, U-AC-42 to U-AC-46 | check: `node playtest/sprint.mjs` exits 0, screenshots saved, 0 console errors | sonnet
- [x] V4 Browser playtest, Versus: two visible pages in one room, garbage both ways, cancel, both boards screenshotted, top-out, disconnect, rematch, server down | playtest/ outputs | covers: V-AC-24 to V-AC-33, U-AC-47, P-AC-24 | check: `node playtest/versus.mjs` exits 0, screenshots saved, 0 console errors | sonnet
- [x] V5 (done 2026-12-18 by haiku and again by the main session: 9 of 9 commands, 323 tests, 4 playtest scripts, assets unchanged) Final full run of V1 after all fixes, plus `git status assets` clean | none | covers: definition of done | check: all exit 0 | haiku

## Waves

| Wave | Tasks (parallel across agents) |
|---|---|
| 0 | P0 (main session) |
| 1 | E1; N1, N2; R1, R2, R3, R4; U1, U2, U3, U4, U8 |
| 2 | E2 to E4; N3; R5; U5, U7 |
| 3 | E5 to E8; N4, N6; R6, R7; U6 |
| 4 | E9 to E12; N5, N7; R8, R9; U9 |
| 5 | I1, I3 (need E and N7 APIs); U10, U11 |
| 6 | I2, I4, I6 |
| 7 | I5, I7, I8 |
| 8 | RV1, V1, V2 (repeat until clean) |
| 9 | V3, V4, V5 |

Within a wave an agent runs its own tasks in order. A task may start when the files it imports exist (stubs from E1 and N1 count).

## Assumptions

1. Each task is sized by the listed files; a task that grows past about 200 changed lines is split in the same prefix (for example R5a, R5b) and the plan is updated first.
2. Wiring tasks I2, I5 and I6 touch `src/App.tsx` and `src/main.tsx`. The ui agent has finished by Phase 3, so the integration agent owns those two files from then on (still one writer at a time).
3. Pure modules are tested in a Node environment; there is no jsdom and no WebGL in unit tests.
4. The playtest scripts in `playtest/` use only `playwright` and Node built-ins, launch installed Edge (`channel: 'msedge'`), and never download a browser.
5. `server/` is started by the Versus playtest script through `npm run server` on a free `PORT`; the client page gets `VITE_WS_URL` through the dev server environment.

## Out of scope

Anything not in the specs; committing and pushing (only on the user's request); changes to `assets/`, `docs/`, root config, `.claude/settings*.json`, `skills-lock.json`.

## Open questions

None.

## Definition of done (CLAUDE.md)

All of these pass, with the real command output shown:
1. `npx tsc --noEmit` and `npx tsc --noEmit -p server` are clean.
2. `npm test` passes and covers: SRS kicks for every piece and rotation state; 7-bag gives each piece once per 7 draws; same seed gives the same sequence; T-spin and mini detection; garbage cancel maths; lock-delay reset cap; replay of a recorded input log gives an identical final board.
3. `npm run build` succeeds.
4. Browser playtest on the dev server: a finished 40-line sprint (screenshot); two tabs in one room with garbage sent both ways (screenshot of both boards); no console errors.
5. Every command in CLAUDE.md runs as written, and CLAUDE.md matches the code.
