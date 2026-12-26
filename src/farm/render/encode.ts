// Plot and crop diffing (ui.md rule 5.7). Pure: reads the state, writes only the caller's arrays.
import { MAP_H, MAP_W, RARITIES, cropStage, farmMinute, machineAt, machineState, rarityOf } from '../engine/index.ts'
import { fixtureTiles } from '../engine/fixtures.ts'
import type { FarmState, Machine, ObjectKind } from '../engine/index.ts'
import { COMPOST_KINDS, CROP_LIST, CROP_STAGE_COUNT, MACHINE_BUSY_FRAMES } from './sprites.ts'

/** Game minutes each busy picture stands: two slow frames (pantry.md rule 7.3). */
export const BUSY_FRAME_MINUTES = 2
export const FIELD_TILES = MAP_W * MAP_H
export const PLOT_NONE = 0
export const PLOT_DRY = 1
export const PLOT_WET = 2
export const CROP_NONE = 0
export const CROP_WITHERED = 1 + CROP_LIST.length * CROP_STAGE_COUNT
const KEYS: readonly string[] = Array.from({ length: FIELD_TILES }, (_, i) => String(i))
const CROP_INDEX: Readonly<Record<string, number>> = Object.fromEntries(CROP_LIST.map((c, i) => [c, i]))

export interface FieldCodes {
  plots: Uint8Array
  crops: Uint8Array
  /** Index in RARITIES of the crop standing on the tile; 0 (common) for none. */
  rarities: Uint8Array
  /** 0 none, else 1 + index in COMPOST_KINDS. */
  composts: Uint8Array
  changed: Uint16Array
  /** Tiles that held a plot at the last call. */
  used: Set<number>
  /** False until the first call, which reports every tile. */
  primed: boolean
}

export function createFieldCodes(): FieldCodes {
  return {
    plots: new Uint8Array(FIELD_TILES),
    crops: new Uint8Array(FIELD_TILES),
    rarities: new Uint8Array(FIELD_TILES),
    composts: new Uint8Array(FIELD_TILES),
    changed: new Uint16Array(FIELD_TILES),
    used: new Set(),
    primed: false,
  }
}

/**
 * Updates the codes from the state and writes the indices of tiles whose plot, crop, rarity or compost code changed to
 * `codes.changed`, ascending. Returns how many. The first call after creation reports every tile. Later calls visit
 * only the plots and the tiles that held one before, never the whole map.
 */
export function encodeField(state: Readonly<FarmState>, codes: FieldCodes): number {
  const { plots, crops, rarities, composts, changed, used } = codes
  let n = 0
  const write = (i: number, pc: number, cc: number, rc: number, mc: number): void => {
    if (plots[i] === pc && crops[i] === cc && rarities[i] === rc && composts[i] === mc) return
    plots[i] = pc
    crops[i] = cc
    rarities[i] = rc
    composts[i] = mc
    changed[n++] = i
  }
  for (const i of used) {
    if (state.plots[KEYS[i]]) continue
    used.delete(i)
    write(i, PLOT_NONE, CROP_NONE, 0, 0)
  }
  for (const key in state.plots) {
    const i = Number(key)
    const plot = state.plots[key]
    if (KEYS[i] !== key || !plot) continue
    let cc = CROP_NONE
    let rc = 0
    const crop = plot.crop
    if (crop) {
      const k = CROP_INDEX[crop.kind]
      if (k !== undefined) {
        cc = crop.withered ? CROP_WITHERED : 1 + k * CROP_STAGE_COUNT + cropStage(crop)
        if (!crop.withered) rc = RARITIES.indexOf(rarityOf(crop))
      }
    }
    used.add(i)
    write(i, plot.watered ? PLOT_WET : PLOT_DRY, cc, rc, plot.compost ? 1 + COMPOST_KINDS.indexOf(plot.compost) : 0)
  }
  if (!codes.primed) {
    codes.primed = true
    for (let i = 0; i < FIELD_TILES; i++) changed[i] = i
    return FIELD_TILES
  }
  changed.subarray(0, n).sort()
  return n
}

/** How a machine looks now. The busy frame follows the farm minute, so no machine has a timer; -1 is not busy. */
export function machineLook(state: Readonly<FarmState>, machine: Machine, reduced: boolean): { busy: number; done: boolean; rarity: number } {
  const is = machineState(state, machine)
  const busy = is !== 'busy' ? -1 : reduced ? 0 : Math.floor(farmMinute(state) / BUSY_FRAME_MINUTES) % MACHINE_BUSY_FRAMES
  const done = is === 'done'
  return { busy, done, rarity: done ? RARITIES.indexOf(machine.load?.rarity ?? 'common') : 0 }
}

export interface ThingCodes {
  /** Object marks seen at the last call: null is a cleared tile. */
  marks: Map<string, ObjectKind | null>
  chests: Set<string>
  /** Tiles with a fixture, with the decor id, or '' for a pen or tree. */
  fixtures: Map<number, string>
  /** The look of each machine at the last call. */
  machines: Map<number, string>
}

export function createThingCodes(): ThingCodes {
  return { marks: new Map(), chests: new Set(), fixtures: new Map(), machines: new Map() }
}

/**
 * The tiles whose object mark, chest, fixture or machine picture differs from the last call (clearing.md rule 2.4): walks only
 * `state.objects`, `state.chests`, the fixtures and what they held before. A mark that vanished (a refused prediction)
 * counts. A changed fixture reports its four neighbours too: fences and gates are drawn by what stands beside them.
 */
export function encodeThings(state: Readonly<FarmState>, codes: ThingCodes, reduced = false): number[] {
  const { marks, chests, fixtures } = codes
  const changed: number[] = []
  for (const key in state.objects) {
    const kind = state.objects[key]?.kind ?? null
    if (marks.get(key) === kind) continue
    marks.set(key, kind)
    changed.push(Number(key))
  }
  for (const key of marks.keys()) {
    if (Object.hasOwn(state.objects, key)) continue
    marks.delete(key)
    changed.push(Number(key))
  }
  for (const key in state.chests) {
    if (chests.has(key)) continue
    chests.add(key)
    changed.push(Number(key))
  }
  for (const key of chests) {
    if (Object.hasOwn(state.chests, key)) continue
    chests.delete(key)
    changed.push(Number(key))
  }
  const standing = new Set(fixtureTiles(state))
  const touch = (i: number): void => {
    changed.push(i)
    for (const n of [i - MAP_W, i + MAP_W, i % MAP_W > 0 ? i - 1 : -1, i % MAP_W < MAP_W - 1 ? i + 1 : -1]) {
      if (n >= 0 && n < FIELD_TILES) changed.push(n)
    }
  }
  for (const i of standing) {
    const id = state.decor[String(i)] ?? ''
    if (fixtures.get(i) === id) continue
    fixtures.set(i, id)
    touch(i)
  }
  for (const i of fixtures.keys()) {
    if (standing.has(i)) continue
    fixtures.delete(i)
    touch(i)
  }
  for (const key in state.machines) {
    const i = Number(key)
    const machine = machineAt(state, i)
    if (!machine) continue
    const { busy, done, rarity } = machineLook(state, machine, reduced)
    const look = `${machine.kind},${busy},${done},${rarity}`
    if (codes.machines.get(i) === look) continue
    codes.machines.set(i, look)
    changed.push(i)
  }
  // A tree or pen that took the machine's tile leaves the fixture id as it was.
  for (const i of codes.machines.keys()) {
    if (Object.hasOwn(state.machines, String(i))) continue
    codes.machines.delete(i)
    changed.push(i)
  }
  return changed
}
