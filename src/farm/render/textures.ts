// Typed lookup tables over the texture book, built once so frames never build name strings.
import type { Texture } from 'pixi.js'
import { MACHINE_IDS, RARITIES, SPECIES_IDS, TREE_IDS } from '../engine/index.ts'
import type { CoatColour, CropId, Facing, HouseColour, MachineId, ObjectKind, Season, SpeciesId, TreeId } from '../engine/index.ts'
import type { TextureBook } from './atlas.ts'
import type { ShoreDir } from './shore.ts'
import {
  ANIMAL_FRAMES,
  CHANNEL_PARTS,
  CHANNEL_STATES,
  COATS,
  COMPOST_KINDS,
  CROP_LIST,
  CROP_STAGE_COUNT,
  FACINGS,
  FLOAT_FRAMES,
  MACHINE_BUSY_FRAMES,
  FENCE_RAILS,
  GATE_AXES,
  GATE_STATES,
  GROUND_VARIANTS,
  OBJECT_KINDS,
  OBJECT_VARIANTS,
  PAINTS,
  PLAYER_COUNT,
  SEASON_LIST,
  SHORE_CORNERS,
  SHORE_EDGES,
  TALL_VARIANTS,
  TREE_STAGE_COUNT,
  objectSpriteId,
  USE_FRAMES,
  WALK_FRAMES,
  WATER_FRAMES,
} from './sprites.ts'

export interface PlayerFrames {
  idle: Texture
  walk: Texture[]
  use: Texture[]
}

export interface Tables {
  /** [season][variant] */ ground: Texture[][]
  /** [season][variant]: tall grass under an overgrown tile. */ tall: Texture[][]
  path: Texture
  /** [season][frame] */ water: Texture[][]
  shore: Record<Season, Record<ShoreDir, Texture>>
  tree: Record<Season, Texture>
  fencePost: Texture
  fenceRail: Record<(typeof FENCE_RAILS)[number], Texture>
  /** `plain` is the house of id `house`. */ house: Record<HouseColour, Texture>
  shop: Texture
  bin: Texture
  board: Texture
  soilDry: Texture
  soilWet: Texture
  /** [cropIndex][stage] */ crop: Texture[][]
  withered: Texture
  /** [rarity index - 1]: the marker of each rarity above common (almanac.md rule 15.11). */ marker: Texture[]
  /** [state][part]: parts are hub, n, e, s, w. */
  channel: Record<(typeof CHANNEL_STATES)[number], Texture[]>
  channelGrate: Texture
  /** [season][kind][variant] */ object: Record<Season, Record<ObjectKind, Texture[]>>
  chest: Texture
  machine: Record<MachineId, { idle: Texture; busy: Texture[] }>
  machineDone: Texture
  /** Resting, dipped. */ float: Texture[]
  item: (name: string) => Texture
  penBack: Texture
  penFront: Texture
  troughEmpty: Texture
  troughFull: Texture
  /** [species][frame] */ animal: Record<SpeciesId, Texture[]>
  markHungry: Texture
  markTend: Texture
  /** [tree][stage][season] */ orchard: Record<TreeId, Record<Season, Texture>[]>
  railPost: Texture
  /** Arms in the order n, e, s, w. */ railArm: Texture[]
  gate: Record<(typeof GATE_AXES)[number], Record<(typeof GATE_STATES)[number], Texture>>
  paver: Texture
  /** rich, quick. */ compost: Texture[]
  /** [spawnIndex][facing] */ player: Record<Facing, PlayerFrames>[]
  /** Shirts laid over the player frame of the same facing, pose and index (ledger.md rule 12.6). */
  coat: Record<Exclude<CoatColour, 'own'>, Record<Facing, PlayerFrames>>
  shadowSmall: Texture
  shadowLarge: Texture
  reach: Texture
  far: Texture
  aura: Texture
  rain: Texture
  snow: Texture
  pingLook: Texture
  pingCheer: Texture
  pennant: Texture
}

export function buildTables(book: TextureBook): Tables {
  const get = (name: string): Texture => {
    const t = book[name]
    if (!t) throw new Error(`missing sprite ${name}`)
    return t
  }
  const each = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i))
  const bySeason = <T>(f: (s: Season) => T): Record<Season, T> =>
    Object.fromEntries(SEASON_LIST.map((s) => [s, f(s)])) as Record<Season, T>
  const farmer = (id: string): Record<Facing, PlayerFrames> =>
    Object.fromEntries(
      FACINGS.map((f) => [
        f,
        {
          idle: get(`${id}.${f}.idle`),
          walk: each(WALK_FRAMES, (n) => get(`${id}.${f}.walk.${n}`)),
          use: each(USE_FRAMES, (n) => get(`${id}.${f}.use.${n}`)),
        },
      ]),
    ) as Record<Facing, PlayerFrames>
  return {
    ground: SEASON_LIST.map((s) => each(GROUND_VARIANTS, (v) => get(`ground.${s}.${v}`))),
    tall: SEASON_LIST.map((s) => each(TALL_VARIANTS, (v) => get(`ground.tall.${s}.${v}`))),
    path: get('path'),
    water: SEASON_LIST.map((s) => each(WATER_FRAMES, (f) => get(`water.${s}.${f}`))),
    shore: bySeason((s) =>
      Object.fromEntries([...SHORE_EDGES, ...SHORE_CORNERS].map((d) => [d, get(`shore.${s}.${d}`)])),
    ) as Record<Season, Record<ShoreDir, Texture>>,
    tree: bySeason((s) => get(`tree.${s}`)),
    fencePost: get('fence.post'),
    fenceRail: Object.fromEntries(FENCE_RAILS.map((d) => [d, get(`fence.rail.${d}`)])) as Tables['fenceRail'],
    house: Object.fromEntries([['plain', get('house')], ...PAINTS.map((c) => [c, get(`house.${c}`)])]) as Tables['house'],
    shop: get('shop'),
    bin: get('bin'),
    board: get('board'),
    soilDry: get('soil.tilled.dry'),
    soilWet: get('soil.tilled.wet'),
    crop: CROP_LIST.map((c: CropId) => each(CROP_STAGE_COUNT, (n) => get(`crop.${c}.${n}`))),
    withered: get('crop.withered'),
    marker: RARITIES.slice(1).map((r) => get(`rarity.${r}`)),
    channel: Object.fromEntries(CHANNEL_STATES.map((st) => [st, CHANNEL_PARTS.map((p) => get(`channel.${st}.${p}`))])) as Tables['channel'],
    channelGrate: get('channel.grate'),
    object: bySeason((s) =>
      Object.fromEntries(OBJECT_KINDS.map((k) => [k, each(OBJECT_VARIANTS, (v) => get(`${objectSpriteId(k, s)}.${v}`))])),
    ) as Tables['object'],
    chest: get('chest'),
    machine: Object.fromEntries(
      MACHINE_IDS.map((m) => [m, { idle: get(`machine.${m}`), busy: each(MACHINE_BUSY_FRAMES, (n) => get(`machine.${m}.busy.${n}`)) }]),
    ) as Tables['machine'],
    machineDone: get('machine.done'),
    float: each(FLOAT_FRAMES, (n) => get(`fish.float.${n}`)),
    item: get,
    penBack: get('pen.back'),
    penFront: get('pen.front'),
    troughEmpty: get('trough.empty'),
    troughFull: get('trough.full'),
    animal: Object.fromEntries(SPECIES_IDS.map((s) => [s, each(ANIMAL_FRAMES, (n) => get(`animal.${s}.${n}`))])) as Tables['animal'],
    markHungry: get('mark.hungry'),
    markTend: get('mark.tend'),
    orchard: Object.fromEntries(
      TREE_IDS.map((t) => [t, each(TREE_STAGE_COUNT, (n) => bySeason((s) => get(`orchard.${t}.${n}.${s}`)))]),
    ) as Tables['orchard'],
    railPost: get('railFence.post'),
    railArm: FENCE_RAILS.map((d) => get(`railFence.${d}`)),
    gate: Object.fromEntries(
      GATE_AXES.map((a) => [a, Object.fromEntries(GATE_STATES.map((o) => [o, get(`fieldGate.${a}.${o}`)]))]),
    ) as Tables['gate'],
    paver: get('paver'),
    compost: COMPOST_KINDS.map((k) => get(`soil.compost.${k}`)),
    player: each(PLAYER_COUNT, (p) => farmer(`player.${p}`)),
    coat: Object.fromEntries(COATS.map((c) => [c, farmer(`coat.${c}`)])) as Tables['coat'],
    shadowSmall: get('shadow.small'),
    shadowLarge: get('shadow.large'),
    reach: get('highlight.reach'),
    far: get('highlight.far'),
    aura: get('highlight.aura'),
    rain: get('fx.rain'),
    snow: get('fx.snow'),
    pingLook: get('ping.look'),
    pingCheer: get('ping.cheer'),
    pennant: get('icon.pennant'),
  }
}

export function seasonIndex(season: Season): number {
  return SEASON_LIST.indexOf(season)
}
