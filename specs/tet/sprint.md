# Sprint spec

Status: Phase 1 draft for sign-off. Rules engine: [engine.md](engine.md). Screens, loop, settings, renderer: [ui.md](ui.md).

## Purpose

Define 40-Line Sprint, the single-player mode: flow, timer, counters, finish screen, personal best, restart, top-out and seed policy, so the session controller and the screens can be built and tested without guessing.

## Scope

`src/tet/ui/session/sprint.ts` (session controller), `src/tet/ui/screens/` Sprint screens and HUD, `src/tet/ui/storage.ts` (best run). The mode is the engine config of engine.md D8: `lineGoal` 40, `garbage` false.

## Definitions

| Term | Meaning |
|---|---|
| run | One game from countdown to finish, top-out, restart or exit |
| phase | `countdown`, `playing`, `finished`, `toppedOut` (the menu is outside the session) |
| best run | The stored fastest finished run (`tet.sprint.best`) |
| restart action | The bindable `restart` action (default `KeyR`, ui.md rule 10) |
| `real now` | `performance.now()` in ms; used only by `src/tet/ui/`, never by the engine |

## Rules

### 1. Flow

| From | Trigger | To | Notes |
|---|---|---|---|
| menu | "40-Line Sprint" | countdown | New run, first countdown 3000 ms |
| countdown | real time reaches the end | playing | Game time 0 = end of countdown |
| playing | `state.finished` | finished | Run counts toward the best run |
| playing | `state.toppedOut` | toppedOut | Never counts toward the best run |
| countdown, playing, finished, toppedOut | restart action or "Retry" button | countdown | Rule 6 |
| any phase | Escape or "Menu" button | menu | Run discarded, session disposed |

1. Phase changes are one-way except restart. There is no pause. Opening Settings from a run is not possible; Settings is reachable only from the menu.
2. The engine game is created when the countdown starts, so the board, the first piece and the 5-piece preview are visible during the countdown. Its time stays 0 until the countdown ends.
3. Config: `{ seed, lineGoal: DEFAULT_LINE_GOAL, garbage: false, handling }`, `handling` = the saved settings at countdown start (ui.md rule 10). Changing settings needs the menu, so handling never changes inside a run.

### 2. Countdown

1. First run from the menu: `SPRINT_COUNTDOWN_MS` = 3000. Run started by the restart action: `SPRINT_RESTART_COUNTDOWN_MS` = 1000.
2. Label from `remaining = endReal - realNow` (ms): 3000..2001 "3", 2000..1001 "2", 1000..1 "1", then "Go" while `realNow - endReal < 600`, then no label. At "Go" the phase is already `playing`.
3. Key presses during the countdown are not sent to the engine. A key physically held at the end of the countdown enters the engine as a `press` at game time 0 (ui.md rule 12.4), so a held direction charges DAS from t 0.
4. The timer reads `0:00.000` during the countdown.

### 3. Timer

1. Source: `state.finishTime` when `state.finished`, otherwise `state.time` (game time, integer ms). Never `Date.now` and never the render clock, so the shown time equals the replayable time.
2. Format `formatTime(ms)`: `m:ss.mmm`, minutes without padding, for example `0:00.000`, `0:03.456`, `12:05.007`; from 3 600 000 ms `h:mm:ss.mmm`. Milliseconds are truncated (floor), never rounded.
3. The timer text is written to the DOM on every animation frame (ui.md rule 12.6), not through React state.

### 4. Counters

| HUD item | Source | Format |
|---|---|---|
| Lines left | `max(0, config.lineGoal - stats.linesCleared)` | integer, starts at 40 |
| PPS | `piecesPerSecond(state)` (engine.md 16.2) | `toFixed(2)`, `.` as separator; `0.00` at time 0 |
| Finesse faults | `stats.finesseFaults` | integer |
| Pieces | `stats.piecesPlaced` | integer |
| Best | `best run` time, else `--` | `formatTime` |

1. Lines left stops at 0 even if the final clear overshoots (a quad from 38 gives 0 left and `linesCleared` 42; the finish screen shows 42).
2. Counters update at the frame that follows the engine event; there is no animation on numbers.

### 5. Finish

1. On `state.finished` the loop stops advancing the engine and keeps rendering the frozen board. The finish panel overlays the playfield; the board stays visible for the screenshot.
2. Panel contents: title "Finished"; Time (large, `formatTime(finishTime)`); a "New best" badge when rule 7 says so, otherwise "Best" with the stored time; Pieces; PPS; Finesse faults; Lines cleared; buttons "Retry (<key label>)" and "Menu (Esc)". Retry has focus.
3. The best run is written once, before the panel is shown (rule 7).

### 6. Restart

1. The restart action works in `countdown`, `playing`, `finished` and `toppedOut`. In the menu it does nothing.
2. Effect: dispose the running game, release all actions, create a new game with a new seed (rule 9), phase `countdown` with the 1000 ms countdown, in the same frame. No menu, no confirmation, no delay.
3. A held restart key does not repeat (auto-repeat is ignored, ui.md rule 11).

### 7. Personal best

1. Key `tet.sprint.best`, value `{ "v": 1, "timeMs": int, "pieces": int, "finesseFaults": int, "setAt": int }`. `timeMs` and `pieces` integers >= 1, `finesseFaults` integer >= 0, `setAt` integer epoch ms. Validation and corrupt fallback: ui.md rule 14.
2. New best rule: a finished run is a new best iff no valid best run exists or `finishTime < best.timeMs` (strictly). A tie or a slower run changes nothing.
3. Only finished runs are saved. A top-out, restart or exit never saves.
4. If `setItem` throws (quota, private mode), the run still finishes; the panel shows "Best not saved" and `newBest` stays true for that panel.
5. The menu shows the best time on the Sprint button, or "No best yet".

### 8. Top-out

1. Phase `toppedOut`: the engine stops (engine.md 8.13), the loop stops advancing, the board renders in the topped-out style (ui.md rule 5.6).
2. Panel: title "Topped out", reason text (`blockOut` "The stack reached the spawn area", `lockOut` "A piece locked above the board"), time survived (`formatTime(state.time)`), lines cleared, pieces. Buttons "Retry (<key label>)" and "Menu (Esc)".
3. No best run is saved.

### 9. Seed policy

1. Each run, including every restart, draws a new seed with `crypto.getRandomValues` (one `Uint32Array(1)`), an integer 0..2^32-1.
2. Only when `import.meta.env.DEV` is true and the URL has a valid `seed` parameter (ui.md rule 13), every run of that page uses that seed. In a production build the parameter is ignored.
3. The seed is part of the engine state (`state.config.seed`); nothing else stores it.

### 10. Hidden tab and slow frames (F4)

1. Sprint clamps: one frame advances game time by at most `MAX_CATCHUP_MS` = 250. If real time ran further, the game clock is rebased (ui.md rule 12.3) so the lost real time never counts.
2. When the page becomes hidden during `playing`, all actions are released and the game clock freezes. When it becomes visible, the clock rebases so game time continues from where it stopped. No overlay is shown.
3. Countdown uses real time and does not freeze; a countdown that ended while hidden starts the game at the first visible frame with the held-key rule of 2.3 (no keys are held after a blur). If the first frame after the countdown end comes more than `MAX_CATCHUP_MS` late, game time 0 is that frame, not the countdown end, so no hidden time is added to the run.

## Acceptance criteria

- S-AC-1 [unit] `formatTime` gives `0:00.000` for 0, `0:03.456` for 3456, `1:01.001` for 61001, `59:59.999` for 3599999, `1:00:00.000` for 3600000; the fractional input 3456.9 shows `0:03.456` (floor).
- S-AC-2 [unit] PPS text is `piecesPerSecond(state).toFixed(2)`: a state with 25 pieces and `time` 10000 shows `2.50`; time 0 shows `0.00`.
- S-AC-3 [unit] Lines left is 40 at start, 17 after 23 lines, 0 after a clear to 42 lines.
- S-AC-4 [unit] The countdown label is "3" at 3000 and 2001 remaining, "2" at 2000 and 1001, "1" at 1000 and 1, "Go" at 0 and at 599 ms after, none at 600.
- S-AC-5 [unit] A run started from the menu has a 3000 ms countdown; a run started by the restart action has 1000 ms.
- S-AC-6 [unit] `begin` creates the game with `{ seed, lineGoal: 40, garbage: false, handling }` where `handling` equals the saved settings.
- S-AC-7 [unit] Key events fed during the countdown never reach `advance`; a key held when the countdown ends produces `press` at t 0, and one released before the end produces none.
- S-AC-8 [unit] When `state.finished` becomes true the phase is `finished`, the shown time is `finishTime`, and further `frame` calls leave `state` untouched (`JSON.stringify` equal).
- S-AC-9 [unit] The restart action in each of `countdown`, `playing`, `finished`, `toppedOut` yields phase `countdown`, a fresh state with `time` 0 and `stats.piecesPlaced` 0, and a seed drawn from the seed source again; before `begin` it does nothing.
- S-AC-10 [unit] The seed source gives integers in 0..2^32-1 and differs between two calls (injected generator); with an injected dev seed every run uses it.
- S-AC-11 [unit] Best run: no stored value gives `newBest` and stores; a faster time stores and `newBest`; an equal or slower time leaves storage byte-identical and `newBest` false.
- S-AC-12 [unit] A stored value that is not JSON, has `v` 2, a negative, fractional or string `timeMs`, or a missing field loads as no best run and is not thrown on.
- S-AC-13 [unit] A top-out writes nothing to storage and sets phase `toppedOut`; so do restart and exit.
- S-AC-14 [unit] A storage whose `setItem` throws leaves the run finished with `saved` false and `newBest` true.
- S-AC-15 [unit] With real time jumping 5000 ms between two frames, game time advances at most 250 ms and a later frame continues from there (no second jump).
- S-AC-16 [unit] Hiding the page releases every held action once and freezes game time; showing it resumes without a jump.
- S-AC-17 [unit] Escape or exit disposes the session: after `dispose` no timer, listener or frame callback of the session remains.
- S-AC-18 [unit] Run of a recorded log through `createGame` with the session config reproduces the session's final `hashBoard` (the session logs exactly what it passes to `advance`).
- S-AC-19 [playtest] With `?seed=` fixed and the test-only autoplayer of `playtest/`, a 40-line Sprint is finished through the real menu; the finish panel shows time, pieces, PPS, finesse faults, lines; a screenshot of it is saved.
- S-AC-20 [playtest] During play the timer advances with millisecond digits, lines left falls with each clear, and after the finish the timer text no longer changes.
- S-AC-21 [playtest] The restart key during play and on the finish panel returns to a countdown over an empty board with the 1 s label, with no console error.
- S-AC-22 [playtest] After a finished run and a page reload the menu shows the stored best time; a slower second run leaves it unchanged; a faster one replaces it and shows the "New best" badge.
- S-AC-23 [playtest] A top-out shows the topped-out board (dark cells, red cross), the "Topped out" panel and keeps the stored best.
- S-AC-25 [unit] A countdown that ends while the page is hidden for 5000 ms starts the run at game time 0 on the first visible frame (`state.time` is 0 after that frame, not 250).
- S-AC-24 [playtest] Switching to another tab for 3 s mid-run and back does not change the timer by more than 250 ms, and the game is still playable.

## Task breakdown

Tasks U2, U3, U9, I1, I2, I7 in [PLAN.md](PLAN.md). Pure parts first (format, storage, seed), then the session controller, then the screens.

## Assumptions

1. Restart has a shorter countdown (1000 ms) than a first start (3000 ms) so retries are quick; both are constants.
2. No pause. A pause would need a rule for game time and the personal best that the requirements do not give.
3. Hidden-tab time does not count in Sprint (rule 10). This makes the timer excludable by hiding the tab; it is a local single-player time, so it is not guarded.
4. The best run keeps only the fastest time and its pieces and faults; no history or per-seed list.
5. `Escape` always leaves a run without confirmation and is not rebindable.
6. PPS is shown with 2 decimals, the finish panel uses the same format.
7. Lines past the goal count (engine.md assumption 12), so the finish panel can show more than 40.

## Out of scope

Pause, leaderboards, online records, ghost of the best run, replays UI, other line goals, sounds, per-seed bests.

## Open questions

1. Should a faster restart countdown (1000 ms) be a setting? Not now.
