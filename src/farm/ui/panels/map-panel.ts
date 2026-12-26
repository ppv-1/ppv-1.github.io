// The farm map as pixels, with its legend and facts (specs/farm/clearing.md rules 9 and 16.8, pantry.md rule 7.10). Reads the engine only. This is the one place that
// loops over the whole map: call it when the panel opens and then at most once per MAP_REFRESH_MS.
import {
  cachesOf,
  CACHE_COUNT,
  DECOR_ON,
  foundCaches,
  HOME_H,
  HOME_W,
  isRipe,
  MACHINES_ON,
  MAP_H,
  MAP_W,
  objectAt,
  OBJECTS,
  ORCHARD_ON,
  OVERGROWTH_ON,
  penCover,
  PENS_ON,
  plainObject,
  STORAGE_ON,
  tileAt,
  tileOfIndex,
  tilesAround,
  treeStage,
  UNITS_PER_TILE,
  WILD_SEEDS_ON,
} from '../../engine/index.ts'
import type { FarmState, ObjectKind, Player, Plot, Terrain, TileXY } from '../../engine/index.ts'
import { PALETTE } from '../../assets/ids.ts'

export const MAP_REFRESH_MS = 1000
const TILE_PX = 2
const PLAYER_PX = 4
export const MAP_PX_W = MAP_W * TILE_PX
export const MAP_PX_H = MAP_H * TILE_PX

type Role = keyof typeof PALETTE
/** The colours of the map; a pixel is an index into this list. The first is the ground. */
export const MAP_ROLES = [
  'ink', 'straw', 'water-mid', 'leaf-mid', 'bark-light', 'paper', 'leaf-light', 'stone-mid', 'sprout', 'sun', 'water-light', 'berry-light', 'foam', 'stone-light', 'pumpkin',
] as const satisfies readonly Role[]
type MapRole = (typeof MAP_ROLES)[number]

interface MapLook {
  label: string
  role: MapRole
  pattern: string
  /** What the pattern leaves out; the ground when omitted. */ rest?: MapRole
}

/** Rule 9.2a in legend order. The pattern says which pixels are painted: top left, top right, bottom left, bottom right. */
export const MAP_ELEMENTS = {
  ground: { label: 'Open ground', role: 'ink', pattern: '1111' },
  path: { label: 'Path', role: 'straw', pattern: '1111' },
  water: { label: 'Water', role: 'water-mid', pattern: '1111' },
  tree: { label: 'Tree', role: 'leaf-mid', pattern: '1111' },
  fence: { label: 'Fence', role: 'bark-light', pattern: '1111' },
  building: { label: 'Building', role: 'paper', pattern: '1111' },
  weed: { label: OBJECTS.weed.name, role: 'leaf-mid', pattern: '0110' },
  log: { label: OBJECTS.log.name, role: 'bark-light', pattern: '0011' },
  rock: { label: OBJECTS.rock.name, role: 'stone-mid', pattern: '0010' },
  stump: { label: OBJECTS.stump.name, role: 'bark-light', pattern: '1110' },
  boulder: { label: OBJECTS.boulder.name, role: 'stone-mid', pattern: '0111' },
  dryPlot: { label: 'Dry plot', role: 'straw', pattern: '1000' },
  wetPlot: { label: 'Wet plot', role: 'water-mid', pattern: '1010' },
  growing: { label: 'Growing crop', role: 'sprout', pattern: '1001' },
  ripe: { label: 'Ripe crop', role: 'sun', pattern: '1011' },
  channel: { label: 'Channel', role: 'water-light', pattern: '1100' },
  chest: { label: 'Chest', role: 'berry-light', pattern: '1111' },
  pen: { label: 'Pen', role: 'bark-light', pattern: '0101' },
  orchardTree: { label: 'Orchard tree', role: 'leaf-light', pattern: '1111' },
  ripeTree: { label: 'Ripe orchard tree', role: 'sun', pattern: '1101' },
  // A full tile, so it stays an opening in its fence.
  fieldGate: { label: 'Field gate', role: 'bark-light', pattern: '0100', rest: 'straw' },
  paver: { label: 'Paving slab', role: 'stone-light', pattern: '1111' },
  machine: { label: 'Machine', role: 'pumpkin', pattern: '1111' },
  found: { label: 'Found seeds', role: 'foam', pattern: '1111' },
} as const satisfies Record<string, MapLook>
export type MapElement = keyof typeof MAP_ELEMENTS

/** 4 x 4 px: one colour around another. */
const YOU = { label: 'You', edge: 'paper', centre: 'ink' } as const
const OTHER = { label: 'Another farmer', edge: 'ink', centre: 'berry-light' } as const

const TERRAIN_ELEMENT: Readonly<Record<Terrain, MapElement>> = {
  soil: 'ground',
  path: 'path',
  water: 'water',
  tree: 'tree',
  fence: 'fence',
  wall: 'building',
  door: 'building',
  counter: 'building',
  bin: 'building',
  board: 'building',
}

const roleIndex = (role: MapRole): number => MAP_ROLES.indexOf(role)

/** The 2 x 2 pixels of each element. */
function tilePixels(id: MapElement): number[] {
  const { role, pattern, rest = MAP_ROLES[0] }: MapLook = MAP_ELEMENTS[id]
  return [...pattern].map((bit) => roleIndex(bit === '1' ? role : rest))
}

function playerPixels({ edge, centre }: typeof YOU | typeof OTHER): number[] {
  return Array.from({ length: PLAYER_PX * PLAYER_PX }, (_, i) => {
    const inner = [i % PLAYER_PX, Math.floor(i / PLAYER_PX)].every((n) => n > 0 && n < PLAYER_PX - 1)
    return roleIndex(inner ? centre : edge)
  })
}

/**
 * The object to draw on each tile, by tile index. A cache that is not found and its ring show the plain draw instead, or the map would give it away
 * (rule 16.8).
 */
function shownObject(state: FarmState, hidden: { caches: ReadonlySet<number>; rings: ReadonlySet<number> }, tile: number): Exclude<ObjectKind, 'cache'> | null {
  const plain = hidden.caches.has(tile) || (hidden.rings.has(tile) && !Object.hasOwn(state.objects, String(tile)))
  const kind = (plain ? plainObject(state, tile) : objectAt(state, tile))?.kind ?? null
  return kind === 'cache' ? null : kind
}

function plotElement({ crop, watered }: Plot): MapElement {
  if (crop === null || crop.withered) return watered ? 'wetPlot' : 'dryPlot'
  return isRipe(crop) ? 'ripe' : 'growing'
}

const tileUnder = ({ x, y }: Player): TileXY => ({ x: Math.floor(x / UNITS_PER_TILE), y: Math.floor(y / UNITS_PER_TILE) })

/** MAP_PX_W x MAP_PX_H indices into MAP_ROLES, row by row, from the bottom layer up (rule 9.2). */
export function mapPixels(state: FarmState, me: string): Uint8Array {
  const pixels = new Uint8Array(MAP_PX_W * MAP_PX_H)
  /** Clipped to the map: a farmer's square reaches one pixel past the tile. */
  const paint = (left: number, top: number, size: number, block: readonly number[]): void => {
    block.forEach((role, i) => {
      const x = left + (i % size)
      const y = top + Math.floor(i / size)
      if (x >= 0 && y >= 0 && x < MAP_PX_W && y < MAP_PX_H) pixels[y * MAP_PX_W + x] = role
    })
  }
  const tile = ({ x, y }: TileXY, element: MapElement): void => paint(x * TILE_PX, y * TILE_PX, TILE_PX, tilePixels(element))

  const found = WILD_SEEDS_ON ? foundCaches(state).map((cache) => cache.tile) : []
  const caches = new Set((WILD_SEEDS_ON ? cachesOf(state.seed) : []).map((cache) => cache.tile).filter((t) => !found.includes(t)))
  const hidden = { caches, rings: new Set([...caches].flatMap(tilesAround)) }
  for (let i = 0; i < MAP_W * MAP_H; i++) {
    const at = tileOfIndex(i)
    const terrain = tileAt(at.x, at.y) ?? 'soil'
    const object = OVERGROWTH_ON && terrain === 'soil' ? shownObject(state, hidden, i) : null
    tile(at, object ?? TERRAIN_ELEMENT[terrain])
  }
  for (const [key, plot] of Object.entries(state.plots)) tile(tileOfIndex(Number(key)), plotElement(plot))
  for (const i of state.channels) tile(tileOfIndex(i), 'channel')
  for (const key of Object.keys(state.chests)) tile(tileOfIndex(Number(key)), 'chest')
  if (PENS_ON) for (const key of Object.keys(state.pens)) for (const i of penCover(Number(key))) tile(tileOfIndex(i), 'pen')
  if (ORCHARD_ON) for (const [key, tree] of Object.entries(state.trees)) tile(tileOfIndex(Number(key)), treeStage(tree) === 3 ? 'ripeTree' : 'orchardTree')
  if (DECOR_ON) for (const [key, decor] of Object.entries(state.decor)) tile(tileOfIndex(Number(key)), decor === 'railFence' ? 'fence' : decor)
  if (MACHINES_ON) for (const key of Object.keys(state.machines)) tile(tileOfIndex(Number(key)), 'machine')
  for (const i of found) tile(tileOfIndex(i), 'found')
  const overhang = (PLAYER_PX - TILE_PX) / 2
  for (const player of Object.values(state.players).sort((a, b) => Number(a.id === me) - Number(b.id === me))) {
    const { x, y } = tileUnder(player)
    paint(x * TILE_PX - overhang, y * TILE_PX - overhang, PLAYER_PX, playerPixels(player.id === me ? YOU : OTHER))
  }
  return pixels
}

const RGBA = MAP_ROLES.map((role) => [1, 3, 5].map((at) => Number.parseInt(PALETTE[role].slice(at, at + 2), 16)).concat(255))

/** The bytes of an `ImageData` of these pixels. */
export function mapRgba(pixels: Uint8Array): Uint8ClampedArray<ArrayBuffer> {
  const bytes = new Uint8ClampedArray(pixels.length * 4)
  pixels.forEach((role, i) => bytes.set(RGBA[role] ?? [], i * 4))
  return bytes
}

export interface LegendEntry {
  label: string
  /** The swatch is `size` x `size` px. */ size: typeof TILE_PX | typeof PLAYER_PX
  /** Like `mapPixels`. */ pixels: Uint8Array
}

/** Whether the farm can show the element yet. */
function released(id: MapElement): boolean {
  if (Object.hasOwn(OBJECTS, id)) return OVERGROWTH_ON
  switch (id) {
    case 'chest':
      return STORAGE_ON
    case 'found':
      return WILD_SEEDS_ON
    case 'pen':
      return PENS_ON
    case 'orchardTree':
    case 'ripeTree':
      return ORCHARD_ON
    case 'fieldGate':
    case 'paver':
      return DECOR_ON
    case 'machine':
      return MACHINES_ON
    default:
      return true
  }
}

/** Rule 9.4, in its order. */
export function mapLegend(): LegendEntry[] {
  const ids = Object.keys(MAP_ELEMENTS) as MapElement[]
  return [
    ...ids.filter(released).map((id) => ({ label: MAP_ELEMENTS[id].label, size: TILE_PX, pixels: Uint8Array.from(tilePixels(id)) }) as const),
    ...[YOU, OTHER].map((who) => ({ label: who.label, size: PLAYER_PX, pixels: Uint8Array.from(playerPixels(who)) }) as const),
  ]
}

/** The lines under the legend: where you are, the ripe crops, and the seed mounds found. */
export function mapFacts(state: FarmState, me: string): string[] {
  const player = state.players[me]
  const at = player === undefined ? null : tileUnder(player)
  const ripe = Object.values(state.plots).filter(({ crop }) => crop !== null && isRipe(crop)).length
  return [
    ...(at === null ? [] : [`You are in the ${at.x < HOME_W && at.y < HOME_H ? 'home field' : 'new land'}.`]),
    ripe === 1 ? '1 crop is ripe.' : `${ripe} crops are ripe.`,
    ...(WILD_SEEDS_ON ? [`${foundCaches(state).length} of ${CACHE_COUNT} seed mounds found.`] : []),
  ]
}
