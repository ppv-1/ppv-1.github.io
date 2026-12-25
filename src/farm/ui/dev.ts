// DEV handle for playtests (specs/farm/ui.md rule 12). Loaded only through a dynamic import guarded by
// `import.meta.env.DEV` in main.tsx, so a production bundle never contains this module or its name.
import {
  cachesOf,
  chestAt,
  blocks,
  CLEARING_TOOLS_ON,
  clockOf,
  COMPOST_ON,
  currentGoals,
  DECOR_ON,
  farmMinute,
  FISHING_ON,
  fixtureAt,
  foundCaches,
  HOME_W,
  isWalkable,
  LOG_ON,
  MACHINES_ON,
  machineState,
  MAP_H,
  MAP_W,
  msPerDay,
  msPerGameMinute,
  objectAt,
  ORCHARD_ON,
  OVERGROWTH_ON,
  PANTRY_ORDERS_ON,
  penCover,
  PENS_ON,
  SKILLS_ON,
  STOCK_ORDERS_ON,
  STORAGE_ON,
  tileAt,
  tileIndex,
  tileOfIndex,
  treeStage,
  UNITS_PER_TILE,
  WILD_SEEDS_ON,
  YEAR_GOALS_ON,
} from '../engine/index.ts'
import type { Clock, CropStage, Facing, FarmState, FieldObject, FishId, Machine, ObjectKind, OrchardTree, Pen, Player, Rarity, Season, TileXY, WildCropId, YearGoal } from '../engine/index.ts'
import type { SessionStatus } from '../protocol/session.ts'
import { farmAudio } from './audio/index.ts'
import type { SoundId } from './audio/index.ts'
import { devFarm } from './dev-seed.ts'
import type { DevFarm } from './dev-seed.ts'
import type { OverlayId, ScreenId } from './nav.ts'
import type { FishingGame } from './session/fishing.ts'
import type { Probe, ProbeCamera } from './session/probe.ts'
import { hudCommitCount, isSoloSession, probe } from './session/probe.ts'
import { MAX_TIME_SCALE, MIN_TIME_SCALE } from './session/solo.ts'
import { createSaveStore, loadName, STORAGE_KEYS } from './storage.ts'
import type { KeyValueStore } from './storage.ts'

export const DEV_HANDLE_KEY = '__farm'

export interface DevClock extends Clock {
  year: number
  season: Season
  day: number
  time: number
}

/** An open tile beside something, and the way to face it. */
export interface Stand extends TileXY {
  facing: Facing
}

export interface DevObject extends TileXY, FieldObject {
  /** Null when all four sides are blocked. */ stand: Stand | null
}

export interface DevMound extends TileXY {
  crop: WildCropId
  count: number
  found: boolean
  /** Null when all four sides are blocked. */ stand: Stand | null
}

export interface DevSwitches {
  overgrowth: boolean
  clearingTools: boolean
  wildSeeds: boolean
  storage: boolean
  pens: boolean
  orchard: boolean
  compost: boolean
  decor: boolean
  stockOrders: boolean
  fishing: boolean
  machines: boolean
  pantryOrders: boolean
  skills: boolean
  log: boolean
  yearGoals: boolean
}

/** A goal of the running year with what is done of it. */
export type DevGoal = YearGoal & { progress: number }

/** x and y are the top-left tile. */
export interface DevPen extends TileXY, Pen {
  /** Null when no tile beside it is open. */ stand: Stand | null
}

export interface DevTree extends TileXY, OrchardTree {
  stage: CropStage
  /** Null when all four sides are blocked. */ stand: Stand | null
}

export interface DevMachine extends TileXY, Machine {
  status: ReturnType<typeof machineState>
  /** Farm minutes; 0 unless busy. */ minutesLeft: number
  /** Null when all four sides are blocked. */ stand: Stand | null
}

/** Where to stand to face the water. */
export interface DevPonds {
  home: Stand | null
  far: Stand | null
}

export interface DevFishing extends Omit<FishingGame, 'caught'> {
  fish: FishId | null
  rarity: Rarity | null
}

/** The handle a playtest reads through `window`. Every getter returns a copy; the methods set a scene up. */
export interface DevHandle {
  readonly screen: ScreenId | null
  readonly overlay: OverlayId | null
  readonly mode: 'solo' | 'coop' | null
  readonly status: SessionStatus | null
  readonly state: FarmState | null
  readonly player: Player | null
  readonly clock: DevClock | null
  readonly camera: ProbeCamera | null
  readonly target: TileXY | null
  readonly timeScale: number
  readonly backend: string | null
  readonly renderCounts: unknown
  readonly hudCommits: number
  /** The last sound ids asked for, oldest first, also while muted (clearing.md rule 8.7). */
  readonly sounds: SoundId[]
  readonly switches: DevSwitches
  /** The seed mounds in the order of `cachesOf`; null without a session. */
  readonly mounds: DevMound[] | null
  /** Ascending tile; null without a session. */
  readonly pens: DevPen[] | null
  readonly trees: DevTree[] | null
  readonly machines: DevMachine[] | null
  readonly ponds: DevPonds | null
  /** [] with orders off; null without a session. */
  readonly goals: DevGoal[] | null
  /** Null when no line is out and no result shows. */
  readonly fishing: DevFishing | null
  /** RangeError unless an integer 1..1000; true when a solo session took it. */
  setTimeScale(n: number): boolean
  /** Nearest to the local player by steps, one that can be stood beside first; any kind when left out. */
  nearestObject(kind?: ObjectKind): DevObject | null
  /** Solo only: stands the local player on an open tile. */
  place(x: number, y: number, facing?: Facing): boolean
  /** Solo only: puts the local player to sleep on the spot, so the next frame ends the day. False while asleep or paused. */
  skipNight(): boolean
  /** Solo only: the line that is out bites in the next frame. */
  biteNow(): boolean
  /** Solo only: the clock jumps this many farm minutes, inside the day. */
  skipMinutes(n: number): boolean
  /** Solo only: the running farm jumps to winter's last day of this year, and nothing grows or withers in between. */
  lastDayOfYear(): boolean
  /** Menu only: replaces this browser's save with a new farm. Reload the page to see it in the menu. */
  writeFarm(options?: DevFarm): boolean
}

type DevMethod = 'setTimeScale' | 'nearestObject' | 'place' | 'skipNight' | 'biteNow' | 'skipMinutes' | 'lastDayOfYear' | 'writeFarm'

const SIDES: readonly { dx: number; dy: number; facing: Facing }[] = [
  { dx: 0, dy: 1, facing: 'up' },
  { dx: 0, dy: -1, facing: 'down' },
  { dx: 1, dy: 0, facing: 'left' },
  { dx: -1, dy: 0, facing: 'right' },
]

function copy<T>(value: T): T {
  return structuredClone(value)
}

function isOpen(state: FarmState, x: number, y: number): boolean {
  const terrain = tileAt(x, y)
  if (terrain === null || !isWalkable(terrain)) return false
  const tile = tileIndex(x, y)
  return objectAt(state, tile) === null && chestAt(state, tile) === null && !blocks(fixtureAt(state, tile))
}

function standBeside(state: FarmState, { x, y }: TileXY): Stand | null {
  const side = SIDES.find(({ dx, dy }) => isOpen(state, x + dx, y + dy))
  return side === undefined ? null : { x: x + side.dx, y: y + side.dy, facing: side.facing }
}

function moundsOf(state: FarmState): DevMound[] {
  if (!WILD_SEEDS_ON) return []
  const found = new Set(foundCaches(state).map((cache) => cache.tile))
  return cachesOf(state.seed).map(({ tile, crop, count }) => {
    const at = tileOfIndex(tile)
    return { ...at, crop, count, found: found.has(tile), stand: standBeside(state, at) }
  })
}

function pensOf(state: FarmState): DevPen[] {
  if (!PENS_ON) return []
  return Object.entries(state.pens).map(([key, pen]) => {
    const stands = penCover(Number(key)).map((tile) => standBeside(state, tileOfIndex(tile)))
    return { ...tileOfIndex(Number(key)), ...copy(pen), stand: stands.find((stand) => stand !== null) ?? null }
  })
}

function treesOf(state: FarmState): DevTree[] {
  if (!ORCHARD_ON) return []
  return Object.entries(state.trees).map(([key, tree]) => {
    const at = tileOfIndex(Number(key))
    return { ...at, ...tree, stage: treeStage(tree), stand: standBeside(state, at) }
  })
}

function machinesOf(state: FarmState): DevMachine[] {
  if (!MACHINES_ON) return []
  return Object.entries(state.machines).map(([key, machine]) => {
    const at = tileOfIndex(Number(key))
    const status = machineState(state, machine)
    const minutesLeft = status === 'busy' && machine.load !== null ? machine.load.readyAt - farmMinute(state) : 0
    return { ...at, ...copy(machine), status, minutesLeft, stand: standBeside(state, at) }
  })
}

/** The first water tile of each pond, row by row, that has open ground beside it. */
function pondsOf(state: FarmState): DevPonds {
  const ponds: DevPonds = { home: null, far: null }
  for (let tile = 0; tile < MAP_W * MAP_H; tile++) {
    const at = tileOfIndex(tile)
    if (tileAt(at.x, at.y) === 'water') ponds[at.x < HOME_W ? 'home' : 'far'] ??= standBeside(state, at)
  }
  return ponds
}

function goalsOf(state: FarmState): DevGoal[] {
  if (!YEAR_GOALS_ON) return []
  return currentGoals(state).map((goal, i) => ({ ...goal, progress: state.goals.progress[i] ?? 0 }))
}

function fishingOf({ caught, ...game }: FishingGame): DevFishing {
  return { ...copy(game), fish: caught?.fish ?? null, rarity: caught?.fish == null ? null : caught.rarity }
}

function nearestObject(state: FarmState, player: Player, kind?: ObjectKind): DevObject | null {
  const px = Math.floor(player.x / UNITS_PER_TILE)
  const py = Math.floor(player.y / UNITS_PER_TILE)
  let best: DevObject | null = null
  let bestSteps = Infinity
  for (let tile = 0; tile < MAP_W * MAP_H; tile++) {
    const object = objectAt(state, tile)
    if (object === null || (kind !== undefined && object.kind !== kind)) continue
    const at = tileOfIndex(tile)
    const stand = standBeside(state, at)
    // Past every reachable one when nobody can stand beside it.
    const steps = Math.abs(at.x - px) + Math.abs(at.y - py) + (stand === null ? MAP_W + MAP_H : 0)
    if (steps >= bestSteps) continue
    best = { ...at, kind: object.kind, hp: object.hp, stand }
    bestSteps = steps
  }
  return best
}

export function createDevHandle(
  source: Probe,
  commits: () => number = hudCommitCount,
  storage: () => KeyValueStore = () => window.localStorage,
): DevHandle {
  const getters: Record<Exclude<keyof DevHandle, DevMethod>, () => unknown> = {
    screen: () => source.screen,
    overlay: () => source.overlay,
    mode: () => source.session?.mode ?? null,
    status: () => (source.session === null ? null : copy(source.session.status())),
    state: () => (source.session === null ? null : copy(source.session.state())),
    player: () => {
      const session = source.session
      if (session === null) return null
      const player = session.state().players[session.playerId]
      return player === undefined ? null : copy(player)
    },
    clock: () => {
      if (source.session === null) return null
      const state = source.session.state()
      return { ...clockOf(state), year: state.year, season: state.season, day: state.day, time: state.time }
    },
    camera: () => (source.camera === null ? null : copy(source.camera)),
    target: () => (source.target === null ? null : copy(source.target)),
    timeScale: () => (source.session !== null && isSoloSession(source.session) ? source.session.timeScale() : 1),
    backend: () => source.renderer?.backend ?? null,
    renderCounts: () => (source.renderer === null ? null : copy(source.renderer.debugCounts())),
    hudCommits: () => commits(),
    sounds: () => farmAudio.asked(),
    switches: () => ({
      overgrowth: OVERGROWTH_ON,
      clearingTools: CLEARING_TOOLS_ON,
      wildSeeds: WILD_SEEDS_ON,
      storage: STORAGE_ON,
      pens: PENS_ON,
      orchard: ORCHARD_ON,
      compost: COMPOST_ON,
      decor: DECOR_ON,
      stockOrders: STOCK_ORDERS_ON,
      fishing: FISHING_ON,
      machines: MACHINES_ON,
      pantryOrders: PANTRY_ORDERS_ON,
      skills: SKILLS_ON,
      log: LOG_ON,
      yearGoals: YEAR_GOALS_ON,
    }),
    mounds: () => (source.session === null ? null : moundsOf(source.session.state())),
    pens: () => (source.session === null ? null : pensOf(source.session.state())),
    trees: () => (source.session === null ? null : treesOf(source.session.state())),
    machines: () => (source.session === null ? null : machinesOf(source.session.state())),
    goals: () => (source.session === null ? null : goalsOf(source.session.state())),
    ponds: () => (source.session === null ? null : pondsOf(source.session.state())),
    fishing: () => (source.fishing == null ? null : fishingOf(source.fishing)),
  }
  const methods: Pick<DevHandle, DevMethod> = {
    setTimeScale(n) {
      if (!Number.isInteger(n) || n < MIN_TIME_SCALE || n > MAX_TIME_SCALE) {
        throw new RangeError(`time scale must be an integer ${MIN_TIME_SCALE}..${MAX_TIME_SCALE}`)
      }
      const session = source.session
      if (session === null || !isSoloSession(session)) return false
      session.setTimeScale(n)
      return true
    },
    nearestObject(kind) {
      const session = source.session
      const player = session?.state().players[session.playerId]
      return session === null || player === undefined ? null : nearestObject(session.state(), player, kind)
    },
    place(x, y, facing = 'down') {
      const session = source.session
      if (session === null || !isSoloSession(session)) return false
      const state = session.state()
      const player = state.players[session.playerId]
      if (player === undefined || player.asleep || !isOpen(state, x, y)) return false
      // With `skipNight`, `biteNow`, `skipMinutes` and `lastDayOfYear` the only write to a running farm outside the engine: no intent jumps, and a replay of the log cannot show it.
      const half = UNITS_PER_TILE / 2
      Object.assign(player, { x: x * UNITS_PER_TILE + half, y: y * UNITS_PER_TILE + half, facing, moveX: 0, moveY: 0 })
      return true
    },
    skipNight() {
      const session = source.session
      if (session === null || !isSoloSession(session) || session.isPaused()) return false
      const player = session.state().players[session.playerId]
      if (player === undefined || player.asleep) return false
      Object.assign(player, { asleep: true, moveX: 0, moveY: 0, run: false })
      return true
    },
    biteNow() {
      const session = source.session
      if (session === null || !isSoloSession(session)) return false
      const state = session.state()
      const line = state.players[session.playerId]?.line ?? null
      if (line === null || line.biteAt <= state.clockMs) return false
      line.biteAt = state.clockMs
      return true
    },
    skipMinutes(n) {
      const session = source.session
      if (session === null || !isSoloSession(session) || session.isPaused() || !Number.isInteger(n) || n < 1) return false
      const state = session.state()
      const clockMs = state.clockMs + n * msPerGameMinute(state.settings)
      if (clockMs >= msPerDay(state.settings)) return false
      // Only the clock of the day: `time` stamps the intents that already wait.
      Object.assign(state, { clockMs })
      return true
    },
    lastDayOfYear() {
      const session = source.session
      if (session === null || !isSoloSession(session) || session.isPaused()) return false
      const state = session.state()
      Object.assign(state, { season: 'winter', day: state.settings.seasonDays })
      // The board changes with the season.
      state.orders.progress.fill(0)
      return true
    },
    writeFarm(options = {}) {
      if (source.session !== null) return false
      const kv = storage()
      const playerId = kv.getItem(STORAGE_KEYS.playerKey)
      const save = playerId === null ? null : devFarm(options, playerId, loadName(kv))
      return save !== null && createSaveStore(kv).write(save)
    },
  }
  const descriptors: PropertyDescriptorMap = {}
  for (const [name, get] of Object.entries(getters)) descriptors[name] = { get, enumerable: true }
  for (const [name, value] of Object.entries(methods)) descriptors[name] = { value, enumerable: true }
  return Object.freeze(Object.defineProperties({}, descriptors)) as DevHandle
}

/** Non-writable and non-configurable, so assigning to it later changes nothing. */
export function installDevHandle(
  target: object,
  source: Probe = probe,
  commits?: () => number,
  storage?: () => KeyValueStore,
): DevHandle {
  const handle = createDevHandle(source, commits, storage)
  Object.defineProperty(target, DEV_HANDLE_KEY, { value: handle, writable: false, configurable: false, enumerable: false })
  return handle
}

if (typeof window !== 'undefined') installDevHandle(window)
