// Timing, pooling and event intake of tile effects and tool-use frames (ui.md rule 5.5). Pure: no Pixi, no clock;
// `nowMs` always comes from the caller.
import { cacheAt, MAP_W, MAX_PLAYERS, OBJECTS, SWATH_WIDTH } from '../engine/index.ts'
import type { GameEvent, TileXY } from '../engine/index.ts'

export const EFFECT_MS = 400
/** Four players with the widest basket, each harvesting twice within EFFECT_MS. */
export const MAX_EFFECTS = 2 * MAX_PLAYERS * Math.max(...SWATH_WIDTH)
export const WALK_FRAME_MS = 120
/** A hit object jumps 1 art px to one side and back every step (clearing.md rule 10.3). */
export const SHAKE_STEP_MS = 50
/** The seed a wild crop gives back rises this many art px beside its produce. */
export const SEED_BACK_DX = 8

export function shakeOffset(ageMs: number): number {
  return Math.floor(ageMs / SHAKE_STEP_MS) % 2 === 0 ? 1 : -1
}
/** Wind-up, strike, settle (art.md manifest). */
export const USE_FRAME_MS: readonly number[] = [90, 120, 150]
const WALK_FRAMES = 4

/** One glimmer takes this long, real ms; each tile starts at its own point so the field does not pulse as one. */
export const TWINKLE_MS = 2400
const TWINKLE_LOW = 0.7
const TWINKLE_PHASE_MS = 370

/** Alpha of a marker at `nowMs`: between TWINKLE_LOW and 1; exactly 1 when `reduced`. */
export function twinkleAlpha(tile: number, nowMs: number, reduced: boolean): number {
  if (reduced) return 1
  const wave = (Math.sin(((nowMs + tile * TWINKLE_PHASE_MS) / TWINKLE_MS) * 2 * Math.PI) + 1) / 2
  return TWINKLE_LOW + (1 - TWINKLE_LOW) * wave
}

export type EffectKind = 'harvest' | 'reject'

export interface EffectRecord {
  active: boolean
  kind: EffectKind
  tx: number
  ty: number
  /** Item id for a harvest pop, '' for a reject. */ item: string
  startMs: number
  /** Art px to the right of the tile centre. */ dx: number
}

export interface Effects {
  readonly records: EffectRecord[]
  /** Real ms at which each player's current tool-use animation began. */
  readonly useStarts: Map<string, number>
  /** Real ms at which the object on a tile index was last hit. */
  readonly shakes: Map<number, number>
}

export function createEffects(): Effects {
  return {
    records: Array.from({ length: MAX_EFFECTS }, () => ({
      active: false,
      kind: 'harvest' as EffectKind,
      tx: 0,
      ty: 0,
      item: '',
      startMs: 0,
      dx: 0,
    })),
    useStarts: new Map(),
    shakes: new Map(),
  }
}

/** 0 at the start to 1 at the end; null when the record is not running at `nowMs`. */
export function effectProgress(rec: EffectRecord, nowMs: number): number | null {
  if (!rec.active) return null
  const age = nowMs - rec.startMs
  if (age < 0) return 0
  if (age >= EFFECT_MS) return null
  return age / EFFECT_MS
}

export function activeEffectCount(fx: Effects, nowMs: number): number {
  let n = 0
  for (const r of fx.records) if (effectProgress(r, nowMs) !== null) n++
  return n
}

/** Takes a free or finished slot, else recycles the oldest running one. */
function spawn(fx: Effects, nowMs: number): EffectRecord {
  let pick = fx.records[0]
  for (const r of fx.records) {
    if (effectProgress(r, nowMs) === null) {
      pick = r
      break
    }
    if (r.startMs < pick.startMs) pick = r
  }
  pick.active = true
  return pick
}

/** Frame of the use animation: 0..2 while running, -1 when over or never started. */
export function useFrameAt(startMs: number | undefined, nowMs: number): number {
  if (startMs === undefined) return -1
  let age = nowMs - startMs
  if (age < 0) return -1
  for (let i = 0; i < USE_FRAME_MS.length; i++) {
    if (age < USE_FRAME_MS[i]) return i
    age -= USE_FRAME_MS[i]
  }
  return -1
}

export function useFrame(fx: Effects, playerId: string, nowMs: number): number {
  return useFrameAt(fx.useStarts.get(playerId), nowMs)
}

/** Walk frame 0..3 (a 120 ms step). */
export function walkFrame(nowMs: number): number {
  return Math.floor(nowMs / WALK_FRAME_MS) % WALK_FRAMES
}

export interface IngestContext {
  localPlayerId: string
  /** The rejected event carries no tile (a gap in the engine types); the tile the player aimed at stands in. */
  target: TileXY | null
  nowMs: number
  /** The farm's seed: it says what a seed cache drops. */
  seed: number
}

/** An item icon rising from a tile. */
function pop(fx: Effects, nowMs: number, tx: number, ty: number, item: string, dx = 0): void {
  const r = spawn(fx, nowMs)
  r.kind = 'harvest'
  r.tx = tx
  r.ty = ty
  r.item = item
  r.startMs = nowMs
  r.dx = dx
}

/**
 * Reads the events since the last render. Only `harvested`, `collected`, a `reeled` with a fish, a removing `objectHit` and a local `rejected`
 * useItem/harvest create effect records; an `objectHit` that leaves the object shakes it. Tool events start the
 * use animation of their player.
 */
export function ingestEvents(fx: Effects, events: readonly GameEvent[], ctx: IngestContext): void {
  for (const e of events) {
    switch (e.type) {
      case 'tilled':
      case 'watered':
      case 'planted':
      case 'cleared':
      case 'channelLaid':
      case 'channelLifted':
      case 'chestPlaced':
      case 'chestLifted':
      case 'placed':
      case 'lifted':
      case 'fed':
      case 'tended':
      case 'composted':
      case 'lineCast':
      case 'machineLoaded':
        fx.useStarts.set(e.playerId, ctx.nowMs)
        break
      case 'objectHit': {
        fx.useStarts.set(e.playerId, ctx.nowMs)
        const tile = e.ty * MAP_W + e.tx
        if (e.left > 0) {
          fx.shakes.set(tile, ctx.nowMs)
          break
        }
        fx.shakes.delete(tile)
        const cache = e.kind === 'cache' ? cacheAt(ctx.seed, tile) : null
        const drop = cache ? `${cache.crop}Seed` : OBJECTS[e.kind].drop
        if (drop) pop(fx, ctx.nowMs, e.tx, e.ty, `item.${drop}`)
        break
      }
      case 'harvested':
        fx.useStarts.set(e.playerId, ctx.nowMs)
        pop(fx, ctx.nowMs, e.tx, e.ty, `item.${e.crop}`)
        if (e.seedBack) pop(fx, ctx.nowMs, e.tx, e.ty, `item.${e.crop}Seed`, SEED_BACK_DX)
        break
      case 'collected':
        fx.useStarts.set(e.playerId, ctx.nowMs)
        pop(fx, ctx.nowMs, e.tx, e.ty, `item.${e.item}`)
        break
      case 'reeled':
        if (e.fish) pop(fx, ctx.nowMs, e.tx, e.ty, `item.${e.fish}`)
        break
      case 'rejected':
        if (e.playerId === ctx.localPlayerId && (e.intent === 'useItem' || e.intent === 'harvest') && ctx.target) {
          const r = spawn(fx, ctx.nowMs)
          r.kind = 'reject'
          r.tx = ctx.target.x
          r.ty = ctx.target.y
          r.item = ''
          r.startMs = ctx.nowMs
          r.dx = 0
        }
        break
      default:
        break
    }
  }
}
