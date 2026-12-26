import { describe, expect, it } from 'vitest'
import { isPart, makeBox, partBox } from '../engine/index.ts'
import type { Level, Part } from '../engine/index.ts'
import { BRUSHES, change, changePart, placeParts, redo, START_BRUSH, startHistory, tilted, turnParts, undo } from './draft.ts'

const brush = (label: string): readonly Part[] => BRUSHES.find((b) => b.label === label)!.parts
const FLOOR = { x: 3.1, y: 20, z: -7.3, nx: 0, ny: 1, nz: 0 }

describe('placing (rule 4)', () => {
  it('has only legal parts in every brush, also when turned', () => {
    for (const { parts, label } of BRUSHES) {
      let turned = [...parts]
      for (let i = 0; i < 4; i++) {
        for (const p of placeParts(turned, FLOOR)) expect(isPart(p), label).toBe(true)
        turned = turnParts(turned)
      }
    }
    expect(BRUSHES[8]).toBe(START_BRUSH)
  })
  it('rests a part on the face it hits, on the half-metre grid', () => {
    for (const label of ['Block', 'Wall', 'Tower']) {
      const b = makeBox(partBox(placeParts(brush(label), FLOOR)[0]!), 0)
      expect(b.y - b.by).toBeCloseTo(20, 9)
      for (const edge of [b.x - b.bx, b.z - b.bz]) expect(Math.abs(edge * 2 - Math.round(edge * 2))).toBeLessThan(1e-9)
    }
    // Against a wall that looks along +x.
    const side = makeBox(partBox(placeParts([{ ...brush('Block')[0]!, w: 5 }], { x: 10, y: 21, z: 0, nx: 1, ny: 0, nz: 0 })[0]!), 0)
    expect(side.x - side.bx).toBeCloseTo(10, 9)
    // A quarter turn swaps the sides it snaps by.
    const turned = makeBox(partBox(placeParts([{ ...brush('Block')[0]!, w: 5, yaw: 6 }], { x: 10, y: 21, z: 0, nx: 0, ny: 0, nz: 1 })[0]!), 0)
    expect(turned.z - turned.bz).toBeCloseTo(0, 9)
  })
  it('lays plates on the surface', () => {
    const plate = placeParts(brush('Jump pad'), FLOOR)[0]!
    const b = makeBox(partBox(plate), 0)
    expect(b.y + b.by).toBeCloseTo(20.06, 9)
  })
  it('keeps the pieces of a group together when it turns', () => {
    const four = turnParts(turnParts(turnParts(turnParts(brush('Arch')))))
    expect(four).toEqual(brush('Arch'))
    const gap = (parts: readonly Part[]): number => Math.hypot(parts[0]!.x - parts[1]!.x, parts[0]!.z - parts[1]!.z)
    expect(gap(turnParts(brush('Arch')))).toBe(gap(brush('Arch')))
  })
})

describe('changing', () => {
  it('refuses what the format would refuse', () => {
    const block = brush('Block')[0]!
    expect(changePart(block, { w: 40 })?.w).toBe(40)
    for (const bad of [{ w: 0 }, { w: 401 }, { x: 2000 }, { pitch: 10 }, { yaw: 24 }, { x: 0.5 }]) expect(changePart(block, bad)).toBeNull()
  })
  it('goes round through every slope', () => {
    let part = brush('Block')[0]!
    const seen = new Set<number>()
    for (let i = 0; i < 19; i++) seen.add((part = tilted(part)).pitch)
    expect([seen.size, part.pitch]).toEqual([19, 0])
    expect(tilted(brush('Finish')[0]!).pitch).toBe(0)
  })
})

describe('undo and redo (GE-AC-2)', () => {
  it('walks back and forward, and a new change drops what was undone', () => {
    const level = (n: number): Level => ({ closed: false, start: { x: n, y: 0, z: 0, yaw: 0 }, parts: [] })
    let h = startHistory(level(0))
    for (const n of [1, 2, 3]) h = change(h, level(n))
    h = undo(undo(h))
    expect(h.now.start.x).toBe(1)
    expect(redo(h).now.start.x).toBe(2)
    h = change(h, level(9))
    expect(redo(h)).toBe(h)
    h = undo(undo(h))
    expect(h.now.start.x).toBe(0)
    expect(undo(h)).toBe(h)
  })
})
