import { Graphics, Sprite } from 'pixi.js'
import type { Container } from 'pixi.js'
import { describe, expect, it, vi } from 'vitest'
import { farmMinute, MAP_H, MAP_W, MACHINE_IDS, tileAt, UNITS_PER_TILE } from '../engine/index.ts'
import type { FarmState, GameEvent, MachineId } from '../engine/index.ts'
import { addPlayer, makeState } from '../engine/test-helpers.ts'
import { createActors } from './actors.ts'
import { createEffects, ingestEvents, useFrame } from './effects.ts'
import { createField } from './field.ts'
import { floatAt, linePixels, rodAt, rodPixels } from './fishing.ts'
import { BUSY_FRAME_MINUTES } from './encode.ts'
import { ITEM_LIST, REQUIRED_SPRITES } from './sprites.ts'
import { cameraAt, fakeTables } from './test-art.ts'

vi.mock('../engine/constants.ts', async (original) => ({
  ...(await original<object>()),
  FISHING_ON: true,
  MACHINES_ON: true,
}))

// Real plates measure text, which needs a DOM.
vi.mock('./plate.ts', async () => {
  const { Container } = await import('pixi.js')
  return { createPlate: () => ({ node: new Container(), tag: { width: 10, height: 10 }, set: () => undefined }) }
})

const tables = fakeTables()
const idx = (x: number, y: number): number => y * MAP_W + x
const soil: [number, number][] = []
for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) if (tileAt(x, y) === 'soil') soil.push([x, y])

function sprites(node: Container): Sprite[] {
  return node instanceof Sprite ? [node] : node.children.flatMap((c) => sprites(c as Container))
}
const onTile = (node: Container, x: number, y: number): string[] =>
  sprites(node)
    .filter((s) => s.x >= x * 16 && s.x < (x + 1) * 16 && s.y > y * 16 && s.y <= (y + 1) * 16)
    .map((s) => s.texture.label ?? '')

describe('pantry sprite ids (pantry.md rule 12)', () => {
  it('lists the rod, the fish, the machines and every product, and the canvas frames', () => {
    expect(ITEM_LIST).toEqual(expect.arrayContaining(['withyRod', 'siltwink', 'emberBox', 'dewbulbCordial', 'siltwinkSmoked']))
    expect(ITEM_LIST.length).toBe(56 + 1 + 10 + 4 + 51)
    for (const n of ['machine.pulpPress', 'machine.sunRack.busy.1', 'machine.done', 'fish.float.0', 'fish.float.1']) {
      expect(REQUIRED_SPRITES).toContain(n)
    }
  })
})

describe('machines in the field (pantry.md rule 7.3)', () => {
  const load = (s: FarmState, offset: number, rarity?: 'epic') => ({ item: 'dewbulb' as const, rarity, readyAt: farmMinute(s) + offset })
  const camera = cameraAt(5, 3, 640, 640)

  it('shows empty, busy in two frames, and done with its tag and rarity, all inside the tile', () => {
    const s = makeState()
    s.machines = {
      [idx(10, 8)]: { kind: 'pulpPress', load: null },
      [idx(11, 8)]: { kind: 'sunRack', load: load(s, 1000) },
      [idx(12, 8)]: { kind: 'emberBox', load: load(s, 0, 'epic') },
    }
    const field = createField(tables)
    field.update(s, camera)
    expect(onTile(field.crops, 10, 8)).toEqual(['machine.pulpPress'])
    const first = onTile(field.crops, 11, 8)
    expect(first[0]).toMatch(/^machine\.sunRack\.busy\.[01]$/)
    expect(onTile(field.crops, 12, 8)).toEqual(['machine.emberBox', 'rarity.epic', 'machine.done'])
    const tag = sprites(field.crops).find((x) => x.texture.label === 'machine.done') as Sprite
    // Centre of an 8 x 8 picture at offset (8, 0) of the tile.
    expect([tag.x, tag.y]).toEqual([12 * 16 + 12, 8 * 16 + 4])

    s.clockMs += BUSY_FRAME_MINUTES * 400
    field.update(s, camera)
    expect(onTile(field.crops, 11, 8)).not.toEqual(first)
    field.update(s, camera, true)
    expect(onTile(field.crops, 11, 8)).toEqual(['machine.sunRack.busy.0'])

    s.machines[idx(12, 8)].load = null
    field.update(s, camera)
    expect(onTile(field.crops, 12, 8)).toEqual(['machine.emberBox'])
    delete s.machines[idx(12, 8)]
    field.update(s, camera)
    expect(onTile(field.crops, 12, 8)).toEqual([])
  })

  it('keeps 28 machines inside the chunk and sprite limits and frees them', () => {
    // Only the machines are counted: no overgrowth objects (clearing.md rule 3) among them.
    const s = makeState({ settings: { overgrowth: 'off' } })
    soil.slice(0, 28).forEach(([x, y], n) => {
      s.machines[idx(x, y)] = { kind: MACHINE_IDS[n % 4] as MachineId, load: load(s, n % 2 === 0 ? 0 : 1000, 'epic') }
    })
    const field = createField(tables)
    const sweep = (): void => {
      for (let y = 0; y <= MAP_H; y += 4) {
        for (let x = 0; x <= MAP_W; x += 4) {
          field.update(s, cameraAt(x, y))
          expect(field.counts().liveChunks).toBeLessThanOrEqual(12)
          expect(field.counts().fieldSprites).toBeLessThanOrEqual(3 * 28)
        }
      }
    }
    sweep()
    const first = field.counts().fieldSprites
    sweep()
    expect(field.counts().fieldSprites).toBe(first)
    field.update(s, cameraAt(10 * MAP_W, 10 * MAP_H))
    expect(sprites(field.crops)).toEqual([])
  }, 60_000)
})

describe('rod, line and float (pantry.md rules 12.6 and 12.7)', () => {
  it('takes the hand and tip of each facing, and the cast frames left and right only', () => {
    expect(rodAt('right', -1, false)).toEqual({ hand: [10, 14], tip: [25, -3], cast: false })
    expect(rodAt('right', 0, false)).toEqual({ hand: [7, 10], tip: [2, -8], cast: true })
    expect(rodAt('left', 1, false)).toEqual({ hand: [3, 13], tip: [-14, 2], cast: true })
    expect(rodAt('left', 2, false).tip).toEqual([-10, -3])
    expect(rodAt('up', 0, false).tip).toEqual([20, -8])
    expect(rodAt('right', 0, true).cast).toBe(false)
    // Ink lies right of and below the wood; the sagging line ends at the float.
    expect(rodPixels([0, 0], [2, 0]).ink).toContainEqual([0, 1])
    const line = linePixels([0, 0], [20, 0])
    expect(line.at(-1)).toEqual([20, 0])
    expect(Math.max(...line.map((p) => p[1]))).toBeGreaterThan(0)
    expect(floatAt({ tx: 2, ty: 3 }, false)).toEqual({ x: 40, y: 64, top: 3 })
    expect(floatAt({ tx: 2, ty: 3 }, true).top).toBe(6)
  })

  const camera = cameraAt(0, 0, 1920, 1080)
  const stand = () => {
    const state = makeState()
    const player = addPlayer(state, 'me', { facing: 'right' })
    player.x = player.y = 8 * UNITS_PER_TILE + UNITS_PER_TILE / 2
    const actors = createActors(tables)
    const fx = createEffects()
    const slot = (): Container =>
      actors.sorted.children.find((n) => n.visible && sprites(n).some((s) => s.texture.label?.startsWith('player.'))) as Container
    const parts = () => slot().children.map((c) => (c instanceof Graphics ? (c.visible ? 'rod' : '') : c.visible ? ((c as Sprite).texture.label ?? '') : ''))
    const update = (reduced = false, now = 0): void => actors.update(state, camera, now, fx, new Set(), [], reduced)
    return { state, player, actors, fx, parts, update }
  }

  it('shows them only while the line is out, holding use frame 2, and dips the float at the bite', () => {
    const { state, player, parts, update } = stand()
    update()
    expect(parts()).toHaveLength(2)
    player.line = { tx: 9, ty: 8, biteAt: state.clockMs + 3000 }
    update()
    expect(parts()).toEqual(['shadow.small', 'player.0.right.use.2', 'rod', 'fish.float.0'])
    state.clockMs += 3000
    update()
    expect(parts()[3]).toBe('fish.float.1')
    update(true)
    expect(parts()[3]).toBe('fish.float.0')
    player.facing = 'up'
    update()
    expect(parts()).toEqual(['shadow.small', 'rod', 'fish.float.1', 'player.0.up.use.2'])
    player.facing = 'right'
    update()
    expect(parts()).toEqual(['shadow.small', 'player.0.right.use.2', 'rod', 'fish.float.1'])
    player.line = null
    update()
    expect(parts().filter(Boolean)).toEqual(['shadow.small', 'player.0.right.idle'])
  })

  it('casts with use frames 0 and 1 before the float is out', () => {
    const { player, fx, parts, update } = stand()
    player.line = { tx: 9, ty: 8, biteAt: 9e6 }
    ingestEvents(fx, [{ type: 'lineCast', t: 0, playerId: 'me', tx: 9, ty: 8 }], { localPlayerId: 'me', target: null, nowMs: 100, seed: 1 })
    expect(useFrame(fx, 'me', 100)).toBe(0)
    update(false, 100)
    expect(parts()).toEqual(['shadow.small', 'player.0.right.use.0', 'rod', ''])
  })
})

describe('pantry events (pantry.md rule 6 and 7)', () => {
  const ctx = { localPlayerId: 'me', target: null, nowMs: 5, seed: 1 }
  it('pops a caught fish and a taken product, and nothing for one that got away', () => {
    const fx = createEffects()
    const at = { t: 0, playerId: 'me', tx: 3, ty: 4 }
    const events: GameEvent[] = [
      { type: 'reeled', ...at, fish: null },
      { type: 'reeled', ...at, fish: 'siltwink' },
      { type: 'collected', ...at, item: 'dewbulbCordial', count: 1 } as GameEvent,
    ]
    ingestEvents(fx, events, ctx)
    expect(fx.records.filter((r) => r.active).map((r) => r.item)).toEqual(['item.siltwink', 'item.dewbulbCordial'])
  })
  it('swings for a load', () => {
    const fx = createEffects()
    ingestEvents(fx, [{ type: 'machineLoaded', t: 0, playerId: 'me', tx: 3, ty: 4, kind: 'pulpPress', item: 'dewbulb' }], ctx)
    expect(useFrame(fx, 'me', 5)).toBe(0)
  })
})
