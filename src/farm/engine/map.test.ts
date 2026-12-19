import { describe, expect, it } from 'vitest'
import { MAP_H, MAP_ROWS, MAP_W, UNITS_PER_TILE } from './constants.ts'
import {
  BIN_TILE,
  BOARD_TILE,
  COUNTER_TILE,
  DOOR_TILE,
  inReach,
  isTillable,
  isWalkable,
  plotAt,
  playerTile,
  spawnCentre,
  spawnTile,
  targetTile,
  tileAt,
  tileCentre,
  tileIndex,
  tileOfIndex,
} from './map.ts'
import type { Terrain, TileXY } from './types.ts'
import { addPlayer, makeState, setPlot } from './test-helpers.ts'
import * as engineIndex from './index.ts'

const LEGEND = '.=1234#DSBQ~TF'
const ALL_TERRAIN: readonly Terrain[] = ['soil', 'path', 'wall', 'door', 'counter', 'bin', 'water', 'tree', 'fence', 'board']

function countChar(ch: string): number {
  return MAP_ROWS.join('').split(ch).length - 1
}

function charAt(t: TileXY): string {
  return MAP_ROWS[t.y]?.[t.x] ?? ''
}

describe('map (rule 5)', () => {
  it('G-AC-48 MAP_ROWS has 28 rows of 40 legend characters', () => {
    expect(MAP_ROWS.length).toBe(MAP_H)
    for (const row of MAP_ROWS) {
      expect(row.length).toBe(MAP_W)
      for (const ch of row) expect(LEGEND.includes(ch)).toBe(true)
    }
  })

  it('G-AC-48 one each of D, S, B, Q, 1..4, and 840 soil tiles', () => {
    for (const ch of 'DSBQ1234') expect(countChar(ch)).toBe(1)
    expect(countChar('.')).toBe(840)
    let soil = 0
    for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) if (tileAt(x, y) === 'soil') soil++
    expect(soil).toBe(840)
  })

  it('almanac.md 3.1 the board is in reach from the path below and beside it, not from two tiles away', () => {
    const state = makeState()
    for (const [x, y, near] of [[15, 5, true], [16, 5, true], [17, 5, true], [15, 4, true], [14, 5, false]] as const) {
      addPlayer(state, 'p1', { tile: { x, y } })
      expect(inReach(state, 'p1', BOARD_TILE.x, BOARD_TILE.y)).toBe(near)
    }
  })

  it('G-AC-48 DOOR_TILE, COUNTER_TILE, BIN_TILE, BOARD_TILE and the spawn tiles match MAP_ROWS', () => {
    expect(DOOR_TILE).toEqual({ x: 5, y: 4 })
    expect(COUNTER_TILE).toEqual({ x: 14, y: 3 })
    expect(BIN_TILE).toEqual({ x: 21, y: 4 })
    expect(engineIndex.DOOR_TILE).toBe(DOOR_TILE)
    expect(engineIndex.COUNTER_TILE).toBe(COUNTER_TILE)
    expect(engineIndex.BIN_TILE).toBe(BIN_TILE)
    expect(charAt(DOOR_TILE)).toBe('D')
    expect(charAt(COUNTER_TILE)).toBe('S')
    expect(BOARD_TILE).toEqual({ x: 16, y: 4 })
    expect(engineIndex.BOARD_TILE).toBe(BOARD_TILE)
    expect(isWalkable('board')).toBe(false)
    expect(charAt(BOARD_TILE)).toBe('Q')
    expect(tileAt(BOARD_TILE.x, BOARD_TILE.y)).toBe('board')
    expect(charAt(BIN_TILE)).toBe('B')
    expect(tileAt(DOOR_TILE.x, DOOR_TILE.y)).toBe('door')
    expect(tileAt(COUNTER_TILE.x, COUNTER_TILE.y)).toBe('counter')
    expect(tileAt(BIN_TILE.x, BIN_TILE.y)).toBe('bin')
    for (let i = 0; i < 4; i++) {
      expect(charAt(spawnTile(i))).toBe(String(i + 1))
      expect(tileAt(spawnTile(i).x, spawnTile(i).y)).toBe('path')
    }
    expect(spawnTile(0)).toEqual({ x: 4, y: 5 })
    expect(spawnTile(1)).toEqual({ x: 6, y: 5 })
    expect(spawnTile(2)).toEqual({ x: 3, y: 5 })
    expect(spawnTile(3)).toEqual({ x: 7, y: 5 })
  })

  it('spawnTile throws RangeError for any other index', () => {
    for (const bad of [-1, 4, 1.5, Number.NaN]) expect(() => spawnTile(bad)).toThrow(RangeError)
  })

  it('G-AC-48 tileAt maps the legend and returns null outside the map or for a non-integer', () => {
    expect(tileAt(1, 1)).toBe('soil')
    expect(tileAt(1, 5)).toBe('path')
    expect(tileAt(4, 5)).toBe('path')
    expect(tileAt(2, 1)).toBe('wall')
    expect(tileAt(30, 1)).toBe('water')
    expect(tileAt(0, 0)).toBe('tree')
    expect(tileAt(0, 1)).toBe('fence')
    for (const [x, y] of [[-1, 0], [0, -1], [MAP_W, 0], [0, MAP_H], [0.5, 1], [Number.NaN, 1]] as const) {
      expect(tileAt(x, y)).toBeNull()
    }
  })

  it('G-AC-48 the border is blocked', () => {
    for (let x = 0; x < MAP_W; x++) {
      expect(isWalkable(tileAt(x, 0) ?? 'wall')).toBe(false)
      expect(isWalkable(tileAt(x, MAP_H - 1) ?? 'wall')).toBe(false)
    }
    for (let y = 0; y < MAP_H; y++) {
      expect(isWalkable(tileAt(0, y) ?? 'wall')).toBe(false)
      expect(isWalkable(tileAt(MAP_W - 1, y) ?? 'wall')).toBe(false)
    }
  })

  it('G-AC-48 all walkable tiles are 4-connected', () => {
    const walkable: number[] = []
    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        const t = tileAt(x, y)
        if (t !== null && isWalkable(t)) walkable.push(tileIndex(x, y))
      }
    }
    const first = walkable[0] ?? 0
    const seen = new Set<number>([first])
    const queue = [first]
    while (queue.length > 0) {
      const { x, y } = tileOfIndex(queue.pop() ?? 0)
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const) {
        const t = tileAt(nx, ny)
        const i = tileIndex(nx, ny)
        if (t !== null && isWalkable(t) && !seen.has(i)) {
          seen.add(i)
          queue.push(i)
        }
      }
    }
    expect(seen.size).toBe(walkable.length)
  })

  it('G-AC-48 door, counter, bin and board each have a walkable tile in reach', () => {
    for (const target of [DOOR_TILE, COUNTER_TILE, BIN_TILE, BOARD_TILE]) {
      let found = false
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const t = tileAt(target.x + dx, target.y + dy)
          if (t !== null && isWalkable(t)) found = true
        }
      }
      expect(found).toBe(true)
    }
  })

  it('isWalkable is true only for soil and path; isTillable only for soil', () => {
    for (const t of ALL_TERRAIN) {
      expect(isWalkable(t)).toBe(t === 'soil' || t === 'path')
      expect(isTillable(t)).toBe(t === 'soil')
    }
  })

  it('tileIndex and tileOfIndex are inverse', () => {
    expect(tileIndex(3, 10)).toBe(10 * MAP_W + 3)
    for (const i of [0, 1, MAP_W - 1, MAP_W, 523, MAP_W * MAP_H - 1]) {
      const t = tileOfIndex(i)
      expect(tileIndex(t.x, t.y)).toBe(i)
    }
    expect(tileOfIndex(tileIndex(17, 22))).toEqual({ x: 17, y: 22 })
  })

  it('tileCentre and spawnCentre give tile centres in units', () => {
    expect(tileCentre({ x: 0, y: 0 })).toEqual({ x: UNITS_PER_TILE / 2, y: UNITS_PER_TILE / 2 })
    expect(spawnCentre(0)).toEqual({ x: 4500, y: 5500 })
    expect(spawnCentre(3)).toEqual({ x: 7500, y: 5500 })
  })

  it('plotAt returns the live plot, or null when untilled or outside the map', () => {
    const s = makeState()
    const p = setPlot(s, 3, 10)
    expect(plotAt(s, 3, 10)).toBe(p)
    expect(plotAt(s, 4, 10)).toBeNull()
    expect(plotAt(s, -1, 0)).toBeNull()
    expect(plotAt(s, MAP_W, 0)).toBeNull()
  })

  it('G-AC-29 playerTile is the tile stood on, or the one being stepped to', () => {
    const s = makeState()
    const p = addPlayer(s, 'p1', { tile: { x: 6, y: 9 } })
    expect(playerTile(p)).toEqual({ x: 6, y: 9 })
    p.facing = 'right'
    for (const x of [6540, 6980, 7020, 7500]) {
      p.x = x
      expect(playerTile(p)).toEqual({ x: 7, y: 9 })
    }
    p.facing = 'left'
    for (const x of [7460, 7020, 6980, 6500]) {
      p.x = x
      expect(playerTile(p)).toEqual({ x: 6, y: 9 })
    }
  })
})

describe('reach (rule 7)', () => {
  it('G-AC-25 inReach: Chebyshev distance 1 is in reach, 2 is not', () => {
    const s = makeState()
    addPlayer(s, 'p1', { tile: { x: 6, y: 9 } })
    expect(inReach(s, 'p1', 7, 10)).toBe(true)
    expect(inReach(s, 'p1', 5, 8)).toBe(true)
    expect(inReach(s, 'p1', 6, 9)).toBe(true)
    expect(inReach(s, 'p1', 8, 9)).toBe(false)
    expect(inReach(s, 'p1', 6, 11)).toBe(false)
    expect(inReach(s, 'p1', 8, 11)).toBe(false)
    expect(inReach(s, 'p2', 6, 9)).toBe(false)
  })

  it('inReach is false outside the map', () => {
    const s = makeState()
    addPlayer(s, 'p1', { tile: { x: 0, y: 0 } })
    expect(inReach(s, 'p1', -1, 0)).toBe(false)
    expect(inReach(s, 'p1', 0, -1)).toBe(false)
  })

  it('G-AC-25 targetTile follows facing, null for an unknown player', () => {
    const s = makeState()
    const p = addPlayer(s, 'p1', { tile: { x: 6, y: 9 } })
    p.facing = 'up'
    expect(targetTile(s, 'p1')).toEqual({ x: 6, y: 8 })
    p.facing = 'down'
    expect(targetTile(s, 'p1')).toEqual({ x: 6, y: 10 })
    p.facing = 'left'
    expect(targetTile(s, 'p1')).toEqual({ x: 5, y: 9 })
    p.facing = 'right'
    expect(targetTile(s, 'p1')).toEqual({ x: 7, y: 9 })
    p.x = 6540
    expect(targetTile(s, 'p1')).toEqual({ x: 8, y: 9 })
    expect(inReach(s, 'p1', 8, 9)).toBe(true)
    expect(inReach(s, 'p1', 5, 9)).toBe(false)
    expect(targetTile(s, 'p2')).toBeNull()
  })
})
