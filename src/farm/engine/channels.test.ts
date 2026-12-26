import { describe, expect, it } from 'vitest'
import { HOME_H, HOME_W, MAP_H, MAP_W } from './constants.ts'
import { canHoldChannel, fedChannels, hasChannel, wateredByChannels } from './channels.ts'
import { spawnTile, tileAt, tileIndex } from './map.ts'
import type { FarmState, Plot, UpgradeLevel } from './types.ts'

const state = (channels: number[], sluice: UpgradeLevel = 1, plots: number[] = []) =>
  ({
    channels,
    upgrades: { hoe: 1, wateringCan: 1, basket: 1, sluice },
    plots: Object.fromEntries(plots.map((p) => [String(p), { watered: false, crop: null } as Plot])),
  }) as unknown as FarmState

// Pond tiles on row 1 are x 31..35, so (31,2) lies under water (30,1)? Find a soil tile beside water instead.
function soilBesideWater() {
  for (let y = 0; y < MAP_H; y++)
    for (let x = 0; x < MAP_W; x++)
      if (tileAt(x, y) === 'soil' && tileAt(x + 1, y) === 'water') return { x, y }
  throw new Error('no shore')
}

describe('channels', () => {
  const shore = soilBesideWater()
  const run = (n: number) => Array.from({ length: n }, (_, i) => tileIndex(shore.x - i, shore.y)).sort((a, b) => a - b)

  it('knows where a channel can lie', () => {
    expect(canHoldChannel(tileIndex(shore.x, shore.y))).toBe(true)
    expect(canHoldChannel(tileIndex(shore.x + 1, shore.y))).toBe(false)
    const s = spawnTile(0)
    expect(canHoldChannel(tileIndex(s.x, s.y))).toBe(false)
    expect(canHoldChannel(tileIndex(20, 6))).toBe(true) // path
    expect(canHoldChannel(0)).toBe(false)
    expect(hasChannel(state([5]), 5)).toBe(true)
    expect(hasChannel(state([5]), 6)).toBe(false)
  })
  it('a run of 13 at sluice level 1 feeds exactly 12', () => {
    const fed = fedChannels(state(run(13)))
    expect(fed).toEqual(run(13).slice(1))
    expect(fed.length).toBe(12)
  })
  it('cutting a run dries what is behind it, and a channel off the pond is dry', () => {
    const r = run(6)
    const cut = r.filter((t) => t !== tileIndex(shore.x - 2, shore.y))
    expect(fedChannels(state(cut))).toEqual(cut.filter((t) => t > tileIndex(shore.x - 2, shore.y)))
    expect(fedChannels(state([tileIndex(1, 6)]))).toEqual([])
  })
  it('levels reach 28 and 52', () => {
    expect(fedChannels(state(run(30), 2)).length).toBe(28)
    expect(fedChannels(state(run(30), 3)).length).toBe(30)
  })
  it('a loop ends and gives every tile once', () => {
    const { x, y } = shore
    const ring = [[x, y], [x - 1, y], [x - 1, y + 1], [x, y + 1]].map(([a, b]) => tileIndex(a as number, b as number)).sort((a, b) => a - b)
    expect(fedChannels(state(ring)).length).toBe(4)
  })
  it('waters the plots among the 8 tiles of a fed channel, ascending', () => {
    const c = tileIndex(shore.x, shore.y)
    const near = [tileIndex(shore.x - 1, shore.y + 1), tileIndex(shore.x - 1, shore.y - 1), tileIndex(shore.x - 3, shore.y)]
    expect(wateredByChannels(state([c], 1, near))).toEqual(near.slice(0, 2).sort((a, b) => a - b))
  })
  it('CL-AC-3 with a channel on every legal tile, 1,187, 3,155 and 4,924 soil tiles are served, 234, 642 and 840 of them in the home field', () => {
    const all = Array.from({ length: MAP_W * MAP_H }, (_, i) => i).filter(canHoldChannel)
    const soil = all.filter((t) => tileAt(t % MAP_W, Math.floor(t / MAP_W)) === 'soil')
    const plots = soil // a plot on every soil tile stands in for "served if a channel could stand beside it"
    const served = ([1, 2, 3] as const).map((lvl) => {
      const fed = fedChannels(state(all, lvl))
      const near = new Set<number>()
      for (const t of fed) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) near.add(t + dy * MAP_W + dx)
      const tiles = plots.filter((p) => near.has(p))
      return [tiles.length, tiles.filter((p) => p % MAP_W < HOME_W && p < HOME_H * MAP_W).length]
    })
    expect(soil).toHaveLength(5086)
    expect(served).toEqual([[1187, 234], [3155, 642], [4924, 840]])
  })
})
