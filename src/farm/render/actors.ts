// Layers 6 and 9 (ui.md rule 5.4): the depth-sorted props and players, and the name labels.
import { BitmapText, Container, Texture } from 'pixi.js'
import type { Sprite } from 'pixi.js'
import { COUNTER_TILE, DOOR_TILE, isStepping, MAP_H, MAP_W, MAX_PLAYERS, moveSpeedUnits, MOVE_SPEED_UNITS, tileAt } from '../engine/index.ts'
import type { FarmState, Season } from '../engine/index.ts'
import type { Camera } from './camera-type.ts'
import { useFrame, walkFrame } from './effects.ts'
import { binSortKey, boardSortKey, buildingFootprint } from './footprint.ts'
import { placeLabels } from './labels.ts'
import type { Plate } from './labels.ts'
import { overscanTiles } from './overscan.ts'
import type { Effects } from './effects.ts'
import { makeSprite, setTexture, tileFootX, tileFootY } from './pool.ts'
import { compareSorted } from './sort.ts'
import type { SortKey } from './sort.ts'
import { TILE_PX } from './sprites.ts'
import type { Tables } from './textures.ts'

/** Drop shadow alpha (art.md rule 2: applied here, never baked). */
export const SHADOW_ALPHA = 0.35
/** Shadows sit this many art px above the feet line so they read as under the object. */
const SHADOW_LIFT = 1
const UNITS_PER_ART_PX = 1000 / TILE_PX
export const LABEL_FONT_SIZE = 13
export const LABEL_GAP_PX = 2
export const LABEL_PAD_X = 3
export const LABEL_PAD_Y = 1
const LABEL_TEXT = 0xf1e4c4
const LABEL_TAG = 0x2b2118
/** Opaque (ui.md rule 15.11): see-through plates lost contrast over the whitewashed wall. */
const LABEL_TAG_ALPHA = 1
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
  update(state: Readonly<FarmState>, camera: Camera, nowMs: number, fx: Effects): void
}

interface PlayerSlot {
  entity: Entity
  shadow: Sprite
  tag: Sprite
  label: BitmapText
  labelNode: Container
  name: string | null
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
  add(
    sorted,
    tables.house,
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
    const labelNode = new Container()
    const tag = makeSprite(labelNode, Texture.WHITE)
    tag.anchor.set(0.5, 1)
    tag.tint = LABEL_TAG
    tag.alpha = LABEL_TAG_ALPHA
    const label = new BitmapText({
      text: ' ',
      style: { fontFamily: 'Bitter, Georgia, serif', fontSize: LABEL_FONT_SIZE, fontWeight: '700', fill: LABEL_TEXT },
    })
    label.anchor.set(0.5, 1)
    label.position.set(0, -LABEL_PAD_Y)
    labelNode.addChild(label)
    labelNode.visible = false
    labels.addChild(labelNode)
    slots.push({ entity, shadow: entity.node.children[0] as Sprite, tag, label, labelNode, name: null })
  }

  let lastSeason: Season | null = null
  const order = entities.slice()

  return {
    sorted,
    labels,
    update(state, camera, nowMs, fx) {
      if (state.season !== lastSeason) {
        const tex = tables.tree[state.season]
        for (const e of entities) if (e.isTree) setTexture(e.body, tex)
        lastSeason = state.season
      }
      for (const s of slots) {
        s.entity.node.visible = false
        s.labelNode.visible = false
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
        const walkMs = (nowMs * moveSpeedUnits(state.settings, p.run)) / MOVE_SPEED_UNITS.normal
        const tex = useF >= 0 ? frames.use[useF] : p.moveX !== 0 || p.moveY !== 0 || isStepping(p) ? frames.walk[walkFrame(walkMs)] : frames.idle
        setTexture(slot.entity.body, tex)
        slot.entity.node.position.set(fx0, fy0)
        slot.entity.node.visible = true
        slot.entity.key.footY = fy0
        slot.entity.key.x = fx0
        slot.entity.key.id = p.id
        if (slot.name !== p.name) {
          slot.name = p.name
          slot.label.text = p.name
          const w = Math.ceil(slot.label.width) + LABEL_PAD_X * 2
          const h = Math.ceil(slot.label.height) + LABEL_PAD_Y * 2
          slot.tag.width = w
          slot.tag.height = h
        }
        // Screen space, whole backing px, so the text never blurs between zoom steps.
        const lx = Math.round(fx0 * camera.zoom - camera.offsetX)
        const ly = Math.round((fy0 - PLAYER_HEIGHT) * camera.zoom - camera.offsetY) - LABEL_GAP_PX
        slot.labelNode.position.set(lx, ly)
        slot.labelNode.visible = true
        plates.push({ id: p.id, x: lx, bottom: ly, w: slot.tag.width, h: slot.tag.height })
        shown.set(p.id, slot)
      }
      for (const [id, bottom] of placeLabels(plates)) {
        const slot = shown.get(id)
        if (slot) slot.labelNode.y = bottom
      }
      order.sort((a, b) => compareSorted(a.key, b.key))
      for (let i = 0; i < order.length; i++) order[i].node.zIndex = i
    },
  }
}

