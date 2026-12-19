import { describe, expect, it } from 'vitest'
import { MAP_H, MAP_W } from '../engine/index.ts'
import { TOP_OVERSCAN_ROWS } from '../render/camera-type.ts'
import { artPos, computeCamera, MAX_ZOOM, MIN_VIEW_TILES_H, MIN_VIEW_TILES_W, screenToTile, TILE_PX, zoomFor } from './camera.ts'

describe('constants', () => {
  it('match ui.md rule 1', () => {
    expect([TILE_PX, MIN_VIEW_TILES_W, MIN_VIEW_TILES_H, MAX_ZOOM]).toEqual([16, 24, 14, 4])
  })
})

describe('zoomFor (FU-AC-10)', () => {
  it.each([
    [1440, 900, 3],
    [800, 700, 2],
    [1800, 1125, 4],
    [300, 200, 1],
    [3840, 2160, 4],
    [1000, 1000, 2],
  ])('%i x %i gives %i', (w, h, z) => {
    expect(zoomFor(w, h)).toBe(z)
  })
})

describe('artPos', () => {
  it('rounds units to art px', () => {
    expect(artPos(4500)).toBe(72)
    expect(artPos(5500)).toBe(88)
    expect(artPos(20000)).toBe(320)
    expect(artPos(14000)).toBe(224)
    expect(artPos(31)).toBe(0)
    expect(artPos(32)).toBe(1)
  })
})

const SPAWN = { x: artPos(4500), y: artPos(5500) }
const MID = { x: artPos(20000), y: artPos(14000) }
const FAR = { x: artPos(38500), y: artPos(26500) }

// Rule 4 table. 1000 x 1000 at MID: the formula gives x = 320 * 2 - 500 = 140; the spec table prints 240, a
// typo (240 is the 800 x 700 value). The formula of rule 4.4 is followed; see the report.
const TABLE: readonly { w: number; h: number; zoom: number; spawn: [number, number]; mid: [number, number]; far: [number, number] }[] = [
  { w: 1440, h: 900, zoom: 3, spawn: [0, -96], mid: [240, 222], far: [480, 444] },
  { w: 800, h: 700, zoom: 2, spawn: [0, -64], mid: [240, 98], far: [480, 196] },
  { w: 1000, h: 1000, zoom: 2, spawn: [0, -52], mid: [140, -52], far: [280, -52] },
  { w: 1800, h: 1125, zoom: 4, spawn: [0, -128], mid: [380, 334], far: [760, 667] },
]

describe('computeCamera (FU-AC-11)', () => {
  for (const row of TABLE) {
    it(`matches the rule 4 table at ${row.w} x ${row.h}`, () => {
      for (const [focus, want] of [
        [SPAWN, row.spawn],
        [MID, row.mid],
        [FAR, row.far],
      ] as const) {
        expect(computeCamera(row.w, row.h, focus)).toEqual({
          zoom: row.zoom,
          offsetX: want[0],
          offsetY: want[1],
          widthPx: row.w,
          heightPx: row.h,
        })
      }
      expect(row.zoom * MAP_W * TILE_PX).toBe(row.zoom === 3 ? 1920 : row.zoom === 2 ? 1280 : 2560)
    })
  }

  it('null focus centres on the map', () => {
    expect(computeCamera(1440, 900, null)).toMatchObject({ offsetX: 240, offsetY: 222 })
  })

  it('offsets are integers and never show outside the map on a larger axis', () => {
    const sizes: [number, number][] = [
      [1440, 900],
      [800, 700],
      [1000, 1000],
      [1800, 1125],
      [1365, 767],
      [301, 199],
      [3840, 2160],
    ]
    for (const [w, h] of sizes) {
      for (let ux = -2000; ux <= 42000; ux += 977) {
        for (let uy = -2000; uy <= 30000; uy += 1231) {
          const cam = computeCamera(w, h, { x: artPos(ux), y: artPos(uy) })
          const mw = MAP_W * TILE_PX * cam.zoom
          const mh = MAP_H * TILE_PX * cam.zoom
          expect(Number.isInteger(cam.offsetX) && Number.isInteger(cam.offsetY)).toBe(true)
          if (mw >= w) expect(cam.offsetX >= 0 && cam.offsetX + w <= mw).toBe(true)
          else expect(cam.offsetX).toBe(-Math.floor((w - mw) / 2))
          // y may scroll up into the decorative overscan rows above row 0 (rule 4.4).
          if (mh >= h) expect(cam.offsetY >= -TOP_OVERSCAN_ROWS * TILE_PX * cam.zoom && cam.offsetY + h <= mh).toBe(true)
          else expect(cam.offsetY).toBe(-Math.floor((h - mh) / 2))
        }
      }
    }
  })
})

describe('screenToTile (FU-AC-12)', () => {
  for (const row of TABLE) {
    it(`maps every tile centre back to its tile at ${row.w} x ${row.h}`, () => {
      for (const focus of [SPAWN, MID, FAR]) {
        const cam = computeCamera(row.w, row.h, focus)
        const size = cam.zoom * TILE_PX
        for (let ty = 0; ty < MAP_H; ty++) {
          for (let tx = 0; tx < MAP_W; tx++) {
            const px = tx * size + size / 2 - cam.offsetX
            const py = ty * size + size / 2 - cam.offsetY
            expect(screenToTile(cam, px, py)).toEqual({ x: tx, y: ty })
          }
        }
      }
    })
  }

  it('points outside the map give null', () => {
    const centred = computeCamera(1000, 1000, MID) // y centred: map rows start at screen y 52
    expect(screenToTile(centred, 10, 51)).toBeNull()
    expect(screenToTile(centred, 10, 52)).toEqual({ x: 4, y: 0 })
    expect(screenToTile(centred, 10, 52 + 896)).toBeNull()
    const corner = computeCamera(1440, 900, SPAWN)
    expect(screenToTile(corner, -1, 10)).toBeNull()
    expect(screenToTile(corner, 10, -1)).toBeNull()
    // The overscan rows above row 0 are outside the map: nothing there is a tile (rule 4.5).
    expect(corner.offsetY).toBe(-96)
    expect(screenToTile(corner, 10, 95)).toBeNull()
    expect(screenToTile(corner, 10, 96)).toEqual({ x: 0, y: 0 })
    const far = computeCamera(1440, 900, FAR)
    expect(screenToTile(far, 1440, 10)).toBeNull()
    expect(screenToTile(far, 1439, 899)).toEqual({ x: 39, y: 27 })
  })
})
