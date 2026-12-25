import { describe, expect, it } from 'vitest'
import { CLEAR_ROWS, HOME_H, HOME_W, MAP_H, MAP_ROWS, MAP_W, UNITS_PER_TILE } from './constants.ts'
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

/** The map before clearing.md rule 1, which is the home field now. */
const OLD_MAP_ROWS: readonly string[] = [
  'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
  'F.#######...#####.............~~~~~....F',
  'F.#######...#####............~~~~~~~T..F',
  'F.#######...##S##............~~~~~~~...F',
  'F.###D###...====Q....B........~~~~~....F',
  'F==31=24===============================F',
  'F...................=..................F',
  'F...................=..................F',
  'F...................=..................F',
  'F...................=.................TF',
  'F...................=..................F',
  'F...................=..................F',
  'FT..................=..................F',
  'FT..................=FFFFFFF...........F',
  'F...................=..................F',
  'F...................=..................F',
  'F..........T........=..................F',
  'F...................=..................F',
  'F...................=..................F',
  'F...................=..........T.......F',
  'F...................=..................F',
  'F...................=..................F',
  'F...................=..................F',
  'F................T..=..................F',
  'F...................=..................F',
  'F...................=..................F',
  'F...................=.....TT...........F',
  'FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF',
]

function countChar(ch: string): number {
  return MAP_ROWS.join('').split(ch).length - 1
}

function charAt(t: TileXY): string {
  return MAP_ROWS[t.y]?.[t.x] ?? ''
}

describe('map (rule 5)', () => {
  it('CL-AC-1 MAP_ROWS has 64 rows of 96 legend characters', () => {
    expect([MAP_W, MAP_H, MAP_ROWS.length]).toEqual([96, 64, 64])
    for (const row of MAP_ROWS) {
      expect(row.length).toBe(MAP_W)
      for (const ch of row) expect(LEGEND.includes(ch)).toBe(true)
    }
  })

  it('CL-AC-1 one each of D, S, B, Q, 1..4, and the counts of rule 1.6', () => {
    for (const ch of 'DSBQ1234') expect(countChar(ch)).toBe(1)
    expect([...'.=~TF'].map(countChar)).toEqual([5086, 181, 261, 277, 290])
    let soil = 0
    let home = 0
    let clear = 0
    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        if (tileAt(x, y) !== 'soil') continue
        soil++
        if (x < HOME_W && y < HOME_H) home++
        if (x < HOME_W && y <= CLEAR_ROWS) clear++
      }
    }
    expect([soil, home, soil - home, clear]).toEqual([5086, 840, 4246, 262])
  })

  it('CL-AC-2 the home field is the old map, but for the two gaps in its fence', () => {
    const home = MAP_ROWS.slice(0, HOME_H).map((row) => row.slice(0, HOME_W))
    const changed: [number, number, string, string][] = []
    OLD_MAP_ROWS.forEach((row, y) => [...row].forEach((ch, x) => (home[y]?.[x] === ch ? 0 : changed.push([x, y, ch, home[y]?.[x] ?? '']))))
    expect(OLD_MAP_ROWS.map((row) => row.length)).toEqual(Array.from({ length: HOME_H }, () => HOME_W))
    expect(changed).toEqual([[39, 5, 'F', '='], [20, 27, 'F', '=']])
  })

  it('rule 1.3 the border is trees in row 0 and fence on the other three sides', () => {
    expect(MAP_ROWS[0]).toBe('T'.repeat(MAP_W))
    expect(MAP_ROWS[MAP_H - 1]).toBe('F'.repeat(MAP_W))
    for (const row of MAP_ROWS.slice(1)) expect([row[0], row[MAP_W - 1]]).toEqual(['F', 'F'])
  })

  it('rule 1.4 the lanes make a ring of path: row 5, column 62, row 44, column 20', () => {
    for (let x = 20; x <= 62; x++) expect([tileAt(x, 5), tileAt(x, 44)]).toEqual(['path', 'path'])
    for (let y = 5; y <= 44; y++) expect([tileAt(20, y), tileAt(62, y)]).toEqual(['path', 'path'])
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
