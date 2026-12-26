import type { ClearKind, GameEvent } from '../engine/types.ts'

// Pure effect logic (specs/tet/ui.md rule 6): flash pool, shake triggers and offsets, reduced motion.
// No Pixi import. Time is `real now` in ms, passed in by the caller.

export const FLASH_MS = 160
export const FLASH_PEAK = 1.0
export const FLASH_PEAK_REDUCED = 0.35
export const FLASH_POOL = 8

const QUAD_AMPLITUDE = 0.14
const QUAD_MS = 200
const TSPIN_AMPLITUDE = 0.1
const TSPIN_MS = 160
const SHAKE_X_TURNS = 3 // sin(6 * PI * p) = 3 full turns
const SHAKE_Y_TURNS = 4 // cos(8 * PI * p) = 4 full turns

export type ShakeKind = 'quad' | 'tspin'

export interface ShakeOffset {
  dx: number
  dy: number
}

/** Flash alpha at `nowMs` for a flash that started at `startMs`; 0 once it is over. */
export function flashAlpha(startMs: number, nowMs: number, reduced: boolean): number {
  const p = (nowMs - startMs) / FLASH_MS
  if (p >= 1) return 0
  const q = 1 - Math.max(0, p)
  return (reduced ? FLASH_PEAK_REDUCED : FLASH_PEAK) * q * q
}

export function shakeAmplitude(kind: ShakeKind, cellPx: number): number {
  return Math.round((kind === 'quad' ? QUAD_AMPLITUDE : TSPIN_AMPLITUDE) * cellPx)
}

function shakeDuration(kind: ShakeKind): number {
  return kind === 'quad' ? QUAD_MS : TSPIN_MS
}

/** Integer offset of a shake; exactly (0, 0) at and after `durationMs`. Writes into `out`. */
export function shakeOffset(
  amplitude: number,
  durationMs: number,
  elapsedMs: number,
  out: ShakeOffset,
): ShakeOffset {
  const p = elapsedMs / durationMs
  if (p >= 1 || p < 0) {
    out.dx = 0
    out.dy = 0
    return out
  }
  const decay = amplitude * (1 - p)
  // "+ 0" turns -0 into 0.
  out.dx = Math.round(decay * Math.sin(2 * SHAKE_X_TURNS * Math.PI * p)) + 0
  out.dy = Math.round(decay * Math.cos(2 * SHAKE_Y_TURNS * Math.PI * p)) + 0
  return out
}

function shakeKindOf(clear: ClearKind): ShakeKind | null {
  if (clear === 'quad') return 'quad'
  if (clear.startsWith('tspin') || clear.startsWith('mini')) {
    // tspinZero and miniZero shake too (ui.md assumption 4).
    return 'tspin'
  }
  return null
}

export interface Effects {
  /** Read events of one frame; starts flashes and shakes. */
  handle(events: readonly GameEvent[], nowMs: number, cellPx: number): void
  setReducedMotion(reduced: boolean): void
  reset(): void
  /** Alpha of flash record i (0..FLASH_POOL-1) at `nowMs`; 0 when unused or finished. */
  flashAlphaAt(i: number, nowMs: number): number
  /** Board row y of flash record i. */
  flashRow(i: number): number
  /** Integer offset of the running shake at `nowMs`, written into `out`. */
  shakeAt(nowMs: number, out: ShakeOffset): ShakeOffset
  isShaking(nowMs: number): boolean
}

export function createEffects(): Effects {
  let reduced = false

  const flashActive: boolean[] = new Array<boolean>(FLASH_POOL).fill(false)
  const flashRows: number[] = new Array<number>(FLASH_POOL).fill(0)
  const flashStart: number[] = new Array<number>(FLASH_POOL).fill(0)
  let nextFlash = 0 // ring cursor: the slot after the newest is the oldest

  let shakeOn = false
  let shakeAmp = 0
  let shakeMs = 0
  let shakeStart = 0

  function startFlash(row: number, nowMs: number): void {
    const i = nextFlash
    nextFlash = (nextFlash + 1) % FLASH_POOL
    flashActive[i] = true
    flashRows[i] = row
    flashStart[i] = nowMs
  }

  function startShake(kind: ShakeKind, nowMs: number, cellPx: number): void {
    if (reduced) return
    const amp = shakeAmplitude(kind, cellPx)
    const ms = shakeDuration(kind)
    if (shakeOn) {
      const p = (nowMs - shakeStart) / shakeMs
      if (p < 1 && amp < shakeAmp * (1 - Math.max(0, p))) return
    }
    shakeOn = true
    shakeAmp = amp
    shakeMs = ms
    shakeStart = nowMs
  }

  return {
    handle(events, nowMs, cellPx) {
      for (let k = 0; k < events.length; k++) {
        const e = events[k]
        if (e.type === 'lineClear') {
          for (let j = 0; j < e.rows.length; j++) startFlash(e.rows[j], nowMs)
        } else if (e.type === 'lock') {
          const kind = shakeKindOf(e.clear)
          if (kind !== null) startShake(kind, nowMs, cellPx)
        }
      }
    },
    setReducedMotion(r) {
      reduced = r
      if (r) shakeOn = false
    },
    reset() {
      flashActive.fill(false)
      nextFlash = 0
      shakeOn = false
    },
    flashAlphaAt(i, nowMs) {
      return flashActive[i] ? flashAlpha(flashStart[i], nowMs, reduced) : 0
    },
    flashRow(i) {
      return flashRows[i]
    },
    shakeAt(nowMs, out) {
      if (!shakeOn) {
        out.dx = 0
        out.dy = 0
        return out
      }
      return shakeOffset(shakeAmp, shakeMs, nowMs - shakeStart, out)
    },
    isShaking(nowMs) {
      return shakeOn && nowMs - shakeStart < shakeMs
    },
  }
}
