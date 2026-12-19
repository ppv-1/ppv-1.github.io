import { describe, expect, it } from 'vitest'
import { MAP_W, tileAt } from '../engine/index.ts'
import { TOP_OVERSCAN_ROWS } from './camera-type.ts'
import { overscanTiles } from './overscan.ts'
import { TOP_OVERSCAN_ROWS as FROM_INDEX } from './index.ts'

describe('overscan rows (ui.md rules 4.4 and 15.11)', () => {
  it('repeats row 0 in rows -TOP_OVERSCAN_ROWS..-1, tree where row 0 has a tree', () => {
    expect(FROM_INDEX).toBe(TOP_OVERSCAN_ROWS)
    const tiles = overscanTiles()
    expect(tiles).toHaveLength(TOP_OVERSCAN_ROWS * MAP_W)
    for (const t of tiles) {
      expect(t.y).toBeLessThan(0)
      expect(t.y).toBeGreaterThanOrEqual(-TOP_OVERSCAN_ROWS)
      expect(t.tree).toBe(tileAt(t.x, 0) === 'tree')
      expect(tileAt(t.x, t.y)).toBeNull()
    }
  })
})
