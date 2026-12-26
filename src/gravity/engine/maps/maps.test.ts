// What every map in the list has to meet. A new map is checked without a new test.
import { describe, expect, it } from 'vitest'
import { BOTS, idleInput } from '../course-bot.ts'
import { TICK_RATE } from '../constants.ts'
import { createPlayer, step } from '../player.ts'
import type { Player } from '../player.ts'
import { boxDistance, createContact, raycast } from '../world.ts'
import { MAPS } from './index.ts'
import { createWorld } from './kit.ts'
import { UNDERCROFT } from './undercroft.ts'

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
      expect(Math.hypot(b.x - world.spawn.x, b.y - world.spawn.y, b.z - world.spawn.z)).toBeGreaterThan(100)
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

it('Undercroft is closed: every way up, sideways and out of the ends meets a wall', () => {
  const world = createWorld(UNDERCROFT)
  const contact = createContact()
  let open = 0
  for (let s = -5; s < 397; s += 2) {
    for (const x of [-11.5, 0.7, 11.5]) {
      for (let y = -10; y < 58; y += 4) {
        // A ray says nothing about the box it starts in.
        if (world.solids.some((b) => (boxDistance(b, x, y, -s, contact), contact.dist <= 0))) continue
        open++
        expect(raycast(world, x, y, -s, 0, 1, 0, 200)).toBeLessThan(80)
        for (const d of [-1, 1]) {
          expect(raycast(world, x, y, -s, d, 0, 0, 200)).toBeLessThan(26)
          expect(raycast(world, x, y, -s, 0, 0, d, 900)).toBeLessThan(420)
        }
      }
    }
  }
  expect(open).toBeGreaterThan(1000)
})
