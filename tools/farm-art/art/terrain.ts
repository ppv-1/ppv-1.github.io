// Ground, path, water, shore, tree, fence and tilled soil. Light comes from the top-left (design brief section 4).
import { art, assemble, blank, fill, flipX, put, rows, stamp, type Canvas } from '../canvas.ts'
import { CHANNEL_PARTS } from '../manifest.ts'
import type { Drawing } from '../sprite.ts'

const T = 16

/** A grass tuft: lit blade tip, two blades, shadow to the lower right. */
function tuft(c: Canvas, x: number, y: number): void {
  put(c, x, y, 'v')
  put(c, x - 1, y + 1, 'l')
  put(c, x, y + 1, 'l')
  put(c, x + 1, y + 1, 'G')
}

function ground(tufts: readonly [number, number][], specks: readonly [number, number][], lights: readonly [number, number][]): string[] {
  const c = blank(T, T, 'g')
  for (const [x, y] of specks) put(c, x, y, 'G')
  for (const [x, y] of lights) put(c, x, y, 'l')
  for (const [x, y] of tufts) tuft(c, x, y)
  return rows(c)
}

const GROUND: Drawing = [
  ground(
    [[3, 2], [11, 4], [6, 9], [13, 11], [2, 13]],
    [[8, 6], [1, 7], [14, 1], [9, 14], [5, 4]],
    [[10, 8], [15, 6], [0, 11], [7, 13]],
  ),
  ground(
    [[5, 1], [13, 7], [2, 8], [9, 12], [14, 14]],
    [[11, 2], [6, 5], [4, 14], [12, 10], [0, 3]],
    [[8, 4], [1, 12], [15, 9], [6, 11]],
  ),
]

const TALL = 24

/**
 * Tall grass for one overgrown tile, 4 px past it on every side so that neighbours close into one mass. Rows of upright
 * blades of uneven height; the dark between them sets it off from the lawn. Blades end unevenly at the rim, so a patch
 * has a ragged edge. `seed` gives the second variant other blades.
 */
function tallGrass(seed: number): string[] {
  const c = blank(TALL, TALL)
  // [foot, inset] of each row, back to front. The outer rows are shorter, so a lone tile is rounded.
  const lines = [[7, 5], [10, 2], [13, 1], [16, 0], [19, 1], [22, 3]] as const
  lines.forEach(([foot, inset], row) => {
    for (let x = inset; x < TALL - inset; x++) {
      const pick = (Math.imul(x + 1, 0x9e3779b1) ^ Math.imul(row + 7 * seed + 1, 0x85ebca6b)) >>> 0
      const top = foot - 2 - (pick % 5)
      const low = foot + ((pick >>> 8) % 2)
      fill(c, x, top, 1, low - top + 1, 'G')
      if ((pick >>> 12) % 3 === 0) fill(c, x, top, 1, 3, 'g')
      if ((pick >>> 16) % 9 === 0) put(c, x, top, 'l')
    }
  })
  // Lawn-green blades between the dark ones, or a lone tile would read as a hole.
  for (const [x, y] of seed === 0 ? [[5, 8], [11, 4], [18, 6], [3, 14], [20, 12], [7, 19], [14, 20], [19, 18]] : [[4, 10], [9, 5], [16, 4], [20, 9], [3, 17], [10, 20], [16, 19], [21, 15]]) {
    fill(c, x, y, 1, 3, 'g')
    put(c, x + 1, y + 1, 'g')
    put(c, x, y, 'l')
  }
  return rows(c)
}

/** A pebble: lit top-left, dark bottom-right. */
function pebble(c: Canvas, x: number, y: number): void {
  stamp(c, x, y, ['it', 'tT'])
}

const PATH: Drawing = [
  (() => {
    const c = blank(T, T, 's')
    for (const [x, y] of [[2, 1], [9, 3], [14, 6], [5, 8], [11, 12], [1, 14], [7, 15], [13, 0]] as const) put(c, x, y, 'S')
    for (const [x, y] of [[6, 2], [12, 9], [3, 11], [15, 13], [8, 6]] as const) put(c, x, y, 'y')
    pebble(c, 3, 5)
    pebble(c, 12, 2)
    pebble(c, 8, 12)
    return rows(c)
  })(),
]

const WAVES: readonly [number, number][] = [[1, 2], [9, 5], [4, 9], [12, 12], [6, 14]]
const GLINTS: readonly [number, number][] = [[13, 2], [3, 6], [10, 10]]
const WAVE_SHIFT = 2

function water(frame: number): string[] {
  const c = blank(T, T, 'q')
  const dx = frame * WAVE_SHIFT
  for (const [x, y] of WAVES) {
    for (let i = 0; i < 3; i++) put(c, (x + dx + i) % T, y, 'a')
    for (let i = 1; i < 4; i++) put(c, (x + dx + i) % T, y + 1, 'Q')
  }
  for (const [x, y] of GLINTS) put(c, (x + T - dx) % T, y, 'f')
  return rows(c)
}

const WATER: Drawing = [water(0), water(1), water(2)]

const SHORE_N = art(T, T, [
  'gglggggggglggggg',
  'gGggggGgggggGggg',
  'SsSSSSSsSSSSSSsS',
  'QQQQQQQQQQQQQQQQ',
  '..ff....ff...ff.',
  '', '', '', '', '', '', '', '', '', '', '',
])

const SHORE_S = art(T, T, [
  '', '', '', '', '', '', '', '', '', '', '', '', '',
  '.ff....fff...ff.',
  'llgllllgllllglll',
  'gggggggggggggggg',
])

const SHORE_W = art(T, T, [
  'gGQ', 'gGQf', 'gGQf', 'gGQ', 'gGQ', 'gGQ.', 'gGQf', 'gGQf',
  'gGQ', 'gGQ', 'gGQ', 'gGQf', 'gGQf', 'gGQ', 'gGQ', 'gGQ',
])

const SHORE_E = art(T, T, [
  '.............flg', '.............flg', '..............lg', '..............lg',
  '.............flg', '.............flg', '..............lg', '..............lg',
  '..............lg', '.............flg', '.............flg', '..............lg',
  '..............lg', '..............lg', '.............flg', '.............flg',
])

const SHORE_NE = art(T, T, [
  '............fggg',
  '.............Sgg',
  '..............fS',
  '', '', '', '', '', '', '', '', '', '', '', '', '',
])

const SHORE_SE = art(T, T, [
  '', '', '', '', '', '', '', '', '', '', '', '', '',
  '..............fl',
  '.............flg',
  '............fggg',
])

/** Canopy clumps, back to front: centre x, centre y, radius. */
const CLUMPS: readonly [number, number, number][] = [
  [16, 8, 7],
  [10, 12, 6],
  [22, 12, 6],
  [16, 15, 7],
]

function tree(): string[] {
  const W = 2 * T
  const c = blank(W, W)
  const owner = new Array<number>(W * W).fill(-1)
  CLUMPS.forEach(([cx, cy, r], k) => {
    for (let y = 0; y < W; y++) {
      for (let x = 0; x < W; x++) {
        const dx = x + 0.5 - cx
        const dy = y + 0.5 - cy
        if (dx * dx + dy * dy > r * r) continue
        owner[y * W + x] = k
        const d = (dx + dy) / r
        put(c, x, y, d < -0.7 ? 'l' : d > 0.45 ? 'G' : 'g')
      }
    }
  })
  // A line of shade where a front clump overlaps a back one keeps the clumps readable.
  for (let y = 1; y < W; y++) {
    for (let x = 0; x < W; x++) {
      const k = owner[y * W + x]
      const above = owner[(y - 1) * W + x]
      if (k >= 0 && above >= 0 && above < k && (CLUMPS[k][1] - y) > 2) put(c, x, y - 1, 'G')
    }
  }
  for (const [x, y] of [[13, 3], [7, 8], [19, 8]] as const) put(c, x, y, 'v')
  // Trunk on the bottom-centre tile.
  for (let y = 21; y < 30; y++) stamp(c, 13, y, ['kbddDk'])
  stamp(c, 12, 30, ['kbdddDDk'])
  stamp(c, 12, 31, ['kkkkkkkk'])
  // Ink outline on the canopy's outer edge (tall prop rule).
  const filled = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < W && y < W && owner[y * W + x] >= 0
  for (let y = 0; y < 21; y++) {
    for (let x = 0; x < W; x++) {
      if (!filled(x, y) && (filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1))) put(c, x, y, 'k')
    }
  }
  return rows(c)
}

const FENCE_POST = art(T, T, [
  '', '',
  '......DDDD',
  '......DbbD',
  '......DbdD', '......DbdD', '......DbdD', '......DbdD', '......DbdD',
  '......DbdD', '......DbdD', '......DbdD', '......DbdD', '......DbdD',
  '......DDDD',
  '',
])

const FENCE_RAIL_E = art(T, T, [
  '', '', '', '', '', '',
  '..........bbbbbb',
  '..........DDDDDD',
  '', '',
  '..........bbbbbb',
  '..........DDDDDD',
  '', '', '', '',
])

const FENCE_RAIL_N = art(T, T, ['.......bd', '.......bd', '', '', '', '', '', '', '', '', '', '', '', '', '', ''])
const FENCE_RAIL_S = art(T, T, ['', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '.......bd'])

function tilled(base: string, ridge: string, sheen: boolean): string[] {
  const c = blank(T, T, base)
  for (const y of [4, 8, 12]) {
    fill(c, 1, y, T - 2, 1, ridge)
    for (const x of [3, 7, 12]) put(c, x, y - 1, base === 's' ? 'y' : 'S')
  }
  fill(c, 0, 0, T, 1, 'S')
  fill(c, 0, T - 1, T, 1, 'S')
  fill(c, 0, 0, 1, T, 'S')
  fill(c, T - 1, 0, 1, T, 'S')
  if (sheen) {
    for (const [x, y] of [[3, 2], [4, 2], [5, 1], [10, 6], [11, 6], [12, 5], [6, 10], [7, 10], [8, 9]] as const) put(c, x, y, 'a')
  }
  return rows(c)
}

/**
 * Clay channel. Across its run a channel is 10 px: dark lip, lit lip, 6 px bed, shaded lip, dark lip (px 3..12).
 * The hub is a closed basin; each arm opens its own side of the hub and runs to the tile edge, and no two arms
 * write the same pixel, so any set of arms joins in any draw order.
 */
const CHANNEL_HUB = [
  'cccccccccc',
  'cEEEEEEEEc',
  'cE......ec',
  'cE......ec',
  'cE......ec',
  'cE......ec',
  'cE......ec',
  'cE......ec',
  'ceeeeeeeec',
  'cccccccccc',
]

/** Draws one channel part; `bed` gives the key of a bed pixel. */
function channel(part: 'hub' | 'n' | 'e' | 's' | 'w', bed: (x: number, y: number) => string): string[] {
  const c = blank(T, T)
  if (part === 'hub') {
    for (let y = 5; y < 11; y++) for (let x = 5; x < 11; x++) put(c, x, y, bed(x, y))
    stamp(c, 3, 3, CHANNEL_HUB)
    return rows(c)
  }
  const near = part === 'n' || part === 'w'
  for (let i = 0; i < 5; i++) {
    const along = near ? i : T - 1 - i
    for (let across = 3; across < 13; across++) {
      const inBed = across > 4 && across < 11
      // The hub keeps its corners, except that a vertical run carries its own lip past them.
      const lip = (part === 's' && across === 4) || (part === 'n' && across === 11)
      if (!inBed && !lip && (i === 4 || (i === 3 && (across === 3 || across === 12)))) continue
      const [x, y] = part === 'n' || part === 's' ? [across, along] : [along, across]
      put(c, x, y, inBed ? bed(x, y) : across === 4 ? 'E' : across === 11 ? 'e' : 'c')
    }
  }
  return rows(c)
}

/** Dry bed: bare soil with cracks. */
const DRY_CRACKS = new Set(['7,6', '8,7', '8,8', '6,10', '10,9', '2,8', '3,7', '13,9', '14,9', '8,1', '8,2', '7,13', '9,5', '5,8'])
const dryBed = (x: number, y: number): string => (DRY_CRACKS.has(`${x},${y}`) ? 'w' : 's')

/** Wet bed: pond water with ripple dashes. */
const WET_RIPPLES = new Set(['6,6', '7,6', '8,6', '9,9', '10,9', '1,7', '2,7', '13,8', '14,8', '6,2', '7,2', '8,13', '9,13'])
const wetBed = (x: number, y: number): string => (WET_RIPPLES.has(`${x},${y}`) ? 'f' : 'q')

/** Frozen bed (frost, almanac.md rule 2): pale ice with white flecks where the ripples were. */
const frozenBed = (x: number, y: number): string => (WET_RIPPLES.has(`${x},${y}`) ? 'n' : 'f')

const CHANNELS: Readonly<Record<string, Drawing>> = Object.fromEntries(
  CHANNEL_PARTS.flatMap((p) => [
    [`channel.dry.${p}`, [channel(p, dryBed)]],
    [`channel.wet.${p}`, [channel(p, wetBed)]],
    [`channel.frozen.${p}`, [channel(p, frozenBed)]],
  ]),
)

/** A wet bend, the shop's and bag's picture of a channel (items.ts). */
export const CHANNEL_BEND = assemble(T, T, ...(['hub', 'e', 's'] as const).map((p) => [-2, -2, channel(p, wetBed)] as const))

/** Iron grate over a path channel: the bed shows between the bars. */
const GRATE = art(T, T, [
  '',
  '.kkkkkkkkkkkkkk',
  '.kiiiiiiiiiiitk',
  '.kikkikkikkiktk',
  '.kik.ik.ik.iktk',
  '.kik.ik.ik.iktk',
  '.kik.ik.ik.iktk',
  '.kik.ik.ik.iktk',
  '.kik.ik.ik.iktk',
  '.kik.ik.ik.iktk',
  '.kik.ik.ik.iktk',
  '.kik.ik.ik.iktk',
  '.kik.ik.ik.iktk',
  '.kttttttttttttk',
  '.kkkkkkkkkkkkkk',
  '',
])

export const TERRAIN: Readonly<Record<string, Drawing>> = {
  'ground.{season}': GROUND,
  'ground.tall.{season}': [tallGrass(0), tallGrass(1)],
  path: PATH,
  'water.{season}': WATER,
  'shore.{season}.n': [SHORE_N],
  'shore.{season}.e': [SHORE_E],
  'shore.{season}.s': [SHORE_S],
  'shore.{season}.w': [SHORE_W],
  'shore.{season}.ne': [SHORE_NE],
  'shore.{season}.nw': [flipX(SHORE_NE)],
  'shore.{season}.se': [SHORE_SE],
  'shore.{season}.sw': [flipX(SHORE_SE)],
  'tree.{season}': [tree()],
  'fence.post': [FENCE_POST],
  'fence.rail.n': [FENCE_RAIL_N],
  'fence.rail.e': [FENCE_RAIL_E],
  'fence.rail.s': [FENCE_RAIL_S],
  'fence.rail.w': [flipX(FENCE_RAIL_E)],
  'soil.tilled.dry': [tilled('s', 'S', false)],
  'soil.tilled.wet': [tilled('w', 'S', true)],
  ...CHANNELS,
  'channel.grate': [GRATE],
}
