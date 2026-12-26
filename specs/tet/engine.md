# Engine spec

Status: Phase 1 draft for sign-off. Types: [`src/tet/engine/types.ts`](../../src/tet/engine/types.ts) (frozen after sign-off).

## Purpose

Define the pure, deterministic rules engine of tet so that the engine, the renderer, the HUD, the network layer and the tests all build against one exact contract.

## Scope

`src/tet/engine/` only: board, pieces, SRS rotation, 7-bag RNG, hold, queue, ghost, gravity, soft and hard drop, DAS/ARR/SDF, lock delay, line clear, T-spin, combo, back-to-back, attack and garbage maths, stats, finesse, events, replay. Sprint and Versus are configs (D8).

## Definitions

| Term | Meaning |
|---|---|
| tick | One simulation step of `TICK_MS` = 1 ms of game time |
| game time | Integer ms since game start, `state.time`. Starts at 0 |
| grounded | The active piece cannot move down by 1 (collision at `y - 1`) |
| collision | A cell with `x < 0`, `x > 9`, `y < 0`, `y > 39`, or a non-null board cell |
| state 0/R/2/L | Rotation 0/1/2/3. R = one clockwise turn from spawn |
| test k | The k-th entry (1-based) of a kick list. `kick` index in events and state = k - 1 |
| difficult clear | A quad, or any T-spin (full or mini) that clears at least 1 line |
| attack | Garbage rows a lock produces, before cancelling |
| pending garbage | Incoming garbage batches queued in `state.pendingGarbage`, not yet in the board |

## Rules

### 1. Coordinates and sign convention

1. Board is 10 columns x 40 rows. `x` = column, 0 = left, increases to the right. `y` = row, 0 = bottom, increases **upwards**.
2. Rows `y` 0..19 are visible. Rows 20..39 are the hidden buffer.
3. Cell storage: `board.cells[y * 10 + x]`, length 400. Value `null` (empty), a `PieceKind`, or `'G'` (garbage).
4. Every offset in every table below is `(dx, dy)` with +x right and +y up. A kick `(dx, dy)` is added to the piece origin.
5. A piece is `{ kind, rotation, x, y }`. Its absolute cells are `(x + cx, y + cy)` for each shape offset `(cx, cy)` of `(kind, rotation)`.
6. Spawn: rotation 0, `x = SPAWN_X` (4), `y = SPAWN_Y` (19) for every kind. Resulting spawn columns: J L S T Z 3..5, I 3..6, O 4..5. Spawn rows: I row 19; others rows 19..20.

### 2. Constants

All rule numbers live in `src/tet/engine/constants.ts` with these names.

| Name | Value | Unit |
|---|---|---|
| `BOARD_WIDTH` | 10 | cells |
| `VISIBLE_ROWS` | 20 | rows |
| `BUFFER_ROWS` | 20 | rows |
| `BOARD_HEIGHT` | 40 | rows |
| `TICK_MS` | 1 | ms |
| `GRAVITY_MS` | 1000 | ms per row (constant gravity, all modes) |
| `LOCK_DELAY_MS` | 500 | ms grounded before lock |
| `LOCK_RESET_CAP` | 15 | resets per lowest row |
| `NEXT_COUNT` | 5 | pieces shown in the queue |
| `BAG_SIZE` | 7 | pieces |
| `QUEUE_REFILL_BELOW` | 7 | append a bag when `queue.length` is below this |
| `SPAWN_X` | 4 | column of the origin |
| `SPAWN_Y` | 19 | row of the origin |
| `SPAWN_Y_FALLBACK` | 20 | row tried when `SPAWN_Y` collides |
| `DEFAULT_DAS_MS` | 133 | ms |
| `DEFAULT_ARR_MS` | 10 | ms |
| `DEFAULT_SDF` | 20 | x gravity |
| `DAS_MIN_MS`, `DAS_MAX_MS` | 0, 500 | ms, integer |
| `ARR_MIN_MS`, `ARR_MAX_MS` | 0, 200 | ms, integer |
| `SDF_MIN`, `SDF_MAX` | 1, 40 | integer, or `'instant'` |
| `DEFAULT_LINE_GOAL` | 40 | lines (Sprint) |
| `GARBAGE_MAX_PER_LOCK` | 8 | rows entering the board per lock |
| `GARBAGE_EVENT_MAX_ROWS` | 20 | rows in one garbage `InputEvent` |
| `B2B_BONUS` | 1 | rows |
| `COMBO_BONUS` | `[0,0,1,1,2,2,3,3,4,4,4,5]` | rows, index = combo, last value for combo >= 11 |
| `RNG_INCREMENT` | `0x6D2B79F5` | u32 |
| `GARBAGE_SEED_SALT` | `0x9E3779B9` | u32 |
| `FNV_OFFSET`, `FNV_PRIME` | `0x811C9DC5`, `0x01000193` | u32 |
| `REPLAY_VERSION` | 1 | - |

Config validation (`createGame`): `seed` integer 0..2^32-1; `lineGoal` null or integer 1..1000; handling in the ranges above. Otherwise throw `RangeError`.

### 3. Seeded RNG and 7-bag

1. Generator: mulberry32. State `s` is a u32 stored in `GameState`. `next()`:
   ```
   s = (s + 0x6D2B79F5) >>> 0
   t = s
   t = Math.imul(t ^ (t >>> 15), t | 1)
   t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
   return (t ^ (t >>> 14)) >>> 0
   ```
2. `nextInt(n)` = `Math.floor(next() * n / 4294967296)`, range 0..n-1. The product is below 2^53, so it is exact.
3. Two streams: `bagRng` starts at `seed >>> 0`; `garbageRng` starts at `(seed ^ 0x9E3779B9) >>> 0`. Bag draws never use `garbageRng` and the reverse.
4. Bag: start from the canonical order `['Z','L','O','S','I','J','T']` every time. For `i` from 6 down to 1: `j = nextInt(i + 1)`, swap `bag[i]` and `bag[j]`. Append `bag[0..6]` in index order to `state.queue`.
5. Queue: at create, append one bag. Each time a piece is taken (`queue.shift()`), then while `queue.length < QUEUE_REFILL_BELOW`, append one bag. The preview is `queue[0..4]`.
6. Reference vectors (normative):

| Seed | First 3 `next()` outputs | First 14 pieces |
|---|---|---|
| 0 | 1144304738, 1416247, 958946056 | `SOIJTZL LJZTOSI` |
| 1 | 2693262067, 11749833, 2265367787 | `LJTSOZI JZLSOTI` |
| 12345 | 4207900869, 1317490944, 2079646450 | `IZJSOLT TOLSJIZ` |

The first piece of the game is the first piece listed. Seed 1, `garbageRng`: first five `nextInt(10)` = 1, 3, 7, 5, 7.

### 4. Piece shapes

Offsets `(cx, cy)` from the origin. Clockwise turn: J L S T Z map `(x, y) -> (y, -x)` (rotation about the origin cell); I maps `(x, y) -> (y + 1, -x)` (rotation about the point (0.5, -0.5)); O does not change.

| Kind | 0 | R | 2 | L |
|---|---|---|---|---|
| T | (-1,0) (0,0) (1,0) (0,1) | (0,1) (0,0) (0,-1) (1,0) | (1,0) (0,0) (-1,0) (0,-1) | (0,-1) (0,0) (0,1) (-1,0) |
| J | (-1,1) (-1,0) (0,0) (1,0) | (1,1) (0,1) (0,0) (0,-1) | (1,-1) (1,0) (0,0) (-1,0) | (-1,-1) (0,-1) (0,0) (0,1) |
| L | (1,1) (-1,0) (0,0) (1,0) | (1,-1) (0,1) (0,0) (0,-1) | (-1,-1) (1,0) (0,0) (-1,0) | (-1,1) (0,1) (0,0) (0,-1) |
| S | (-1,0) (0,0) (0,1) (1,1) | (0,1) (0,0) (1,0) (1,-1) | (1,0) (0,0) (0,-1) (-1,-1) | (0,-1) (0,0) (-1,0) (-1,1) |
| Z | (-1,1) (0,1) (0,0) (1,0) | (1,1) (1,0) (0,0) (0,-1) | (-1,0) (0,0) (0,-1) (1,-1) | (0,1) (0,0) (-1,0) (-1,-1) |
| I | (-1,0) (0,0) (1,0) (2,0) | (1,1) (1,0) (1,-1) (1,-2) | (2,-1) (1,-1) (0,-1) (-1,-1) | (0,-2) (0,-1) (0,0) (0,1) |
| O | (0,0) (1,0) (0,1) (1,1) | same | same | same |

Cell order within a state is the order listed; consumers must not depend on it except `getShapeCells`, which returns this order.

### 5. Kick tables (quarter turns)

A rotation from state `a` to state `b` tries each test in order: piece at `(x + dx, y + dy)` in state `b`. The first test with no collision wins. If none fits, the rotation fails and nothing changes.

J L S T Z:

| From→To | Test 1 | Test 2 | Test 3 | Test 4 | Test 5 |
|---|---|---|---|---|---|
| 0→R | (0,0) | (-1,0) | (-1,+1) | (0,-2) | (-1,-2) |
| R→0 | (0,0) | (+1,0) | (+1,-1) | (0,+2) | (+1,+2) |
| R→2 | (0,0) | (+1,0) | (+1,-1) | (0,+2) | (+1,+2) |
| 2→R | (0,0) | (-1,0) | (-1,+1) | (0,-2) | (-1,-2) |
| 2→L | (0,0) | (+1,0) | (+1,+1) | (0,-2) | (+1,-2) |
| L→2 | (0,0) | (-1,0) | (-1,-1) | (0,+2) | (-1,+2) |
| L→0 | (0,0) | (-1,0) | (-1,-1) | (0,+2) | (-1,+2) |
| 0→L | (0,0) | (+1,0) | (+1,+1) | (0,-2) | (+1,-2) |

I:

| From→To | Test 1 | Test 2 | Test 3 | Test 4 | Test 5 |
|---|---|---|---|---|---|
| 0→R | (0,0) | (-2,0) | (+1,0) | (-2,-1) | (+1,+2) |
| R→0 | (0,0) | (+2,0) | (-1,0) | (+2,+1) | (-1,-2) |
| R→2 | (0,0) | (-1,0) | (+2,0) | (-1,+2) | (+2,-1) |
| 2→R | (0,0) | (+1,0) | (-2,0) | (+1,-2) | (-2,+1) |
| 2→L | (0,0) | (+2,0) | (-1,0) | (+2,+1) | (-1,-2) |
| L→2 | (0,0) | (-2,0) | (+1,0) | (-2,-1) | (+1,+2) |
| L→0 | (0,0) | (+1,0) | (-2,0) | (+1,-2) | (-2,+1) |
| 0→L | (0,0) | (-1,0) | (+2,0) | (-1,+2) | (+2,-1) |

O: every one of the 8 transitions has the single test (0,0). The shape is identical in all states, so an O rotation succeeds unless the O already collides (impossible for a valid state); it changes `rotation` only.

Check of the sign convention: each row `b→a` is the negation of row `a→b` (for example JLSTZ R→0 = -(0→R)). The I table's tests 2 to 5 equal the standard I table written with +y up. Example: I in state 0 lying on the floor (origin y 0) rotating to R fails tests 1 to 4 (cells below y 0) and lands with test 5 at origin y 2, cells y 0..3.

### 6. 180-degree kicks (our own list, D6)

Used for J L S T Z and I. O: single test (0,0).

| From→To | Test 1 | Test 2 | Test 3 | Test 4 | Test 5 |
|---|---|---|---|---|---|
| 0→2 | (0,0) | (0,+1) | (+1,0) | (-1,0) | (0,-1) |
| 2→0 | (0,0) | (0,-1) | (+1,0) | (-1,0) | (0,+1) |
| R→L | (0,0) | (+1,0) | (0,+1) | (0,-1) | (-1,0) |
| L→R | (0,0) | (-1,0) | (0,+1) | (0,-1) | (+1,0) |

Justification: test 1 is in place. Test 2 moves one cell away from the side the new state grows towards (state 2 extends one row lower than 0, so 0→2 tries up first; state L extends one column further left than R, so R→L tries right first). Tests 3 to 5 are the remaining one-cell moves. No kick moves more than 1 cell, so a 180 never jumps through a wall or floor. The T-spin kick upgrade (rule 13.4) never applies to a 180. Because I rotates about a point between cells, an I 180 at test 1 moves its cells by one row (0→2) or one column (R→L); this is the true rotation, not a kick.

### 7. Tick semantics (D1)

1. `advance(state, events, untilMs)` runs ticks while `state.time < untilMs`. Each tick at time `T`:
   - a. **Event phase**: apply every event with `t == T`, in log order. Actions here happen at time `T`.
   - b. **Timer phase**: in this order: (1) horizontal auto-repeat, (2) lock timer, (3) soft drop or gravity. Actions here happen at time `T + 1`. The lock timer runs before the fall so that a piece landing by a fall in tick `T` starts counting in tick `T + 1` and locks exactly `LOCK_DELAY_MS` after it landed.
   - c. `state.time = T + 1`.
2. Every `GameEvent.t` is the time defined above (`T` for event phase, `T + 1` for timer phase).
3. `events` must have integer `t`, non-decreasing, with `state.time <= t < untilMs`. Violations throw `RangeError` and leave the state unchanged. `untilMs < state.time` throws `RangeError`.
4. When `state.toppedOut` or `state.finished` is true, ticks only advance `state.time`; events are ignored.
5. An implementation may skip ticks in which nothing can change only if every state field and every emitted event is identical to running them.

### 8. Piece lifecycle

1. **Spawn.** Take `queue.shift()` (refill per 3.5), or the held kind for a hold swap. Place at (`SPAWN_X`, `SPAWN_Y`), rotation 0. If that collides, try `y = SPAWN_Y_FALLBACK`. If both collide: top-out `blockOut`. On success: `lowestY = y`, `lockTimer = 0`, `lockResets = 0`, `fallTimer = 0`, `lastAction = 'spawn'`, `lastKick = -1`, `finesseInputs = 0`, `softDropUsed = false`. Emit `spawn`.
2. **Gravity.** In timer phase step (3), if soft drop is not held: if grounded, `fallTimer = 0`; else `fallTimer += 1`, and when `fallTimer >= GRAVITY_MS`, move down 1 and set `fallTimer = 0`.
3. **Soft drop.** Interval `softMs = max(1, floor(GRAVITY_MS / sdf))` (sdf 20 gives 50 ms). On press: if not grounded, move down 1 at once and set `fallTimer = 0`. In timer step (3) while held: same counting as gravity with `softMs`. With `sdf = 'instant'`: on press and in every timer step (3) while held, move to the ghost row. Soft drop never locks by itself. Releasing keeps `fallTimer`.
4. **New lowest row.** Whenever a downward move makes `y < lowestY`: `lowestY = y`, `lockResets = 0`, `lockTimer = 0`.
5. **Shift.** A left or right move of 1 cell succeeds if the target does not collide. Instant shifts (ARR 0) repeat 1-cell moves until blocked and count as one action.
6. **Rotate.** CW: `rotation = (r + 1) % 4`; CCW: `(r + 3) % 4`; 180: `(r + 2) % 4`; kicks per rules 5 and 6.
7. **Successful action bookkeeping.** After a successful shift (moved >= 1 cell) or rotation: if the piece was grounded **before** the action and `lockResets < LOCK_RESET_CAP`, set `lockTimer = 0` and `lockResets += 1`. If it was not grounded before, nothing changes in the lock state. Set `lastAction` to `'shift'`, `'rotate'` (quarter turn) or `'rotate180'`, and `lastKick` to the winning test index (rotation) or -1 (shift). A downward move sets `lastAction = 'fall'`, `lastKick = -1`. A failed action changes nothing.
8. **Lock timer.** Timer step (2): if grounded, `lockTimer += 1`; when `lockTimer >= LOCK_DELAY_MS`, lock. If not grounded, `lockTimer` keeps its value (it is cleared only by rules 8.4 and 8.7).
9. **At the cap.** With `lockResets == 15`, shifts and rotations still succeed but no longer clear `lockTimer`, so the piece locks after 500 ms of total grounded time since the last reset. Reaching a new lowest row (8.4) restores the cap.
10. **Hard drop.** On press: move to the ghost row, distance `d` rows. If `d > 0`, `lastAction = 'fall'`, `lastKick = -1`. Emit `hardDrop`, then lock at time `T`.
11. **Hold.** On press, if `holdUsed` is false: put the active kind in `hold`; spawn the previous held kind, or `queue.shift()` if `hold` was null; `holdUsed = true`. The held piece always respawns in state 0 at the spawn position. Emit `hold`. If `holdUsed` is true, the press is ignored.
12. **Lock.** In this order:
    1. Classify the T-spin (rule 13) from the current board and piece.
    2. `lockOut = every cell has y >= VISIBLE_ROWS`.
    3. Write the cells. `stats.piecesPlaced += 1`. Evaluate finesse (rule 16).
    4. Find full rows, remove them, move every row above down by the number removed below it. `lines` = rows removed.
    5. Classify the clear (rule 14), update combo and B2B (rule 15), compute `attack`, update stats. Emit `lock`, then `lineClear` if `lines > 0`.
    6. If `lines > 0`: cancel and send (rule 17.3). If `lineGoal != null` and `stats.linesCleared >= lineGoal`: `finished = true`, `finishTime = ` the lock time, emit `finished`, stop.
    7. If `lines == 0` and `lockOut`: top-out `lockOut`, stop.
    8. If `lines == 0`: insert pending garbage (rule 17.4); on overflow top-out `garbageOut`, stop.
    9. `holdUsed = false`; spawn the next piece (rule 8.1).
13. **Top-out.** Reasons `blockOut` (8.1), `lockOut` (8.12.7), `garbageOut` (17.4). Sets `toppedOut = true`, `topOutReason`, `active = null`, emits `topOut` with `topOutCells` (length >= 1, sorted by y then x): `blockOut` = the cells of the new piece at (`SPAWN_X`, `SPAWN_Y`), rotation 0, that overlap a filled cell; `lockOut` = the 4 locked cells; `garbageOut` = the non-null cells in rows `40 - n .. 39` found by rule 17.4, before any row moves.
14. No line-clear delay and no spawn delay (D7): the next piece exists at the same time `T` as the lock.

### 9. DAS, ARR, SDF

State: `input.held[action]`, `input.dir` (-1 left, 0 none, +1 right), `input.dasTimer`, `input.arrTimer` (ms).

1. A press of an action already held, or a release of an action not held, is ignored. Only `moveLeft`, `moveRight` and `softDrop` have release behaviour; other releases only clear `held`.
2. Press left/right: `held = true`, `dir` = that direction, `dasTimer = 0`, `arrTimer = 0`, and the active piece shifts 1 cell (the tap) at once.
3. Both held: the most recently pressed direction is `dir`. Releasing the `dir` key while the other is held: `dir` = the other, `dasTimer = 0`, `arrTimer = 0`, no tap. Releasing with the other not held: `dir = 0`, timers 0.
4. Timer step (1), when `dir != 0`:
   - If `dasTimer < das`: `dasTimer += 1`; if now `dasTimer == das`, do the first repeat: ARR 0 shifts to the wall, else shifts 1; then `arrTimer = 0`.
   - Else (charged): ARR 0 shifts to the wall every tick; else `arrTimer += 1` and when `arrTimer >= arr`, shift 1 and `arrTimer = 0`.
   - With `das = 0` the press tick is already charged.
5. Timers keep running while no piece is active and across pieces: the DAS charge carries across lock, spawn and hold. A new piece spawned while a charged direction is held is shifted by the next timer step (ARR 0: to the wall at `T + 1`).
6. A key held at spawn never taps the new piece; only rule 9.4 moves it.
7. A blocked repeat does not stop or reset the timers.
8. Worked example (T piece, empty board, DAS 133, ARR 10, press right at t 0, held): x = 5 at t 0, 6 at t 133, 7 at t 143, 8 at t 153 (wall). With ARR 0: x = 8 at t 133.

### 10. Ghost

The ghost is the active piece moved down while it does not collide. `getGhost` returns it, or null when no piece is active. It never affects rules.

### 11. Line clear

Full row = all 10 cells non-null. Rows are removed in the same tick as the lock. `lineClear.rows` lists the removed `y` values before removal, ascending. `lineClear.kinds[i]` is a copy of row `rows[i]` before removal: 10 `CellKind` values, index = x (never null, the row was full).

### 12. Hold and queue reading

Renderer reads `state.hold`, `state.holdUsed` (greyed hold), `state.queue.slice(0, NEXT_COUNT)`.

### 13. T-spin (3-corner rule)

1. Only for `kind == 'T'`, and only if `lastAction` is `'rotate'` or `'rotate180'` at lock time.
2. Corners: `(x-1, y+1)`, `(x+1, y+1)`, `(x-1, y-1)`, `(x+1, y-1)` around the origin. A corner is occupied if it collides (walls, floor and filled cells count). Fewer than 3 occupied: not a T-spin.
3. Front corners (the side the T points to): state 0 `(-1,+1),(+1,+1)`; R `(+1,+1),(+1,-1)`; 2 `(-1,-1),(+1,-1)`; L `(-1,+1),(-1,-1)`. Both front corners occupied: **full**. Otherwise: **mini**.
4. Upgrade: a mini becomes full if `lastAction == 'rotate'` and `lastKick == 4` (test 5 of a quarter-turn table).
5. A hard drop with `d = 0` keeps `lastAction`, so it keeps the T-spin. Any downward move or shift after the rotation cancels it.

### 14. Clear kinds

`ClearKind` = `none | single | double | triple | quad | tspinZero | tspinSingle | tspinDouble | tspinTriple | miniZero | miniSingle | miniDouble`. A non-T-spin uses the line count; a T-spin uses its class and line count.

### 15. Combo and back-to-back

1. `combo` starts at -1. A lock that clears >= 1 line: `combo += 1`. A lock that clears 0 lines: `combo = -1`. `stats.maxCombo = max(stats.maxCombo, combo)`.
2. `b2b` starts at 0 (inactive). A difficult clear: the B2B bonus applies if `b2b >= 1` before it; then `b2b += 1`. A non-difficult line clear sets `b2b = 0`. A lock with 0 lines leaves `b2b` unchanged.

### 16. Stats and finesse

1. Stats: `linesCleared`, `piecesPlaced`, `finesseFaults`, `attackTotal` (before cancel), `attackSent` (after cancel), `garbageCancelled`, `garbageReceived` (rows arrived), `garbageEntered` (rows in board), `maxCombo`, `clears` (count per `ClearKind`).
2. PPS = `piecesPlaced * 1000 / elapsedMs`, `elapsedMs = finishTime ?? time`; 0 when `elapsedMs == 0`. Computed by `piecesPerSecond`, never stored.
3. `finesseInputs` counts presses of `moveLeft`, `moveRight`, `rotateCW`, `rotateCCW`, `rotate180` while the piece is active. A held direction counts once.
4. At lock, if `softDropUsed` is false, compute `min` by breadth-first search over states `(x, y, rotation)` on an **empty** board, from (`SPAWN_X`, `SPAWN_Y`, 0). Each edge costs 1: tap left, tap right, DAS left (shift until blocked), DAS right, rotate CW, CCW, 180 (with the kick tables). Goal: a state whose footprint equals the locked piece's footprint, where footprint = the set of `(cellX, cellY - minCellY)`. This makes symmetric states equal (I 0 and 2, S/Z 0 and 2, all O states).
5. If a goal is reachable and `finesseInputs > min`: `stats.finesseFaults += finesseInputs - min`, emit `finesseFault`. Unreachable or soft drop used: no check.

### 17. Attack and garbage

1. Base attack:

| Clear | Rows | Clear | Rows | Clear | Rows |
|---|---|---|---|---|---|
| none | 0 | tspinZero | 0 | miniZero | 0 |
| single | 0 | tspinSingle | 2 | miniSingle | 0 |
| double | 1 | tspinDouble | 4 | miniDouble | 1 |
| triple | 2 | tspinTriple | 6 | | |
| quad | 4 | | | | |

2. `attack = base + (B2B applies ? B2B_BONUS : 0) + (lines > 0 ? COMBO_BONUS[min(combo, 11)] : 0)`, using `combo` after rule 15.1.
3. Cancel (only on a line-clearing lock): `cancel = min(attack, sum of pendingGarbage rows)`. Remove `cancel` rows from the front (oldest) batch first, reducing a batch in part if needed, dropping empty batches. `sent = attack - cancel`. Stats: `attackTotal += attack`, `garbageCancelled += cancel`, `attackSent += sent`. Emit `garbageCancelled` if `cancel > 0`, `attack` if `sent > 0`. Attack events are emitted whether or not `config.garbage` is set; the caller decides to send.
4. Entry (only on a lock that clears 0 lines): take batches from the front until `GARBAGE_MAX_PER_LOCK` rows are taken (split the last batch; its rest stays at the front with the same hole). Insert them one batch at a time, oldest first: if any non-null cell lies in rows `40 - n .. 39` (n = rows of this batch), top-out `garbageOut`; else move every row up by n and fill rows 0..n-1 with garbage rows. Emit `garbageEntered` with the total.
5. Garbage row: 10 cells `'G'` except `null` at the batch hole column.
6. Arrival: a `garbage` InputEvent with `config.garbage == true` appends `{ rows, hole: garbageRng.nextInt(10), arrivedAt: t }`, `garbageReceived += rows`, emits `garbageQueued`. With `config.garbage == false` it is ignored. `rows` must be an integer 1..`GARBAGE_EVENT_MAX_ROWS`, else `RangeError`.

### 18. GameEvents

| type | Payload | Emitted |
|---|---|---|
| `spawn` | `kind`, `fromHold` | After a successful spawn |
| `shift` | `dx` (signed cells moved) | After a successful shift (tap, repeat or instant) |
| `rotate` | `rotation`, `kick`, `half` | After a successful rotation |
| `hold` | `held` (kind now in hold) | After a successful hold, before the `spawn` it causes |
| `hardDrop` | `distance`, `cells` | On hard drop, before `lock` |
| `lock` | `kind`, `cells`, `clear` | Rule 8.12.5 |
| `lineClear` | `rows`, `kinds`, `clear`, `lines`, `combo`, `b2b` (bonus applied), `attack` | Rule 8.12.5, lines > 0 |
| `garbageCancelled` | `lines` | Rule 17.3 |
| `attack` | `lines` (after cancel) | Rule 17.3 |
| `garbageQueued` | `rows`, `hole` | Rule 17.6 |
| `garbageEntered` | `rows` | Rule 17.4 |
| `finesseFault` | `extra` | Rule 16.5 |
| `topOut` | `reason`, `topOutCells` | Rule 8.13 |
| `finished` | `timeMs` | Rule 8.12.6 |

Every event has `t`. `advance` returns its events in emission order.

### 19. Public API (`src/tet/engine/index.ts`)

```ts
export function createGame(config: GameConfig): GameState
export function advance(state: GameState, events: readonly InputEvent[], untilMs: number): GameEvent[]
export function getGhost(state: GameState): Piece | null
export function getPieceCells(piece: Piece): Cell[]            // absolute board cells
export function getShapeCells(kind: PieceKind, rotation: Rotation): readonly Cell[] // offsets, for previews
export function piecesPerSecond(state: GameState): number
export function replay(log: ReplayLog): ReplayResult
export function hashBoard(board: Board): string
export function defaultHandling(): HandlingSettings             // { das: 133, arr: 10, sdf: 20 }
export type * from './types.ts'
```

`advance` mutates `state` in place (D2). Nothing outside the engine mutates `GameState`.

`hashBoard`: `h = FNV_OFFSET`; for index 0..399: `h ^= code(cell)`; `h = Math.imul(h, FNV_PRIME) >>> 0`. Codes: null 0, Z 1, L 2, O 3, S 4, I 5, J 6, T 7, G 8. Return `h` as 8 lowercase hex digits. Empty board: `ec3e6705`. Row 0 all `'G'`, rest empty: `380bdde5`.

### 20. Replay and determinism

1. `ReplayLog = { version: 1, config, events, endTime }`. `replay(log)` = `createGame(log.config)` then `advance(state, log.events, log.endTime)`; returns `{ state, events }`. Wrong version: `RangeError`.
2. The same config, events and `endTime` give a deep-equal `GameState` (by `JSON.stringify`) and an identical `GameEvent[]`.
3. Chunking does not matter: advancing to `a` then to `b` (events split by `t < a`) equals one advance to `b`.
4. `GameState` holds only JSON values (numbers are integers, no `undefined`, `Map`, `Set` or functions), so `JSON.parse(JSON.stringify(state))` continues identically.
5. No clock, no `Math.random`, no I/O, no imports from outside `src/tet/engine/` (lint-enforced).
6. A recording client logs every `InputEvent` it passes to `advance`, with the same `t`.

## Acceptance criteria

Tests may build a `GameState` by hand (it is plain data) and set `active`, `board` and `lastAction` directly.

Coordinates, shapes, spawn
- E-AC-1 [unit] `getShapeCells` returns the table in rule 4 for all 7 kinds x 4 states (28 cases).
- E-AC-2 [unit] For J L S T Z and I, applying the rule-4 clockwise map to state r gives the set of state r+1, for all 4 r.
- E-AC-3 [unit] `createGame` with seed 0 on an empty board has active `S` at x 4, y 19, rotation 0, and `queue[0..4]` = `O I J T Z`.
- E-AC-4 [unit] If the spawn cells at y 19 are filled but y 20 is free, the piece spawns at y 20; if both collide, `toppedOut` with `blockOut`.

RNG and bag
- E-AC-5 [unit] mulberry32 matches the rule-3.6 outputs for seeds 0, 1, 12345, and seed 1 `garbageRng` gives holes 1, 3, 7, 5, 7.
- E-AC-6 [unit] For seeds 0..99, each aligned block of 7 in the first 700 pieces holds each kind exactly once.
- E-AC-7 [unit] Two games with the same seed produce the same first 1000 pieces; seeds 0, 1, 12345 give the rule-3.6 sequences.
- E-AC-8 [unit] After any number of locks, `queue.length >= NEXT_COUNT` and `queue[0..4]` are the next 5 pieces to spawn.

Kicks
- E-AC-9 [unit] For each of J L S T Z and each of the 8 transitions and each test k (1..5): with the board filled everywhere except the start cells and the cells of test k, the rotation lands at the first test (from a hard-coded copy of rule 5) whose cells fit, and `rotate.kick` equals its index.
- E-AC-10 [unit] Same as E-AC-9 for I with the I table.
- E-AC-11 [unit] O: all 8 transitions change `rotation` only; x, y and cells are unchanged.
- E-AC-12 [unit] Same as E-AC-9 for the 180 lists of rule 6 for J L S T Z, I, and O.
- E-AC-13 [unit] A rotation where every test collides changes nothing, emits no event, and does not touch `lockTimer` or `lockResets`.
- E-AC-14 [unit] I in state 0 at origin (4, 0) on an empty board, rotate CW: lands at (5, 2), rotation R, kick 4.

Movement and handling
- E-AC-15 [unit] A press of `moveLeft` shifts 1 cell at the press time; against a wall it changes nothing and emits no `shift`.
- E-AC-16 [unit] The rule-9.8 example: x = 5 after `advance` to 1 and to 132; x = 6 after `advance` to 133; 7 after 143; 8 after 153 and later; the second `shift` event has t 133.
- E-AC-17 [unit] ARR 0: x = 5 after `advance` to 132 and x = 8 after `advance` to 133.
- E-AC-18 [unit] Hold left, then press right: right tap at once; release right while left held: no tap, next left repeat at release + DAS.
- E-AC-19 [unit] ARR 0, right charged, hard drop: the next piece is at the right wall at t + 1.
- E-AC-20 [unit] Right held but not charged at spawn: the new piece is not tapped; it first moves when `dasTimer` reaches DAS.
- E-AC-21 [unit] DAS 0, ARR 0: press right moves 1 at t, reaches the wall at t + 1.
- E-AC-22 [unit] Gravity: a spawned T on an empty board is at y 18 at time 1000, y 17 at time 2000.
- E-AC-23 [unit] Soft drop (sdf 20) pressed at t 0: y 18 at t 0, then one row per 50 ms; sdf 'instant' reaches the ghost row at t 0 and does not lock before 500 ms grounded.
- E-AC-24 [unit] Hard drop at t: the piece locks at the ghost position at time t, `piecesPlaced` += 1, `hardDrop.distance` correct.
- E-AC-25 [unit] `getGhost` equals the hard-drop landing for 100 random-but-seeded positions.
- E-AC-26 [unit] Hold: empty hold takes `queue[0]`; a second hold before lock is ignored; after lock hold works again; a held piece comes back in state 0 at the spawn position.

Lock delay
- E-AC-27 [unit] A piece that becomes grounded at time g (by a gravity fall, or by a soft-drop press at t = g) with no further input emits `lock` with t = g + 500 exactly.
- E-AC-28 [unit] Grounded piece, 15 successful shifts each 400 ms apart: each resets `lockTimer` (`lockResets` = 15); the 16th shift succeeds, `lockTimer` is not reset, and the piece locks 500 ms after the 15th shift's reset.
- E-AC-29 [unit] After reaching `lockResets` 15, a move that makes the piece fall to a new lowest row sets `lockResets` 0 and `lockTimer` 0.
- E-AC-30 [unit] Shifts and rotations while not grounded leave `lockResets` unchanged; failed moves never reset.

Line clear and top-out
- E-AC-31 [unit] Locking that fills rows 0 and 2 removes both, row 1 moves to 0, row 3 to 1, and `lineClear.rows` = [0, 2].
- E-AC-32 [unit] A piece locked with all cells at y >= 20 and no clear tops out `lockOut`.
- E-AC-33 [unit] Garbage that pushes a filled cell above row 39 tops out `garbageOut`; after any top-out further events are ignored and `time` still advances.
- E-AC-59 [unit] Rows 0 and 2 hold `Z L O S I J T G G` in columns 0..8, rows 1 and 3 are empty; a vertical `I` locked in column 9 over rows 0..3 gives `lineClear.rows` [0, 2] and `kinds` [[Z, L, O, S, I, J, T, G, G, I], same for row 2], each of length 10.
- E-AC-60 [unit] `topOut.topOutCells`: `blockOut` with only cells (4, 19) and (4, 20) filled lists [(4, 19)] for a new I, J or L and [(4, 19), (4, 20)] for a new O, S, T or Z; `lockOut` lists the 4 locked cells; `garbageOut` lists the filled cells in rows `40 - n .. 39`; each list is sorted by y then x and non-empty.

T-spin
- E-AC-34 [unit] T locked after a rotation with 3 corners occupied including both front corners: full (`tspinZero`/`tspinSingle`/`tspinDouble`/`tspinTriple` by lines).
- E-AC-35 [unit] 3 corners with one front corner, kick < 4: mini (`miniZero`/`miniSingle`/`miniDouble`).
- E-AC-36 [unit] The same mini position reached with quarter-turn kick 4 is full.
- E-AC-37 [unit] Rotation then a shift or a 1-row fall before lock: not a T-spin. Hard drop with distance 0 after rotation: still a T-spin.
- E-AC-38 [unit] Only 2 corners occupied: not a T-spin. Corners outside the board count as occupied.
- E-AC-39 [unit] A 180 rotation with kick 4 into a mini position stays mini.

Combo, B2B, attack, garbage
- E-AC-40 [unit] Locks clearing 1,1,1,0,1 lines give combo 0,1,2,-1,0.
- E-AC-41 [unit] Quad, single, quad gives no B2B bonus on either quad; quad, tspinZero, quad gives the bonus on the second quad.
- E-AC-42 [unit] Base attack equals the rule-17.1 table for all 12 clear kinds with combo 0 and no B2B.
- E-AC-43 [unit] Combo bonus equals `COMBO_BONUS[min(combo, 11)]` for combo 0..15; B2B adds exactly 1.
- E-AC-44 [unit] Cancel: attack 4 vs pending [3, 2] leaves [1], sends 0; attack 5 vs [2] leaves [], sends 3; attack 0 changes nothing; holes of the kept batch are unchanged.
- E-AC-45 [unit] Garbage enters only on a 0-line lock, oldest batch first, at most 8 rows per lock with the rest kept at the front.
- E-AC-46 [unit] Each garbage row has exactly one null cell at the batch hole column, drawn from `garbageRng` at arrival; all rows of a batch share it.
- E-AC-47 [unit] With `garbage: false`, garbage events change nothing; with `garbage: true`, garbage events never change the piece sequence.

Stats, Sprint, finesse
- E-AC-48 [unit] With `lineGoal` 40, the lock that brings `linesCleared` to >= 40 sets `finished`, `finishTime` = the lock time in ms, emits `finished`, and spawns nothing; a quad at 38 gives 42.
- E-AC-49 [unit] `piecesPerSecond` = pieces x 1000 / elapsed, 0 at elapsed 0.
- E-AC-50 [unit] Finesse: T flat at x 1 placed with one held left press: 0 faults; with 3 left taps: +2; O at spawn column with 0 presses: 0; T to state L with 3 CW presses: +2; any piece with soft drop used: 0.

Events, replay, determinism, API
- E-AC-51 [unit] Event `t` follows rule 7.2 (event-phase actions at `T`, timer actions at `T + 1`) for `shift`, `lock`, `spawn`.
- E-AC-52 [unit] A recorded game (seeded, at least 100 pieces, with garbage events) replayed via `replay` gives the same `hashBoard`, stats and event list as the live run.
- E-AC-53 [unit] Advancing a log in chunks of 1, 17 and 1000 ms gives a `JSON.stringify`-equal state to one advance.
- E-AC-54 [unit] A state cloned through JSON mid-game and both copies advanced with the same events end equal.
- E-AC-55 [unit] `advance` throws `RangeError` for unsorted events, `t < state.time`, `t >= untilMs`, non-integer `t`, or `untilMs < state.time`, and leaves the state unchanged.
- E-AC-56 [unit] `hashBoard` of the empty board is `ec3e6705`; with row 0 all `'G'` it is `380bdde5`.
- E-AC-57 [unit] `npx eslint src/tet/engine` passes (no imports outside the engine, no clock, no `Math.random`).
- E-AC-58 [playtest] In the browser, the ghost sits on the stack under the active piece, and a line clear flashes the cleared rows.

## Task breakdown

| Task | Files | Covers | Check |
|---|---|---|---|
| E1 Stubs: constants and every public function typed, bodies throw `Error('not implemented')` | `src/tet/engine/constants.ts`, `src/tet/engine/index.ts` | API surface | `npx tsc --noEmit` |
| E2 RNG and 7-bag | `rng.ts`, `bag.ts`, `rng.test.ts`, `bag.test.ts` | E-AC-5..7 | `npx vitest run src/tet/engine/rng.test.ts src/tet/engine/bag.test.ts` |
| E3 Shapes and kick tables | `pieces.ts`, `kicks.ts`, `pieces.test.ts` | E-AC-1, 2 | `npx vitest run src/tet/engine/pieces.test.ts` |
| E4 Board: collision, ghost, line clear, garbage rows, hash | `board.ts`, `board.test.ts` | E-AC-31, 46 (row build), 56, 59 | `npx vitest run src/tet/engine/board.test.ts` |
| E5 Game core: create, spawn, queue, gravity, shift, hard drop, hold, lock, top-out | `game.ts`, `index.ts`, `game.test.ts` | E-AC-3, 4, 8, 15, 22, 24..26, 32, 33, 55, 60 | `npx vitest run src/tet/engine/game.test.ts` |
| E6 Rotation with kicks | `rotate.ts`, `rotate.test.ts` | E-AC-9..14 | `npx vitest run src/tet/engine/rotate.test.ts` |
| E7 Handling: DAS, ARR, SDF | `handling.ts`, `handling.test.ts` | E-AC-16..21, 23 | `npx vitest run src/tet/engine/handling.test.ts` |
| E8 Lock delay and reset cap | `game.ts`, `lock.test.ts` | E-AC-27..30 | `npx vitest run src/tet/engine/lock.test.ts` |
| E9 T-spin detection | `tspin.ts`, `tspin.test.ts` | E-AC-34..39 | `npx vitest run src/tet/engine/tspin.test.ts` |
| E10 Combo, B2B, attack, cancel, garbage entry | `attack.ts`, `attack.test.ts` | E-AC-40..47 | `npx vitest run src/tet/engine/attack.test.ts` |
| E11 Stats, Sprint finish, PPS, finesse | `finesse.ts`, `stats.test.ts`, `finesse.test.ts` | E-AC-48..50 | `npx vitest run src/tet/engine/finesse.test.ts src/tet/engine/stats.test.ts` |
| E12 Events, replay, determinism, lint | `replay.ts`, `replay.test.ts` | E-AC-51..54, 57 | `npx vitest run src/tet/engine/replay.test.ts && npx eslint src/tet/engine` |

All files are under `src/tet/engine/`. Each task ends with `npm run typecheck`. E-AC-58 is checked in the UI playtest.

## Assumptions

1. Gravity is constant 1 row per 1000 ms in every mode; no levels (D8).
2. Spawn at origin row 19 with fallback row 20, matching the usual "spawn above, drop one row if free" behaviour in one step. Renderers should show at least 2 buffer rows (19..21 hold the spawn cells).
3. Lock resets count only when the piece was grounded before the action; at the cap the piece is not force-locked, it locks when 500 ms of grounded time accumulate.
4. `lockTimer` is not cleared when the piece leaves the ground; only a counted reset or a new lowest row clears it.
5. Releasing the newer of two held directions restarts DAS for the older one with no tap.
6. DAS charge carries across pieces; there is no initial rotation or initial hold system; with no spawn delay none is needed.
7. Attack values not given by the user: tspinSingle 2, tspinTriple 6, miniZero 0, miniSingle 0, miniDouble 1, tspinZero 0. Combo table `[0,0,1,1,2,2,3,3,4,4,4,5]`. B2B bonus 1 flat.
8. All rows of one garbage batch share one hole column, drawn at arrival from a separate seeded stream (`garbageRng`) so garbage never changes the piece sequence.
9. At most 8 garbage rows enter per lock; garbage enters only on a lock that clears no lines.
10. Finesse faults count extra inputs (not faulty pieces), are judged on an empty board from the spawn position, and are skipped when soft drop was used.
11. RNG is mulberry32; hash is FNV-1a 32-bit. Both are integer-exact in JavaScript.
12. Lines past the goal still count (a quad from 38 shows 42).
13. Config ranges: DAS 0..500 ms, ARR 0..200 ms, SDF 1..40 or `'instant'`, line goal 1..1000.
14. `lineClear.kinds` carries the removed rows so a renderer can fade the original cells; the cost is 10 strings per cleared row, only on clears.
15. `topOut.topOutCells` reports the real cause. `blockOut` uses the primary spawn row (`SPAWN_Y`), not the fallback. `lockOut` and `garbageOut` cells always lie in hidden rows (y >= 20); a renderer that draws only rows 0..19 must map them to visible cells itself.
16. (Build reading, rule 7.1 and 8.14) A tick ends after a lock in the timer phase. The piece that spawns exists from T+1 and its timers start with the next tick, so it first falls exactly `GRAVITY_MS` after its spawn time.
17. (Build reading, rule 8.4) Only gravity, soft drop and hard drop are downward moves for `lowestY`, `lockResets` and `lockTimer`. A rotation kick that moves the piece down changes them only through the rule 8.7 bookkeeping, and it does not set `lastAction` to `'fall'`.
18. (Build reading, rule 7.3) `advance` accepts any finite `untilMs >= state.time` and runs ticks while `time < untilMs`, so a non-integer target ends at its ceiling. `NaN` and `Infinity` throw `RangeError`. Event `t` must be an integer. Callers pass integer targets.
19. (Build reading, rule 8.12) `finesseFault` is emitted before the `lock` event of the same piece.
20. (Build reading, rule 17.4) When a later batch overflows the board in the same lock, `garbageEntered` for the rows that already entered is emitted before `topOut`, `stats.garbageEntered` counts them, and the overflowing batch stays in `pendingGarbage`.
21. (Build reading, rule 14) A mini T-spin cannot clear 3 rows. The clear-kind helper maps that impossible case to `tspinTriple`.
22. (Build reading, E-AC-13) A failed rotation leaves `lockTimer` as it was; the timer still advances by the normal timer phase of that tick.
23. `src/tet/engine/index.ts` also re-exports the constants of `constants.ts`, so other modules read rule numbers from the engine and never copy them.

## Out of scope

Scoring points, levels, perfect-clear bonus, line-clear or spawn delay, initial rotation/hold, garbage messiness options, bots, replay UI, any rendering or input capture.

## Open questions

1. D1 (1 ms ticks): agreed. A naive implementation runs 1000 ticks per second of play, which is cheap; tick skipping (rule 7.5) is optional.
2. D4: a cheating client could under-report garbage in its stream; accepted, since there is no ranked play.
