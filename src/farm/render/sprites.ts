// Sprite ids the renderer needs (specs/farm/ui.md rule 5.3, art.md rule 5) and the names of their frames.
// Pure data: no Pixi. Frame names follow art.md rule 7: a one-frame sprite is `<id>`, a sprite with n > 1 frames
// has `<id>.0` .. `<id>.<n-1>`.
import { COAT_COLOURS, CROPS, DECOR_IDS, HOUSE_COLOURS, FISH_IDS, MACHINE_IDS, OBJECTS, PRODUCTS, RARITIES, SPECIES_IDS, STOCK_PRODUCT_IDS, TREE_IDS } from '../engine/index.ts'
import type { CoatColour, CropId, Facing, HouseColour, ItemId, ObjectKind, Season } from '../engine/index.ts'

/** Art px per tile (art.md rule 1). ui/camera.ts keeps its own copy; FU-AC-24 checks they match. */
export const TILE_PX = 16

export const SEASON_LIST: readonly Season[] = ['spring', 'summer', 'autumn', 'winter']
/** Table order of game.md rule 9, shop crops then pack crops; the plot encoder and the texture tables index crops with it. */
export const CROP_LIST: readonly CropId[] = Object.keys(CROPS) as CropId[]
export const FACINGS: readonly Facing[] = ['down', 'up', 'left', 'right']
export const SHORE_EDGES = ['n', 'e', 's', 'w'] as const
export const SHORE_CORNERS = ['ne', 'nw', 'se', 'sw'] as const
export const FENCE_RAILS = ['n', 'e', 's', 'w'] as const
export const CROP_STAGE_COUNT = 4
export const WATER_FRAMES = 3
export const GROUND_VARIANTS = 2
export const TALL_VARIANTS = 2
export const PLAYER_COUNT = 4
/** The house colours and coats that have art of their own (ledger.md rule 12): all but the first of each list. */
export const PAINTS = HOUSE_COLOURS.slice(1) as readonly Exclude<HouseColour, 'plain'>[]
export const COATS = COAT_COLOURS.slice(1) as readonly Exclude<CoatColour, 'own'>[]
export const OBJECT_KINDS: readonly ObjectKind[] = Object.keys(OBJECTS) as ObjectKind[]
/** Each object id has this many VARIANT frames, picked by (x + y) % 2; they are not an animation (clearing.md rule 14.1). */
export const OBJECT_VARIANTS = 2
/** The atlas id of an object; only the weed follows the season. */
export function objectSpriteId(kind: ObjectKind, season: Season): string {
  return kind === 'weed' ? `object.weed.${season}` : `object.${kind}`
}
export const WALK_FRAMES = 4
export const USE_FRAMES = 3
/** Channel art states (art.md rule 10) and parts: the hub first, then the arms n, e, s, w. */
export const CHANNEL_STATES = ['dry', 'wet', 'frozen'] as const
export const CHANNEL_PARTS = ['hub', 'n', 'e', 's', 'w'] as const

/** Orchard stages 0 sapling to 3 ripe (stock.md rule 6.9). */
export const TREE_STAGE_COUNT = 4
/** Idle frames of each animal (stock.md rule 14). */
export const ANIMAL_FRAMES = 2
export const MACHINE_BUSY_FRAMES = 2
/** Resting and dipped. */
export const FLOAT_FRAMES = 2
export const COMPOST_KINDS = ['rich', 'quick'] as const
export const GATE_AXES = ['h', 'v'] as const
export const GATE_STATES = ['closed', 'open'] as const

/** The items of the Stock update (stock.md rule 12.2). */
const STOCK_ITEMS: readonly ItemId[] = [
  'pen',
  ...SPECIES_IDS.map((s) => `${s}Crate` as ItemId),
  ...TREE_IDS.map((t) => `${t}Sapling` as ItemId),
  'feedMix',
  ...COMPOST_KINDS.map((k) => `${k}Compost` as ItemId),
  ...DECOR_IDS,
  ...STOCK_PRODUCT_IDS,
  ...TREE_IDS,
]

/** The rod, the fish, the machines and what they make (pantry.md rule 12). */
const PANTRY_ITEMS: readonly ItemId[] = ['withyRod', ...FISH_IDS, ...MACHINE_IDS, ...(Object.keys(PRODUCTS) as ItemId[])]

/** Items that have an `item.*` sprite (hotbar icons, harvest pop): tools, seeds, produce and materials. */
export const ITEM_LIST: readonly ItemId[] = [
  'hoe',
  'wateringCan',
  ...CROP_LIST.map((c) => `${c}Seed` as ItemId),
  ...CROP_LIST,
  // Drops of cleared objects (clearing.md rule 10.3).
  'wood',
  'stone',
  'fibre',
  ...STOCK_ITEMS,
  ...PANTRY_ITEMS,
]

function frames(id: string, count: number): string[] {
  if (count === 1) return [id]
  return Array.from({ length: count }, (_, i) => `${id}.${i}`)
}

function build(): string[] {
  const out: string[] = []
  for (const s of SEASON_LIST) out.push(...frames(`ground.${s}`, GROUND_VARIANTS), ...frames(`ground.tall.${s}`, TALL_VARIANTS))
  out.push('path')
  for (const s of SEASON_LIST) out.push(...frames(`water.${s}`, WATER_FRAMES))
  for (const s of SEASON_LIST) for (const d of [...SHORE_EDGES, ...SHORE_CORNERS]) out.push(`shore.${s}.${d}`)
  for (const s of SEASON_LIST) out.push(`tree.${s}`)
  out.push('fence.post')
  for (const d of FENCE_RAILS) out.push(`fence.rail.${d}`)
  out.push('house', ...PAINTS.map((c) => `house.${c}`), 'shop', 'bin', 'board', 'soil.tilled.dry', 'soil.tilled.wet')
  for (const c of CROP_LIST) for (let n = 0; n < CROP_STAGE_COUNT; n++) out.push(`crop.${c}.${n}`)
  out.push('crop.withered')
  for (const r of RARITIES.slice(1)) out.push(`rarity.${r}`)
  for (const st of CHANNEL_STATES) for (const part of CHANNEL_PARTS) out.push(`channel.${st}.${part}`)
  out.push('channel.grate')
  for (const i of ITEM_LIST) out.push(`item.${i}`)
  const objectIds = new Set(SEASON_LIST.flatMap((s) => OBJECT_KINDS.map((k) => objectSpriteId(k, s))))
  for (const id of objectIds) out.push(...frames(id, OBJECT_VARIANTS))
  out.push('chest')
  for (const m of MACHINE_IDS) out.push(`machine.${m}`, ...frames(`machine.${m}.busy`, MACHINE_BUSY_FRAMES))
  out.push('machine.done', ...frames('fish.float', FLOAT_FRAMES))
  out.push('pen.back', 'pen.front', 'trough.empty', 'trough.full', 'mark.hungry', 'mark.tend')
  for (const s of SPECIES_IDS) out.push(...frames(`animal.${s}`, ANIMAL_FRAMES))
  for (const t of TREE_IDS) for (let n = 0; n < TREE_STAGE_COUNT; n++) for (const s of SEASON_LIST) out.push(`orchard.${t}.${n}.${s}`)
  out.push('railFence.post', ...FENCE_RAILS.map((d) => `railFence.${d}`))
  for (const a of GATE_AXES) for (const o of GATE_STATES) out.push(`fieldGate.${a}.${o}`)
  out.push('paver', ...COMPOST_KINDS.map((k) => `soil.compost.${k}`))
  const farmers = [...Array.from({ length: PLAYER_COUNT }, (_, p) => `player.${p}`), ...COATS.map((c) => `coat.${c}`)]
  for (const id of farmers) {
    for (const f of FACINGS) {
      out.push(...frames(`${id}.${f}.idle`, 1))
      out.push(...frames(`${id}.${f}.walk`, WALK_FRAMES))
      out.push(...frames(`${id}.${f}.use`, USE_FRAMES))
    }
  }
  out.push('shadow.small', 'shadow.large', 'highlight.reach', 'highlight.far', 'highlight.aura', 'fx.rain', 'fx.snow', 'ping.look', 'ping.cheer', 'icon.pennant')
  return out
}

/**
 * Every atlas frame name the renderer draws (ui.md rule 5.3 expanded). Multi-frame sprites list `<id>.<n>`.
 * The other `icon.*` sprites are DOM-only and are not required here.
 */
export const REQUIRED_SPRITES: readonly string[] = build()

/** The required frame names that `frameNames` does not contain, in REQUIRED_SPRITES order. */
export function missingSprites(frameNames: readonly string[]): string[] {
  const have = new Set(frameNames)
  return REQUIRED_SPRITES.filter((n) => !have.has(n))
}
