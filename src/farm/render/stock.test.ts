import { Container, Sprite } from 'pixi.js'
import { describe, expect, it, vi } from 'vitest'
import { MAP_H, MAP_W, penCover, tileAt, UNITS_PER_TILE } from '../engine/index.ts'
import type { FarmState, Pen } from '../engine/index.ts'
import { addPlayer, makeState, setCrop } from '../engine/test-helpers.ts'
import { createField } from './field.ts'
import { createHighlights } from './overlay.ts'
import { tileFootX } from './pool.ts'
import {
  ANIMAL_FLOOR_ROW,
  animalMark,
  animalPose,
  BOWL_CENTRE,
  bowlShown,
  createStock,
  fenceArms,
  gateAxis,
  MARK_CENTRES,
  STEP_MS,
} from './stock.ts'
import { cameraAt, fakeTables } from './test-art.ts'

vi.mock('../engine/constants.ts', async (original) => ({
  ...(await original<object>()),
  PENS_ON: true,
  ORCHARD_ON: true,
  COMPOST_ON: true,
  DECOR_ON: true,
}))

const tables = fakeTables()
const tileIdx = (x: number, y: number): number => y * MAP_W + x
const always = (): boolean => true
const soil: [number, number][] = []
for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) if (tileAt(x, y) === 'soil') soil.push([x, y])

function sprites(node: Container): Sprite[] {
  return node instanceof Sprite ? [node] : node.children.flatMap((c) => sprites(c as Container))
}
const labels = (node: Container): string[] => sprites(node).map((s) => s.texture.label ?? '')
const onTile = (node: Container, x: number, y: number): string[] =>
  sprites(node).filter((s) => s.x === tileFootX(x) && s.y === (y + 1) * 16).map((s) => s.texture.label ?? '')

const fullPen = (): Pen => ({
  species: 'fennock',
  trough: 4,
  animals: [
    { happiness: 50, tended: false, product: null },
    { happiness: 80, tended: true, product: 'epic' },
    { happiness: 80, tended: true, product: null },
  ],
})

describe('pen pictures (stock.md rules 14.6 and 15.6)', () => {
  it('keeps every animal above the front rail, within 2 px of home, and still with reduced motion', () => {
    const seen = new Set<string>()
    for (let place = 0; place < 3; place++) {
      const home = animalPose(776, place, 0, true)
      for (let t = 0; t < 16 * STEP_MS; t += STEP_MS / 2) {
        const p = animalPose(776, place, t, false)
        expect(p.y + 15).toBeLessThanOrEqual(ANIMAL_FLOOR_ROW)
        expect(Math.abs(p.x - home.x)).toBeLessThanOrEqual(2)
        expect(animalPose(776, place, t, true)).toEqual(home)
        seen.add(`${place}:${p.frame}`)
      }
    }
    expect(seen.size).toBe(6)
  })

  it('gives one mark at most, the bowl exactly when tonight leaves an animal unfed, and mark boxes that are apart', () => {
    const pen = fullPen()
    expect(animalMark(pen, 0)).toEqual({ kind: 'tend' })
    expect(animalMark(pen, 1)).toEqual({ kind: 'product', item: 'fennockFloss', rarity: 'epic' })
    expect(animalMark(pen, 2)).toBeNull()
    expect(bowlShown(pen)).toBe(true)
    pen.trough = 6
    expect(bowlShown(pen)).toBe(false)
    expect(bowlShown({ species: null, trough: 0, animals: [] })).toBe(false)
    const boxes = [...MARK_CENTRES, BOWL_CENTRE]
    for (const a of boxes) for (const b of boxes) if (a !== b) expect(Math.abs(a.x - b.x) >= 16 || Math.abs(a.y - b.y) >= 16).toBe(true)
  })

  it('draws back, animals, front, trough in order, and frees a pen that leaves or is lifted', () => {
    const state = makeState()
    state.pens['776'] = fullPen()
    const sorted = new Container()
    const stock = createStock(tables, sorted)
    stock.update(state, always, 0, true)
    expect(stock.props).toHaveLength(1)
    expect(labels(stock.props[0].node).filter((l) => !l.startsWith('shadow'))).toEqual([
      'pen.back',
      'animal.fennock.0',
      'animal.fennock.0',
      'animal.fennock.0',
      'pen.front',
      'trough.full',
    ])
    const shown = sprites(stock.marks).filter((s) => s.visible).map((s) => s.texture.label)
    expect(shown.sort()).toEqual(['item.fennockFloss', 'mark.hungry', 'mark.tend', 'rarity.epic'])
    state.pens['776'].trough = 0
    stock.update(state, always, 0, true)
    expect(labels(stock.props[0].node)).toContain('trough.empty')
    stock.update(state, () => false, 0, true)
    expect(stock.props).toEqual([])
    expect(sprites(sorted)).toEqual([])
    stock.update(state, always, 0, true)
    delete state.pens['776']
    stock.update(state, always, 0, true)
    expect(sprites(sorted)).toEqual([])
  })

  it('draws a tree by stage and season, sorted by its tile', () => {
    const state = makeState()
    state.trees[String(tileIdx(8, 8))] = { kind: 'veilpear', days: 10 }
    const stock = createStock(tables, new Container())
    stock.update(state, always, 0, false)
    expect(labels(stock.props[0].node)).toContain('orchard.veilpear.3.spring')
    expect(stock.props[0].key.footY).toBe(9 * 16)
    state.season = 'winter'
    state.trees[String(tileIdx(8, 8))].days = 0
    stock.update(state, always, 0, false)
    expect(labels(stock.props[0].node)).toContain('orchard.veilpear.0.winter')
  })
})

describe('fences, gates, paving and compost in the field (rules 7, 8 and 14.5)', () => {
  const state = (): FarmState => {
    const s = makeState()
    s.decor = { [tileIdx(10, 8)]: 'railFence', [tileIdx(11, 8)]: 'fieldGate', [tileIdx(10, 9)]: 'railFence', [tileIdx(14, 8)]: 'paver' }
    return s
  }

  it('gives an arm toward each fence or gate beside, and a gate its axis', () => {
    const s = state()
    expect(fenceArms(s, tileIdx(10, 8))).toBe(2 | 4)
    expect(gateAxis(s, tileIdx(11, 8))).toBe('h')
    s.decor = { [tileIdx(11, 7)]: 'railFence', [tileIdx(11, 8)]: 'fieldGate' }
    expect(gateAxis(s, tileIdx(11, 8))).toBe('v')
  })

  it('draws them, redraws the neighbours of a change, and opens a gate for a player on any part of it', () => {
    const s = state()
    const field = createField(tables)
    const camera = cameraAt(5, 3, 640, 640)
    field.update(s, camera)
    expect(onTile(field.crops, 10, 8)).toEqual(['railFence.post', 'railFence.e', 'railFence.s'])
    expect(onTile(field.crops, 11, 8)).toEqual(['fieldGate.h.closed'])
    expect(onTile(field.plots, 14, 8)).toEqual(['paver'])

    const player = addPlayer(s, 'me')
    player.x = 11 * UNITS_PER_TILE + UNITS_PER_TILE / 2
    player.y = 7 * UNITS_PER_TILE + UNITS_PER_TILE / 2 + 10
    player.facing = 'down'
    field.update(s, camera)
    expect(onTile(field.crops, 11, 8)).toEqual(['fieldGate.h.open'])
    player.y -= UNITS_PER_TILE
    field.update(s, camera)
    expect(onTile(field.crops, 11, 8)).toEqual(['fieldGate.h.closed'])

    delete s.decor[String(tileIdx(11, 8))]
    field.update(s, camera)
    expect(onTile(field.crops, 11, 8)).toEqual([])
    expect(onTile(field.crops, 10, 8)).toEqual(['railFence.post', 'railFence.s'])
  })

  it('lays compost between the soil and the crop, and takes it away when used', () => {
    const s = makeState()
    setCrop(s, 12, 8, { kind: 'dewbulb', days: 3 })
    s.plots[String(tileIdx(12, 8))].compost = 'quick'
    const field = createField(tables)
    field.update(s, cameraAt(5, 3, 640, 640))
    expect(onTile(field.plots, 12, 8)).toEqual(['soil.tilled.dry', 'soil.compost.quick'])
    delete s.plots[String(tileIdx(12, 8))].compost
    field.update(s, cameraAt(5, 3, 640, 640))
    expect(onTile(field.plots, 12, 8)).toEqual(['soil.tilled.dry'])
  })

  it('stays within the chunk and sprite limits with 4 pens, 24 trees, a long fence and 1,500 plots', () => {
    const s = makeState()
    const free = soil.slice()
    const corners = [[50, 4], [60, 4], [50, 14], [60, 14]].map(([x, y]) => tileIdx(x, y))
    for (const c of corners) s.pens[String(c)] = fullPen()
    const covered = new Set(corners.flatMap(penCover))
    const open = free.filter(([x, y]) => !covered.has(tileIdx(x, y)))
    for (const [x, y] of open.slice(0, 24)) s.trees[String(tileIdx(x, y))] = { kind: 'rustquince', days: 7 }
    for (const [x, y] of open.slice(24, 524)) s.decor[String(tileIdx(x, y))] = 'railFence'
    for (const [x, y] of open.slice(524, 2024)) setCrop(s, x, y, { kind: 'dewbulb', days: 3 })
    const field = createField(tables)
    const stock = createStock(tables, new Container())
    const sweep = (): void => {
      for (let y = 0; y <= MAP_H; y += 4) {
        for (let x = 0; x <= MAP_W; x += 4) {
          field.update(s, cameraAt(x, y))
          stock.update(s, field.isLive, 0, false)
          const { liveChunks, fieldSprites } = field.counts()
          expect(liveChunks).toBeLessThanOrEqual(12)
          expect(fieldSprites).toBeLessThanOrEqual(256 * 12 + 2 * 1500)
          expect(stock.props.length).toBeLessThanOrEqual(28)
        }
      }
    }
    sweep()
    const first = field.counts().fieldSprites
    sweep()
    expect(field.counts().fieldSprites).toBe(first)
    field.update(s, cameraAt(10 * MAP_W, 10 * MAP_H))
    stock.update(s, field.isLive, 0, false)
    expect(stock.props).toEqual([])
    expect(sprites(stock.marks)).toEqual([])
  }, 60_000)
})

describe('highlights of a pen (stock.md rule 15.2)', () => {
  const tiles = Array.from({ length: 9 }, (_, i) => ({ x: 10 + (i % 3), y: 8 + Math.floor(i / 3) }))
  const shown = (h: ReturnType<typeof createHighlights>, label: string): number =>
    sprites(h.container).filter((s) => s.visible && s.texture.label === label).length

  it('marks all 9 tiles of a pen that can stand', () => {
    const highlights = createHighlights(tables)
    highlights.update(tiles, [], null)
    expect(shown(highlights, 'highlight.reach')).toBe(9)
  })

  it('outlines every refused tile, and clears them when nothing is refused', () => {
    const highlights = createHighlights(tables)
    highlights.update([], [], null, tiles)
    expect(shown(highlights, 'highlight.far')).toBe(9)
    highlights.update([], [], null)
    expect(shown(highlights, 'highlight.far')).toBe(0)
  })
})
