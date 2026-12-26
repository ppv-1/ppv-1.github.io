// What every map in the list has to meet. A new map is checked without a new test.
import { describe, expect, it } from 'vitest'
import { BOTS, idleInput } from '../course-bot.ts'
import { TICK_RATE } from '../constants.ts'
import { createPlayer, step } from '../player.ts'
import type { Player } from '../player.ts'
import { boxDistance, createContact, raycast } from '../world.ts'
import { MAPS } from './index.ts'
import { createWorld } from './kit.ts'

it('gives every map its own id and name', () => {
  for (const key of ['id', 'name'] as const) expect(new Set(MAPS.map((m) => m[key])).size).toBe(MAPS.length)
})

describe.each(MAPS)('map $id (rule 19)', (map) => {
  const world = createWorld(map)
  const settle = (p: Player): void => {
    for (let i = 0; i < 240; i++) step(world, p, idleInput())
  }
  it('has an id the leaderboard accepts and a text for the menu', () => {
    expect(map.id).toMatch(/^[a-z0-9-]{1,32}$/)
    expect(Number.isInteger(map.version) && map.version > 0).toBe(true)
    expect(map.name.length * map.hint.length).toBeGreaterThan(0)
  })
  it('stays inside the range a ghost can record', () => {
    for (const b of world.solids) expect(Math.max(Math.abs(b.x) + b.bx, Math.abs(b.y) + b.by, Math.abs(b.z) + b.bz)).toBeLessThan(500)
  })
  it('has a finish above the fall limit, away from the start', () => {
    const finishes = world.solids.filter((b) => b.kind === 'finish')
    expect(finishes.length).toBeGreaterThan(0)
    for (const b of finishes) {
      expect(b.y).toBeGreaterThan(map.killY)
      // The leaderboard takes no time under 5 s.
      expect(Math.hypot(b.x - world.spawn.x, b.y - world.spawn.y, b.z - world.spawn.z)).toBeGreaterThan(60)
    }
  })
  const bot = BOTS[map.id]
  it.runIf(bot)('is finished by its scripted player without a fall', () => {
    const p = createPlayer(world)
    while (p.finishTick < 0 && p.tick < 60 * TICK_RATE) step(world, p, bot!(p))
    expect(p.finishTick).toBeGreaterThan(5 * TICK_RATE)
    expect(p.respawns).toBe(0)
  })
  it('puts the player on solid ground at the start and at every checkpoint', () => {
    const p = createPlayer(world)
    settle(p)
    expect([p.grounded, p.respawns]).toEqual([true, 0])
    for (const b of world.solids.filter((c) => c.checkpoint !== null)) {
      const q = createPlayer(world)
      Object.assign(q, { x: b.x, y: b.y + b.by + 0.1, z: b.z })
      settle(q)
      expect([q.grounded, q.respawns, q.spawnX, q.spawnZ]).toEqual([true, 0, b.x, b.z])
    }
  })
})

describe.each(MAPS.filter((m) => m.anchorsOnly))('closed map $id', (map) => {
  const world = createWorld(map)
  it('has a wall, floor or ceiling in every direction from everywhere in the hall', () => {
    const solids = world.solids
    const reach = (axis: 'x' | 'y' | 'z', side: 1 | -1): number => Math.max(...solids.map((b) => side * b[axis] + { x: b.bx, y: b.by, z: b.bz }[axis]))
    const contact = createContact()
    let open = 0
    // A grid over the inside of the outer walls, from just above the fall limit. Points in solid blocks say nothing.
    for (let z = -reach('z', -1) + 3; z < reach('z', 1) - 2; z += 3) {
      for (let x = -reach('x', -1) + 2.6; x < reach('x', 1) - 2; x += 3.7) {
        for (let y = map.killY + 2; y < reach('y', 1); y += 4) {
          if (solids.some((b) => (boxDistance(b, x, y, z, contact), contact.dist <= 0))) continue
          open++
          for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1], [0.6, 0.8, 0], [-0.6, 0.8, 0], [0, 0.8, 0.6], [0, 0.8, -0.6]] as const) {
            expect(raycast(world, x, y, z, dx, dy, dz, 900), `${x} ${y} ${-z}`).toBeLessThan(900)
          }
        }
      }
    }
    expect(open).toBeGreaterThan(300)
  })
  it('has red blocks to hold', () => {
    expect(world.anchors.length).toBeGreaterThan(0)
  })
})
