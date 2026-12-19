// Draws the pings in the labels layer, so night and weather never dim them (almanac.md rule 7.5).
import { Container } from 'pixi.js'
import { MAX_PLAYERS } from '../engine/index.ts'
import type { FarmState, GameEvent } from '../engine/index.ts'
import type { Camera } from './camera-type.ts'
import { pingHop, placePing, updatePings } from './pings.ts'
import type { Pings } from './pings.ts'
import { createPlate } from './plate.ts'
import { makeSprite, setTexture, tileCentreX, tileCentreY } from './pool.ts'
import { TILE_PX } from './sprites.ts'
import type { Tables } from './textures.ts'

/** Screen px between a mark and the plate above it or the head plate below it. */
const GAP_PX = 2

export interface PingLayer {
  readonly container: Container
  /** `heads`: top centre of each visible player's name plate, screen px. */
  update(state: Readonly<FarmState>, events: readonly GameEvent[], camera: Camera, nowMs: number, reduced: boolean, heads: ReadonlyMap<string, { x: number; y: number }>): void
}

export function createPingLayer(tables: Tables): PingLayer {
  const container = new Container()
  const pings: Pings = new Map()
  const slots = Array.from({ length: MAX_PLAYERS }, () => {
    const sprite = makeSprite(container, tables.pingLook)
    sprite.visible = false
    const plate = createPlate(tables.pennant)
    container.addChild(plate.node)
    return { sprite, plate }
  })
  return {
    container,
    update(state, events, camera, nowMs, reduced, heads) {
      updatePings(pings, events, nowMs)
      for (const s of slots) {
        s.sprite.visible = false
        s.plate.node.visible = false
      }
      for (const [id, mark] of pings) {
        const player = state.players[id]
        if (player === undefined) continue
        const slot = slots[player.spawnIndex]
        if (slot === undefined) continue
        const { sprite, plate } = slot
        const head = mark.kind === 'cheer' ? heads.get(id) : undefined
        const at = placePing(
          head?.x ?? tileCentreX(mark.tx) * camera.zoom - camera.offsetX,
          head ? head.y - GAP_PX : tileCentreY(mark.ty) * camera.zoom - camera.offsetY,
          camera,
        )
        setTexture(sprite, mark.kind === 'look' ? tables.pingLook : tables.pingCheer)
        // Both marks point down, so they stand on their tip.
        sprite.anchor.set(0.5, 1)
        sprite.scale.set(camera.zoom)
        sprite.position.set(at.x, at.y - pingHop(nowMs - mark.startMs, reduced) * camera.zoom)
        sprite.visible = true
        // A cheer right above its sender's own plate needs no second name.
        if (head && at.arrow === '') continue
        plate.set(player.name + at.arrow, false)
        plate.node.position.set(at.x, sprite.y - TILE_PX * camera.zoom - GAP_PX)
        plate.node.visible = true
      }
    },
  }
}
