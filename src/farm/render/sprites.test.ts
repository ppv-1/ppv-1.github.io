import { describe, expect, it } from 'vitest'
import { LAYERS } from './layers.ts'
import { REQUIRED_SPRITES, TILE_PX, missingSprites } from './sprites.ts'

describe('REQUIRED_SPRITES', () => {
  it('has no duplicates and the art.md count (242 frames minus 4 DOM icons, plus the order board, the weather, 16 channel pieces the 4 rarity markers, 8 tall-grass frames, 3 co-op marks, 36 pack crop frames, the aura, 24 wild crop frames and items, 3 materials, 18 object frames, the chest 91 canvas frames of the Stock update 81 of the Pantry update, and 5 houses and 160 coat frames of the Ledger update)', () => {
    expect(new Set(REQUIRED_SPRITES).size).toBe(REQUIRED_SPRITES.length)
    expect(REQUIRED_SPRITES.length).toBe(692)
  })
  it('names the frames of every rule 5.3 family', () => {
    for (const n of [
      'ground.winter.1',
      'path',
      'water.autumn.2',
      'shore.summer.sw',
      'shore.spring.n',
      'tree.winter',
      'fence.post',
      'fence.rail.w',
      'house',
      'shop',
      'bin',
      'board',
      'soil.tilled.dry',
      'soil.tilled.wet',
      'crop.snowknot.3',
      'crop.gildplum.3',
      'item.mistcupSeed',
      'highlight.aura',
      'crop.withered',
      'item.hoe',
      'item.duskgourdSeed',
      'item.sunpod',
      'player.3.right.walk.3',
      'player.0.up.use.2',
      'player.2.left.idle',
      'shadow.small',
      'shadow.large',
      'highlight.reach',
      'highlight.far',
    ]) {
      expect(REQUIRED_SPRITES).toContain(n)
    }
    expect(REQUIRED_SPRITES).not.toContain('player.0.down.idle.0')
    expect(REQUIRED_SPRITES.filter((n) => n.startsWith('item.')).length).toBe(122)
    expect(REQUIRED_SPRITES.filter((n) => n.startsWith('crop.') && n !== 'crop.withered').length).toBe(64)
  })
  it('missingSprites returns exactly the removed names', () => {
    expect(missingSprites(REQUIRED_SPRITES)).toEqual([])
    const removed = ['house', 'crop.dewbulb.2', 'player.1.down.walk.0']
    expect(missingSprites(REQUIRED_SPRITES.filter((n) => !removed.includes(n)))).toEqual(removed)
    expect(missingSprites([])).toEqual([...REQUIRED_SPRITES])
  })
})

describe('TILE_PX', () => {
  it('is 16 here and in ui/camera.ts', () => {
    expect(TILE_PX).toBe(16)
    const cam = import.meta.glob('../ui/camera.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
    for (const text of Object.values(cam)) expect(text).toMatch(/export const TILE_PX\s*(:\s*number\s*)?=\s*16\b/)
  })
})

describe('LAYERS', () => {
  it('is the rule 5.4 order', () => {
    expect([...LAYERS]).toEqual(['terrain', 'water', 'plots', 'crops', 'sorted', 'weather', 'highlight', 'effects', 'night', 'labels'])
  })
})
