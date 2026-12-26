// Layers 6 and 9 (ui.md rule 5.4): the depth-sorted props and players, and the name labels.
import { Container } from 'pixi.js'
import type { Sprite, Texture } from 'pixi.js'
import { COUNTER_TILE, DOOR_TILE, isStepping, MAP_H, MAP_W, MAX_PLAYERS, moveSpeedUnits, MOVE_SPEED_UNITS, tileAt, YEAR_GOALS_ON } from '../engine/index.ts'
import type { FarmState, Season } from '../engine/index.ts'
import type { Camera } from './camera-type.ts'
import { inView } from './chunks.ts'
import { useFrame, walkFrame } from './effects.ts'
import { createFishingView } from './fishing.ts'
import type { FishingView } from './fishing.ts'
import { binSortKey, boardSortKey, buildingFootprint } from './footprint.ts'
import { placeLabels } from './labels.ts'
import type { Plate } from './labels.ts'
import { createPlate } from './plate.ts'
import type { NamePlate } from './plate.ts'
import { overscanTiles } from './overscan.ts'
import type { Effects } from './effects.ts'
import { makeSprite, setTexture, tileFootX, tileFootY } from './pool.ts'
import { compareSorted } from './sort.ts'
import type { SortKey } from './sort.ts'
import { TILE_PX } from './sprites.ts'
import type { PlayerFrames, Tables } from './textures.ts'

/** Drop shadow alpha (art.md rule 2: applied here, never baked). */
export const SHADOW_ALPHA = 0.35
/** Shadows sit this many art px above the feet line so they read as under the object. */
const SHADOW_LIFT = 1
const UNITS_PER_ART_PX = 1000 / TILE_PX
export const LABEL_GAP_PX = 2
const PLAYER_HEIGHT = 24
const HOUSE_FOOT_TILE = buildingFootprint(DOOR_TILE)
const SHOP_FOOT_TILE = buildingFootprint(COUNTER_TILE)

interface Entity {
  readonly node: Container
  readonly body: Sprite
  readonly key: SortKey
  /** Set for trees so a season change swaps their texture. */
  readonly isTree: boolean
}

function artPos(units: number): number {
  return Math.round(units / UNITS_PER_ART_PX)
}

export interface Actors {
  readonly sorted: Container
  /** Screen-space container (not scaled with the world). */
  readonly labels: Container
  /** Top centre of each visible plate after the last update, screen px. */
  readonly heads: ReadonlyMap<string, { x: number; y: number }>
  /** `pennants`: ids of the players who wear the pennant (almanac.md rule 7.4). */
  update(state: Readonly<FarmState>, camera: Camera, nowMs: number, fx: Effects, pennants: ReadonlySet<string>, props?: readonly Prop[], reduced?: boolean): void
}

/** Something another module put into `sorted`, ordered with the trees and players (pens and orchard trees). */
export interface Prop {
  readonly node: Container
  readonly key: SortKey
}

interface PlayerSlot {
  entity: Entity
  shadow: Sprite
  plate: NamePlate
  /** The shirt over the body; only while the player wears a coat other than `own`. */
  coat: Sprite | null
  fishing: FishingView
}

export function createActors(tables: Tables): Actors {
  const sorted = new Container()
  sorted.sortableChildren = true
  const labels = new Container()
  const entities: Entity[] = []

  const add = (
    parent: Container,
    tex: Texture,
    shadowTex: Texture | null,
    footX: number,
    footY: number,
    kind: SortKey['kind'],
    id: string,
    isTree = false,
  ): Entity => {
    const node = new Container()
    node.position.set(footX, footY)
    if (shadowTex) {
      const sh = makeSprite(node, shadowTex)
      sh.alpha = SHADOW_ALPHA
      sh.position.set(0, -SHADOW_LIFT)
    }
    const body = makeSprite(node, tex)
    parent.addChild(node)
    const e: Entity = { node, body, key: { footY, kind, x: footX, id }, isTree }
    entities.push(e)
    return e
  }

  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      if (tileAt(x, y) === 'tree') {
        add(sorted, tables.tree.spring, tables.shadowLarge, tileFootX(x), tileFootY(y), 'prop', `tree:${y * MAP_W + x}`, true)
      }
    }
  }
  // Decoration above row 0, same tiles and seasons, so the camera's top overscan never shows a blank band.
  for (const t of overscanTiles()) {
    if (t.tree) add(sorted, tables.tree.spring, tables.shadowLarge, tileFootX(t.x), tileFootY(t.y), 'prop', `tree:o${t.y}:${t.x}`, true)
  }
  const house = add(
    sorted,
    tables.house.plain,
    null,
    (HOUSE_FOOT_TILE.x + HOUSE_FOOT_TILE.w / 2) * TILE_PX,
    HOUSE_FOOT_TILE.bottom * TILE_PX,
    'prop',
    'house',
  )
  add(
    sorted,
    tables.shop,
    null,
    (SHOP_FOOT_TILE.x + SHOP_FOOT_TILE.w / 2) * TILE_PX,
    SHOP_FOOT_TILE.bottom * TILE_PX,
    'prop',
    'shop',
  )
  // Anchored by its bottom edge on the bin tile; the 16 x 32 sprite's open lid rises above a player in front.
  const bin = binSortKey()
  add(sorted, tables.bin, tables.shadowLarge, bin.x, bin.footY, 'prop', bin.id)
  const board = boardSortKey()
  add(sorted, tables.board, tables.shadowLarge, board.x, board.footY, 'prop', board.id)

  const slots: PlayerSlot[] = []
  for (let i = 0; i < MAX_PLAYERS; i++) {
    const entity = add(sorted, tables.player[i].down.idle, tables.shadowSmall, 0, 0, 'player', `slot${i}`)
    entity.node.visible = false
    const plate = createPlate(tables.pennant)
    labels.addChild(plate.node)
    slots.push({ entity, shadow: entity.node.children[0] as Sprite, plate, coat: null, fishing: createFishingView(tables, entity.node, entity.body) })
  }

  /** Lays the coat frame just above the body, so a rod stays on the side of the farmer it was on. */
  const dress = (slot: PlayerSlot, tex: Texture | null): void => {
    const { node, body } = slot.entity
    if (!tex) {
      slot.coat?.destroy()
      slot.coat = null
    } else if (slot.coat) setTexture(slot.coat, tex)
    else {
      slot.coat = makeSprite(null, tex)
      node.addChildAt(slot.coat, node.getChildIndex(body) + 1)
    }
  }

  let lastSeason: Season | null = null
  let order: Entity[] = []
  let seenView = ''
  const heads = new Map<string, { x: number; y: number }>()

  return {
    sorted,
    labels,
    heads,
    update(state, camera, nowMs, fx, pennants, props = [], reduced = false) {
      if (state.season !== lastSeason) {
        const tex = tables.tree[state.season]
        for (const e of entities) if (e.isTree) setTexture(e.body, tex)
        lastSeason = state.season
      }
      setTexture(house.body, tables.house[YEAR_GOALS_ON ? state.house : 'plain'])
      // Trees out of view are hidden and left out of the depth sort (clearing.md rule 2.2).
      const view = `${camera.offsetX},${camera.offsetY},${camera.zoom},${camera.widthPx},${camera.heightPx}`
      if (view !== seenView) {
        seenView = view
        for (const e of entities) {
          if (!e.isTree) continue
          const { x, y } = e.node.position
          // The 32 x 32 tree stands on (x, y); its shadow reaches a few px below.
          e.node.visible = inView(camera, x - TILE_PX, y - 2 * TILE_PX, x + TILE_PX, y + TILE_PX / 2)
        }
        order = entities.filter((e) => !e.isTree || e.node.visible)
      }
      for (const s of slots) {
        s.entity.node.visible = false
        s.plate.node.visible = false
      }
      const plates: Plate[] = []
      const shown = new Map<string, PlayerSlot>()
      for (const id in state.players) {
        const p = state.players[id]
        const slot = slots[p.spawnIndex]
        if (!slot || p.asleep) continue
        const fx0 = artPos(p.x)
        const fy0 = artPos(p.y)
        const frames = tables.player[p.spawnIndex][p.facing]
        const useF = useFrame(fx, p.id, nowMs)
        // The stride keeps pace with the farm's move speed (almanac.md rule 14.13).
        const walkMs = (nowMs * moveSpeedUnits(state.settings, p.run, state.skills)) / MOVE_SPEED_UNITS.normal
        // The farmer holds the last use frame while a line is out (pantry.md rule 12.6).
        const moving = p.moveX !== 0 || p.moveY !== 0 || isStepping(p)
        const pose = (f: PlayerFrames): Texture => (useF >= 0 ? f.use[useF] : p.line ? f.use[2] : moving ? f.walk[walkFrame(walkMs)] : f.idle)
        setTexture(slot.entity.body, pose(frames))
        dress(slot, YEAR_GOALS_ON && p.coat !== 'own' ? pose(tables.coat[p.coat][p.facing]) : null)
        slot.entity.node.position.set(fx0, fy0)
        slot.entity.node.visible = true
        const dipped = !reduced && p.line !== null && state.clockMs >= p.line.biteAt
        slot.fishing.update(p, useF, dipped, reduced)
        slot.entity.key.footY = fy0
        slot.entity.key.x = fx0
        slot.entity.key.id = p.id
        const { node, tag } = slot.plate
        slot.plate.set(p.name, pennants.has(p.id))
        // Screen space, whole backing px, so the text never blurs between zoom steps.
        const lx = Math.round(fx0 * camera.zoom - camera.offsetX)
        const ly = Math.round((fy0 - PLAYER_HEIGHT) * camera.zoom - camera.offsetY) - LABEL_GAP_PX
        node.position.set(lx, ly)
        node.visible = true
        plates.push({ id: p.id, x: lx, bottom: ly, w: tag.width, h: tag.height })
        shown.set(p.id, slot)
      }
      heads.clear()
      for (const [id, bottom] of placeLabels(plates)) {
        const slot = shown.get(id)
        if (!slot) continue
        const { node, tag } = slot.plate
        node.y = bottom
        heads.set(id, { x: node.x, y: bottom - tag.height })
      }
      const all: Prop[] = props.length === 0 ? order : [...order, ...props]
      all.sort((a, b) => compareSorted(a.key, b.key))
      for (let i = 0; i < all.length; i++) all[i].node.zIndex = i
    },
  }
}

