// Co-op pings (almanac.md rules 7.1, 7.2, 7.5): one mark per player, its life, its hop and its place. Pure: no Pixi, no clock.
import { PING_MS } from '../engine/index.ts'
import type { GameEvent, PingIntent } from '../engine/index.ts'
import type { Camera } from './camera-type.ts'
import { TILE_PX } from './sprites.ts'

/** Art px a mark rises in each hop, and the time of one hop. */
export const HOP_PX = 3
export const HOP_MS = 600
/** Tiles kept free when a mark is drawn at the edge of the view: clear of the top strip and the hotbar. */
const EDGE_SIDE = 1
const EDGE_TOP = 4
const EDGE_BOTTOM = 4

export interface PingMark {
  kind: PingIntent['kind']
  tx: number
  ty: number
  startMs: number
}

/** By player id, so a new ping replaces the player's last one. */
export type Pings = Map<string, PingMark>

/** Takes the `pinged` events in and drops marks older than PING_MS. */
export function updatePings(pings: Pings, events: readonly GameEvent[], nowMs: number): void {
  for (const e of events) if (e.type === 'pinged') pings.set(e.playerId, { kind: e.kind, tx: e.tx, ty: e.ty, startMs: nowMs })
  for (const [id, mark] of pings) if (nowMs - mark.startMs >= PING_MS) pings.delete(id)
}

/** Art px above the resting place; always 0 with reduced motion. */
export function pingHop(ageMs: number, reduced: boolean): number {
  return reduced ? 0 : Math.round(HOP_PX * Math.abs(Math.sin((Math.PI * ageMs) / HOP_MS)))
}

/**
 * Screen point of a mark: (x, y) itself inside the view, else the nearest point clear of the HUD. `arrow` follows the
 * name there, so an edge mark never reads as a mark on the tile under it; '' inside the view.
 */
export function placePing(x: number, y: number, camera: Camera): { x: number; y: number; arrow: string } {
  const { widthPx: w, heightPx: h } = camera
  if (x >= 0 && x <= w && y >= 0 && y <= h) return { x, y, arrow: '' }
  const tile = TILE_PX * camera.zoom
  return {
    x: Math.min(Math.max(x, EDGE_SIDE * tile), w - EDGE_SIDE * tile),
    y: Math.min(Math.max(y, EDGE_TOP * tile), h - EDGE_BOTTOM * tile),
    arrow: x < 0 ? ' ←' : x > w ? ' →' : y < 0 ? ' ↑' : ' ↓',
  }
}
