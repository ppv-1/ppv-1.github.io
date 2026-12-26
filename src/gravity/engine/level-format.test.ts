import { describe, expect, it } from 'vitest'
import { idleInput } from './course-bot.ts'
import { encodeLevel, isPart, levelMap, levelProblem, MAX_PARTS, parseLevel, partBox } from './level-format.ts'
import type { Level, Part } from './level-format.ts'
import { createWorld } from './maps/kit.ts'
import { createPlayer, step } from './player.ts'
import { makeWorld, pick } from './world.ts'

const part = (set: Partial<Part> = {}): Part => ({ kind: 'block', x: 0, y: 0, z: 0, w: 20, h: 2, d: 20, yaw: 0, pitch: 0, up: 0, ...set })
const LEVEL: Level = {
  closed: false,
  start: { x: 0, y: 2, z: 8, yaw: 0 },
  parts: [
    part({ d: 200, z: -160 }), part({ kind: 'wall', x: -60, yaw: 3, pitch: -9 }), part({ kind: 'tower', x: 80, h: 120, y: -160 }), part({ kind: 'anchor', y: 60, w: 2, h: 2, d: 2 }),
    part({ kind: 'pad', y: 2, z: -60, w: 6, d: 6, up: 24 }), part({ kind: 'checkpoint', y: 2, z: -100, w: 8, d: 8, yaw: 6 }), part({ kind: 'finish', y: 2, z: -160, w: 14, d: 20 }),
  ],
}

describe('level text (GE-AC-1)', () => {
  it('survives a round trip', () => {
    expect(parseLevel(encodeLevel(LEVEL))).toEqual(LEVEL)
    expect(encodeLevel(parseLevel(encodeLevel(LEVEL))!)).toBe(encodeLevel(LEVEL))
  })
  it('refuses damaged, oversized and hostile texts', () => {
    const raw = JSON.parse(encodeLevel(LEVEL)) as { parts: unknown[][]; [key: string]: unknown }
    const row = raw.parts[0]!
    const swap = (at: number, value: unknown): string => JSON.stringify({ ...raw, parts: [row.map((v, i) => (i === at ? value : v)), ...raw.parts.slice(1)] })
    const bad = [
      '', '{', 'null', '[]', '1', '{}', JSON.stringify({ ...raw, v: 2 }), JSON.stringify({ ...raw, closed: true }), JSON.stringify({ ...raw, start: [0, 0, 0] }), JSON.stringify({ ...raw, start: [0, 0, 0, 0, 0] }),
      JSON.stringify({ ...raw, start: [0, 1e9, 0, 0] }), JSON.stringify({ ...raw, parts: {} }), JSON.stringify({ ...raw, parts: [[...row, 1]] }), JSON.stringify({ ...raw, parts: ['x'] }),
      JSON.stringify({ ...raw, parts: [...raw.parts, ...Array(MAX_PARTS).fill(row)] }), JSON.stringify({ ...raw, parts: [row] }), JSON.stringify({ ...raw, parts: [...raw.parts, ...Array(21).fill(raw.parts[5])] }), ' '.repeat(30_001),
      swap(0, 7), swap(0, -1), swap(0, 'constructor'), swap(1, 0.5), swap(1, null), swap(1, '1'), swap(1, 1921), swap(4, 0), swap(4, 401), swap(5, -3), swap(7, 24), swap(8, 10), swap(9, 5),
    ]
    for (const text of bad) expect(parseLevel(text), text.slice(0, 80)).toBeNull()
  })
  it('takes a draft without a finish only when asked', () => {
    const draft = encodeLevel({ ...LEVEL, parts: [part()] })
    expect(parseLevel(draft)).toBeNull()
    expect(parseLevel(draft, true)?.parts).toHaveLength(1)
    expect(levelProblem({ ...LEVEL, parts: [part()] })).toMatch(/finish/)
  })
  it('keeps a long part inside the limits with its turn and slope', () => {
    expect(isPart(part({ d: 400, z: 4 * 379 }))).toBe(true)
    expect(isPart(part({ d: 400, z: 4 * 381 }))).toBe(false)
    expect(isPart(part({ d: 400, z: 4 * 400, yaw: 6 }))).toBe(true)
    expect(isPart(part({ kind: 'finish', pitch: 1 }))).toBe(false)
    expect(isPart(part({ kind: 'pad', up: 9 }))).toBe(false)
  })
})

describe('level map', () => {
  it('stands the player on the start, moves the respawn and finishes', () => {
    const world = createWorld(levelMap(LEVEL, 'u-x', 'Test', ''))
    const p = createPlayer(world)
    const forward = { ...idleInput(), moveZ: 1, sprint: true }
    for (let i = 0; i < 120; i++) step(world, p, idleInput())
    expect([p.grounded, p.y]).toEqual([true, 0.5])
    // Round the pad, then over the checkpoint to the finish.
    for (let i = 0; i < 2000 && p.finishTick < 0; i++) step(world, p, { ...forward, moveX: -p.z > 8 && -p.z < 13 ? 1 : p.x > 0.5 && -p.z > 18 ? -1 : 0 })
    expect(p.finishTick).toBeGreaterThan(0)
    expect(p.spawnZ).toBeCloseTo(-25, 5)
    expect(world.killY).toBeLessThan(-20)
  })
  it('keeps the skyline off closed levels and clear of wide ones', () => {
    expect(levelMap({ ...LEVEL, closed: true }, 'u-x', 'T', '').boxes).toHaveLength(LEVEL.parts.length)
    const wide = levelMap({ ...LEVEL, parts: [...LEVEL.parts, part({ x: 1200 })] }, 'u-x', 'T', '')
    for (const b of wide.boxes.filter((s) => s.ghost)) expect(b.x + b.w / 2 < -25 || b.x - b.w / 2 > 310).toBe(true)
  })
})

describe('pick (GE-AC-2)', () => {
  const world = makeWorld([part(), part({ x: 80, h: 20, yaw: 3 }), part({ z: -80, d: 20, pitch: 6 })].map(partBox), { x: 0, y: 0, z: 0, yaw: 0 }, -50)
  it('finds the part and the face', () => {
    const top = pick(world, 1, 10, 1, 0, -1, 0, 50)!
    expect([top.box.id, top.x, top.z]).toEqual([0, 1, 1])
    expect([top.y, top.ny]).toEqual([0.5, 1])
    // A block turned by 45 degrees shows a corner; just beside it the face looks back along both axes.
    const turned = pick(world, 0, 2, 0.5, 1, 0, 0, 50)!
    expect(turned.box.id).toBe(1)
    expect(turned.nx).toBeCloseTo(-Math.SQRT1_2, 3)
    const slope = pick(world, 0, 20, -20, 0, -1, 0, 50)!
    expect(slope.box.id).toBe(2)
    expect(slope.ny).toBeCloseTo(Math.cos(Math.PI / 6), 3)
    expect(slope.nz).toBeCloseTo(0.5, 3)
  })
  it('finds nothing past the range or into the open', () => {
    expect(pick(world, 1, 60, 1, 0, -1, 0, 50)).toBeNull()
    expect(pick(world, 1, 10, 1, 0, 1, 0, 50)).toBeNull()
  })
})
