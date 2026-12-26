import { Sprite } from 'pixi.js'
import type { Container } from 'pixi.js'
import { describe, expect, it, vi } from 'vitest'
import { MAP_H, MAP_W, objectAt, tileAt } from '../engine/index.ts'
import type { FarmState, GameEvent } from '../engine/index.ts'
import { makeState, setCrop } from '../engine/test-helpers.ts'
import { createChannels } from './channels.ts'
import { createEffects, EFFECT_MS, ingestEvents, SEED_BACK_DX } from './effects.ts'
import { createThingCodes, encodeThings } from './encode.ts'
import { createField } from './field.ts'
import { tileFootX } from './pool.ts'
import { createOverscanGround } from './terrain.ts'
import { cameraAt, fakeTables } from './test-art.ts'

vi.mock('../engine/constants.ts', async (original) => ({ ...(await original<object>()), OVERGROWTH_ON: true }))

const tables = fakeTables()
const soil: [number, number][] = []
for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) if (tileAt(x, y) === 'soil') soil.push([x, y])

function sprites(node: Container, shownOnly = false): Sprite[] {
  if (shownOnly && !node.visible) return []
  return node instanceof Sprite ? [node] : node.children.flatMap((c) => sprites(c as Container, shownOnly))
}

function farmState(overgrowth: 'light' | 'wild' = 'wild'): FarmState {
  const s = makeState()
  s.settings.overgrowth = overgrowth
  s.clearHome = false
  return s
}

/** The first soil tile of the new land with an object. */
function objectTile(state: FarmState): { i: number; x: number; y: number } {
  const [x, y] = soil.find(([x, y]) => x > 45 && objectAt(state, y * MAP_W + x) !== null) as [number, number]
  return { i: y * MAP_W + x, x, y }
}

const things = (field: ReturnType<typeof createField>): Sprite[] => sprites(field.crops).filter((s) => /^(object\.|chest)/.test(s.texture.label ?? ''))
const at = (list: Sprite[], x: number, y: number): Sprite | undefined => list.find((s) => s.x === tileFootX(x) && s.y === (y + 1) * 16)

describe('objects and chests in the field (clearing.md rules 2.3, 3 and 14)', () => {
  it('draws what objectAt gives, with the season weed and the variant of (x + y) % 2', () => {
    const state = farmState()
    const field = createField(tables)
    const camera = cameraAt(48, 0, 640, 360)
    field.update(state, camera)
    const shown = things(field)
    expect(shown.length).toBeGreaterThan(50)
    let weeds = 0
    for (const s of shown) {
      const x = (s.x - 8) / 16
      const y = s.y / 16 - 1
      const kind = objectAt(state, y * MAP_W + x)?.kind
      const id = kind === 'weed' ? 'object.weed.spring' : `object.${kind}`
      expect(s.texture.label).toBe(`${id}.${(x + y) % 2}`)
      if (kind === 'weed') weeds++
    }
    expect(weeds).toBeGreaterThan(0)
    state.season = 'autumn'
    field.update(state, camera)
    expect(things(field).some((s) => s.texture.label?.startsWith('object.weed.autumn'))).toBe(true)
    expect(things(field).some((s) => s.texture.label?.startsWith('object.weed.spring'))).toBe(false)
  })

  it('drops a cleared object on the next update, and brings it back if the mark goes', () => {
    const state = farmState()
    const { i, x, y } = objectTile(state)
    const field = createField(tables)
    const camera = cameraAt(x - 3, y - 3, 640, 360)
    field.update(state, camera)
    expect(at(things(field), x, y)).toBeDefined()
    state.objects[String(i)] = null
    field.update(state, camera)
    expect(at(things(field), x, y)).toBeUndefined()
    delete state.objects[String(i)]
    field.update(state, camera)
    expect(at(things(field), x, y)).toBeDefined()
  })

  it('reports only the tiles whose mark or chest changed', () => {
    const state = farmState()
    const codes = createThingCodes()
    state.objects = { '100': null, '101': { kind: 'weed', hp: 1 } }
    expect(encodeThings(state, codes)).toEqual([100, 101])
    expect(encodeThings(state, codes)).toEqual([])
    state.objects['101'] = null
    state.chests['300'] = []
    expect(encodeThings(state, codes)).toEqual([101, 300])
    delete state.chests['300']
    expect(encodeThings(state, codes)).toEqual([300])
  })

  it('reports a machine that a tree took the place of between two calls', () => {
    const state = farmState()
    const codes = createThingCodes()
    state.objects = {}
    state.machines = { '300': { kind: 'pulpPress', load: null } }
    expect(encodeThings(state, codes)).toContain(300)
    state.machines = {}
    state.trees = { '300': { kind: 'veilpear', days: 0 } }
    expect(encodeThings(state, codes)).toEqual([300])
    expect(encodeThings(state, codes)).toEqual([])
    // The same machine put back is a change too.
    state.trees = {}
    state.machines = { '300': { kind: 'pulpPress', load: null } }
    expect(encodeThings(state, codes)).toContain(300)
  })

  it('draws a chest and takes it away again', () => {
    const state = farmState()
    const { i, x, y } = objectTile(state)
    const field = createField(tables)
    const camera = cameraAt(x - 3, y - 3, 640, 360)
    state.chests[String(i)] = []
    field.update(state, camera)
    expect(at(things(field), x, y)?.texture.label).toBe('chest')
    delete state.chests[String(i)]
    state.objects[String(i)] = null
    field.update(state, camera)
    expect(at(things(field), x, y)).toBeUndefined()
  })

  it('stays within the sprite limit over the whole map with 1,500 plots (CL-AC-10)', () => {
    const state = farmState()
    for (const [x, y] of soil.slice(0, 1500)) setCrop(state, x, y, { kind: 'dewbulb', days: 3, rarity: 'epic' })
    const field = createField(tables)
    const sweep = (): void => {
      for (let y = 0; y <= MAP_H; y += 4) {
        for (let x = 0; x <= MAP_W; x += 4) {
          field.update(state, cameraAt(x, y))
          const { liveChunks, fieldSprites } = field.counts()
          expect(liveChunks).toBeLessThanOrEqual(12)
          expect(fieldSprites).toBeLessThanOrEqual(256 * 12 + 2 * 1500)
        }
      }
    }
    sweep()
    const first = field.counts().fieldSprites
    sweep()
    expect(field.counts().fieldSprites).toBe(first)
    field.update(state, cameraAt(10 * MAP_W, 10 * MAP_H))
    expect(field.counts().liveChunks).toBe(0)
    expect(sprites(field.plots)).toEqual([])
    expect(sprites(field.crops)).toEqual([])
  }, 60_000)
})

describe('hit feedback (clearing.md rule 10.3)', () => {
  const hit = (x: number, y: number, left: number, kind: 'rock' | 'log' = 'log'): GameEvent => ({
    type: 'objectHit', t: 0, playerId: 'me', tx: x, ty: y, kind, left,
  })
  const ctx = { localPlayerId: 'me', target: null, nowMs: 1000, seed: 1 }

  it('shakes a hit object by 1 px and lets it rest; not with reduced motion', () => {
    const state = farmState()
    const { i, x, y } = objectTile(state)
    const field = createField(tables)
    field.update(state, cameraAt(x - 3, y - 3, 640, 360))
    const sprite = at(things(field), x, y) as Sprite
    const fx = createEffects()
    ingestEvents(fx, [hit(x, y, 2)], ctx)
    field.shake(fx, 1000, false)
    expect(Math.abs(sprite.x - tileFootX(x))).toBe(1)
    field.shake(fx, 1000, true)
    expect(sprite.x).toBe(tileFootX(x))
    field.shake(fx, 1000 + EFFECT_MS, false)
    expect(sprite.x).toBe(tileFootX(x))
    expect(fx.shakes.has(i)).toBe(false)
  })

  it('pops the drop of a removed object, and the seed a wild crop gives back beside its produce', () => {
    const fx = createEffects()
    ingestEvents(fx, [hit(1, 1, 0, 'rock')], ctx)
    ingestEvents(fx, [{ type: 'harvested', t: 0, playerId: 'me', tx: 2, ty: 2, crop: 'hushcap', count: 1, bonus: false, regrows: false, seedBack: true }], ctx)
    expect(fx.records.filter((r) => r.active).map((r) => [r.item, r.dx])).toEqual([
      ['item.stone', 0],
      ['item.hushcap', 0],
      ['item.hushcapSeed', SEED_BACK_DX],
    ])
  })
})

describe('camera culling of the channels and the overscan ground', () => {
  it('hides what is out of view', () => {
    const state = farmState()
    state.channels = [8 * MAP_W + 8]
    const channels = createChannels(tables)
    const ground = createOverscanGround(tables)
    const near = cameraAt(0, -2, 640, 360)
    const far = cameraAt(10 * MAP_W, 10 * MAP_H)
    channels.update(state, near)
    ground.update('spring', near)
    expect(sprites(channels.container, true).length).toBeGreaterThan(0)
    expect(sprites(ground.container, true).length).toBeLessThan(sprites(ground.container).length)
    channels.update(state, far)
    ground.update('spring', far)
    expect(sprites(channels.container, true)).toEqual([])
    expect(sprites(ground.container, true)).toEqual([])
  })
})
