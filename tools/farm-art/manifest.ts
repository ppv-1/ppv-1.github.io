// The sprite manifest (specs/farm/art.md rule 5). Order here is the order of SPRITE_IDS, atlas keys and pack ties.
import { PLAYER_COUNT, SEASONS } from './palette.ts'

export type Anchor = 'b' | 'c'

/** One manifest row. `template` may hold `{season}` or `{player}`. */
export interface ManifestEntry {
  readonly template: string
  readonly w: number
  readonly h: number
  readonly frames: number
  readonly anchor: Anchor
}

/** Anchor fractions: bottom-centre or centre. */
export const ANCHORS: Readonly<Record<Anchor, { x: number; y: number }>> = {
  b: { x: 0.5, y: 1 },
  c: { x: 0.5, y: 0.5 },
}

export const TILE = 16
export const SHOP_CROPS = ['dewbulb', 'sunpod', 'flarecurl', 'brindlehusk', 'duskgourd', 'snowknot'] as const
/** Seeds only from mystery packs (almanac.md rule 17); their packets share a band. */
export const PACK_CROPS = ['mistcup', 'zestroot', 'hastebloom', 'charmwort', 'echopod', 'gildplum'] as const
/** Found only in seed mounds (specs/farm/clearing.md rule 16). */
export const WILD_CROPS = ['larkspindle', 'emberquill', 'tawnyburr', 'hushcap'] as const
export const CROPS = [...SHOP_CROPS, ...PACK_CROPS, ...WILD_CROPS] as const
/** Pond and pantry update (specs/farm/pantry.md): the fish, the orchard fruit and machines, and every product in item-code order. */
export const FISH = ['siltwink', 'reedmump', 'dapplegill', 'rainskit', 'sunflick', 'murkwhisk', 'frostnib', 'wickfin', 'stormlug', 'moonladle'] as const
export const FRUITS = ['veilpear', 'rustquince', 'frostmedlar'] as const
export const MACHINES = ['pulpPress', 'sunRack', 'paddleChurn', 'emberBox'] as const
export const PANTRY_PRODUCTS: readonly string[] = [
  ...['Cordial', 'Dried'].flatMap((s) => [...CROPS, ...FRUITS].map((r) => `${r}${s}`)),
  ...['quibbinEgg', 'fennockFloss', 'lumbrelCream'].map((r) => `${r}Churned`),
  ...FISH.map((f) => `${f}Smoked`),
]
/** Ledger update (specs/farm/ledger.md rules 6 and 12). Kept here, not imported from the art, so the art may import this file. */
export const HOUSE_COLOURS = ['meadow', 'pond', 'honey', 'slate', 'peach'] as const
export const COATS = ['rust', 'spruce', 'rain', 'chalk', 'dusk'] as const
export const CROP_STAGES = 4
export const FACINGS = ['down', 'up', 'left', 'right'] as const
export const TOOLS = ['hoe', 'wateringCan'] as const
export const ITEM_IDS: readonly string[] = [...TOOLS, ...CROPS.map((c) => `${c}Seed`), ...CROPS, 'channel']
export const SHORE_SIDES = ['n', 'e', 's', 'w', 'ne', 'nw', 'se', 'sw'] as const
export const FENCE_RAILS = ['n', 'e', 's', 'w'] as const
export const CHANNEL_PARTS = ['hub', 'n', 'e', 's', 'w'] as const
export const HUD_ICONS = ['gold', 'energy', 'clock', 'sleep'] as const
/** Upgrade levels that have their own tool icon; level 1 is the plain `item.{tool}`. */
export const TOOL_LEVELS = [2, 3] as const
export const UPGRADE_LEVELS = [1, 2, 3] as const
/** The engine's five weathers, then rain in winter. */
export const WEATHER_ICONS = ['clear', 'rain', 'storm', 'bright', 'frost', 'snow'] as const
export const RARITIES = ['rare', 'epic', 'legendary', 'mythic'] as const
export const PLAYER_W = 16
export const PLAYER_H = 24
export const WALK_FRAMES = 4
export const USE_FRAMES = 3
export const WATER_FRAMES = 3
export const GROUND_VARIANTS = 2
/** Tall grass reaches 4 px past its tile on every side. */
const TALL = 24

function e(template: string, w: number, h: number, frames: number, anchor: Anchor): ManifestEntry {
  return { template, w, h, frames, anchor }
}

const T = TILE

export const MANIFEST: readonly ManifestEntry[] = [
  e('ground.{season}', T, T, GROUND_VARIANTS, 'b'),
  e('path', T, T, 1, 'b'),
  e('water.{season}', T, T, WATER_FRAMES, 'b'),
  ...SHORE_SIDES.map((s) => e(`shore.{season}.${s}`, T, T, 1, 'b')),
  e('tree.{season}', 2 * T, 2 * T, 1, 'b'),
  e('fence.post', T, T, 1, 'b'),
  ...FENCE_RAILS.map((s) => e(`fence.rail.${s}`, T, T, 1, 'b')),
  e('house', 7 * T, 4 * T, 1, 'b'),
  e('shop', 5 * T, 3 * T, 1, 'b'),
  e('bin', T, 2 * T, 1, 'b'),
  e('board', T, 2 * T, 1, 'b'),
  e('soil.tilled.dry', T, T, 1, 'b'),
  e('soil.tilled.wet', T, T, 1, 'b'),
  ...['dry', 'wet', 'frozen'].flatMap((s) => CHANNEL_PARTS.map((p) => e(`channel.${s}.${p}`, T, T, 1, 'b'))),
  e('channel.grate', T, T, 1, 'b'),
  ...CROPS.flatMap((c) => Array.from({ length: CROP_STAGES }, (_, s) => e(`crop.${c}.${s}`, T, T, 1, 'b'))),
  e('crop.withered', T, T, 1, 'b'),
  ...ITEM_IDS.map((id) => e(`item.${id}`, T, T, 1, 'c')),
  ...TOOLS.flatMap((t) => TOOL_LEVELS.map((l) => e(`item.${t}.${l}`, T, T, 1, 'c'))),
  ...FACINGS.flatMap((f) => [
    e(`player.{player}.${f}.idle`, PLAYER_W, PLAYER_H, 1, 'b'),
    e(`player.{player}.${f}.walk`, PLAYER_W, PLAYER_H, WALK_FRAMES, 'b'),
    e(`player.{player}.${f}.use`, PLAYER_W, PLAYER_H, USE_FRAMES, 'b'),
  ]),
  e('shadow.small', T, 8, 1, 'c'),
  e('shadow.large', 2 * T, 8, 1, 'c'),
  e('highlight.reach', T, T, 1, 'b'),
  e('highlight.far', T, T, 1, 'b'),
  e('highlight.aura', T, T, 1, 'b'),
  ...HUD_ICONS.map((i) => e(`icon.${i}`, T, T, 1, 'c')),
  ...['basket', 'sluice'].flatMap((u) => UPGRADE_LEVELS.map((l) => e(`icon.${u}.${l}`, T, T, 1, 'c'))),
  ...WEATHER_ICONS.map((w) => e(`icon.weather.${w}`, T, T, 1, 'c')),
  e('icon.pack', T, T, 1, 'c'),
  e('icon.pennant', T, T, 1, 'c'),
  ...RARITIES.map((r) => e(`rarity.${r}`, T, T, 1, 'c')),
  e('ping.look', T, T, 1, 'c'),
  e('ping.cheer', T, T, 1, 'c'),
  e('fx.rain', T, T, 1, 'c'),
  e('fx.snow', T, T, 1, 'c'),
  // Clearing update (specs/farm/clearing.md rule 14). The two object frames are variants picked by (x + y) % 2, not an animation.
  // The ground under them, two variants picked the same way.
  e('ground.tall.{season}', TALL, TALL, 2, 'b'),
  e('object.weed.{season}', T, T, 2, 'b'),
  ...['log', 'rock', 'stump', 'boulder', 'cache'].map((k) => e(`object.${k}`, T, T, 2, 'b')),
  e('chest', T, T, 1, 'b'),
  ...['tanglehook', 'rubblemaul'].flatMap((t) => ['', '.2', '.3'].map((l) => e(`item.${t}${l}`, T, T, 1, 'c'))),
  ...['wood', 'stone', 'fibre', 'chest'].map((i) => e(`item.${i}`, T, T, 1, 'c')),
  // Stock update (specs/farm/stock.md rule 14).
  ...['back', 'front'].map((p) => e(`pen.${p}`, 3 * T, 3 * T, 1, 'b')),
  ...['empty', 'full'].map((s) => e(`trough.${s}`, T, T, 1, 'b')),
  ...['quibbin', 'fennock', 'lumbrel'].map((s) => e(`animal.${s}`, T, T, 2, 'b')),
  ...['hungry', 'tend'].map((k) => e(`mark.${k}`, T, T, 1, 'c')),
  e('icon.tick', T, T, 1, 'c'),
  ...FRUITS.flatMap((t) => [
    e(`orchard.${t}.0.{season}`, T, T, 1, 'b'),
    e(`orchard.${t}.1.{season}`, T, 2 * T, 1, 'b'),
    e(`orchard.${t}.2.{season}`, 2 * T, 2 * T, 1, 'b'),
    e(`orchard.${t}.3.{season}`, 2 * T, 2 * T, 1, 'b'),
  ]),
  ...['post', 'n', 'e', 's', 'w'].map((p) => e(`railFence.${p}`, T, T, 1, 'b')),
  ...['h', 'v'].flatMap((a) => ['closed', 'open'].map((s) => e(`fieldGate.${a}.${s}`, T, T, 1, 'b'))),
  e('paver', T, T, 1, 'b'),
  ...['rich', 'quick'].map((k) => e(`soil.compost.${k}`, T, T, 1, 'b')),
  ...['pen', 'quibbinCrate', 'fennockCrate', 'lumbrelCrate', 'veilpearSapling', 'rustquinceSapling', 'frostmedlarSapling', 'feedMix', 'richCompost', 'quickCompost', 'railFence', 'fieldGate', 'paver', 'quibbinEgg', 'fennockFloss', 'lumbrelCream', ...FRUITS].map((i) => e(`item.${i}`, T, T, 1, 'c')),
  // Pond and pantry update (specs/farm/pantry.md rule 12). A ready machine is `machine.{kind}` with `machine.done` laid over it.
  e('item.withyRod', T, T, 1, 'c'),
  ...FISH.map((f) => e(`item.${f}`, T, T, 1, 'c')),
  e('fish.float', T, T, 2, 'b'),
  e('fish.lamp', T, T, 2, 'c'),
  ...MACHINES.map((m) => e(`item.${m}`, T, T, 1, 'c')),
  ...PANTRY_PRODUCTS.map((p) => e(`item.${p}`, T, T, 1, 'c')),
  ...MACHINES.flatMap((m) => [e(`machine.${m}`, T, T, 1, 'b'), e(`machine.${m}.busy`, T, T, 2, 'b')]),
  e('machine.done', 8, 8, 1, 'c'),
  // Ledger update (specs/farm/ledger.md rule 12). A coat frame is only a shirt, laid over the player's own frame.
  ...HOUSE_COLOURS.map((c) => e(`house.${c}`, 7 * T, 4 * T, 1, 'b')),
  ...['field', 'stock', 'water', 'workshop'].map((s) => e(`icon.skill.${s}`, T, T, 1, 'c')),
  e('icon.stamp', T, T, 1, 'c'),
  e('icon.stamp.empty', T, T, 1, 'c'),
  e('log.unseen', T, T, 1, 'c'),
  ...['crops', 'animals', 'orchard', 'fish', 'pantry'].map((c) => e(`icon.cat.${c}`, T, T, 1, 'c')),
  ...['common', ...RARITIES].map((r) => e(`log.frame.${r}`, 24, 24, 1, 'c')),
  ...['full', 'open'].map((p) => e(`icon.pip.${p}`, 4, 4, 1, 'c')),
  ...COATS.flatMap((c) =>
    FACINGS.flatMap((f) => [
      e(`coat.${c}.${f}.idle`, PLAYER_W, PLAYER_H, 1, 'b'),
      e(`coat.${c}.${f}.walk`, PLAYER_W, PLAYER_H, WALK_FRAMES, 'b'),
      e(`coat.${c}.${f}.use`, PLAYER_W, PLAYER_H, USE_FRAMES, 'b'),
    ]),
  ),
]

/** A concrete manifest id with the variant it was expanded with. */
export interface ExpandedId {
  readonly id: string
  readonly entry: ManifestEntry
  readonly season: (typeof SEASONS)[number] | null
  readonly player: number | null
}

/** Expands `{season}` and `{player}` in manifest order (season-major within one entry). */
export function expandManifest(manifest: readonly ManifestEntry[] = MANIFEST): ExpandedId[] {
  const out: ExpandedId[] = []
  for (const entry of manifest) {
    if (entry.template.includes('{season}')) {
      for (const season of SEASONS) out.push({ id: entry.template.replace('{season}', season), entry, season, player: null })
    } else if (entry.template.includes('{player}')) {
      for (let p = 0; p < PLAYER_COUNT; p++) out.push({ id: entry.template.replace('{player}', String(p)), entry, season: null, player: p })
    } else {
      out.push({ id: entry.template, entry, season: null, player: null })
    }
  }
  return out
}

/** Frame names of one id: the id itself, or `<id>.<i>` when it has several frames. */
export function frameNames(id: string, frames: number): string[] {
  return frames === 1 ? [id] : Array.from({ length: frames }, (_, i) => `${id}.${i}`)
}
