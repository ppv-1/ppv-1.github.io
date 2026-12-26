# UI and rendering spec

Status: Phase 1 draft for sign-off. Rules: [engine.md](engine.md). Types: [`src/tet/engine/types.ts`](../../src/tet/engine/types.ts). Modes: [sprint.md](sprint.md), [versus.md](versus.md). Wire: [protocol.md](protocol.md).

## Purpose

Define the screens, the play-screen layout, the PixiJS v8 playfield (slicing, snapping, ghost, flash, shake, topped-out board, mini view), the renderer API, the settings with key rebinding, key capture, the session loop and the dev hooks, so `src/tet/render/` and `src/tet/ui/` can be built and verified without guessing.

## Scope

`src/tet/render/` (Pixi, no React), `src/tet/ui/` (React shell, screens, HUD, settings, key capture, `src/tet/ui/session/`), `src/tet/main.tsx`, `src/tet/App.tsx`, `src/tet/style.css`, `index.html`. The engine and the net layer are used as they are.

## Definitions

| Term | Meaning |
|---|---|
| cell | One board square. `cellPx` = its size in canvas backing pixels (integer) |
| backing pixel | One pixel of the canvas bitmap (`canvas.width` counts them) |
| r | Canvas row index from the top: board row `y` is at `r = 21 - y` (rows 0..21 are drawn: 20 visible + 2 buffer) |
| slot | One 30x30 square of the mino strip (rule 3) |
| bindable action | The 8 `InputAction`s plus the UI action `restart` (type `BindableAction`) |
| `real now` | `performance.now()` in ms, used only in `src/tet/ui/` and passed into `src/tet/render/` |

## Rules

### 1. Screens and navigation

| Screen id | Shows | Leaves to |
|---|---|---|
| `menu` | Title "tet", buttons "40-Line Sprint" (with best time), "Versus", "Settings" | `sprint`, `versus-entry`, `settings` |
| `settings` | Rule 10 | Back (Escape) returns to `returnTo` (`menu` or `versus-room`) |
| `sprint` | Play screen + HUD + countdown/finish/top-out overlays (sprint.md) | Escape or "Menu" to `menu` |
| `versus-entry` | Create, join, errors (versus.md 2) | Back to `menu`; room joined to `versus-room` |
| `versus-room` | Waiting, lobby, result (versus.md 3, 7) | "Leave" to `menu`; `start` to `versus-play`; "Settings" to `settings` |
| `versus-play` | Play screen with mini view, meter, HUD | `result` to `versus-room`; leave to `menu` |

1. Navigation is one pure reducer `navReduce(state, action)` in `src/tet/ui/nav.ts`; no router and no URL change. State `{ screen: ScreenId, returnTo: ScreenId | null }`. Unknown transitions return the same state.
2. `settings` is reachable only from `menu` and `versus-room`; never from a run.
3. Sessions (Sprint or Versus) live in React state above the screens (`App`), so a socket survives a visit to `settings`. Leaving to `menu` disposes the session.
4. Each screen moves focus to its heading on entry. During play, focus is on `document.body` (any focused button is blurred) so Space never activates a button.
5. The app is for keyboards; no touch controls. Page background `#0d1017`, text `#e6e9f0`, accent `#3ddcc7`, warning `#ff6b6b` (our own palette).
6. The site holds a second game, so tet is served at `/tet/` and the menu ends with one link, "All games", after the controls hint: `href="../"`, the muted text style and the shared focus ring, no new colour, font or component. This link and the page path are the only changes the second game makes to tet ([farm/site.md](../farm/site.md) rule 2, ST-AC-5).

### 2. Play-screen layout (our own)

```
+-----------+---------------------------------------------------+
| stats     | HOLD   |m| board 10x20 (+2 buffer rows) | NEXT | mini|
| panel     | 5x4    |e|                              | x5   | (V) |
| (DOM)     |        |t|                              |      |     |
+-----------+---------------------------------------------------+
```

1. One flex row: stats panel (DOM, 12rem wide) then the canvas. Under 900 CSS px of viewport width the panel moves above the canvas as a compact strip (stats side by side, wrapping). The play screen is then as tall as the viewport, and the canvas host takes the full row width and all the height left under the strip. So `fitCell` measures the real free space, never its own content, and the whole playfield stays inside the viewport with no page scrolling, down to the minimum cell size.
2. Canvas grid in cells (columns): hold 5, meter 1, board 10, gap 1, next 5 = 22. Versus adds gap 1 and mini region 5 = 28. Rows: 22 (r 0..1 buffer, r 2..21 visible).
3. Fixed positions in cells (x from the canvas left, r from the top):

| Part | x | r | Size |
|---|---|---|---|
| Hold box | 0 | 2 | 5 x 4 |
| Meter | 5 | 2..21 | 1 x 20 |
| Board (visible) | 6 | 2..21 | 10 x 20 |
| Buffer zone | 6 | 0..1 | 10 x 2 |
| Next slot i (0..4) | 17 | 2 + 3i | 5 x 3 |
| Mini board (Versus) | 23 | 2 | 10 x 20 mini cells (`miniPx = floor(cellPx / 2)`) |

4. DOM labels ("HOLD", "NEXT", "YOU", "OPPONENT") sit in an overlay positioned with the CSS variable `--cell` (CSS px per cell = `cellPx / dpr`) at r 1. The canvas itself draws no text.
5. Stats panel (DOM): Sprint: Time, Lines left, PPS, Finesse faults, Pieces, Best. Versus: Time, Lines, PPS, Sent, Received, and the tab notice (versus.md 5).
6. Countdown digits and the finish, top-out, result and leave overlays are DOM, centred over the board region.

### 3. Mino strip slicing (F1)

`assets/tetrimino.png` is 372 x 30 px. It is imported by Vite as an inlined data URI (`import stripUrl from '../../assets/tetrimino.png?inline'`) in `src/tet/render/assets.ts`; the file is never copied or changed. Inlining means the asset file name never appears in a shipped URL or in `docs/` (original-IP rule), in dev and in production alike.

| Slot | x (px) | y | w x h | Use |
|---|---|---|---|---|
| 0 Z | 0 | 0 | 30x30 | Z |
| 1 L | 31 | 0 | 30x30 | L |
| 2 O | 62 | 0 | 30x30 | O |
| 3 S | 93 | 0 | 30x30 | S |
| 4 I | 124 | 0 | 30x30 | I |
| 5 J | 155 | 0 | 30x30 | J |
| 6 T | 186 | 0 | 30x30 | T |
| 7 white | 217 | 0 | 30x30 | Line-clear flash |
| 8 grey | 248 | 0 | 30x30 | Garbage cells, meter |
| 9 | 279 | 0 | 30x30 | Unused |
| 10 dark grey | 310 | 0 | 30x30 | Cells of a topped-out board |
| 11 red cross | 342 | 0 | 30x30 | Top-out marker |

1. Slots 0 to 10 start at `x = 31 * i`; slot 11 starts at 342 (not `31 * 11` = 341). One texture per slot is made once at init as `new Texture({ source, frame: new Rectangle(x, 0, 30, 30) })` on the shared strip source.
2. The strip source has `scaleMode = 'nearest'`; no mipmaps.

### 4. Pixel snapping

1. Everything is laid out in backing pixels with `resolution: 1`, `autoDensity: false`, `roundPixels: true`, `antialias: false`. Canvas bitmap size = `cols * cellPx` by `22 * cellPx`; CSS size = bitmap size / `devicePixelRatio`.
2. `cellPx` is an integer 12..64. It is chosen by `fitCell(availW, availH, dpr, versus)` = `clamp(floor(min(availW * dpr / cols, availH * dpr / 22)), 12, 64)` with `cols` 22 or 28.
3. Sprites are `cellPx` x `cellPx` (scale `cellPx / 30`), positioned at integer multiples of `cellPx` (mini: of `miniPx`). Shake offsets are integers. No fractional position is ever assigned.
4. Preview offset inside a slot (cells, integer): column `floor((5 - w) / 2)`, row `floor((slotRows - h) / 2)` with `w`, `h` the bounding box of `getShapeCells(kind, 0)` and `slotRows` 3 (next) or 4 (hold). I gives column 0, O column 1, others column 1.

### 5. What is drawn

1. **Board.** 10 x 22 sprites (rows y 0..21), one per cell, texture by `CellKind` (Z L O S I J T to slots 0 to 6, `'G'` to slot 8). Rows y 20 and 21 are the buffer zone on a darker panel with a 1 px line at its lower edge.
2. **Active piece.** 4 sprites at full alpha from `getPieceCells(state.active)`. Hidden when `active` is null.
3. **Ghost.** 4 sprites from `getGhost(state)` with the piece's texture at `GHOST_ALPHA` = 0.3, drawn under the active piece, hidden when it equals the active position.
4. **Meter.** `meterRows = min(20, sum(state.pendingGarbage[i].rows))` sprites of slot 8, one per row from the bottom of the meter column (row i at `r = 21 - i`). Read each frame from the state.
5. **Hold and next.** Hold: the kind in `state.hold` at alpha 1, or alpha `HOLD_USED_ALPHA` = 0.35 while `state.holdUsed`. Next: `state.queue.slice(0, 5)` in slots 0..4, rotation 0 (`getShapeCells(kind, 0)`).
6. **Topped-out board.** When `state.toppedOut`: every non-null cell in rows y 0..19 uses slot 10; the active piece and ghost are hidden; two slot-11 sprites are drawn at board cells (4, 19) and (5, 19) (the columns every spawn shape covers). The meter and queue stay as they were.
7. **Mini view (Versus).** Same cell logic on the opponent state at `miniPx`: board rows y 0..19, the active piece, the topped-out style; no ghost, hold, queue, meter, flash or shake. The opponent's buffer rows are not drawn.
8. Panels (board well, buffer zone, hold and next boxes, mini well) are a static `Graphics` drawn at init and at `resize`, never per frame.

### 6. Effects (game-feel)

Effects are driven by `GameEvent`s passed to `render` in `FrameInput.events`, and timed with `real now`. Pure logic is in `src/tet/render/effects.ts` (no Pixi import).

| Event | Effect |
|---|---|
| `lineClear` | Flash on every row in `rows` |
| `lock` with `clear` in `quad`, `tspin*`, `mini*` (any line count) | Shake, by the table below |
| anything else | None |

1. **Flash.** For each removed row `y`, 10 white sprites (slot 7) are drawn over the board row `y` of the already-compacted board. Alpha `FLASH_PEAK * (1 - p)^2`, `p = elapsed / FLASH_MS`, `FLASH_MS` = 160, `FLASH_PEAK` = 1.0; hidden at `p >= 1`. Up to 8 row records are pooled (80 sprites); a 9th clear recycles the oldest.
2. **Shake.** Offsets move only the board layer (board, ghost, active, flash), not meter, hold, next or mini.

| Trigger | Amplitude `A` | Duration |
|---|---|---|
| quad | `round(0.14 * cellPx)` px | 200 ms |
| T-spin or mini (any lines) | `round(0.10 * cellPx)` px | 160 ms |

   With `p = elapsed / duration` in 0..1: `dx = round(A * (1 - p) * sin(6 * PI * p))`, `dy = round(A * (1 - p) * cos(8 * PI * p))`. At `p >= 1` the offset is exactly (0, 0). A new trigger replaces the running shake only if its `A` is at least the running `A * (1 - p)`; otherwise it is ignored.
3. **Reduced motion.** When `reducedMotion` is true: no shake at all, and the flash peak is `FLASH_PEAK_REDUCED` = 0.35. The value comes from settings (rule 10.4) and is applied at once by `setReducedMotion`.
4. The flash never exceeds one per clear and clears are at most one per lock, so flashes stay below 3 per second only for slow play; the reduced option is the remedy for fast play.

### 7. Performance rules (60 fps, F3)

1. Target 60 fps at 1280x720 on a 2020 laptop with the Edge WebGL back end.
2. All sprites, textures and the panel `Graphics` are created in `createPlayfield` and reused. After init no `new Sprite`, `new Texture`, `new Graphics`, `Text` or `Container` is created. The count of display objects and textures is constant from the first frame to the last (`debugCounts`).
3. `render` only reads `GameState`; it never writes to it, never calls `advance`, and holds no reference into the state between frames except the diff caches below.
4. Per-frame diffing: board cells are encoded into a reusable `Uint8Array(400)` (`encodeBoard(board, out): boolean` returns whether anything changed); the active piece pose `(kind, rotation, x, y)`, `holdUsed`, `hold`, queue head and meter rows are compared with cached values. Sprites are touched (texture, position, visibility) only when their cached value differs. `getPieceCells` and `getGhost` are called only when the pose or the board changed.
5. A frame with an unchanged state does no allocation except what Pixi's own render does.
6. One `requestAnimationFrame` loop exists, owned by the session (rule 12). The Pixi `Application` is created with `autoStart: false` and `sharedTicker: false`; `Playfield.render` calls `app.render()` once.
7. `preference: 'webgl'` (headless screenshots of other back ends can be black). No filters, no blend-mode layers, no `Text`.
8. React re-renders of the HUD are limited to value changes sampled at most every 100 ms; the Sprint timer text alone is written directly to a DOM node every frame.

### 8. Renderer API (`src/tet/render/index.ts`)

```ts
import type { GameEvent, GameState } from '../engine/index.ts'

export interface PlayfieldOptions {
  /** Element the canvas is appended to. */ host: HTMLElement
  /** Integer backing pixels per board cell, 12..64. */ cellPx: number
  /** True to reserve and draw the opponent mini view (28 columns instead of 22). */ versus: boolean
  /** True to disable shake and soften the flash. */ reducedMotion: boolean
}

export interface FrameInput {
  /** Local state, or null to draw an empty well. */ own: Readonly<GameState> | null
  /** Opponent state for the mini view, or null. Ignored when `versus` is false. */ opponent: Readonly<GameState> | null
  /** Events of the local game since the last render call; may be an empty shared array. */ events: readonly GameEvent[]
  /** `performance.now()` at the frame, ms. */ nowMs: number
}

export interface Playfield {
  readonly canvas: HTMLCanvasElement
  /** Renderer back end name, 'webgl' expected. */ readonly backend: string
  /** Canvas bitmap size in backing pixels. */ readonly widthPx: number
  readonly heightPx: number
  /** Change the cell size; rebuilds panels, keeps sprites. */ resize(cellPx: number): void
  setReducedMotion(reduced: boolean): void
  /** Draw one frame. Call once per animation frame. */ render(frame: FrameInput): void
  /** Forget effects and diff caches (new game). */ reset(): void
  /** Counts of display objects and textures, for the performance check. */ debugCounts(): { displayObjects: number; textures: number }
  /** Idempotent. Safe while init is still pending in the caller. */ destroy(): void
}

export function createPlayfield(options: PlayfieldOptions): Promise<Playfield>
export function fitCell(availW: number, availH: number, dpr: number, versus: boolean): number
export const LAYOUT: { readonly cols: 22; readonly colsVersus: 28; readonly rows: 22 }
export const GHOST_ALPHA: 0.3
```

1. Other exports (not part of the UI contract, for tests): `slotRect(slot)`, `slotForCell(cell, toppedOut)`, `encodeBoard`, `createEffects`, `flashAlpha`, `shakeOffset`, `previewOffset`, `meterRows`, `miniPx`, `PARTS` (the canvas parts in cells, so DOM labels and overlays read the same numbers).
2. `createPlayfield` boots Pixi with `await app.init({ preference: 'webgl', width, height, resolution: 1, autoDensity: false, antialias: false, roundPixels: true, autoStart: false, sharedTicker: false, background: '#0d1017' })`, loads the strip with `Assets.load`, appends `app.canvas`, builds the pools.
3. `destroy` removes the canvas, calls `app.destroy({ removeView: true }, { children: true })`, and does not unload the shared strip from `Assets` (a second mount reuses it). A second call does nothing. If init fails, the factory destroys what it created and rejects.
4. `src/tet/render/` never imports React, never touches `localStorage` or the net layer.

### 9. Playfield React component (`src/tet/ui/PlayfieldView.tsx`)

```ts
export interface PlayfieldViewProps {
  versus: boolean
  reducedMotion: boolean
  /** Called with the playfield when ready, and with null when it is destroyed. */ onReady: (playfield: Playfield | null) => void
  /** Called once if the WebGL context is lost or init fails. */ onError: (message: string) => void
}
export function PlayfieldView(props: PlayfieldViewProps): JSX.Element
```

1. A `div` host with a `useEffect` that creates the playfield. The effect has a `cancelled` flag: if cleanup runs before the promise settles, the late playfield is destroyed at once and `onReady` is not called. Cleanup also calls `destroy()` and `onReady(null)`. Under React `StrictMode` (mount, unmount, mount in dev) exactly one canvas remains and no warning is logged.
2. A `ResizeObserver` on the host measures CSS size; it calls `fitCell(...)` with the current `devicePixelRatio` and `resize` when the result changes. It also sets `--cell`.
3. `versus` and `reducedMotion` changes call `setReducedMotion`; a `versus` change re-creates the playfield.
4. `webglcontextlost` on the canvas calls `onError("Graphics context lost, reload the page")`.
5. The component draws no frames; the session loop calls `playfield.render`.

### 10. Settings

Screen `settings`. Persisted as `tet.settings` (rule 14).

| Action (label) | Id | Default code |
|---|---|---|
| Move left | `moveLeft` | `ArrowLeft` |
| Move right | `moveRight` | `ArrowRight` |
| Soft drop | `softDrop` | `ArrowDown` |
| Hard drop | `hardDrop` | `Space` |
| Rotate clockwise | `rotateCW` | `ArrowUp` |
| Rotate counter-clockwise | `rotateCCW` | `KeyZ` |
| Rotate 180 | `rotate180` | `KeyA` |
| Hold | `hold` | `KeyC` |
| Restart (Sprint) | `restart` | `KeyR` |

1. Each action has exactly one code at all times; there is no unbound state.
2. **Rebinding flow.** Click "Rebind" on a row: the row shows "Press a key (Escape cancels)" and key capture (rule 11) is armed for settings. The next non-repeat `keydown`, read by `event.code`:
   - `Escape`: cancel, no change.
   - A reserved code: stay armed, row shows "That key is reserved".
   - The row's own current code: cancel, no change, no write.
   - A free code: bind, write storage, leave capture.
   - A code held by another action X: no change; the row shows "<Key> is used by <X label>" with buttons "Swap" and "Cancel". "Swap" gives X this row's old code and this row the new code (one write); "Cancel" leaves both unchanged.
3. **Exact conflict rule.** A code may belong to at most one of the 9 bindable actions. Reserved codes, never bindable: `Escape`, `Enter`, `Tab`, `ContextMenu`, `CapsLock`, `F1` to `F12`, `ControlLeft`, `ControlRight`, `AltLeft`, `AltRight`, `MetaLeft`, `MetaRight`. `Escape` also always means back and is not an action.
4. **Handling and display.**

| Control | Range | Step | Default | Readout |
|---|---|---|---|---|
| DAS slider | 0..500 | 1 | 133 | "133 ms" |
| ARR slider | 0..200 | 1 | 10 | "10 ms" (0 shows "0 ms (instant)") |
| SDF slider | 1..40 | 1 | 20 | "20x" |
| SDF "Instant" checkbox | - | - | off | When on, `sdf` = `'instant'` and the slider is disabled |
| Reduce motion checkbox | - | - | the `prefers-reduced-motion: reduce` value at first load | - |

5. Every change writes storage at once. "Reset keys" restores the 9 default codes; "Reset handling" restores `defaultHandling()` (133, 10, 20) and `instant` off; neither touches the other group or Reduce motion. A "Back" button and Escape leave the screen.
6. Types in `src/tet/ui/settings.ts`: `BindableAction`, `KeyBindings = Record<BindableAction, string>`, `Settings { handling: HandlingSettings; keys: KeyBindings; reduceMotion: boolean }`, with `defaultSettings`, `loadSettings`, `saveSettings`, `bindKey(keys, action, code): BindResult` (`ok`, `same`, `reserved`, `conflict` with the other action), `swapKey(keys, action, code)`, `clampHandling`.

### 11. Key capture (F6)

`src/tet/ui/input/keys.ts` has a pure router and a thin DOM binder.

1. The router handles `{ code, repeat, ctrlKey, metaKey, altKey, timeStamp, preventDefault() }` and returns actions; it maps `event.code` through the current bindings. It never reads `event.key`, so a layout (AZERTY and others) changes nothing.
2. Auto-repeat (`repeat` true) produces no action. `preventDefault` is still called for a bound code while enabled, so Space or arrows never scroll.
3. An event with `ctrlKey`, `metaKey` or `altKey` is ignored entirely and not prevented (browser shortcuts such as reload keep working).
4. A `keyup` for a code that was not pressed through the router is ignored. A press of an action already down is ignored.
5. The router is enabled only on play screens with no dialog open. When disabled it passes nothing and prevents nothing.
6. `blur` of the window and `visibilitychange` to hidden release every held action once, in `InputAction` list order. The same happens when the router is disabled while keys are down.
7. The DOM binder attaches `keydown`, `keyup` to `window` and `blur`, `visibilitychange`, and removes them on dispose.

### 12. Session loop (F4, F6)

Pure helpers in `src/tet/ui/loop/` (`clock.ts`, `queue.ts`, `frame.ts`; no DOM, injectable clock); controllers in `src/tet/ui/session/sprint.ts` and `versus.ts`.

1. `GameClock`: `start(realNow)` sets game time 0 at `realNow`; `target(realNow) = floor(realNow - start)`; `stamp(timeStamp) = max(0, floor(timeStamp - start))`. `rebase(realNow, gameTime)` sets `start = realNow - gameTime`.
2. `InputQueue`: `push(action, type, timeStamp)` keeps arrival order; `take(stateTime, untilMs): InputEvent[]` returns the queued events whose `t = max(stamp, stateTime) < untilMs`, in order, and keeps the rest. `t` is therefore an integer, non-decreasing, and `>= state.time`, as `advance` requires (engine.md 7.3). Event stamps use `KeyboardEvent.timeStamp`, which shares the clock of `performance.now()`.
3. `frame(realNow)`: `target = clock.target(realNow)`; Sprint limits it to `state.time + MAX_CATCHUP_MS` (250) and rebases the clock by the excess; on that rebase every queued event stamped after the limited target is moved to the limited target, so a key pressed during a stall acts on the next frame and later keys are not delayed; Versus never limits and advances in chunks of at most 1000 ms. Then `events = queue.take(state.time, target)`; `out = advance(state, events, target)`; every event passed is appended to the log; `out` goes to the playfield, HUD and net.
4. Start: at game time 0, for each action whose key is physically down (tracked by the router), a `press` at t 0 is queued first, in `InputAction` list order. Key events earlier than the start never enter the queue.
5. Stop: on finish, top-out or result the loop stops calling `advance` (the engine would only move time) and releases all actions; it keeps rendering the frozen state each frame.
6. One `requestAnimationFrame` loop per session calls `frame`, then `playfield.render` (reusing one `FrameInput` object), then publishes a HUD snapshot (at most every 100 ms) and writes the Sprint timer text node. Versus also has the 50 ms interval of versus.md 9.
7. `dispose` cancels the frame and the interval, removes the key binder, closes nothing it does not own. After `dispose` no callback of the session runs.
8. The log of every event passed to `advance` is kept (engine.md 20.6) so a run can be replayed with `replay` in tests.

### 13. Dev hooks (F5)

`import.meta.env.DEV` only. In `src/tet/main.tsx`: `if (import.meta.env.DEV) { void import('./ui/dev.ts') }`; the module is never in a production bundle.

1. `?seed=N`: `devSeed(search: string): number | null` returns `N` when it is an integer 0..4294967295, else null. Used for Sprint runs only (sprint.md 9.2); the Versus seed is always the server's.
2. `window.__tet`: non-writable, non-configurable, frozen object with getters only:

| Getter | Value |
|---|---|
| `screen` | current `ScreenId` |
| `phase` | Sprint phase or Versus session phase, else `'none'` |
| `state` | `structuredClone` of the local `GameState`, or null |
| `opponent` | `structuredClone` of the remote `GameState`, or null |
| `ghost` | `getGhost(state)` of the local game, or null |
| `pps` | `piecesPerSecond(state)`, or 0 |
| `roomCode` | the room code, or null |
| `backend` | `Playfield.backend`, or null |
| `renderCounts` | `Playfield.debugCounts()`, or null |

3. The getters return copies, so a playtest script cannot change a game through them.

### 14. Persistence (F7)

| Key | Value | Defaults when missing or invalid |
|---|---|---|
| `tet.settings` | `{ "v": 1, "handling": { "das", "arr", "sdf" }, "keys": { <9 ids>: code }, "reduceMotion": bool }` | `defaultSettings` |
| `tet.sprint.best` | sprint.md rule 7 | no best run |

1. Every key starts with `tet.`. `v` must equal 1; any other `v` is treated as corrupt.
2. Validation on load: JSON parses to an object; `handling.das` integer 0..500, `arr` integer 0..200, `sdf` integer 1..40 or `'instant'`; `keys` has all 9 ids, each a string matching `^[A-Za-z][A-Za-z0-9]{0,23}$`, none reserved, all distinct; `reduceMotion` boolean. Handling and keys are validated independently: an invalid group falls back to its defaults, the other is kept. Corrupt data is never thrown on and is not rewritten until the next save.
3. `getItem` or `setItem` throwing (disabled storage) is caught; the app runs with in-memory settings and reports `saved: false` where relevant.
4. Server URL: `src/tet/ui/config.ts` exports `wsUrl(env)` = `env.VITE_WS_URL` if a non-empty string, else `ws://localhost:8787` (F8).

### 15. Interface revisions (design review, 2026-12-18)

These rules replace earlier text in this file, in sprint.md and in versus.md wherever they differ. Source: the design critique of 2026-12-18; the user approved all 12 findings.

1. **Stats sit beside the board.** At 900 CSS px of viewport width and more, the stats are a DOM overlay inside the playfield, in the hold column under the hold box: x 0, r 7 to r 21, 5 cells wide, positioned with `--cell` like the field labels. There is no separate panel left of the canvas. The Menu or Leave button is the last item of that column. Stat type scales with the board: label 0.36 x cell, value 0.55 x cell, timer 0.7 x cell. Under 900 px the compact strip of rule 2.1 stays as it is.
2. **One label style.** Field labels (HOLD, YOU, NEXT, OPPONENT) and stat labels use the same style: 0.36 x cell, weight 600, letter spacing 0.1em, upper case, muted colour.
3. **Versus result is one card.** On a result the play screen stays frozen underneath and one fixed-width card (the `.panel` style of the Sprint panels) is centred over it. Order inside: banner, reason, the stats of versus.md 7.6, one seat line ("You: Ready. Opponent: Not ready", or "Opponent: Empty"), one row of actions (Ready for rematch, Settings, Leave), then the room code as a small footer line with Copy code. The card never changes width or position when a ready flag changes. If the card is taller than the viewport the overlay scrolls from the top; nothing is cut off. A win banner uses the accent colour and the card has an accent border; a loss uses the warning colour and a warning border (a full border, not a one-side stripe: rule 16.3).
4. **Ready is one control with one label.** The lobby button always reads "Ready" and the result button always reads "Ready for rematch". The pressed state is shown by `aria-pressed`, a check mark and an outline style, not by a new label. The seat line or seat card is the only place that states who is ready.
5. **Disabled controls say why.** A disabled primary button uses the panel fill, the muted text colour and full opacity (text contrast at least 4.5:1). Under the lobby actions one muted line gives the reason: "Ready unlocks when your opponent joins" while the opponent seat is empty; "Unready to change settings" while Settings is disabled.
6. **Waiting room.** Under the room code: "Send this code to your opponent. They choose Versus, then Join." An empty seat has a dashed border and muted text, so it does not look like a "Not ready" seat. The tab notice is one small line just above the actions.
7. **Versus entry.** One status row of fixed height shows the connection state with a dot, or the entry error in its place, so an error never moves the controls. Between "Create room" and the code field there is a divider labelled "or join a room". The field has the placeholder "6 characters" and "Join" sits on the same row as the field. Heading and column share one alignment.
8. **Settings.** Each slider's readout sits directly after its slider. A second Back button is at the top, beside the heading. Each handling control has one muted hint line: DAS "Delay before a held direction starts to repeat", ARR "Time between repeats", SDF "Soft drop speed". Button rows are vertically centred.
9. **Control borders.** Buttons, inputs and seat cards use a border colour with at least 3:1 contrast against the page background (`--control-edge`). `--panel-edge` is for decorative dividers and panel outlines only.
10. **Leave dialog.** The confirming "Leave" button keeps focus and Enter still confirms, but it uses the warning colour, not the accent.
11. **Controls hint.** The menu shows one muted line under its buttons with the current key bindings, built by the pure function `controlsHint(keys)` in `src/tet/ui/settings.ts`: "Move ← →  ·  Soft drop ↓  ·  Hard drop Space  ·  Rotate ↑ Z A  ·  Hold C  ·  Restart R" for the default keys, in the order clockwise, counter-clockwise, 180 for Rotate, with each key shown by `keyLabel`.

### 16. Visual identity (unslop pass, 2026-12-19)

Decided by the user: a new identity for the DOM shell taken from the minos; the page stays dark. This rule wins over rule 15 and earlier rules on appearance only. Behaviour, texts required by the specs, layout positions of rule 15 and every acceptance criterion stay.

1. **Type.** The shell uses the bundled family Chakra Petch (SIL OFL 1.1; files in `src/tet/ui/fonts/`, weights 400, 600, 700, `font-display: swap`) with a system fallback. Numbers stay in the monospace stack with tabular figures. No other font is loaded and nothing is fetched from another host.
2. **Colour.** Every colour in the shell comes from tokens in `src/tet/style.css`. The single accent and the piece colours used in the shell are sampled from the mino strip, not invented. Text contrast is at least 4.5:1 and control borders at least 3:1.
3. **Shape.** One radius, one border weight and one elevation rule, used by every button, input, card, panel and dialog. Corners are square or near square, like the blocks. No gradients, glows, blurs or soft shadows.
4. **Wordmark.** The menu shows a wordmark for "tet" built from squares in the piece colours (CSS or inline SVG drawn by us), with the text "tet" still available to assistive technology.
5. **Components.** Each control style and each interaction state (hover, focus-visible, active, disabled, pressed) is defined once and is the same on every screen.
6. **Copy.** Sentence case. No em-dashes, no filler words. Button labels name the action.
7. **Motion.** Sparing. Everything that moves stops under the "Reduce motion" setting and under `prefers-reduced-motion`. No effect is drawn over the playfield during play, and no effect may take keyboard focus or change what Space, Enter or Escape do.
8. **Third-party components.** At most three components adapted from React Bits (MIT + Commons Clause), kept in `src/tet/ui/bits/` with the licence notice, with no new npm dependency.

## Acceptance criteria

- U-AC-1 [unit] `navReduce` goes `menu` to `sprint`, `versus-entry`, `settings`; `settings` returns to its `returnTo` (`menu` or `versus-room`); `sprint` and `versus-entry` return to `menu`; `versus-entry` to `versus-room` to `versus-play` and back to `versus-room`.
- U-AC-2 [unit] `navReduce` returns the same state for `sprint` to `versus-play`, `settings` opened from `sprint`, and `settings` opened from `versus-play`.
- U-AC-3 [unit] `slotRect(i)` is `{ x: 31 * i, y: 0, w: 30, h: 30 }` for i 0..10 and `{ x: 342, y: 0, w: 30, h: 30 }` for 11; slot 11 differs from `31 * 11`.
- U-AC-4 [unit] All 12 rects lie inside 372 x 30; `slotForCell` maps Z L O S I J T to 0..6, `'G'` to 8, any non-null cell to 10 when topped out, and never returns 9.
- U-AC-5 [playtest] The mino strip is inlined: no network request and no file in `docs/` has the asset file name in its URL or name; the board draws all seven colours; `git status assets` shows no change.
- U-AC-6 [unit] `fitCell(1280, 720, 1, false)` is 32; `fitCell(1280, 720, 1.5, true)` is the clamped integer `floor(min(1920 / 28, 1080 / 22))` = 49; results are always integers in 12..64, including for dpr 1.25 and tiny inputs (12).
- U-AC-7 [unit] For integer `cellPx` every layout position of rule 2.3 is an integer; `miniPx` = `floor(cellPx / 2)`; row `y` maps to `r = 21 - y`; the top-out marker cells are (4, 19) and (5, 19).
- U-AC-8 [unit] `previewOffset` gives column 0 for I, 1 for O and 1 for Z L S J T in both slot heights, and row `floor((slotRows - h) / 2)`.
- U-AC-9 [playtest] At dpr 1 and 1.25 the canvas bitmap width equals `cols * cellPx`, its CSS width equals that divided by dpr, and a zoomed screenshot shows crisp mino edges with no blur or seams.
- U-AC-10 [playtest] `window.__tet.backend` is `webgl` and the screenshot is not black.
- U-AC-11 [unit] `GHOST_ALPHA` is 0.3 and `HOLD_USED_ALPHA` is 0.35; `meterRows` is `min(20, sum rows)` for batches `[3, 2]` (5), `[]` (0), `[15, 10]` (20).
- U-AC-12 [unit] `encodeBoard` writes codes `slot + 1` (empty 0) into the reusable array, returns true on the first call and for any single changed cell, false for an identical second call, and does not modify its input (a deeply frozen state passes).
- U-AC-13 [playtest] The ghost sits on the stack under the active piece at alpha 0.3, hold greys out after a hold and recovers after the next lock, and the queue shows 5 pieces.
- U-AC-14 [playtest] The meter shows grey cells equal to the pending rows, grows on incoming garbage, shrinks on cancel and empties when the rows enter the board.
- U-AC-15 [unit] `flashAlpha(0, 0, false)` is 1, at 80 ms is 0.25, at 160 ms and later is 0; with reduced motion the peak is 0.35.
- U-AC-16 [unit] A `lineClear` of rows `[3, 4]` flashes exactly rows 3 and 4; nine overlapping clears recycle the oldest record and never exceed 8.
- U-AC-17 [unit] A `lock` with `clear` quad, tspinZero, tspinSingle, tspinDouble, tspinTriple, miniZero, miniSingle or miniDouble starts a shake; none, single, double, triple do not; `lineClear` alone never does.
- U-AC-18 [unit] `shakeOffset` at `cellPx` 30: quad amplitude 4, T-spin amplitude 3, offset at `p = 0` is `(0, A)`, every sample is an integer within `[-A, A]`, and the offset is (0, 0) at and after 200 ms (quad) or 160 ms (T-spin).
- U-AC-19 [unit] A weaker shake during a stronger one is ignored; a stronger or equal one restarts; reduced motion registers no shake at all.
- U-AC-20 [playtest] A line clear visibly flashes the cleared rows (screenshot within 100 ms of the clear); a quad moves the board by at most 4 px for 200 ms and it returns to its exact rest position.
- U-AC-21 [playtest] On top-out the cells turn dark grey, two red crosses show at the spawn columns, the active piece and ghost vanish; the mini view does the same for a topped-out opponent.
- U-AC-22 [playtest] Over 5 s of play at 1280x720 the mean frame rate is at least 58 fps and no frame after the first second exceeds 50 ms (sampled with a `requestAnimationFrame` counter).
- U-AC-23 [playtest] `renderCounts` is identical at 1 s and after 10 s of play with clears, holds and garbage.
- U-AC-24 [playtest] In dev (`StrictMode`) the page holds exactly one canvas; opening and leaving Sprint and Versus five times leaves one canvas at most at a time, no console warning or error.
- U-AC-25 [unit] `defaultSettings` has DAS 133, ARR 10, SDF 20 equal to `defaultHandling()`, the key table of rule 10, and `reduceMotion` from its argument.
- U-AC-26 [unit] `bindKey` with a free code returns `ok` and changes only that action; with the action's own code returns `same`; with a reserved code returns `reserved`; with another action's code returns `conflict` naming it and leaves `keys` unchanged.
- U-AC-27 [unit] `swapKey` exchanges the two codes; after 1000 random `bindKey` and `swapKey` calls the 9 codes are always distinct and none is reserved.
- U-AC-28 [unit] `loadSettings` returns defaults for missing data, invalid JSON and `v` 2; DAS 501 resets only the handling; two equal key codes reset only the keys; `saveSettings` then `loadSettings` returns an equal value.
- U-AC-29 [unit] `clampHandling` rounds to integers and clamps to DAS 0..500, ARR 0..200, SDF 1..40; `'instant'` is kept.
- U-AC-30 [unit] Reset keys and reset handling each restore only their own group and leave the other and `reduceMotion` untouched.
- U-AC-31 [unit] Settings and best-run storage survive `getItem` and `setItem` throwing (no exception, in-memory result), and every written key starts with `tet.` and has `v` 1.
- U-AC-32 [playtest] Rebind Hold to X in Settings: a banner appears when pressing an already used key and "Swap" works; after a page reload Hold works on X in Sprint and C no longer holds.
- U-AC-33 [playtest] Set DAS 200, ARR 0, SDF Instant; reload; the controls show those values and `__tet.state.config.handling` equals them in a new run.
- U-AC-34 [unit] Router: a repeated `keydown` of a bound code yields no action but calls `preventDefault`; an unbound code yields nothing and no `preventDefault`; a `keyup` without a prior `keydown` yields nothing.
- U-AC-35 [unit] Router: any event with `ctrlKey`, `metaKey` or `altKey` is ignored and not prevented; a disabled router passes nothing and prevents nothing.
- U-AC-36 [unit] Router: an event with `code: 'KeyQ'` and `key: 'a'` triggers the action bound to `KeyQ`.
- U-AC-37 [unit] Router: `blur` and `hidden` release each held action exactly once in `InputAction` order; disabling the router with keys down does the same.
- U-AC-38 [unit] `GameClock.target` is `floor(real - start)`; `stamp` is never negative; `InputQueue.take` returns events with `t < until`, keeps the others, never returns `t < stateTime`, and preserves order.
- U-AC-39 [unit] Driving a game with random frame lengths (1..40 ms, 20 000 ms total) and random key events through `frame` gives a final state equal to `replay` of the session log, with no event lost or duplicated.
- U-AC-40 [unit] The key-held-at-start rule queues `press` at t 0 in `InputAction` order and nothing else; Sprint `frame` with a 5000 ms real gap advances at most 250 ms; Versus advances exactly 5000 ms in chunks of at most 1000.
- U-AC-41 [unit] `devSeed` returns 42 for `?seed=42`, 4294967295 for that value, and null for `?seed=-1`, `1.5`, `4294967296`, `abc` and no parameter; `wsUrl` returns the env value or `ws://localhost:8787`.
- U-AC-42 [playtest] In dev, `window.__tet` has the getters of rule 13, assignment to it does nothing, and changing the returned `state` does not change the game.
- U-AC-43 [playtest] After `npm run build`, `docs/` contains no `__tet` text and a page opened with `?seed=1` does not use seed 1 and has no `window.__tet`.
- U-AC-44 [playtest] The play screen matches rule 2 (hold left, meter, board, next right, stats panel left of the canvas); a screenshot is saved for review.
- U-AC-45 [playtest] Resizing the window from 1280x720 to 900x600 refits the canvas to an integer `cellPx` with no blur and without losing the game state.
- U-AC-46 [playtest] The Sprint timer text changes on at least 20 of 25 consecutive frames during play, and the HUD does not re-render React more than 10 times per second (`console` free of act or perf warnings).
- U-AC-48 [unit] Sprint: with a 5000 ms real gap between two frames, a key stamped inside the gap is applied at no later than the limited target (`state.time + 250`), and a key pressed 100 ms of real time after the gap is applied 100 ms of game time after that target, not later.
- U-AC-49 [playtest] In an 800x700 window the play canvas is wider than 264 CSS px (`cellPx` above the minimum of 12).
- U-AC-50 [playtest] In an 800x700 window, on the Sprint play screen and on the Versus play screen, the bottom edge of the canvas is inside the viewport, the page does not scroll vertically, and `cellPx` is above 12. Going back to 1280x720 restores the earlier canvas size and the game state is kept.
- U-AC-51 [unit] `controlsHint(defaultKeys)` is the line of rule 15.11; after Hold is rebound to `KeyX` it shows "Hold X"; every bindable action appears once.
- U-AC-52 [playtest] At 1280x720 the Versus result card is wholly inside the viewport (its top edge is at 0 or below, its bottom edge at or above the viewport bottom), and its left edge and width are the same before and after Ready for rematch is pressed.
- U-AC-53 [playtest] At 1280x720 on the Sprint and Versus play screens the stats column lies inside the canvas rectangle, under the hold box, and no stats panel exists left of the canvas; at 800x700 the compact strip is shown instead and U-AC-50 still holds.
- U-AC-54 [playtest] In the lobby the Ready button keeps the text "Ready" and has `aria-pressed` true after one press; with an empty opponent seat it is disabled and the line "Ready unlocks when your opponent joins" is shown.
- U-AC-55 [playtest] On the Versus entry screen the top edge of "Create room" is at the same y before and after a "No room with that code" error is shown.
- U-AC-56 [playtest] After the menu loads, `document.fonts.check("16px \"Chakra Petch\"")` is true, and no request goes to a host other than the page's own and the relay.
- U-AC-57 [playtest] With the Reduce motion setting on, no element of the shell has a running CSS animation and no effect canvas is drawn outside the playfield.
- U-AC-47 [playtest] The three browser playtests of specs/guide/verification.md pass (Sprint finish screenshot, two-page Versus with garbage both ways and both boards, no console errors) with Edge through Playwright.

## Task breakdown

Tasks R1 to R9, U1 to U11, I1 to I8 in [PLAN.md](PLAN.md).

## Assumptions

1. The canvas holds board, buffer, hold, next, meter and the mini view; all text is DOM. This keeps one Pixi `Application` per play screen and no `Text` objects.
2. Meter cells are plain grey rows (slot 8), not coloured by urgency, because the engine has no timer for incoming garbage.
3. Spawn is drawn in a 2-row buffer zone (engine.md assumption 2).
4. Shake triggers on quad and any T-spin or mini T-spin (zero lines included); hard drop and garbage entry do not shake, only the user's requested triggers do.
5. One key per action, no alternates. Modifier keys Shift is bindable; Control, Alt, Meta are reserved to protect browser shortcuts.
6. The flash overlays the compacted rows because the engine removes lines at once (no clear delay, engine.md 8.14); the removed cells are not redrawn. `lineClear.kinds` and `topOut.topOutCells` exist in the frozen types and the engine fills them, but this version of the renderer does not use them.
7. `cellPx` is chosen by fit, not by a user setting; there is no zoom option.
8. `reduceMotion` defaults to the OS preference at first load and is then a plain stored setting.
9. Session state is in React state above the screens; no global store library is added.
10. The dev handle returns clones; cloning cost is irrelevant at playtest rates.
11. `src/vite-env.d.ts` already types asset imports; if `assets/*.png` is not declared, `src/tet/render/assets.d.ts` declares it.
12. (Build reading, rule 8.1) `previewOffset(cells, slotRows)` takes shape cells, not a kind, so it stays free of the engine; callers pass `getShapeCells(kind, 0)`.
13. (Build reading, rule 7.4) `encodeBoard(board, out, toppedOut = false)` has a third argument so a topped-out board counts as a change and recolours to slot 10. It fills all 400 codes; only rows 0..21 are drawn. `forgetEncoded(out)` resets the first-call memory.
14. (Build reading, rule 5.6) The topped-out recolour and the two crosses are drawn by the board layer, because they depend only on state. The effects layer holds only flash and shake.
15. (Build reading, rule 8.3) `destroy` also passes `releaseGlobalResources: true` and `context: true`, and destroys the 12 slot textures but not their shared source. `debugCounts().textures` is 13 (12 slots and the strip).
16. (Build reading, rule 6.1) Cleared rows in the hidden buffer (row 22 and above) do not flash.
17. (Build reading, rule 11.3) Modifier keys make the router ignore a `keydown` only. A `keyup` of a key that was pressed without modifiers always releases its action, even if a modifier is down at that moment, so no action can stay held.
18. (Build reading, rule 9) `PlayfieldView` also takes optional `children`, drawn as overlays over the board region.
19. (Sign-off decision) On a Versus result the nav moves to `versus-room` (rule 1), and the room and result panel is drawn over the frozen play screen while the finished match's boards exist (versus.md 7.2).
20. (Sign-off decision) `playtest/` may import `src/tet/engine/` for shape data and constants. Its autoplayer sends real key presses, is never imported by `src/` and never ships.

## Out of scope

Touch controls, gamepad, themes, skins, sound and music, localisation, menu animation, replay UI, spectating, cell-size setting, fullscreen, analytics.

## Open questions

1. Should Shift bound alone (for Hold) be allowed? Allowed now; revisit if it clashes with browser accessibility shortcuts.
2. Whether the flash should fade over the original cleared cells (`lineClear.kinds`) and the cross should mark the real cause (`topOut.topOutCells`). Not in this version.
