import { describe, expect, it } from 'vitest'
import { BIN_TILE, BOARD_TILE, COUNTER_TILE, DOOR_TILE } from '../engine/index.ts'
import { binSortKey, boardSortKey, buildingFootprint } from './footprint.ts'
import { compareSorted } from './sort.ts'
import { artPos } from './test-art.ts'

describe('buildingFootprint (game.md rule 5.2)', () => {
  it('the house is x 2..8, y 1..4 around the door, so its sprite foot is x 2, 7 wide, bottom 5', () => {
    expect(buildingFootprint(DOOR_TILE)).toEqual({ x: 2, w: 7, bottom: 5 })
  })

  it('the shop stall is x 12..16, y 1..3 around the counter, so its foot is x 12, 5 wide, bottom 4', () => {
    expect(buildingFootprint(COUNTER_TILE)).toEqual({ x: 12, w: 5, bottom: 4 })
  })

  it('the bin is its own one-tile footprint and touches neither building', () => {
    expect(buildingFootprint(BIN_TILE)).toEqual({ x: BIN_TILE.x, w: 1, bottom: BIN_TILE.y + 1 })
  })

  it('the board sorts like the bin and leaves the stall footprint beside it alone', () => {
    const board = boardSortKey()
    expect(board).toEqual({ footY: (BOARD_TILE.y + 1) * 16, kind: 'prop', x: BOARD_TILE.x * 16 + 8, id: 'board' })
    const below = { footY: artPos((BOARD_TILE.y + 1) * 1000 + 500), kind: 'player' as const, x: board.x, id: 'p' }
    expect(compareSorted(board, below)).toBeLessThan(0)
  })

  it('the bin sorts by the bottom of tile (21,4): a player on the path below is in front, one north of it behind', () => {
    const bin = binSortKey()
    expect(bin.footY).toBe((BIN_TILE.y + 1) * 16)
    const below = { footY: artPos((BIN_TILE.y + 1) * 1000 + 500), kind: 'player' as const, x: bin.x, id: 'p' }
    const north = { footY: artPos((BIN_TILE.y - 1) * 1000 + 500), kind: 'player' as const, x: bin.x, id: 'p' }
    expect(compareSorted(bin, below)).toBeLessThan(0)
    expect(compareSorted(bin, north)).toBeGreaterThan(0)
  })
})
