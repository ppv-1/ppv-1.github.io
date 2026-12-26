# Farm UI and rendering spec (Tillwick)

Amended by the almanac update: where [almanac.md](almanac.md) differs, it wins.

Status: signed off by the main session on 2026-12-19, with the visual direction (rule 15). Engine: [game.md](game.md) (public API rule 19), types [`src/farm/engine/types.ts`](../../src/farm/engine/types.ts). Session and wire: [sync.md](sync.md). Art: [art.md](art.md). Pages: [site.md](site.md). Look: [design-brief.md](design-brief.md), applied later as rule 15. The roadmap updates [clearing.md](clearing.md), [stock.md](stock.md), [pantry.md](pantry.md) and [ledger.md](ledger.md) amend this spec (where they differ, they win), and all four are released together in one release (user decision, 2026-12-25).

## Purpose

Define the screens, overlays, HUD, input, camera, renderer API, solo session loop, save handling and DEV handle of Tillwick, so five builder agents can work in parallel against exact contracts and every behaviour can be checked.

## Scope

`src/farm/render/**` (PixiJS, no React), `src/farm/ui/**` (React shell, pure logic), `src/farm/App.tsx`, `src/farm/main.tsx`, `src/farm/style.css`, `farm/index.html`, and the farm playtest script. The engine, `src/farm/protocol/` and the co-op session are used as they are. Nothing here imports a tet module (site.md rule 3).

## Definitions

| Term | Meaning |
|---|---|
| art px | One pixel of the sheet. A tile is `TILE_PX` = 16 art px (art.md rule 1) |
| backing px | One pixel of the canvas bitmap |
| zoom | Integer backing px per art px |
| local player | The player whose id is `session.playerId` (the `farm.playerKey` value) |
| target | The tile `use` and `interact` act on (rule 7.5) |
| hovered | The tile under the mouse on the canvas, or null |
| overlay | A modal panel over the play screen (rule 8) |
| real now | `performance.now()` ms, read only in `src/farm/ui/` and passed down |

## Rules

### 1. Constants

Each constant is exported by the one module that uses it (named below), so no group waits for another's file. `render/` keeps its own `TILE_PX` copy (it may not import `ui/`); FU-AC-24 checks the two are equal.

| Name | Value | Module | Use |
|---|---|---|---|
| `TILE_PX` | 16 | `ui/camera.ts`, `render/sprites.ts` | art px per tile (must equal art.md) |
| `MAX_FRAME_MS` | 250 | `ui/session/solo.ts` | longest real gap one frame may advance |
| `MAX_CHUNK_MS` | 1000 | `ui/session/solo.ts` | longest game-time chunk per `advance` call |
| `MIN_TIME_SCALE`, `MAX_TIME_SCALE` | 1, 1000 | `ui/session/solo.ts` | integers; at 1000 a day lasts 0.48 s |
| `AUTOSAVE_INTERVAL_MS` | 60000 | `ui/session/solo.ts` | real ms of unpaused play between timer saves |
| `HUD_SNAPSHOT_MS` | 100 | `ui/hud/snapshot.ts` | minimum real ms between React HUD updates |
| `TOAST_MS` | 2500 | `ui/hud/snapshot.ts` | life of a message line |
| `WHEEL_STEP_MS` | 80 | `ui/input/mouse.ts` | minimum gap between two wheel hotbar steps |
| `ACTION_REPEAT_MIN_MS` | 90 | `ui/input/repeater.ts` | minimum real ms between two sends of one held action (rule 7.9) |
| `MIN_VIEW_TILES_W`, `MIN_VIEW_TILES_H` | 24, 14 | `ui/camera.ts` | tiles always visible at the chosen zoom |
| `MAX_ZOOM` | 4 | `ui/camera.ts` | in CSS px for one art px: a tile is at most 64 CSS px at any screen density |
| `LOW_ENERGY_PERCENT` | 20 | `ui/hud/snapshot.ts` | energy at or under this share of the farm's maximum, in percent, is the low state |
| `EFFECT_MS`, `MAX_EFFECTS` | 400, 40 | `render/effects.ts` | life of a tile effect; pooled effect records |
| `WALK_FRAME_MS`, `USE_FRAME_MS` | 120, [90, 120, 150] | `render/effects.ts` | art.md manifest timings |
| `NIGHT_START_MINUTE`, `NIGHT_FULL_MINUTE`, `NIGHT_REDUCED_MINUTE` | 1080, 1559, 1200 | `render/night.ts` | rule 5.6 |

### 2. Identity and storage (`src/farm/ui/storage.ts`, pure with an injected store)

```ts
export interface KeyValueStore { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void }
export const STORAGE_KEYS = { playerKey: 'farm.playerKey', name: 'farm.name', save: 'farm.save', backup: 'farm.save.backup', tips: 'farm.tips' } as const
export interface TipsMemory { done: string[]; hidden: boolean }   // rule 2.8, rule 17.4
export function loadTips(kv: KeyValueStore | null): TipsMemory
export function saveTips(kv: KeyValueStore | null, memory: TipsMemory): boolean
export type LoadResult =
  | { kind: 'none' } | { kind: 'unavailable' }
  | { kind: 'ok'; state: FarmState; save: FarmSave; label: string }   // label "Spring 3, year 1"
  | { kind: 'corrupt'; raw: string } | { kind: 'newer'; raw: string; version: number }
export interface SaveStore { load(): LoadResult; write(save: FarmSave): boolean; replace(save: FarmSave): boolean }
export function createSaveStore(kv: KeyValueStore | null): SaveStore
export function loadPlayerKey(kv: KeyValueStore | null, randomHex32: () => string): string
export function normalizeName(raw: string): string | null
export function loadName(kv: KeyValueStore | null): string        // DEFAULT_NAME "Farmer" when missing or invalid
export function saveName(kv: KeyValueStore | null, name: string): boolean
export function dateLabel(season: Season, day: number, year: number): string
```

1. `kv` is null when touching `window.localStorage` throws. Every `getItem`/`setItem` is wrapped; nothing in this module throws. Every key written starts with `farm.`.
2. **playerKey**: a value matching `^[0-9a-f]{32}$` (32 = `MAX_PLAYER_ID_LENGTH`) is kept. Otherwise a new one from `randomHex32` (`crypto.randomUUID()` without dashes in the app) is written and returned. With `kv` null a new key is made per page load. It is the engine `playerId` in solo and co-op.
3. **name**: `normalizeName` trims, collapses inner whitespace runs to one space, and returns null unless 1..16 UTF-16 code units with no control characters. `farm.name` is written only from the co-op entry field (rule 8.4).
4. **load** (in order): `getItem` throws → `unavailable`; null → `none`; `JSON.parse` fails → `corrupt`; `version` is an integer above `SAVE_VERSION` → `newer`; `fromSave` returns null → `corrupt`; else `ok`. Load never writes or removes anything, so the raw text stays under `farm.save`.
5. **write**: `setItem('farm.save', JSON.stringify(save))`; returns false if it throws (quota, blocked). One `setItem` per key is atomic in the browser, so no temp key is needed.
6. **replace** (starting a new farm over an existing `farm.save`): copies the current raw text, whatever it is, to `farm.save.backup` (overwriting an older backup), then writes. If the backup write fails, nothing is written and it returns false.
7. **Fresh reads.** The shell reads the store again at the moment New farm, Continue or a co-op Host button is pressed, never a copy made when the menu mounted, so a save written by another tab is seen: New farm then confirms and backs it up, and Continue starts from the newest save. One Host attempt chain backs up at most once: Retry of a failed Host never calls `replace` again.
8. **tips** (added 2026-12-19, rule 17.4): `farm.tips` holds `JSON.stringify({ done, hidden })`, per browser, never in `FarmSave`. `loadTips` returns `{ done: [], hidden: false }` when `kv` is null, the key is missing, the text does not parse or is not an object; otherwise `done` keeps only the string entries of an array (else `[]`) and `hidden` is the stored value when it is a boolean (else false). `saveTips` writes the key and returns false when `kv` is null or `setItem` throws.

### 3. Solo session (`src/farm/ui/session/solo.ts`)

The co-op implementation of `FarmSession` belongs to sync.md. Screens use only `FarmSession` and `SessionStatus`; `App` and the pause panel also use `SoloSession` when `mode === 'solo'`.

```ts
export type PauseReason = 'menu' | 'summary' | 'hidden'
export interface SoloOptions {
  playerId: string; name: string
  save: FarmSave                       // a new farm is toSave(createFarm(...))
  store: SaveStore; nowMs: number
  wallNow?(): number                   // default Date.now; only for status().savedAt
}
export interface SoloSession extends FarmSession {
  readonly mode: 'solo'
  setPaused(reason: PauseReason, paused: boolean): void
  isPaused(): boolean
  setTimeScale(n: number): void        // RangeError unless an integer MIN_TIME_SCALE..MAX_TIME_SCALE
  timeScale(): number
  saveNow(): boolean                   // true when written
  saveFailed(): boolean                // true after a failed write until the next good one
  log(): readonly Intent[]             // every intent passed to advance, for replay tests
}
export function createSoloSession(options: SoloOptions): SoloSession
```

1. **Start.** `state = createFarm(seed)` or `fromSave(save)` (the caller passes only `ok` saves). The first intent is `join { t: state.time, playerId, name, record: null }`, so a saved record is restored from `absent` (game.md 13.2). `lastNow = nowMs`, `acc = 0`, time scale 1, not paused.
2. **send(action)** stamps `{ ...action, t: state.time, playerId }` and appends it to the pending queue. `state.time` is a multiple of `TICK_MS`, so the intent runs at the next tick (game.md 1.3), `t` never decreases and `applyTime(t) >= state.time` holds. `join` and `leave` are not accepted (TypeScript excludes them).
3. **frame(nowMs)**: `delta = clamp(nowMs - lastNow, 0, MAX_FRAME_MS)`; `lastNow = nowMs`. If paused, `delta = 0`. `acc += delta * timeScale`. Then, while `acc >= TICK_MS`: `chunk = min(floor(acc / TICK_MS) * TICK_MS, MAX_CHUNK_MS)`; `out = advance(state, pending, state.time + chunk)`; pending moves to the log; `acc -= chunk`; append `out` to the frame's events; if `out` holds `dayEnded`, set pause reason `summary`, set `acc = 0`, write a save (rule 3.6) and stop the loop. Return all events of this call in emission order (each event exactly once), or a shared empty array.
4. Real time to game time: one real ms is `timeScale` game ms. A long frame or a hidden tab advances at most `MAX_FRAME_MS * timeScale` game ms. The session never reads a clock; `nowMs` is passed in.
5. **Pause**: paused while any reason is set. `menu` is set by the shell while the pause overlay or the Controls or How to play overlay opened from it is shown; `summary` is set by the session on `dayEnded` and cleared by the shell when the summary closes; `hidden` is set while `document.visibilityState` is `hidden`. Inventory, shop, shipping and the sleep prompt do not pause (shop hours and the day keep running). Intents sent while paused stay pending and apply after resume.
6. **Autosave** (`store.write(toSave(state))`): after a frame with `dayEnded`; when the `menu` reason is set; on `saveNow()`; on `dispose()`; and when the unpaused real time since the last write reaches `AUTOSAVE_INTERVAL_MS`. The shell calls `saveNow()` on `pagehide` and on `visibilitychange` to hidden. A failed write sets `saveFailed()` and never throws.
7. **status()** (the `SessionStatus` of sync.md rule 12): `phase` `running` (or `ended` after dispose), `roomCode` null, `players` = the local player (`connected`, `isHost` and `isLocal` true), `reasonCode` and `reason` null, `savedAt` = wall-clock ms (`Date.now()`, injected as `options.wallNow`, default `Date.now`) of the last good write or null, `isHost` true, `canRetry` false.
8. **dispose()** writes a save once, then every later call of any method is a no-op returning the last values. "Save and quit" is `dispose()`.
9. **New farm seed**: `crypto.getRandomValues` u32 in the shell. In DEV only, `?seed=N` (integer 0..4294967295, parsed by `devSeed(search)` in `src/farm/ui/dev-seed.ts`, shell group) replaces it.

### 4. Camera (`src/farm/ui/camera.ts`, pure)

```ts
export interface CameraView { zoom: number; offsetX: number; offsetY: number; widthPx: number; heightPx: number }
export function zoomFor(widthPx: number, heightPx: number, scale = 1): number
export function computeCamera(widthPx: number, heightPx: number, focus: { x: number; y: number } | null, scale = 1): CameraView
export function artPos(units: number): number                    // round(units * TILE_PX / UNITS_PER_TILE)
export function screenToTile(camera: CameraView, px: number, py: number): TileXY | null
```

1. Sizes are canvas backing px: `widthPx = round(cssWidth * dpr)`, same for height. The canvas fills the play screen; HUD sits over it.
2. `zoomFor(W, H, scale = 1) = clamp(floor(min(W / (MIN_VIEW_TILES_W * TILE_PX), H / (MIN_VIEW_TILES_H * TILE_PX))), 1, max(1, floor(MAX_ZOOM * scale)))`, where `scale` is the canvas backing px in one CSS px. The zoom is always an integer. So a tile has about the same size on screen at any density, and a large monitor still shows more of the farm (user decision, 2026-12-26).
3. Map size in backing px: `MW = MAP_W * TILE_PX * zoom`, `MH = MAP_H * TILE_PX * zoom`. Focus = the local player's feet in art px (`artPos(x)`, `artPos(y)`); null (player absent) focuses the map centre.
4. Per axis: if `MW >= W`, `offsetX = clamp(fx * zoom - floor(W / 2), 0, MW - W)`; else `offsetX = -floor((W - MW) / 2)` (map centred). Same for y, except that its lower bound is `-TOP_OVERSCAN_ROWS * TILE_PX * zoom` and not 0 (`TOP_OVERSCAN_ROWS = 2`, exported by `src/farm/render/camera-type.ts`): the renderer draws that many decorative tree rows above row 0, so at the top of the map the HUD strip lies over them and not over the map (added 2026-12-19 after the second critique). A screen point is `artX * zoom - offsetX`. Every value is an integer; there is no smoothing, so a day-end respawn is a hard cut.
5. `screenToTile`: `tx = floor((px + offsetX) / (zoom * TILE_PX))`, same for y; null outside the map (the overscan rows are outside it).

| Viewport (dpr 1) | zoom | map px | Player at spawn 0 (4500, 5500) = art (72, 88) | Player at (20000, 14000) = art (320, 224) | Player at (38500, 26500) |
|---|---|---|---|---|---|
| 1440 x 900 | min(3.75, 4.01) → 3 | 4608 x 3072 | offset (0, -96) (216-720 clamps to 0; 264-450 clamps to -96) | (240, 222) | (1128, 822) |
| 800 x 700 | min(2.08, 3.12) → 2 | 3072 x 2048 | (0, -64) | (240, 98) | (832, 498) |
| 1000 x 1000 | 2 | 3072 x 2048 | (0, -64) | (140, -52) | (732, 348) |
| 1440 x 900 at dpr 1.25 = 1800 x 1125 | min(4.69, 5.02) → 4 | 6144 x 4096 | (0, -128) | (380, 334) | (1564, 1134) |

### 5. Renderer (`src/farm/render/`)

The 40 x 28 numbers below (the terrain bake, one sprite per soil tile) are replaced by the chunks of [clearing.md](clearing.md) rule 2.

```ts
import type { FarmState, GameEvent, TileXY } from '../engine/index.ts'
export interface Camera { zoom: number; offsetX: number; offsetY: number; widthPx: number; heightPx: number } // same shape as CameraView
export interface FarmRendererOptions { host: HTMLElement; widthPx: number; heightPx: number; reducedMotion: boolean }
export interface RenderFrame {
  state: Readonly<FarmState>; camera: Camera; localPlayerId: string
  target: TileXY | null          // drawn with highlight.reach
  hovered: TileXY | null         // drawn with highlight.far when not equal to target
  nowMs: number                  // real now
  events: readonly GameEvent[]   // since the previous render call
}
export interface RenderCounts { displayObjects: number; textures: number }
export interface FarmRenderer {
  readonly canvas: HTMLCanvasElement
  readonly backend: string                         // 'webgl' expected
  readonly widthPx: number; readonly heightPx: number
  resize(widthPx: number, heightPx: number): void
  setReducedMotion(reduced: boolean): void
  render(frame: RenderFrame): void                 // once per animation frame
  debugCounts(): RenderCounts
  destroy(): void                                  // idempotent
}
export function createFarmRenderer(options: FarmRendererOptions): Promise<FarmRenderer>
export const LAYERS: readonly ['terrain', 'water', 'plots', 'crops', 'sorted', 'weather', 'highlight', 'effects', 'night', 'labels']
export const REQUIRED_SPRITES: readonly string[]   // rule 5.3, expanded ids
export function missingSprites(frameNames: readonly string[]): string[]
export function nightLevel(dayMinute: number, reduced: boolean): number
export function compareSorted(a: SortKey, b: SortKey): number
```

1. **Boot.** `await app.init({ preference: 'webgl', width, height, resolution: 1, autoDensity: false, antialias: false, roundPixels: true, autoStart: false, sharedTicker: false })`, then `Assets.load` of the atlas of art.md (`src/farm/assets/atlas.json` and `sheet.png`, imported with `?url`), every texture `scaleMode = 'nearest'`, then the canvas is appended and the pools built. If init fails, the factory destroys what it made and rejects. Until the art is baked, `src/farm/render/placeholder.ts` builds one plain texture per required id so the renderer runs (removed by FR5).
2. **Destroy** removes the canvas, calls `app.destroy({ removeView: true }, { children: true })`, keeps the atlas in `Assets` for the next mount; a second call does nothing. StrictMode mount, unmount, mount leaves one canvas.
3. **Sprite ids needed** (art.md rule 5 manifest; `missingSprites` returns the absent ones, so art and renderer are checked against each other): `ground.{season}` (2 variants), `path`, `water.{season}` (3 frames), `shore.{season}.{n,e,s,w,ne,nw,se,sw}`, `tree.{season}`, `fence.post`, `fence.rail.{n,e,s,w}`, `house`, `shop`, `bin`, `soil.tilled.dry`, `soil.tilled.wet`, `crop.{crop}.{0..3}` for the 6 crops (`dewbulb`, `sunpod`, `flarecurl`, `brindlehusk`, `duskgourd`, `snowknot`), `crop.withered`, `item.{itemId}` (14, for the harvest pop and the DOM icons), `player.{0..3}.{down,up,left,right}.{idle,walk,use}`, `shadow.small`, `shadow.large`, `highlight.reach`, `highlight.far`. The DOM HUD uses `item.*` and `icon.{gold,energy,clock,sleep}` from the same sheet.
4. **Layers**, bottom to top, all inside one world container at `scale = zoom`, `position = (-offsetX, -offsetY)`:

| # | Layer | Content | Updates |
|---|---|---|---|
| 1 | terrain | Every tile: `ground.{season}` (frame `tileIndex % 2`) under everything except path and water tiles; `path`; fence posts and rails; shore overlays | Baked once per season into one `RenderTexture` of 640 x 448 art px shown by one sprite. Rebuilt only when `state.season` differs from the cached season; the old texture is destroyed |
| 2 | water | One sprite per water tile, frame `floor(nowMs / 400) % 3` (frame 0 with reduced motion) | Per frame, texture swap only on frame change |
| 3 | plots | One pooled sprite per soil tile (840), `soil.tilled.dry` or `.wet`, hidden without a plot | Diff (rule 5.7) |
| 4 | crops | One pooled sprite per soil tile, `crop.<kind>.<cropStage>` or `crop.withered`, hidden without a crop | Diff |
| 5 | sorted | Trees, house, shop, bin (with `shadow.large`) and present awake players (with `shadow.small`) | Re-sorted each frame |
| 6 | weather | The day's sky tint and at most `MAX_DROPS` falling drops ([almanac.md](almanac.md) rule 9.8); no drops with reduced motion | Per frame |
| 7 | highlight | `highlight.reach` at `target`; `highlight.far` at `hovered` when it is not the target | Per frame |
| 8 | effects | Rule 5.5 | Per frame |
| 9 | night | One white sprite over the view, alpha `nightLevel(dayMinute) * NIGHT_MAX_ALPHA` (value and blend from rule 15) | Per frame |
| 10 | labels | One `BitmapText` per player (pool of 4) above the head: the player name, with the pennant; the co-op pings over them ([almanac.md](almanac.md) rules 7.4 and 7.5) | Text set only when the name changes |

5. **Players and effects.** Player texture: `player.<spawnIndex>.<facing>.walk` frame `floor(nowMs / WALK_FRAME_MS) % 4` while the player is stepping or `moveX` or `moveY` is non-zero, else `.idle`. Asleep players are hidden with their label. On `tilled`, `watered`, `planted`, `cleared` or `harvested` by a present player, that player shows `.use` frames for 90/120/150 ms. Tile effects, pooled `MAX_EFFECTS` records (a 17th recycles the oldest), `EFFECT_MS` each: `harvested` → `item.<crop>` rises 8 art px above the tile and fades; `rejected` of the local player's `useItem` or `harvest` → `highlight.far` on that tile. Other events draw nothing. Reduced motion: the harvest icon does not move (fade only) and the water stays on frame 0. Pure timing and pool logic live in `effects.ts` (no Pixi).
6. **Night**: `nightLevel(m, false) = clamp((m - 1080) / (1559 - 1080), 0, 1)`; reduced: `m >= 1200 ? 2/3 : 0` (one step, no gradual change).
7. **Sorting and snapping.** Sort key `{ footY, kind, x, id }`: `footY` in art px (players `artPos(y)`; props the bottom edge of their footprint, e.g. house `5 * 16 = 80`), then props before players, then `x`, then id. Sprites sit at integer art px (anchors from the atlas), so every drawn pixel is an integer backing px. Plot and crop diff: a reusable `Uint8Array(MAP_W * MAP_H)` of codes (0 none, 1 dry, 2 wet; crops `1 + cropIndex * 4 + stage`, withered 25); only changed tiles touch sprites.
8. **Performance.** After init no `new Sprite`, `Texture`, `Container`, `Graphics` or `BitmapText` except the terrain bake on a season change, which replaces one texture; `debugCounts()` is therefore the same on every frame. `render` calls `app.render()` once, only reads the state, and keeps no reference to it between frames. One `requestAnimationFrame` loop exists, owned by the play screen (rule 11).
9. `src/farm/render/` imports only `pixi.js`, `src/farm/engine/` and `src/farm/assets/`; never React, storage, the DOM outside its host, or the session.

### 6. Input bindings (`src/farm/ui/input/bindings.ts`, pure)

`event.code` only (layout independent). One table, not rebindable; the Controls overlay lists it.

| Action | Keys | Mouse |
|---|---|---|
| `moveUp` / `moveDown` / `moveLeft` / `moveRight` | `KeyW` `ArrowUp` / `KeyS` `ArrowDown` / `KeyA` `ArrowLeft` / `KeyD` `ArrowRight` | |
| `run` (hold while walking) | `ShiftLeft` `ShiftRight` | |
| `use` (selected item on the target) | `Space` | Left click on a tile in reach |
| `interact` (context action, rule 7.6) | `KeyE` | Right click on a tile in reach |
| `slot1`..`slot8` | `Digit1`..`Digit8`, `Numpad1`..`Numpad8` | Click a hotbar slot |
| `slotPrev` / `slotNext` | `KeyQ` / `KeyR` | Wheel up / down over the canvas |
| `inventory` | `KeyI` | |
| `map` ([clearing.md](clearing.md) rule 9) | `KeyM` | |
| `ledger` ([ledger.md](ledger.md) rule 8.1; bound only when its features are on) | `KeyL` | |
| `pause` | `Escape` (also "back" on every overlay and screen) | |
| `ping` (co-op: point out a tile) | `KeyF` | The tile under the pointer, else the faced one |
| `cheer` (co-op) | `KeyC` | |

`DEFAULT_BINDINGS: Readonly<Record<FarmAction, readonly string[]>>`; no code appears in two actions. `keyLabel(code)` gives "W", "Up", "Shift" (both Shift keys, listed once on the Controls sheet), "Space", "1", "Num 1", "Esc".

### 7. Input behaviour (`src/farm/ui/input/router.ts` pure, `keys-dom.ts` binder, `mouse.ts` pure; `src/farm/ui/target.ts` pure)

1. The router takes `{ type: 'down' | 'up', code, repeat, ctrlKey, metaKey, altKey, inTextField }` and returns `InputCommand[]`: `{ kind: 'move', dx, dy, run }`, `use`, `interact`, `{ kind: 'actionUp', action: 'use' | 'interact' }`, `{ kind: 'slot', slot }`, `{ kind: 'cycle', dir: -1 | 1 }`, `inventory`, `pause`. It calls `preventDefault` on bound codes it handles. `actionUp` ends a held action (rule 7.9); it is the only command an `up` of a `use` or `interact` key can give.
2. Ignored (no command, no `preventDefault`): `repeat` downs; downs with Ctrl, Meta or Alt; every event with `inTextField` (target is `input`, `textarea`, `select` or contenteditable); everything while disabled. An `up` of a code that was pressed through the router always releases it.
   - a. **Held action.** The router holds at most one action key. A fresh (non-repeat) down of a `use` or `interact` key, accepted while enabled and awake, makes it the held action key; if another action key was held, `actionUp` for that one comes first, then the new command. `actionUp` for the held action is emitted exactly once, by the first of: an `up` of that code, `releaseAll` (window `blur`, tab hidden), `setEnabled(false)` (any overlay opens, the screen unmounts) or `setAsleep(true)` on falling asleep (which therefore returns `InputCommand[]`). A down of `interact` while asleep still gives `interact` (it sends `wake`) but starts no hold. An `up` of an action code that is not the held one gives nothing.
3. **Held keys to `move`.** The newest held movement key wins; releasing it goes back to the one held before it. A `move` command always has exactly one non-zero component, or is (0,0) when no key is held, and is emitted only when it differs from the last one emitted. `run` is true while a direction and a Shift key are held, so pressing or releasing Shift while walking emits one `move` with the same direction; Shift alone emits nothing, and `run` is false on (0,0). Shift is released with the movement keys by rule 7.4 and by falling asleep.
   - a. **Walker** (`src/farm/ui/input/walker.ts`, pure) turns those commands into `move` actions. A direction is sent at once: the engine walks if the player faces it, else turns (game.md rule 6.6). While the direction is still held and the player stands still with a zero vector, it is sent again every `TURN_HOLD_MS` (100), which starts the walk after a turn and repairs a start the server did not see.
   - b. Only a direction whose key is down is ever repeated, so a stop always follows it. The walker is fed the local player once per frame by the play loop. Falling asleep clears it.
4. Window `blur`, `visibilitychange` to hidden, and disabling the router release every held code; if the last `move` was non-zero, exactly one `move(0, 0)` is emitted, and if an action key was held, exactly one `actionUp` (rule 7.2a). The router is enabled only on the play screen with no overlay open. While the local player is asleep only `pause` and `interact` pass.
5. **Target** `chooseTarget(state, playerId, hovered)`: `hovered` when it is non-null and `inReach`; else `targetTile` (the faced tile). `hovered` is set by `mousemove` on the canvas, cleared on `mouseleave` and on any movement key down.
6. **Context action** `export type ContextAction = 'harvest' | 'sleep' | 'shop' | 'ship' | 'none'` (in `ui/target.ts`). `contextAction(state, playerId, target): ContextAction` returns `harvest` (target holds a ripe crop), `sleep` (target is the door), `shop` (counter), `ship` (bin), else the first of door, counter, bin that is in reach, else `none`. `interact` then sends `harvest { tx, ty }`, opens the sleep prompt, the shop or shipping overlay; when the local player is asleep it sends `wake`. `ContextAction` now also has `collect`, `tend`, `orders` and `chest` (the board of [almanac.md](almanac.md), the chest of [clearing.md](clearing.md) rule 10.4, pens, trees and machines of [stock.md](stock.md) and [pantry.md](pantry.md)).
7. `use` sends `useItem` at the target. Slot commands send `selectSlot`; `cycle` sends `selectSlot((selected + dir + 8) % 8)`.
8. **Mouse** (`mouse.ts`): left button on a tile in reach → `useItem` there; right button → context action on that tile; a click on a tile out of reach sends nothing and shows the `outOfReach` message; `contextmenu` is prevented on the canvas only. Wheel: one `cycle` per event with `deltaY != 0`, then ignored for `WHEEL_STEP_MS`; the wheel is prevented on the canvas (non-passive listener).
9. **Held action** (`src/farm/ui/input/repeater.ts`, pure, built like the walker: `createRepeater(send)` with `start(action, nowMs, state, playerId, hovered)`, `frame(nowMs, state, playerId, hovered)`, `end()`). Holding Space or E keeps acting on each new tile, so a row can be tilled, planted, watered or harvested by walking with the key held.
   - a. The first press is unchanged: `use` and `interact` go through `resolveCommand` as in rules 7.6 and 7.7, with their toast on a refusal. When that press starts a hold (rule 7.2a), the play screen then calls `start`, which records the pair of the press (rule 7.9c) as fired and its time as the last send, whether or not the engine will accept it. `actionUp` calls `end`.
   - b. Once per frame, while a hold is active and the local player is present and awake, `frame` computes the target with `chooseTarget(state, playerId, hovered)` and sends at most one action: for `use`, `useItem { tx, ty }` only when `canUseItem(state, playerId, tx, ty)` is null; for `interact`, `harvest { tx, ty }` only when `validateIntent` of that `harvest` at `state.time` is null.
   - c. A send needs all of: at least `ACTION_REPEAT_MIN_MS` since the last send of this hold; a target; and a pair not yet fired in this hold. The pair is (target tile, selected slot) for `use` and the target tile alone for `interact` (the slot does not change a harvest). A wide tool records a pair for every tile the sent action works on. A pair that fails the check of rule 7.9b is not recorded, so it can still fire later in the hold if the state changes; a pair that was sent is never sent again in the same hold, even when the state has not caught up with it yet (co-op).
   - d. A refused repeat sends nothing, so it shows no toast. A held `interact` repeats only `harvest`: it never opens the shop, shipping or sleep prompt and never sends `wake`. A held `use` never opens anything. Held mouse buttons do not repeat (rule 7.8).
   - e. A held `use` with the hoe selected never lifts a channel: when the target holds a channel, `frame` sends nothing and records no pair. Only the fresh press of rule 7.9a can lift one (almanac.md rule 5.3).

### 8. Screens and overlays (`src/farm/ui/nav.ts`, pure)

```ts
export type ScreenId = 'menu' | 'coop' | 'play'
export type OverlayId = 'inventory' | 'shop' | 'shipping' | 'summary' | 'pause' | 'controls' | 'guide' | 'sleep' | 'confirmNew' | 'ended'
  | 'signIn' | 'account' | 'deleteAccount' | 'newWorld' | 'openFriends' | 'upload' | 'conflict'   // rule 16.2
export interface NavState { screen: ScreenId; overlay: OverlayId | null; returnTo: OverlayId | null }
export type NavAction = { type: 'openCoop' } | { type: 'play' } | { type: 'open'; overlay: OverlayId } | { type: 'back' } | { type: 'close'; only?: OverlayId } | { type: 'toMenu' }
export function navReduce(state: NavState, action: NavAction): NavState
export function pausesSolo(state: NavState): PauseReason | null
```

`OverlayId` in `nav.ts` has more overlays now (the board, chest, map, book, year end and others).

1. Start `{ menu, null, null }`. `openCoop`: menu → coop. `play`: menu or coop → play, overlay null. `toMenu`: from play or coop → menu, overlay null. Unknown transitions return the same object.
2. `open`: on menu only `controls`, `guide` and `confirmNew`; on play `inventory`, `shop`, `shipping`, `pause`, `sleep` only when no overlay is open; `controls` and `guide` from `pause` (set `returnTo: 'pause'`); `summary` and `ended` from any play state, replacing the open overlay.
3. `back` (Escape): closes `controls` and `guide` to `returnTo`; closes any other overlay except `summary` and `ended` (which need their button); on play with no overlay opens `pause`; on coop goes to menu. `close` closes any overlay; a `close` from an effect or the frame loop names the overlay it closes (`only`), so a late close cannot dismiss a sheet that opened in between. The overlay's own key also closes it: `KeyI` inventory, `KeyE` shop and shipping.
4. `pausesSolo` = `menu` for `pause`, `controls` and `guide` on play, else null (`summary` is set by the session).
5. On entering a screen, focus moves to its heading. When an overlay opens, focus moves to its first control and is trapped inside: Tab and Shift+Tab wrap, also from the sheet itself and from any radio of a group. The two overlays that open by themselves during play, `summary` and `ended`, put focus on the sheet itself (`tabindex="-1"`), and their button ignores activation for `SUMMARY_GUARD_MS` = 600 after opening, so a key press meant for the game cannot dismiss them; after the guard, a fresh (non-repeat) press of Enter or E while focus is on the sheet presses that button. When an account overlay (rule 16), or any overlay of the signed-in menu, closes on the menu, focus returns to the control that opened it, or to the heading when that is gone. Otherwise it goes to `document.body`, so Space and Enter never press a button during play; the hotbar buttons are not in the Tab order while no overlay is open (`tabindex="-1"`; they stay clickable). Every overlay is a labelled dialog (`role="dialog"`, `aria-modal`).

| Screen / overlay | Content (structure only) |
|---|---|
| menu | Title "Tillwick"; buttons, in this order: Continue (only for a loaded `ok` save, with its date label; the primary button when shown), New farm (primary when there is no Continue), Co-op, How to play, Controls; link "All games" `href="../"`. One notice line: `corrupt` "Your saved farm could not be read. It will be kept as a backup if you start a new farm."; `newer` "This farm was saved by a newer version of Tillwick. It will be kept as a backup if you start a new farm."; `unavailable` "This browser blocks saving. Progress ends when you close the page." With accounts configured, rule 16 adds to this screen |
| confirmNew | Shown by New farm when `farm.save` holds anything. "Start a new farm? The current farm (date label, or 'unreadable') is replaced and kept as a backup." Buttons Replace farm (opens the World settings sheet, almanac.md rule 14.8, which repeats the sentence; its Create farm calls `replace`), Cancel (focused) |
| coop | Name field (1..16, prefilled from `farm.name`, written on Host or Join); Host: "Host my farm (date)" when a save loads `ok`, "Host a new farm" otherwise or by choice, which opens the World settings sheet; when `farm.save` holds anything, read again at that press, the sheet says "The current farm (date label, or 'unreadable') is replaced and kept as a backup."; Join: code field (6 characters, upper-cased, spaces removed, Join enabled at 6 valid characters per sync.md's alphabet; while it is disabled the reason "Enter the 6-character code." shows above it); one fixed-height status row, the only place a connection state is shown: `connecting` "Connecting" (plain text, no warning mark), `waking` "Waking the farm server. This can take up to a minute." plus elapsed `m:ss` updated each second, `error` the message with Retry (repeats the last attempt) ; Back. `running` → `play`. Signed in, or opening a saved world: rule 16.6 |
| play | Canvas (FarmView), HUD (rule 9) with the room code in co-op, toast line, overlays. If graphics fail to start, the error text shows in place of the canvas and Escape still opens `pause`, so Save and quit or Leave farm stay reachable |
| inventory | 24 slots, hotbar row first. Pick a slot (click, or Enter/Space on the focused slot), then a second slot sends `moveItem { from, to }` (the engine moves, merges or swaps); the same slot or Escape cancels the pick. Arrow keys move focus across slots. The rarity marker of a bag or chest slot stands in the slot's margin at the lower left, and the "in hand" bar runs along the slot's top edge. |
| shop | `shopStock` rows: item name, price, quantity 1..99 (stepper and number field), total, Buy. Opening hours line. Buy is disabled with the reason as text when `validateIntent` of that `buy` gives `shopClosed`, `notEnoughGold` or `inventoryFull`. A reason that applies to every row (`shopClosed`) shows once, as the opening hours line under the head with the `tw-warn` mark, not on each row, and opening the sheet shows no toast. Result line: "Bought 3 Dewbulb seeds for 60 gold." or the reject message |
| shipping | Inventory slots holding produce: name, count, value each, quantity, Ship and Ship all; bin contents with value and `binValue` total; "The bin pays at the end of the day."; empty state when the bin is empty. A reason that applies to every row (for example `notAtBin`) shows once under the sheet head, not on each row |
| summary | From `dayEnded` (and `seasonChanged`, `withered` of the same frame): breakdown lines (name, count, gold), earnings total, who passed out ("You passed out. You start with 50 energy." for the local player, names for others), new date label, season note "Summer begins. N crops withered." Button "Start <Season> <day>" (for example "Start Spring 2", "Start Summer 1"). Co-op adds the recaps of [almanac.md](almanac.md) rule 9.5 |
| pause | Resume, How to play, Controls, Save and quit (solo: `dispose`, then `toMenu`) or Leave farm (co-op); last save line; in co-op also the room code with Copy, "N of 4 players", each player's name with its connection word, and the line "The farm keeps running while this menu is open." |
| controls | The rule 6 table built from `DEFAULT_BINDINGS` with `keyLabel` |
| guide | "How to play": rule 17.1. Never opens by itself |
| sleep | "Go to sleep? The day ends when everyone is asleep." Sleep (sends `sleep`), Not yet |
| ended | Co-op room ended: reason text from `status().reason`; Back to menu |

6. **Co-op extras.** The HUD strip shows the room code and "N/4"; Copy (`navigator.clipboard.writeText`, then "Copied" for 2 s; on failure the code is selected) sits beside the code in the pause sheet at every width and also in the strip at 1260 px and more. The pause sheet lists each player's name and connection word ("here" / "reconnecting"). A banner shows while `phase` is `reconnecting`. While the local player is asleep in co-op, a banner "Waiting for others to sleep (A of N asleep)" with one button that shows the key cap, `E` Get up (sends `wake`); while the banner shows, the action line is hidden, so the action is named once. Phase `ended` opens `ended`.

### 9. HUD (`src/farm/ui/hud/`)

| Element | Source | Update path |
|---|---|---|
| Clock `HH:MM` and date label | `clockOf(state)`, `state.season/day/year` | Written to text nodes by the frame loop only when the game minute changes; never React state |
| Gold | `state.gold` | Snapshot |
| Energy, `n/max`, low state (`energy * 100 <= max * LOW_ENERGY_PERCENT`: the word "Tired" plus a non-colour marker) | `state.players[me].energy` | Snapshot |
| Hotbar 8 slots: icon, count when above 1, slot number, selected slot (`aria-pressed`) | `inventory[0..7]`, `selectedSlot`, `ITEM_NAMES` | Snapshot |
| Context hint: "Space: Till", "E: Harvest Dewbulb", "E: Open shop", a planted tile's state (rule 17.3), or the reject message of the `use` action | `hintFor(state, me, target, context, messages)` using `canUseItem`; `context` = `contextAction(...)` and `messages` = `REJECT_MESSAGES`, both passed in by the caller. Priority: absent player; asleep; ripe crop; withered crop; a valid use; a growing crop's state; another context action; the reject message (rule 17.3) | Snapshot |
| First-steps card | Rule 17.4 | React state of the play screen |
| Save warning "Not saved: storage is full or blocked" | `saveFailed()` | Snapshot |
| Toast line | Rule 10 | React, on message |

1. `hudSnapshot(state, playerId, target, context, messages, saveFailed): HudSnapshot` and `sameSnapshot(a, b)` are pure. `createSnapshotGate(HUD_SNAPSHOT_MS)` publishes a snapshot to React at most once per 100 ms and only when it differs. So React commits of the HUD stay at or under 10 per second.

### 10. Messages (`src/farm/ui/messages.ts`)

`REJECT_MESSAGES: Record<RejectReason, string>` (later reasons are in `messages.ts`). Shown in the toast line above the hotbar for `TOAST_MS` (a new one replaces it) for `rejected` events of the local player, and inline in the shop or shipping panel when the intent came from there.

| Reason | Message | Reason | Message |
|---|---|---|---|
| `unknownPlayer` | You are not on the farm right now. | `nothingToHarvest` | Nothing ripe here. |
| `alreadyPresent` | You are already on this farm. | `noEnergy` | Too tired. Sleep to get your energy back. |
| `farmFull` | The farm is full. | `inventoryFull` | Your bag is full. |
| `asleep` | You are asleep. Get up first. | `notAtShop` | Stand next to the counter to buy. |
| `notAsleep` | You are already awake. | `shopClosed` | The shop is open from 07:00 to 18:00. |
| `sameSlot` | That is the same slot. | `notInStock` | The shop does not sell that this season. |
| `emptySlot` | That slot is empty. | `notEnoughGold` | Not enough gold. |
| `outOfReach` | Too far away. Step closer. | `notAtBin` | Stand next to the bin to ship. |
| `noItem` | Nothing is selected. | `cannotShip` | Only produce can be shipped. |
| `notUsable` | That does nothing on the ground. Ship it instead. | `notEnoughItems` | You do not have that many. |
| `notTillable` | The hoe cannot work this ground. | `notAtBed` | Go to your front door to sleep. |
| `notTilled` | Till the soil first. | `alreadyWatered` | Already watered today. |
| `occupied` | Something is already growing here. | `outOfSeason` | That seed does not grow this season. |

### 11. Play screen, FarmView and the frame loop (shell)

1. `FarmView.tsx` props: `reducedMotion`, `onReady(renderer | null)`, `onError(message)`, `onPointer(event: { kind: 'move' | 'leave' | 'down' | 'wheel'; xPx; yPx; button; deltaY })` in backing px, `children` (HUD and overlays). It creates the renderer in a `useEffect` with a `cancelled` flag (a late renderer is destroyed, `onReady` not called), a `ResizeObserver` that calls `resize(round(w * dpr), round(h * dpr))`, and `webglcontextlost` → `onError("Graphics stopped. Reload the page.")`. It draws no frames. `reducedMotion` follows `matchMedia('(prefers-reduced-motion: reduce)')` live.
2. `src/farm/ui/screens/play-loop.ts`: one `requestAnimationFrame` loop per play screen. Each frame: `events = session.frame(now)`; `target = chooseTarget(...)`; `camera = computeCamera(...)`; `renderer.render(frame)` (one reused `RenderFrame` object); write the clock nodes; offer a snapshot to the gate; pass `events` to toasts and the summary opener; set the probe (rule 12). On `dayEnded` it dispatches `open summary`. It stops on unmount and calls nothing afterwards.
3. Sessions live in `App` state above the screens; leaving play disposes the session. `App` mirrors `pausesSolo(nav)` and `visibilityState` into `setPaused` for a solo session, and calls `saveNow()` on `pagehide` and on hidden.

### 12. DEV handle (`src/farm/ui/dev.ts`, `src/farm/ui/session/probe.ts`)

`src/farm/main.tsx`: `if (import.meta.env.DEV) { void import('./ui/dev.ts') }`. `probe.ts` holds a mutable record `{ screen, overlay, session, renderer, camera, target }` that `App` and the loop update. `window.__farm` is non-writable, non-configurable, frozen, with getters returning copies. The table is the first set; `src/farm/ui/dev.ts` has many more getters and methods.

| Getter | Value |
|---|---|
| `screen`, `overlay` | `ScreenId`, `OverlayId` or null |
| `mode` | `'solo'`, `'coop'` or null |
| `status` | `structuredClone(session.status())` or null |
| `state` | `structuredClone(session.state())` or null |
| `player` | clone of the local `Player` or null |
| `clock` | `{ ...clockOf(state), year, season, day, time }` or null |
| `camera`, `target` | copies or null |
| `timeScale` | solo scale, else 1 |
| `backend`, `renderCounts` | `renderer.backend`, `renderer.debugCounts()`, or null |
| `hudCommits` | count of HUD React commits since load |

The first control, `setTimeScale(n)`: throws `RangeError` unless `n` is an integer 1..1000; on a solo session calls `session.setTimeScale(n)` and returns true; with no session or in co-op it changes nothing and returns false. A new session starts at 1.

### 13. Module ownership

| Group (agent, model) | Paths |
|---|---|
| farm-render (sonnet) | `src/farm/render/**` |
| farm-ui-session (opus) | `src/farm/ui/session/**`, `src/farm/ui/storage.ts`, `src/farm/ui/dev.ts` |
| farm-ui-input (opus) | `src/farm/ui/input/**`, `src/farm/ui/camera.ts`, `src/farm/ui/target.ts` |
| farm-ui-hud (opus) | `src/farm/ui/hud/**`, `src/farm/ui/panels/**` (including its own `hud/hud.css` and `panels/panels.css`, which use only the tokens of rule 15) |
| farm-ui-shell (opus) | `src/farm/ui/screens/**`, `src/farm/ui/nav.ts`, `src/farm/ui/messages.ts`, `src/farm/ui/dev-seed.ts`, `src/farm/ui/FarmView.tsx`, `src/farm/App.tsx`, `src/farm/main.tsx`, `src/farm/style.css` (tokens, base, screens), `farm/index.html` |
| farm-playtest (sonnet) | `playtest/farm/solo.mjs`, `playtest/farm/coop.mjs`, `playtest/site/farm-site.mjs` |

1. Components are presentational: plain props and callbacks declared in their own file. Only `App.tsx` and the screens touch sessions. Pure modules import neither React, Pixi nor the DOM. `CameraView` (input) and `Camera` (render) are declared separately with the same shape and stay assignable to each other.
2. Cross-group imports: shell imports every group; hud imports only the types `ContextAction` (`ui/target.ts`), `TipsMemory` (`ui/storage.ts`) and `RejectReason`, plus, in `panels/control-rows.ts` and `panels/guide.ts`, `DEFAULT_BINDINGS` and `keyLabel`; input imports nothing from other groups; session imports only `storage.ts` (its own) and the protocol types. A group whose dependency has not landed writes against the signatures in this spec.

### 14. Accessibility and layout

Keyboard first, mouse supported, no touch, no audio. Every control is reachable with Tab inside its screen or overlay and has a visible focus style. No information is shown by colour alone. Layout holds at 1440 x 900 and 800 x 700 with no page scroll; the canvas fills the play screen.

### 15. Visual direction: "Seed packet", cards floating over the field (decision, 2026-12-19)

Chosen from three built directions (A carved wood frames, B seed packet, C no frames) after captures at 1440x900 and 800x700 and an independent critique. B's printed-matter look is the furthest from the genre's wood-and-parchment look and reads best. Its side column would have cost the integer zoom, so its cards float over the full-screen canvas instead. The HUD layout is deliberately not the genre's (clock and gold top-right, vertical energy bar bottom-right): clock, date, gold and energy sit in one card at the top-left and energy is a horizontal bar with its number. It may move HUD elements but not change the content, behaviour or criteria above.

1. **Tokens** (`:root` in `src/farm/style.css`; hex from design-brief.md section 2; no other colour appears in the shell):

| Token | Value | Use |
|---|---|---|
| `--tw-ink` | `#2b2118` | text, every border, hard shadows |
| `--tw-paper` | `#f1e4c4` | cards, sheets, slots |
| `--tw-straw` | `#d9b26a` | selected row, hotbar selection band |
| `--tw-bark` | `#4a3423` | secondary text on paper (labels) |
| `--tw-bark-mid` | `#6e4c30` | dashed border of a disabled control |
| `--tw-field` | `#2f5233` | page background behind the canvas, menu and co-op screens |
| `--tw-accent` | `#d97a2e` | primary button fill (text stays ink) |
| `--tw-warn` | `#a8344a` | refusal and warning text and borders |
| `--tw-sun` | `#e8b83a` | focus ring |
| `--tw-scrim` | `rgba(43, 33, 24, 0.4)` | under every overlay sheet |
| `--tw-border` | `2px solid var(--tw-ink)` | cards, sheets, slots, buttons |
| `--tw-shadow` | `3px 3px 0 var(--tw-ink)` | cards and sheets (no blur) |

2. **Shape.** Square corners everywhere (radius 0). No gradients, blur, glow or translucent cards; the scrim is the only transparency. Spacing steps of 4 px. Cards are as wide as their content.
3. **Type.** One bundled font file, `src/farm/ui/fonts/bitter-variable.ttf` (Bitter, variable weight 100..900, SIL OFL 1.1, licence text beside it), declared once in `src/farm/style.css` as family `Bitter` with `font-display: swap`; stack `'Bitter', Georgia, 'Times New Roman', serif`. Every changing number uses `font-variant-numeric: tabular-nums lining-nums` (class `tw-num`). Sizes at 900 px of width and more / under 900 px: HUD numbers 20 / 16 px weight 700 (the clock 28 / 20 px weight 800, the largest figure on screen); labels 14 / 13 px weight 600; body 16 / 15 px weight 400, line-height 1.45; sheet titles 28 / 22 px weight 800; the menu title 56 / 40 px weight 800. Sentence case, no letter-spacing, no em-dashes, no exclamation marks.
4. **Shared classes** (defined by the shell group in `src/farm/style.css`, used by every group, so components agree without importing each other's CSS):

| Class | Look |
|---|---|
| `tw-card` | paper, `--tw-border`, `--tw-shadow`, padding 12 px (8 px under 900) |
| `tw-sheet` | overlay sheet: paper, `--tw-border`, shadow `4px 4px 0` ink, width `min(560px, 100vw - 32px)`, max-height `100vh - 32px` with its own scroll, padding 24 px (16 px under 900); centred over `tw-scrim` |
| `tw-sheet-head` | title left, Close button right, then a 2 px ink rule under both (the printed-label header) |
| `tw-btn` | paper, `--tw-border`, shadow `2px 2px 0` ink, weight 700, min-height 40 px; pressed: moves 2 px down-right with no shadow |
| `tw-btn-primary` | as `tw-btn` with the `--tw-accent` fill |
| `tw-btn[disabled]`, `[aria-disabled="true"]` | paper, `2px dashed var(--tw-bark-mid)`, bark text, no shadow; the reason is plain text directly ABOVE the button |
| `tw-kbd` | key cap: ink square, paper text, weight 700, min-width 24 px |
| `tw-rule` | 2 px ink line |
| `tw-label` | label size, bark colour |
| `tw-num` | tabular lining numerals |
| `tw-warn` | `--tw-warn` text with a leading "!" mark in a filled square (never colour alone) |
| `tw-selected` | straw fill, ink border, plus a filled square marker |

5. **Focus.** `:focus-visible` is `outline: 2px solid var(--tw-sun); outline-offset: 2px` plus `box-shadow: 0 0 0 6px var(--tw-ink)` outside it (a sun ring inside an ink ring), the same on every control. It never doubles as the selected state.
6. **Play screen.** The canvas covers the whole screen. Two HUD groups float over it (revised 2026-12-19 after the first critique of the built game: a taller status card covered the house, its door and the player at the spawn point).
   - **Status strip, top-left, one row at every width**, so that only the map's tree line and roof tops lie under it and the house door, the shipping bin and the shop counter stay clear. One `tw-card` as wide as its content, in this order: the clock, the date label, the weather (almanac.md rule 9.3), gold with its icon, energy (`n/max` and a horizontal bar of 10 notched cells: filled cells ink, empty cells paper with an ink outline; at or under `LOW_ENERGY_PERCENT` the word "Tired" with the `tw-warn` mark), then in co-op the room code and "N/4", then, while a save has failed, a `tw-warn` chip "Not saved". At 900 px and more: inset 16 px, 52 px tall, the clock at 28 px weight 800, the full date ("Spring 3, year 1") from 940 px (from 1260 px in co-op, with Copy beside the room code; below that the short date and a narrower energy bar). Nothing else is placed along the top edge.
   - **Hotbar strip, bottom-centre:** 8 slots of 52 px (paper, ink border, 48 px icon = 16 art px x 3, slot number top-left at 11 px, count bottom-right at 13 px weight 700). The selected slot is 13 px taller, and its straw band with the number stands above the picture, so the whole 16 px picture shows (and `aria-pressed`). Joined to the strip's left end, the **in-hand card**: label "In hand" and the item name (or "Empty hand"). Directly above the strip, the **action line**: one `tw-card` holding a `tw-kbd` key cap and the hint text. The toast line replaces the action line for `TOAST_MS`.
   - **Banners** (waiting for others to sleep, reconnecting) are one `tw-card` directly above the action line, never along the top.
7. **Play screen, under 900 px of width.** The same two groups, smaller: the strip is inset 8 px with the clock at 20 px and the short date ("Spr 3, Y1"), and has no Copy button. Hotbar slots are 40 px (32 px icon = 16 art px x 2) and their count is 11 px text set 2 px outside the icon's bottom-right corner, so it covers at most a quarter of the icon; the in-hand card is not shown (the hint names the item).
8. **Overlays.** Every overlay of rule 8 is one `tw-sheet` with a `tw-sheet-head`; the play screen behind stays visible through the scrim. One primary button per sheet, at most. A refused action shows its reason as `tw-warn` text above the disabled button (rule 15.4), and the shop and shipping sheets keep one result line, not a log. A row keeps its height when a reason appears (the reason line's height is reserved in every row). Lists (stock, inventory slots, bin lines) are rows with an ink rule between them; the picked or chosen row is `tw-selected`.
9. **Menu and co-op screens.** `--tw-field` page; one centred packet: a `tw-card` 420 px wide (full width minus 32 px under 900) whose top edge is a crimped strip (an 8 px band of repeating 2 px ink ticks on paper), then the title, one line of text, a rule, and the buttons stacked full width, the first one primary (Continue when a save loads, else New farm). "All games" is a plain underlined link under the card in paper colour.
10. **Sheet icons in the DOM.** Item and HUD icons come from `src/farm/assets/sheet.png` with the frames of `atlas.json`, drawn with `image-rendering: pixelated` at whole multiples of 16 px only (96, 48, 32 or 16).
11. **Canvas.** Name labels are paper text on an opaque ink plate (alpha 1). When two plates would overlap, the plate of the player higher on the screen (smaller y; ties by player id) moves up until it is 2 px clear of the other; applied in y order for more players. Rows `-TOP_OVERSCAN_ROWS` to -1 repeat the border tree tiles of row 0 (decoration only). The night layer is the `night` role `#2e3a4f`, normal blend, `NIGHT_MAX_ALPHA = 0.6` (raised from 0.45 on 2026-12-19: late night read as dusk). Shadows use alpha 0.35.
12. **CSS ownership.** `src/farm/style.css` (shell): the font face, tokens, base, the shared classes, screens. `src/farm/ui/hud/hud.css` and `src/farm/ui/panels/panels.css` (hud group): layout of their own components, using only the tokens and shared classes. Nothing from tet's stylesheet, colours or font is used.

### 16. Account and saved worlds ([accounts.md](accounts.md), 2026-12-19)

The UI drives the `Accounts` interface of `src/farm/account/types.ts` and nothing else of the provider. It uses the look of rule 15 unchanged: no new token, font or icon.

1. **Menu by phase.** `off`: rule 8 exactly. `signedOut`: one more button, "Sign in", after Controls. A guest who never signed in sees this at once. `loading` while a guest signs in: the line "Loading your account." in its place. `loading` of the remembered account (`user` set): the wide packet of `signedIn` with "Loading your account.", no primary button and no account button. `unavailable`: the same wide packet with the notice "Your account could not be loaded. The farm in this browser still works.", or "... Showing worlds kept in this browser." with those worlds and Play, and Try again (`start()`); while it runs, the notice reads "Loading your account." and Try again is off. Without a remembered account the notice is in the small packet. New world and "Copy to my account" are disabled, with the reason above, while the cloud or the account is out of reach or 10 worlds are owned; they are disabled without a reason until the first list is there. `signedIn`: the packet is 880 px wide (full width minus 32 px under 900) with two columns, "My worlds" left and "In this browser" (Continue, New farm, "Copy to my account" when the save is `ok`), Co-op, How to play and Controls right; the account button, named by the user's label, sits beside the title. Under 640 px the columns stack. The packet hangs from the top, so the right column does not move when the worlds arrive. The list scrolls inside the packet, so the buttons stay in reach with any number of worlds.
2. **Overlays** go through `navReduce`. On the menu, over an empty screen: `newFarm` (the world settings sheet, almanac.md rule 14), `signIn`, `account`, `newWorld`, `openFriends`, `deleteWorld`, `upload`, `conflict`; `deleteAccount` only from `account`, and `back` returns there. On play: `conflict`, which replaces any overlay except `summary`, needs its button, and pauses solo with `menu`. While an account or a world is being deleted, a world made or a farm copied, the sheet cannot be closed: closing would not stop the work. `upload` opens by itself once per account, when the list is there and a world can be made. Its sheet says that each copy is a separate world and uses one of the 10; a suggested name that is taken gets a number ("Ada's farm 2"). The account sheet says that changes not sent yet wait in this browser until the player signs in here again.
3. **World row**: name, date label (rule 2), "Solo" or "Co-op, N members", last played in local time ("today 14:02", "yesterday 14:02", "12 Dec", "12 Dec 2025"). Solo: Play and "Open to friends"; co-op: Open. Every row of the cloud, also one that cannot be read, has "Delete", or "Leave" when the world has other members; its sheet says what is lost and what the others keep, focus starts on Cancel, and the menu then says what was done. A save that is corrupt or newer shows its reason and "The save is untouched." in place of Play or Open. Rows kept only in this browser have no "Open to friends" and no Delete. "New world" is disabled with the reason above it at 10 owned worlds.
4. **Solo world**: the session writes to `world.store`. Leaving disposes the session first, then waits up to 4 s for the cloud copy, closes the world and refreshes the list; opening a world waits for that. The result of an open that the player has left behind is closed, not played.
5. **Conflict**: shown before play when `openSolo` returns one, and over play when it appears later. "Use the cloud copy" stops the old session from writing before the copy is taken, then starts a new session from the save that `resolve` returns. The sheet says that the game cannot switch back and that this browser keeps one backup of the other copy. A backup that cannot be written changes nothing and says so (`backupFailed`). If the cloud copy is a co-op world now, the sheet leads with "<World> is a co-op world now, so this device's copy cannot be used." and has only "Use the cloud copy"; the player goes back to the list, which says so.
6. **Co-op screen, signed in**: name, world name with "Host a new world", Join by code; the browser farm is not offered. Opening a saved world shows only its name, the status row and Back. "Open to friends" first waits up to 10 s for the cloud to have the newest copy, and stops with a message if it does not.
7. **Cloud state**: for a saved world the pause sheet's save line is "Saved to the cloud at 14:02.", "Saving to the cloud.", "Offline: kept in this browser and sent later." (solo), "Not connected. The farm server keeps the save." (co-op, while reconnecting) or "Not saved to the cloud: trying again."; the HUD chip shows "Offline" or "Not saved" for `offline`, `failed` and `conflict` only. Co-op never says that the browser keeps a copy.

### 17. Guidance (2026-12-19)

New players learn the rules from the game itself: one reference sheet, facts where a choice is made, a hint that reads the faced crop, a short first-steps card, and three notices. DOM only, no engine, protocol or save change, no new token, font or icon (rule 15). Every number in the text below is built from the engine constants and `CROPS` (written here with today's values), every key name from `keyLabel(DEFAULT_BINDINGS.<action>[0])` (written here as Space, E, I). Words are in sentence case, with no exclamation marks and no em-dashes. The verb before a key ("press") comes from one place in each module, so it can change in one edit.

1. **How to play** (`panels/guide.ts`, pure; `panels/GuidePanel.tsx`). Overlay `guide`, title "How to play", opened by a "How to play" button on the menu (rule 8, after Co-op) and on the pause sheet (after Resume); Escape and Close return to where it was opened from (rule 8.3). It never opens by itself.
   ```ts
   export interface GuideSection { title: string; text: string[]; steps: string[] }  // steps: an ordered list, or []
   export interface GuideCropRow { item: CropId; name: string; seasons: string; seedPrice: number; ripeIn: string; regrows: string; sellPrice: number }
   export function guideSections(): GuideSection[]
   export function guideCropRows(): GuideCropRow[]                // one row per shop crop, in CROPS order
   export interface GuidePanelProps { tips: TipsMemory; onTips(next: TipsMemory): void; onClose(): void }
   ```
   The almanac update adds, between "Seasons" and "Crops" and with the farm's own numbers: "Season orders", "Weather" (absent when it is off), "Upgrades", "Mystery seeds" (with a table of the six pack crops) and, on a co-op farm and on the menu, "Playing together".

   Sections, in order (each a `<details>` with its `h3` in the `<summary>`, then its paragraphs; `steps` as an `ol`). "Goal" and "The daily loop" are open at first. The first focus is the first summary, and the title with Close stays in view:
   - "Goal": "Grow crops and ship them for gold. There is no end and no score: the farm goes on season after season, at your own pace."
   - "The daily loop", steps: "Till bare ground with the Hoe." / "Plant seeds on the tilled soil. The shop sells this season's seeds from 07:00 to 18:00." / "Water each crop with the Watering can. A crop grows one day each night, but only if it was watered that day." / "Harvest a ripe crop." / "Ship produce at the bin. The bin pays at the end of the day." Then the text: "Use the item in hand: Space or left click. Harvest, open the shop or the bin, or sleep: E or right click. Bag: I." / "Hold Space or E while you walk to keep working along a row." (rule 7.9) (Tool names from `ITEM_NAMES`; hours from `SHOP_OPEN_MINUTE`, `SHOP_CLOSE_MINUTE`.)
   - "Crops": a table like the Controls table (`pnl-table`), columns "Crop", "Seasons", "Seed", "Ripe in", "Regrows", "Sells for"; per row the name, the seasons ("Spring, summer"), `seedPrice`, "3 days" (`growthDays`), "No" or "In 2 days" (`regrowDays`), `sellPrice`. Under it: "Days count only the days a crop was watered. Prices are in gold."
   - "Energy": "You wake with 100 energy. Tilling costs 4, watering 2, planting 1 and harvesting 1. Walking, running, buying, shipping and sleeping cost nothing, so at 0 you can still finish the day." (`MAX_ENERGY`, `ENERGY_HOE`, `ENERGY_WATER`, `ENERGY_PLANT`, `ENERGY_HARVEST`.)
   - "Time and sleep": "A day runs from 06:00 to 02:00 and lasts 8 real minutes. Sleep at your front door with E to end the day; in co-op the day ends when everyone is asleep. Still awake at 02:00, you pass out and start the next day with 50 energy instead of 100." (`DAY_START_MINUTE`, `DAY_START_MINUTE + DAY_LENGTH_MINUTES`, `MS_PER_DAY / 60000`, `PASS_OUT_ENERGY`, `MAX_ENERGY`.)
   - "Seasons": "Each season lasts 7 days: spring, summer, autumn, then winter. When a season ends, every crop that does not grow in the new season withers. A withered crop never grows again; clear it with the Hoe. A crop that is not watered only waits; it never dies." (`DAYS_PER_SEASON`, `SEASONS`.)
   - Last, the tips control: the text "A short first-steps card shows above the hotbar while you play." and one `tw-btn` labelled `tipsToggleLabel(tips)`, which calls `onTips(toggleTips(tips))` (rule 17.4).
2. **Crop facts** (`panels/rows.ts`): `cropFacts(item: ItemId): string | null` gives null for tools; for a seed or the produce of crop `c`: "Ripe in 3 days. Spring. Sells for 50 gold." and, for a regrowing crop, "Ripe in 4 days, regrows in 2. Spring, summer. Sells for 30 gold." (`growthDays`, `regrowDays`, `seasons` with the first letter upper-cased, or "Every season" for all four, `sellPrice`). `ShopRow` gains `facts: string`, shown as one `tw-label` line under the price line of each shop row. `InventorySlotView` gains `facts: string | null`; the bag's status line without a pick becomes "Slot 3: Dewbulb seeds, 9. Ripe in 3 days. Spring. Sells for 50 gold. Pick a slot, then pick where it goes." (the facts sentence only when `facts` is non-null; the line keeps its other cases).
3. **Planted-tile hints** (`hud/hint.ts`). `n = growthDays - days`, "1 day" or "n days". With a crop on the target:
   - ripe: "E: Harvest Dewbulb" (unchanged);
   - withered: with the Hoe selected and `canUseItem` null, "Space: Clear withered Dewbulb"; with `noEnergy`, its message; otherwise "Withered Dewbulb. Clear it with the Hoe." (so the Watering can never offers to water it);
   - growing, valid use (the Watering can on a dry plot): "Space: Water Dewbulb, 3 days to ripe";
   - growing, any other refusal except `noEnergy`: "Dewbulb: needs water, 3 days to ripe" or "Dewbulb: watered, 3 days to ripe" (so the Hoe no longer says "The hoe cannot work this ground." and a seed no longer says "Something is already growing here.");
   - growing with `noEnergy`: its message.
   - on a storm day, `n` is one less (never below 1), because the crop grows 2 days that night ([almanac.md](almanac.md) rule 2.1). Only tonight's storm counts, not a storm in the forecast.
   Every other case is unchanged (FU-AC-32). Every hint is 60 characters or less.
4. **First-steps card** (`hud/tips.ts`, pure; `hud/TipsCard.tsx`):
   ```ts
   export type TipStep = 'till' | 'plant' | 'water' | 'sleep' | 'harvest' | 'ship'
   export const TIP_STEPS: readonly TipStep[]                     // in that order
   export interface TipKeys { use: string; interact: string }     // keyLabel of DEFAULT_BINDINGS.use[0] and .interact[0], from the shell
   export function tipsAfter(memory: TipsMemory, events: readonly GameEvent[], me: string): TipsMemory  // same object when nothing changed
   export function currentTip(memory: TipsMemory): TipStep | null  // null when hidden or every step is done
   export function tipText(step: TipStep, keys: TipKeys): string
   export function toggleTips(memory: TipsMemory): TipsMemory
   export function tipsToggleLabel(memory: TipsMemory): 'Hide tips' | 'Show tips'
   export interface TipsCardProps { step: number; total: number; text: string; onHide(): void }   // step is 1-based
   ```
   - `tilled`, `planted`, `watered`, `slept`, `harvested` and `shipped` events whose `playerId` is the local player mark the step till, plant, water, sleep, harvest, ship done (appended to `done`, once each, in any order). Other players' events never count, so in co-op each browser follows its own player. `hidden` is never changed by events.
   - `currentTip` is the first step of `TIP_STEPS` not in `done`; unknown strings in `done` are ignored. `toggleTips`: while a tip shows, `hidden` becomes true; otherwise `hidden` becomes false, and `done` is emptied when every step was done (so Show tips starts again). `tipsToggleLabel` is "Hide tips" while a tip shows, else "Show tips".
   - Texts: till "Select the Hoe, face bare ground and press Space to till it."; plant "Select a seed and press Space on the tilled soil to plant it."; water "Select the Watering can and press Space on the seeds. Crops grow only on watered days."; sleep "Go to your front door and press E to sleep and end the day."; harvest "When a crop is ripe, face it and press E to harvest it."; ship "Take produce to the bin and press E to ship it. The bin pays overnight."
   - On a day with rain, snow or storm, while no plot is dry (`wetToday(state)`), the water text is "Rain today, so every plot is watered already. When you are done, go to your front door and press E to sleep." ("Snow today", "Storm today"). With a dry plot, as after opening a version 1 save on a wet day, it is the usual text.
   - The card is one `tw-card` in the bottom group directly above the action line (the banner slot, rule 15.6): a `tw-label` "First steps 1 of 6" (numbers `tw-num`) and a `tw-btn` "Hide tips" share the first line, and the text stands under them; the button is not in the Tab order during play and is blurred after a click, like the banner button. The action line stays visible under it. It is not drawn while a banner shows or an overlay is open. Its width is at most the hotbar strip's, so it covers neither the player at the screen centre nor the hotbar.
   - The play screen loads the memory once with `loadTips` when it mounts, runs `tipsAfter` on each frame's events and, when the result is a new object, keeps it and calls `saveTips`. The guide's button saves the same way, on the menu and over play. The guide never opens by itself, also not on a new farm.
5. **Notices**:
   - Midnight (`screens/play-loop.ts`): `MIDNIGHT_MINUTE = HOURS_PER_DAY * MINUTES_PER_HOUR` (1440) and `crossedMidnight(prev: number | null, now: number): boolean`, true only when `prev !== null && prev < MIDNIGHT_MINUTE && now >= MIDNIGHT_MINUTE` (day minutes of `clockOf`). The play screen keeps the last frame's day minute and, when it crosses, shows the toast "Midnight. Sleep before 02:00 or you pass out." (`MIDNIGHT_TEXT`; 02:00 from `DAY_START_MINUTE + DAY_LENGTH_MINUTES`) unless the local player is asleep. So it shows once per night, also at a high time scale, and not after loading a save past midnight.
   - Last day (`panels/summarize.ts`): `DaySummary` gains `lastDayNote: string | null`. When the new day is `DAYS_PER_SEASON`: "Last day of spring. Crops that do not grow in summer wither tonight." plus, when planted crops that are not withered lack the next season, " At risk: Dewbulb." (distinct names, `CROPS` order, joined with ", "). Else null. The summary sheet shows it as a `tw-warn` line under the season note.
   - Withered names: the season note names the crops: "Summer begins. 4 crops withered: Dewbulb." (distinct names of the crops on the `withered` tiles in the state after the day end, `CROPS` order, joined with ", ").

## Acceptance criteria

Guidance (rule 17)
- FU-AC-55 [unit] `navReduce`: `guide` opens on the menu over nothing and on play only from `pause` (with `returnTo: 'pause'`); `back` from it returns to `pause` on play and to nothing on the menu; it does not open on play over nothing or over `inventory`; `pausesSolo` is `menu` for `guide` on play.
- FU-AC-56 [unit] `guideCropRows()` has one row per `CROPS` entry in order with its values; the section texts contain the numbers built from the named constants and the key labels from `keyLabel`; no text has "!" or an em-dash.
- FU-AC-57 [unit] `cropFacts` for a seed, its produce and the regrowing crop, null for tools; every `shopRows` row carries its facts; `inventorySlots` carries facts for seeds and produce and null for tools and empty slots.
- FU-AC-58 [unit] `hintFor` on a dry, a watered, a ripe and a withered crop with the Hoe, the Watering can, a seed and produce, and with 0 energy, gives the rule 17.3 texts; every FU-AC-32 case is unchanged; every text is at most 60 characters.
- FU-AC-59 [unit] Tips: the local player's events mark steps in any order and `currentTip` walks `TIP_STEPS` in order; another player's events change nothing (same object); hidden stays hidden through events; `toggleTips` and its label follow rule 17.4; `tipText` uses the passed keys. Storage: `saveTips` then `loadTips` round-trips; missing, unparseable and wrongly typed values give the default; a null store gives the default and `saveTips` false; the key starts with `farm.`.
- FU-AC-60 [unit] `summarize`: `lastDayNote` only when the new day is the last of the season, with the at-risk names; the season note names the withered crops.
- FU-AC-61 [unit] `crossedMidnight`: 1439 to 1440 true; 1000 to 1500 true; 1440 to 1441, 1559 to 360 and null to 1500 false.
- FU-AC-62 [playtest] Solo (`node playtest/farm/solo.mjs`): on a new farm the card shows step 1 and moves to step 2 after tilling; Hide tips survives a reload; How to play opens from the menu and from pause, and Escape from it returns to pause; the shop rows show their facts; the hint on a planted tile shows the days to ripe; screenshots of the card and the guide at 1280x672 and 800x700; 0 console errors.
- FU-AC-63 [playtest] Co-op (`node playtest/farm/coop.mjs`): the host tilling does not move the guest's card; the guest tilling does.

Accounts (rule 16)
- FU-AC-43 [unit] `navReduce` follows rule 16.2; `pausesSolo` is `menu` for `conflict` on play.
- FU-AC-44 [unit] World row text, last played text, the owned-world limit and the sign-in error placement follow rules 16.1 and 16.3.
- FU-AC-45 [unit] A closed store gate writes nothing; leaving waits for the cloud only when it can answer; "Open to friends" stops on a conflict and on a failed flush, and always closes the world.
- FU-AC-46 [unit] The save line and the HUD chip follow rule 16.7.
- FU-AC-48 [unit] The wide menu, the reach of the cloud, the reason why no world can be made and the numbered copy name follow rules 16.1 and 16.2.
- FU-AC-49 [unit] The conflict, copy, account and backup texts say what rules 16.2 and 16.5 require.
- FU-AC-47 [playtest] With no provider configured the menu is the one of rule 8 (`node playtest/farm/solo.mjs`).

Navigation and messages
- FU-AC-1 [unit] `navReduce` follows rule 8.1 to 8.3: menu → coop → menu; menu/coop → play; play `back` opens pause; pause → controls → `back` returns to pause; summary replaces an open shop; `back` does not close summary or ended; unknown actions return the same object.
- FU-AC-2 [unit] Overlays open only per rule 8.2 (inventory over shop is refused; confirmNew on play is refused); `pausesSolo` is `menu` for pause and controls on play and null otherwise.
- FU-AC-3 [unit] `REJECT_MESSAGES` has exactly the 26 `RejectReason` keys, each non-empty, at most 60 characters, with no "!".

Input and target
- FU-AC-4 [unit] `DEFAULT_BINDINGS` equals the rule 6 table; no code is in two actions; `keyLabel` covers every bound code.
- FU-AC-5 [unit] Router: a repeat down gives nothing; Ctrl/Meta/Alt downs and text-field events give nothing and are not prevented; a disabled router gives nothing; `code: 'KeyW'` with `key: 'z'` moves up.
- FU-AC-6 [unit] Held keys: W, then D, then release D, then A gives `move` (0,-1), (1,0), (0,-1), (-1,0) and nothing for repeated states; arrows and WASD combine; blur while moving emits one (0,0). Walker: a tap in a new direction turns without a step; a hold walks after 100 ms; a tap while a step finishes turns at its end.
- FU-AC-64 [unit] Running: Shift then D gives `move` (1,0) with `run` true; releasing Shift gives (1,0) with `run` false and pressing it again `run` true; Shift alone gives nothing; with both Shift keys held, releasing one changes nothing; blur forgets Shift. The walker repeats the held `run`.
- FU-AC-7 [unit] `chooseTarget` returns the hovered tile in reach, else the faced tile; a hovered tile at distance 2 is ignored; a movement key clears hover.
- FU-AC-8 [unit] `contextAction`: ripe crop → harvest; door/counter/bin target → sleep/shop/ship; facing soil next to the bin → ship; nothing near → none; asleep → interact sends `wake`.
- FU-AC-9 [unit] Mouse: left click in reach → `useItem` at that tile; right → context; out of reach → no intent and the `outOfReach` message; two wheel events 50 ms apart cycle once; cycle wraps 7 → 0 and 0 → 7.
- FU-AC-50 [unit] Router (rule 7.2a): a Space or E down gives `use` / `interact`; its up gives `actionUp` for that action; a repeat down gives nothing; blur, `setEnabled(false)` or `setAsleep(true)` during a hold gives exactly one `actionUp`, and a later up of that key gives nothing; E down while asleep gives `interact` and its up gives nothing; E down while Space is held gives `actionUp` for `use`, then `interact`.
- FU-AC-51 [unit] Repeater (rule 7.9): on the seed-1 farm with the hoe selected and Space held, walking right 5 tiles sends exactly one `useItem` per newly faced tile, in order; standing still for 2 s after that sends nothing more; any two sends are at least 90 ms apart.
- FU-AC-52 [unit] Repeater: nothing is sent with the target on a path tile, at 0 energy, or on an already watered plot; a slot change during the hold acts once on the same tile; no pair is sent twice in one hold even when the state passed in has not changed.
- FU-AC-53 [unit] Repeater: a held E sends only `harvest`; it never opens an overlay and never sends `wake`, also when the target is the door, the counter or the bin, or the player is asleep.
- FU-AC-54 [playtest] Solo: Space and ArrowRight held for 1.5 s from a soil tile make at least 4 tilled plots in a row; holding Space next to the bin leaves no overlay open. Co-op: the guest sees the plots of the host's held row.

Camera
- FU-AC-10 [unit] `zoomFor` gives 3 (1440x900), 2 (800x700), 4 (1800x1125), 1 (300x200), 4 (3840x2160); with a scale: 3 (1280x720 at 1), 6 (2560x1440 at 2), 4 (3840x2160 at 1), 4 (1600x900 at 1.25).
- FU-AC-11 [unit] `computeCamera` matches every cell of the rule 4 table; offsets are integers and the view never shows outside the map on an axis where the map is larger.
- FU-AC-12 [unit] `screenToTile` of each tile centre's screen point gives that tile at every table viewport; points outside the map give null.

Solo session
- FU-AC-13 [unit] Random frame gaps of 1..40 ms for 20 000 ms with random sends give `state.time = floor(total / 10) * 10` and a state `JSON.stringify`-equal to `replay(seed, session.log(), state.time)`; each event is returned once.
- FU-AC-14 [unit] A 5000 ms gap advances 250 ms; a negative gap advances 0; no `advance` call covers more than 1000 ms.
- FU-AC-15 [unit] At scale 100, ten 16 ms frames advance 16 000 ms; `setTimeScale` throws `RangeError` for 0, 1001, 1.5 and NaN.
- FU-AC-16 [unit] At scale 1000 the frame holding `dayEnded` stops right after it, the session is paused (`summary`) and later frames do not advance until `setPaused('summary', false)`.
- FU-AC-17 [unit] `menu` and `hidden` stop the clock; an intent sent while paused applies after resume; a new farm joins the player key with the starter kit; a save restores the record (`playerJoined.restored` true).

Storage and saves
- FU-AC-18 [unit] `loadPlayerKey` writes one 32-hex key and returns it again; an invalid stored key is replaced; `normalizeName` trims and rejects "", 17 characters and control characters; `loadName` falls back to "Farmer".
- FU-AC-19 [unit] Autosave writes after `dayEnded`, on `setPaused('menu', true)`, on `saveNow`, once on `dispose`, and after 60 000 ms of unpaused frames, not while paused.
- FU-AC-20 [unit] A throwing `setItem` gives `write` false and `saveFailed()` true with no exception; the next good write clears it; a null store runs with no exception.
- FU-AC-21 [unit] `load` gives `none`, `unavailable` (throwing `getItem`), `corrupt` (bad JSON and a `fromSave` null), `newer` (version 2) and `ok` with its label, and never writes; `replace` copies the old raw text to `farm.save.backup` first and writes nothing if that copy fails; every written key starts with `farm.`.

DEV handle
- FU-AC-22 [playtest] In dev `window.__farm` has the rule 12 getters; assigning to it or changing a returned `state` changes nothing; `setTimeScale(100)` returns true in solo and the game clock runs about 100 times faster; bad values throw.
- FU-AC-23 [playtest] After `npm run build`, `docs/` holds no `__farm` text and the built farm page has no `window.__farm` (with site ST-AC-10).

Renderer
- FU-AC-24 [unit] `REQUIRED_SPRITES` expands rule 5.3 to the art.md ids it names; `missingSprites` returns exactly the removed ids of a test list; `TILE_PX` is 16 in `render/sprites.ts` and in `ui/camera.ts`.
- FU-AC-25 [unit] `LAYERS` order is rule 5.4; `compareSorted` orders by foot y, props before players on a tie, then x, then id; a player at y 5500 sorts after the house.
- FU-AC-26 [unit] The plot code encoder reports a change for one changed plot or stage and none for an identical state, and does not mutate a deeply frozen state.
- FU-AC-27 [unit] `nightLevel` is 0 at 1079, 0.5 at about 1320, 1 at 1559; reduced: 0 at 1199 and 2/3 at 1200.
- FU-AC-28 [unit] Effects: 17 harvests keep 16 records; a record ends at 400 ms; only `harvested`, local `rejected` tile intents and the five tool events create records or `use` frames.
- FU-AC-29 [playtest] `__farm.backend` is `webgl`; the play screenshot is not black; in dev (StrictMode) five menu ↔ play round trips leave at most one canvas and no console error.
- FU-AC-30 [playtest] `renderCounts` is equal at 1 s and after 10 s of play that crosses a season change (time scale); the canvas bitmap equals `round(css * dpr)` and `camera.zoom` is an integer.

HUD and panels
- FU-AC-31 [unit] `hudSnapshot` reads gold, energy, hotbar, selected slot and hint from the selectors; low state at 20 and not at 21; `sameSnapshot` is true for equal values.
- FU-AC-32 [unit] The gate publishes at most once per 100 ms and only on change; `hintFor` gives the right text for hoe on soil, can on a dry plot, a ripe crop, the door, the closed counter and 0 energy.
- FU-AC-33 [unit] Inventory pick: pick then target emits one `moveItem`; same slot or Escape emits none.
- FU-AC-34 [unit] `shopRows` in spring lists `dewbulbSeed` 20 and `sunpodSeed` 40 with disabled reasons for closed, gold and full; quantity clamps to 1..99; `shipRows` lists only produce and totals `binValue`.
- FU-AC-35 [unit] `summarize(events, state, me)` builds the breakdown, total, passed-out lines, date label and the season note with the withered count.
- FU-AC-36 [playtest] While walking for 3 s at scale 1, `hudCommits` grows by at most 30 and the clock text changes when the game minute does.

Flows
- FU-AC-37 [playtest] Menu: no save → no Continue; a save → Continue with the date; a corrupt `farm.save` → the notice, New farm asks to confirm, and after Replace farm `farm.save.backup` holds the old text.
- FU-AC-38 [playtest] Full solo flow with keys only (`?seed=1`): New farm, till, plant and water one tile; `setTimeScale(1000)` to end the day; Start day; water again each morning at scale 1, until the crop is ripe on day 4; harvest with E; ship at the bin; the day ends; gold is above 150 on the summary and in the HUD; no console error. Screenshot saved.
- FU-AC-39 [playtest] Reload mid-day after a `pagehide`: Continue restores date, gold and inventory.
- FU-AC-40 [playtest] Every overlay focuses its first control, traps Tab, closes with Escape (summary and ended with their button only) and returns focus to `body` (signed-in menu and account overlays: rule 8.5); Space during play never presses a button.
- FU-AC-41 [playtest] At 1440x900 and 800x700 the canvas fills the play screen, the HUD elements of rule 9 are visible, the page does not scroll.
- FU-AC-42 [playtest] Co-op entry with the farm server unreachable shows the error with Retry; Join stays disabled until 6 valid characters; the name field rejects 17 characters.

## Task breakdown

Each task also runs `npm run typecheck`. Tests are co-located.

farm-render (sonnet)
- [x] FR1 Pure helpers: required sprite list, `missingSprites`, layers, sort, plot encoder, night, effects | `sprites.ts`, `sort.ts`, `encode.ts`, `night.ts`, `effects.ts`, tests | covers: FU-AC-24..28 | check: `npx vitest run src/farm/render` | sonnet
- [x] FR2 Boot, resize, destroy, placeholder textures, API surface | `index.ts`, `app.ts`, `placeholder.ts` | covers: FU-AC-29 (boot part) | check: `npx tsc --noEmit` | sonnet
- [x] FR3 Terrain bake per season, water, plots, crops with diffing | `terrain.ts`, `field.ts` | covers: FU-AC-30 (counts) | check: `npx vitest run src/farm/render` | sonnet
- [x] FR4 Sorted layer, players, labels, highlights, night, effects, debug counts | `actors.ts`, `overlay.ts` | covers: FU-AC-25, 28 | check: `npx vitest run src/farm/render` | sonnet
- [x] FR5 Load the baked atlas of art.md, drop placeholders, `missingSprites` of the real atlas is empty | `atlas.ts` | covers: FU-AC-24 | check: `npx vitest run src/farm/render` | sonnet

farm-ui-session (opus)
- [x] FUS1 Storage, identity, name, save store | `storage.ts`, `storage.test.ts` | covers: FU-AC-18, 20, 21 | check: `npx vitest run src/farm/ui/storage.test.ts` | opus
- [x] FUS2 Solo session: accumulator, chunks, clamp, scale, pause, events, join | `session/solo.ts`, `session/solo.test.ts` | covers: FU-AC-13..17 | check: `npx vitest run src/farm/ui/session` | opus
- [x] FUS3 Autosave policy, `saveNow`, dispose, status | `session/solo.ts`, `session/autosave.test.ts` | covers: FU-AC-19, 20 | check: `npx vitest run src/farm/ui/session` | opus
- [x] FUS4 Probe and DEV handle | `session/probe.ts`, `dev.ts`, `dev.test.ts` | covers: FU-AC-22 (shape, in Node with a fake window) | check: `npx vitest run src/farm/ui/dev.test.ts` | opus

farm-ui-input (opus)
- [x] FUI1 Bindings, labels, router with held-key to `move` | `input/bindings.ts`, `input/router.ts`, tests | covers: FU-AC-4..6 | check: `npx vitest run src/farm/ui/input` | opus
- [x] FUI2 Camera maths | `camera.ts`, `camera.test.ts` | covers: FU-AC-10..12 | check: `npx vitest run src/farm/ui/camera.test.ts` | opus
- [x] FUI3 Target, context action, mouse mapper | `target.ts`, `input/mouse.ts`, tests | covers: FU-AC-7..9 | check: `npx vitest run src/farm/ui/target.test.ts src/farm/ui/input` | opus
- [x] FUI4 DOM key binder (blur, visibility, text fields, listeners removed on dispose) | `input/keys-dom.ts` | covers: FU-AC-5, 6 (DOM part) | check: `npx tsc --noEmit` | opus

farm-ui-hud (opus)
- [x] FUH1 Snapshot, gate, hint | `hud/snapshot.ts`, `hud/hint.ts`, tests | covers: FU-AC-31, 32 | check: `npx vitest run src/farm/ui/hud` | opus
- [x] FUH2 HUD components: clock nodes, gold, energy, hotbar, hint, toast, save warning | `hud/Hud.tsx`, `hud/Hotbar.tsx` | covers: FU-AC-36 | check: `npx tsc --noEmit` | opus
- [x] FUH3 Inventory panel and pick reducer | `panels/inventory-pick.ts`, `panels/InventoryPanel.tsx`, test | covers: FU-AC-33 | check: `npx vitest run src/farm/ui/panels` | opus
- [x] FUH4 Shop and shipping panels with pure rows | `panels/rows.ts`, `panels/ShopPanel.tsx`, `panels/ShippingPanel.tsx`, test | covers: FU-AC-34 | check: `npx vitest run src/farm/ui/panels` | opus
- [x] FUH5 Summary, pause, sleep, controls, room strip, waiting banner, ended | `panels/summarize.ts`, `panels/*.tsx`, test | covers: FU-AC-35 | check: `npx vitest run src/farm/ui/panels` | opus

farm-ui-shell (opus)
- [x] FUX1 Nav reducer, messages, dev seed | `nav.ts`, `messages.ts`, `dev-seed.ts`, tests | covers: FU-AC-1..3 | check: `npx vitest run src/farm/ui/nav.test.ts src/farm/ui/messages.test.ts` | opus
- [x] FUX2 Page, entry, App skeleton, menu and confirmNew with load states | `farm/index.html`, `main.tsx`, `App.tsx`, `style.css`, `screens/MenuScreen.tsx` | covers: FU-AC-37 | check: `npm run build` | opus
- [x] FUX3 FarmView, play screen, frame loop, pause wiring, pagehide save | `FarmView.tsx`, `screens/PlayScreen.tsx`, `screens/play-loop.ts` | covers: FU-AC-29, 30, 40, 41 | check: `npx tsc --noEmit` | opus
- [x] FUX4 Co-op entry, room strip wiring, ended | `screens/CoopScreen.tsx` | covers: FU-AC-42 | check: `npx tsc --noEmit` | opus
- [x] FUX5 Browser playtest script (farm-playtest agent) | `playtest/farm/solo.mjs` | covers: FU-AC-22, 23, 29, 30, 36..42 | check: `node playtest/farm/solo.mjs` | sonnet

## Assumptions

1. The play canvas fills the play screen and the HUD floats over it, so the camera uses the whole screen; the design phase may change placement only (rule 15).
2. The camera follows hard with no smoothing or deadzone: at an integer zoom any smoothing makes sub-pixel shimmer, and the map is small.
3. Inventory, shop, shipping and sleep prompt do not pause solo, as the brief says; only the pause menu, its Controls, the summary and a hidden tab do.
4. A `dayEnded` pauses solo inside the session, so a high time scale never runs past a summary.
5. A tile out of reach under the mouse is shown with `highlight.far` and never targeted.
6. Names in the canvas use a PixiJS v8 dynamic `BitmapText`; tet's no-text rule does not apply here.
7. `farm.save.backup` keeps only the latest replaced or unreadable save.
8. Holding Space or E repeats only onto a tile (and, for Space, a slot) not acted on yet in that hold and only when the action would succeed (rule 7.9), so standing still with a key held spends no energy; walking with Space held does spend energy on every new tile, which is the point. Held mouse buttons do not repeat.
9. Asleep players are drawn hidden (they are inside the house).

## Out of scope

Audio and the map panel are now in: [clearing.md](clearing.md) rules 8 and 9.

Rebinding, gamepad, touch, audio, settings screen, multiple save slots, save export or import, zoom setting, chat, emotes, minimap, tooltips beyond the hint line, localisation, analytics.

## Open questions and gaps

None open. Resolved at sign-off (2026-12-19):

1. `src/farm/protocol/session.ts` (`FarmSession`, `LocalAction`, `SessionStatus`) is owned by the protocol group (sync.md rule 12, task FP1).
2. The status field is `savedAt` (sync.md rule 12). There is no save-failure field: in solo `saveFailed()` reports it; in co-op the shell passes `storeSave` to the session, so the shell knows when its own write failed.
3. Only the host stores co-op snapshots (sync.md rule 12.6). A guest's own solo save is never touched.
4. `status().reason` is already the player-facing text (`REASON_TEXT`, sync.md rule 14.4). The join-code check is `normalizeRoomCode` of the protocol (sync.md rule 4.2). The co-op name is sent as typed after `normalizeName`; the server cleans it again.
5. Accepted: `KeyI` only opens the inventory and focus returns to `body`.
6. Accepted: 4 growth stages (the engine).
7. The playtest scripts belong to the farm-playtest agent (sonnet), not to the shell group (rule 13).
8. Done: `eslint.config.js` (`local/boundaries`) keeps `react` under `src/farm/ui/`, `App.tsx` and `main.tsx`, and `pixi.js` under `src/farm/render/`.
