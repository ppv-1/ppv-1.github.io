import { describe, expect, it } from 'vitest'
import { MAP_H, MAP_W, UNITS_PER_TILE } from '../engine/index.ts'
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

describe('zoomFor on a dense screen (FU-AC-10)', () => {
  it.each([
    [1280, 720, 1, 3],
    [2560, 1440, 2, 6],
    [3840, 2160, 1, 4],
    [3840, 2160, 2, 8],
    [1600, 900, 1.25, 4],
    [3840, 2160, 1.25, 5],
    [800, 700, 1, 2],
    [1600, 1400, 2, 4],
    [1280, 720, 0.2, 1],
  ])('%i x %i at scale %d gives %i', (w, h, scale, z) => {
    expect(zoomFor(w, h, scale)).toBe(z)
    expect(computeCamera(w, h, null, scale).zoom).toBe(z)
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

// The rule 4 viewports on the 96 x 64 map (clearing.md rule 1.11): FAR, once the map's far corner, now has land on every side.
const TABLE: readonly { w: number; h: number; zoom: number; spawn: [number, number]; mid: [number, number]; far: [number, number] }[] = [
  { w: 1440, h: 900, zoom: 3, spawn: [0, -96], mid: [240, 222], far: [1128, 822] },
  { w: 800, h: 700, zoom: 2, spawn: [0, -64], mid: [240, 98], far: [832, 498] },
  { w: 1000, h: 1000, zoom: 2, spawn: [0, -64], mid: [140, -52], far: [732, 348] },
  { w: 1800, h: 1125, zoom: 4, spawn: [0, -128], mid: [380, 334], far: [1564, 1134] },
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
    })
  }

  it('null focus centres on the map', () => {
    expect(computeCamera(1440, 900, null)).toMatchObject({ offsetX: 1584, offsetY: 1086 })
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
      [300, 1100],
    ]
    for (const [w, h] of sizes) {
      for (let ux = -2000; ux <= (MAP_W + 2) * UNITS_PER_TILE; ux += 1977) {
        for (let uy = -2000; uy <= (MAP_H + 2) * UNITS_PER_TILE; uy += 2231) {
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

describe('the larger map (clearing.md rule 1.11, CL-AC-6)', () => {
  const centre = (x: number, y: number) => ({ x: artPos((x + 0.5) * UNITS_PER_TILE), y: artPos((y + 0.5) * UNITS_PER_TILE) })

  // Offsets of the walkable corner tiles: right = 1536 * zoom - w, bottom = 1024 * zoom - h, top = -2 tile rows.
  it.each([
    { w: 1280, h: 720, zoom: 3, top: -96, right: 3328, bottom: 2352 },
    { w: 800, h: 700, zoom: 2, top: -64, right: 2272, bottom: 1348 },
  ])('stops at all four corners at $w x $h', ({ w, h, zoom, top, right, bottom }) => {
    const at = (x: number, y: number) => computeCamera(w, h, centre(x, y))
    expect(at(1, 1)).toEqual({ zoom, offsetX: 0, offsetY: top, widthPx: w, heightPx: h })
    expect(at(94, 1)).toMatchObject({ zoom, offsetX: right, offsetY: top })
    expect(at(1, 62)).toMatchObject({ zoom, offsetX: 0, offsetY: bottom })
    expect(at(94, 62)).toMatchObject({ zoom, offsetX: right, offsetY: bottom })
  })

  it.each([
    [1280, 720],
    [800, 700],
  ])('keeps the farmer in the middle across both gaps of the home fence at %i x %i', (w, h) => {
    for (let step = -30; step <= 30; step++) {
      const units = step * 100
      const east = { x: artPos(39500 + units), y: artPos(5500) }
      const e = computeCamera(w, h, east)
      expect(east.x * e.zoom - e.offsetX).toBe(w / 2)
      const south = { x: artPos(20500), y: artPos(27500 + units) }
      const s = computeCamera(w, h, south)
      expect(south.y * s.zoom - s.offsetY).toBe(h / 2)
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
    const centred = computeCamera(300, 1100, SPAWN) // zoom 1, y centred: map rows start at screen y 38
    expect(screenToTile(centred, 10, 37)).toBeNull()
    expect(screenToTile(centred, 10, 38)).toEqual({ x: 0, y: 0 })
    expect(screenToTile(centred, 10, 38 + MAP_H * TILE_PX)).toBeNull()
    const corner = computeCamera(1440, 900, SPAWN)
    expect(screenToTile(corner, -1, 10)).toBeNull()
    expect(screenToTile(corner, 10, -1)).toBeNull()
    // The overscan rows above row 0 are outside the map: nothing there is a tile (rule 4.5).
    expect(corner.offsetY).toBe(-96)
    expect(screenToTile(corner, 10, 95)).toBeNull()
    expect(screenToTile(corner, 10, 96)).toEqual({ x: 0, y: 0 })
    const far = computeCamera(1440, 900, { x: MAP_W * TILE_PX, y: MAP_H * TILE_PX })
    expect(screenToTile(far, 1440, 10)).toBeNull()
    expect(screenToTile(far, 1439, 899)).toEqual({ x: MAP_W - 1, y: MAP_H - 1 })
  })
})
