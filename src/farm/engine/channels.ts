// Water channels (specs/farm/almanac.md rule 5). Reads only.
import { MAP_H, MAP_W, MAX_PLAYERS, SLUICE_REACH } from './constants.ts'
import { spawnTile, tileAt, tileIndex } from './map.ts'
import type { FarmState } from './types.ts'

const SIDES: readonly (readonly [number, number])[] = [[0, -1], [1, 0], [0, 1], [-1, 0]]

/** True if a channel lies on this tile. */
export function hasChannel(state: Pick<FarmState, 'channels'>, tile: number): boolean {
  return state.channels.includes(tile)
}

/** Rule 5.2: soil, or path that is not a spawn tile. */
export function canHoldChannel(tile: number): boolean {
  const x = tile % MAP_W
  const y = Math.floor(tile / MAP_W)
  const terrain = tileAt(x, y)
  if (terrain === 'soil') return true
  if (terrain !== 'path') return false
  for (let i = 0; i < MAX_PLAYERS; i++) {
    const s = spawnTile(i)
    if (s.x === x && s.y === y) return false
  }
  return true
}

/** Rule 5.4: breadth-first from channels beside water; fed when the run, counting itself, is within SLUICE_REACH. Ascending. */
export function fedChannels(state: Pick<FarmState, 'channels' | 'upgrades'>): number[] {
  const reach = SLUICE_REACH[state.upgrades.sluice - 1] ?? 0
  const laid = new Set(state.channels)
  const dist = new Map<number, number>()
  let frontier: number[] = []
  for (const t of state.channels) {
    const x = t % MAP_W
    const y = Math.floor(t / MAP_W)
    if (SIDES.some(([dx, dy]) => tileAt(x + dx, y + dy) === 'water')) {
      dist.set(t, 1)
      frontier.push(t)
    }
  }
  for (let d = 1; d < reach && frontier.length > 0; d++) {
    const next: number[] = []
    for (const t of frontier) {
      const x = t % MAP_W
      const y = Math.floor(t / MAP_W)
      for (const [dx, dy] of SIDES) {
        const n = tileIndex(x + dx, y + dy)
        if (x + dx < 0 || y + dy < 0 || x + dx >= MAP_W || y + dy >= MAP_H || !laid.has(n) || dist.has(n)) continue
        dist.set(n, d + 1)
        next.push(n)
      }
    }
    frontier = next
  }
  return [...dist.keys()].sort((a, b) => a - b)
}

/** Rule 5.5: plot tiles among the 8 tiles around a fed channel, ascending. Frost is the caller's concern. */
export function wateredByChannels(state: Pick<FarmState, 'channels' | 'upgrades' | 'plots'>): number[] {
  const out = new Set<number>()
  for (const t of fedChannels(state)) {
    const x = t % MAP_W
    const y = Math.floor(t / MAP_W)
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const n = tileIndex(x + dx, y + dy)
        if (x + dx >= 0 && y + dy >= 0 && x + dx < MAP_W && y + dy < MAP_H && Object.hasOwn(state.plots, String(n))) out.add(n)
      }
    }
  }
  return [...out].sort((a, b) => a - b)
}
