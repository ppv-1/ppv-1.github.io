import { Graphics } from 'pixi.js'
import type { Container, Sprite } from 'pixi.js'
import { describe, expect, it, vi } from 'vitest'
import { COAT_COLOURS, HOUSE_COLOURS, MOVE_SPEED_UNITS, moveSpeedUnits, UNITS_PER_TILE } from '../engine/index.ts'
import type { Facing, Season } from '../engine/index.ts'
import { addPlayer, makeState } from '../engine/test-helpers.ts'
import { createActors } from './actors.ts'
import { createEffects, ingestEvents, walkFrame } from './effects.ts'
import { FACINGS, REQUIRED_SPRITES, SEASON_LIST } from './sprites.ts'
import { cameraAt, fakeTables } from './test-art.ts'

vi.mock('../engine/constants.ts', async (original) => ({ ...(await original<object>()), YEAR_GOALS_ON: true, SKILLS_ON: true }))

// Real plates measure text, which needs a DOM.
vi.mock('./plate.ts', async () => {
  const { Container } = await import('pixi.js')
  return { createPlate: () => ({ node: new Container(), tag: { width: 10, height: 10 }, set: () => undefined }) }
})

const tables = fakeTables()
const camera = cameraAt(0, 0)
const parts = (node: Container): string[] =>
  node.children.map((c) => (c instanceof Graphics ? 'rod' : ((c as Sprite).texture.label ?? '')))

function stand() {
  const state = makeState()
  const player = addPlayer(state, 'me', { facing: 'down' })
  player.x = player.y = 8 * UNITS_PER_TILE + UNITS_PER_TILE / 2
  const actors = createActors(tables)
  const fx = createEffects()
  const slot = (): Container =>
    actors.sorted.children.find((n) => n.visible && parts(n).some((l) => l.startsWith('player.'))) as Container
  const update = (now = 0): void => actors.update(state, camera, now, fx, new Set())
  const house = (): string[] => actors.sorted.children.flatMap((n) => parts(n)).filter((l) => l.startsWith('house'))
  return { state, player, actors, fx, slot, update, house }
}

describe('house colour (ledger.md rule 6)', () => {
  it('draws the house of the farm in every season, and the plain one for plain', () => {
    const { state, update, house } = stand()
    update()
    expect(house()).toEqual(['house'])
    for (const colour of HOUSE_COLOURS.slice(1)) {
      state.house = colour
      for (const season of SEASON_LIST as Season[]) {
        state.season = season
        update()
        expect(house()).toEqual([`house.${colour}`])
      }
    }
    state.house = 'plain'
    update()
    expect(house()).toEqual(['house'])
  })
})

describe('coats (ledger.md rules 6 and 12.6)', () => {
  it('adds no sprite for own, and drops it again', () => {
    const { player, slot, update } = stand()
    update()
    expect(slot().children).toHaveLength(2)
    player.coat = 'dusk'
    update()
    expect(parts(slot())).toEqual(['shadow.small', 'player.0.down.idle', 'coat.dusk.down.idle'])
    player.coat = 'own'
    update()
    expect(slot().children).toHaveLength(2)
  })

  it('always shows the body facing, pose and frame', () => {
    const { player, fx, slot, update } = stand()
    const seen = new Set<string>()
    const check = (now: number): void => {
      update(now)
      const [, body, coat] = parts(slot()).filter((l) => l !== 'rod' && !l.startsWith('fish.'))
      expect(coat).toBe(body.replace(/^player\.0\./, `coat.${player.coat}.`))
      seen.add(body)
    }
    for (const colour of COAT_COLOURS.slice(1)) {
      player.coat = colour
      for (const facing of FACINGS as Facing[]) {
        player.facing = facing
        player.moveX = 0
        player.line = null
        check(0)
        player.moveX = 1
        for (let now = 0; now < 1000; now += 50) check(now)
        player.moveX = 0
        player.line = { tx: 9, ty: 8, biteAt: 9e6 }
        check(0)
      }
    }
    player.line = null
    ingestEvents(fx, [{ type: 'lineCast', t: 0, playerId: 'me', tx: 9, ty: 8 }], { localPlayerId: 'me', target: null, nowMs: 5000, seed: 1 })
    for (let now = 5000; now < 5600; now += 20) check(now)
    for (const n of ['walk.3', 'use.0', 'use.1', 'use.2']) expect([...seen].some((s) => s.endsWith(n))).toBe(true)
  })

  it('lies under the rod, or over a rod that is under the farmer', () => {
    const { player, slot, update } = stand()
    player.facing = 'right'
    player.line = { tx: 9, ty: 8, biteAt: 9e6 }
    update()
    player.coat = 'rust' // put on while the rod is already out
    update()
    expect(parts(slot())).toEqual(['shadow.small', 'player.0.right.use.2', 'coat.rust.right.use.2', 'rod', 'fish.float.0'])
    player.facing = 'up'
    update()
    expect(parts(slot())).toEqual(['shadow.small', 'rod', 'fish.float.0', 'player.0.up.use.2', 'coat.rust.up.use.2'])
  })

  it('dresses every player on their own', () => {
    const { state, player, actors, update } = stand()
    const other = addPlayer(state, 'b')
    other.coat = 'chalk'
    other.x = other.y = player.x + 2 * UNITS_PER_TILE
    update()
    const labels = actors.sorted.children.filter((n) => n.visible).flatMap((n) => parts(n)).filter((l) => l.startsWith('coat.'))
    expect(labels).toEqual([`coat.chalk.${other.facing}.idle`])
  })
})

describe('walk animation (ledger.md rule 2)', () => {
  it('keeps pace with the speed the skills give', () => {
    const { state, player, slot, update } = stand()
    state.skills = { field: 1e6, stock: 1e6, water: 1e6, workshop: 1e6 }
    player.moveX = 1
    const perked = moveSpeedUnits(state.settings, false, state.skills)
    expect(perked).toBeGreaterThan(moveSpeedUnits(state.settings, false))
    const now = 1000
    update(now)
    expect(parts(slot())[1]).toBe(`player.0.down.walk.${walkFrame((now * perked) / MOVE_SPEED_UNITS.normal)}`)
  })
})

describe('required art', () => {
  it('names the five houses and all coat frames', () => {
    for (const n of ['house.meadow', 'house.peach', 'coat.rust.down.idle', 'coat.dusk.right.walk.3', 'coat.chalk.up.use.2']) {
      expect(REQUIRED_SPRITES).toContain(n)
    }
    expect(REQUIRED_SPRITES.filter((n) => n.startsWith('coat.'))).toHaveLength(160)
    expect(REQUIRED_SPRITES).not.toContain('house.plain')
  })
})
