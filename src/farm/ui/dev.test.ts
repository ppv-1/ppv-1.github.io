import { describe, expect, it, vi } from 'vitest'
import { cachesOf, createFarm, DEFAULT_SETTINGS, fromSave, objectAt, tileIndex, toSave, UNITS_PER_TILE } from '../engine/index.ts'
import type * as Constants from '../engine/constants.ts'
import type { FieldObject } from '../engine/index.ts'
import { farmAudio } from './audio/index.ts'
import { createSoloSession } from './session/solo.ts'
import { countHudCommit, hudCommitCount } from './session/probe.ts'
import type { Probe } from './session/probe.ts'
import { memoryStore } from './session/test-store.ts'
import { DEV_HANDLE_KEY, installDevHandle } from './dev.ts'
import type { DevHandle } from './dev.ts'
import type { FarmSession } from '../protocol/session.ts'
import { STORAGE_KEYS } from './storage.ts'

vi.mock('../engine/constants.ts', async (original) => ({
  ...(await original<typeof Constants>()),
  OVERGROWTH_ON: true,
  CLEARING_TOOLS_ON: true,
  WILD_SEEDS_ON: true,
}))

const PLAYER = 'c'.repeat(32)

function emptyProbe(): Probe {
  return { screen: null, overlay: null, session: null, renderer: null, camera: null, target: null }
}

function install(source: Probe): { win: object; handle: DevHandle } {
  const win = {}
  installDevHandle(win, source)
  const handle = Reflect.get(win, DEV_HANDLE_KEY) as DevHandle
  return { win, handle }
}

const GETTERS = [
  'screen',
  'overlay',
  'mode',
  'status',
  'state',
  'player',
  'clock',
  'camera',
  'target',
  'timeScale',
  'backend',
  'renderCounts',
  'hudCommits',
  'sounds',
  'switches',
  'mounds',
  'pens',
  'trees',
  'machines',
  'ponds',
  'fishing',
]

describe('DEV handle (FU-AC-22 shape)', () => {
  it('has every rule 12 getter and nulls with no session', () => {
    const { handle } = install(emptyProbe())
    for (const name of GETTERS) expect(Object.keys(handle)).toContain(name)
    expect(handle.screen).toBeNull()
    expect(handle.overlay).toBeNull()
    expect(handle.mode).toBeNull()
    expect(handle.status).toBeNull()
    expect(handle.state).toBeNull()
    expect(handle.player).toBeNull()
    expect(handle.clock).toBeNull()
    expect(handle.camera).toBeNull()
    expect(handle.target).toBeNull()
    expect(handle.timeScale).toBe(1)
    expect(handle.backend).toBeNull()
    expect(handle.renderCounts).toBeNull()
    expect(handle.setTimeScale(5)).toBe(false)
  })

  it('is non-writable, non-configurable and frozen; returned values are copies', () => {
    const source = emptyProbe()
    const session = createSoloSession({
      playerId: PLAYER,
      name: 'Bo',
      save: toSave(createFarm(1)),
      store: memoryStore(),
      nowMs: 0,
    })
    session.frame(10)
    source.session = session
    source.camera = { zoom: 2, offsetX: 0, offsetY: 0, widthPx: 100, heightPx: 80 }
    source.target = { x: 3, y: 4 }
    const { win, handle } = install(source)

    expect(Reflect.set(win, DEV_HANDLE_KEY, 1)).toBe(false)
    expect(Reflect.deleteProperty(win, DEV_HANDLE_KEY)).toBe(false)
    expect(Reflect.get(win, DEV_HANDLE_KEY)).toBe(handle)
    expect(Object.isFrozen(handle)).toBe(true)
    expect(Reflect.set(handle, 'timeScale', 50)).toBe(false)

    const state = handle.state
    if (state === null) throw new Error('no state')
    state.gold = 999999
    state.time = -1
    expect(session.state().gold).not.toBe(999999)
    expect(handle.state?.time).toBe(session.state().time)
    const camera = handle.camera
    if (camera !== null) camera.zoom = 9
    expect(handle.camera?.zoom).toBe(2)
    const target = handle.target
    if (target !== null) target.x = 99
    expect(handle.target).toEqual({ x: 3, y: 4 })
    const player = handle.player
    if (player !== null) player.energy = 0
    expect(handle.player?.energy).toBe(session.state().players[PLAYER]?.energy)
  })

  it('reads the session, clock, renderer and HUD commits', () => {
    const source = emptyProbe()
    const session = createSoloSession({
      playerId: PLAYER,
      name: 'Bo',
      save: toSave(createFarm(1)),
      store: memoryStore(),
      nowMs: 0,
    })
    session.frame(10)
    source.session = session
    source.screen = 'play'
    source.overlay = 'pause'
    source.renderer = { backend: 'webgl', debugCounts: () => ({ displayObjects: 12, textures: 3 }) }
    const { handle } = install(source)

    expect(handle.screen).toBe('play')
    expect(handle.overlay).toBe('pause')
    expect(handle.mode).toBe('solo')
    expect(handle.status?.phase).toBe('running')
    expect(handle.player?.id).toBe(PLAYER)
    expect(handle.clock).toEqual({ hour: 6, minute: 0, dayMinute: 360, year: 1, season: 'spring', day: 1, time: 10 })
    expect(handle.backend).toBe('webgl')
    expect(handle.renderCounts).toEqual({ displayObjects: 12, textures: 3 })

    const before = handle.hudCommits
    expect(before).toBe(hudCommitCount())
    countHudCommit()
    countHudCommit()
    expect(handle.hudCommits).toBe(before + 2)
  })

  it('setTimeScale: true in solo, false in co-op, RangeError for bad values', () => {
    const source = emptyProbe()
    const session = createSoloSession({
      playerId: PLAYER,
      name: 'Bo',
      save: toSave(createFarm(1)),
      store: memoryStore(),
      nowMs: 0,
    })
    source.session = session
    const { handle } = install(source)
    expect(handle.setTimeScale(100)).toBe(true)
    expect(session.timeScale()).toBe(100)
    expect(handle.timeScale).toBe(100)
    for (const bad of [0, 1001, 1.5, Number.NaN]) expect(() => handle.setTimeScale(bad)).toThrow(RangeError)
    expect(session.timeScale()).toBe(100)

    const coop: FarmSession = {
      mode: 'coop',
      playerId: PLAYER,
      state: () => session.state(),
      send: () => {},
      frame: () => [],
      status: () => session.status(),
      dispose: () => {},
    }
    source.session = coop
    expect(handle.setTimeScale(10)).toBe(false)
    expect(handle.timeScale).toBe(1)
    expect(handle.mode).toBe('coop')
    expect(() => handle.setTimeScale(0)).toThrow(RangeError)
  })
})

/** Open land with the given objects, by "x,y". */
function openFarm(objects: Record<string, FieldObject> = {}): { source: Probe; handle: DevHandle; session: ReturnType<typeof createSoloSession> } {
  const save = toSave(createFarm(1, { ...DEFAULT_SETTINGS, overgrowth: 'off' }))
  const session = createSoloSession({ playerId: PLAYER, name: 'Bo', save, store: memoryStore(), nowMs: 0 })
  session.frame(10)
  for (const [at, object] of Object.entries(objects)) {
    const [x = 0, y = 0] = at.split(',').map(Number)
    session.state().objects[String(tileIndex(x, y))] = object
  }
  const source = { ...emptyProbe(), session }
  return { source, handle: install(source).handle, session }
}

describe('DEV handle for the clearing playtests', () => {
  it('shows the switches and the sounds asked for', () => {
    const { handle } = install(emptyProbe())
    expect(handle.switches).toMatchObject({ overgrowth: true, clearingTools: true, wildSeeds: true })
    farmAudio.play(['soil'])
    expect(handle.sounds.at(-1)).toBe('soil')
  })

  it('without a session finds nothing and places nobody', () => {
    const { handle } = install(emptyProbe())
    expect(handle.mounds).toBeNull()
    expect(handle.nearestObject()).toBeNull()
    expect(handle.place(4, 5)).toBe(false)
  })

  it('finds the nearest object of a kind and a tile to face it from', () => {
    const { handle } = openFarm({ '4,12': { kind: 'rock', hp: 1 }, '9,12': { kind: 'rock', hp: 2 }, '4,20': { kind: 'log', hp: 3 } })
    expect(handle.nearestObject('rock')).toEqual({ x: 4, y: 12, kind: 'rock', hp: 1, stand: { x: 4, y: 13, facing: 'up' } })
    expect(handle.nearestObject('log')).toMatchObject({ x: 4, y: 20 })
    expect(handle.nearestObject()).toMatchObject({ x: 4, y: 12 })
    expect(handle.nearestObject('stump')).toBeNull()
  })

  it('takes one with a free side before a nearer one that is shut in', () => {
    const weed = { kind: 'weed', hp: 1 } as const
    const rock = { kind: 'rock', hp: 2 } as const
    const shut = { '4,13': rock, '4,12': weed, '4,14': weed, '3,13': weed, '5,13': weed }
    expect(openFarm(shut).handle.nearestObject('rock')).toMatchObject({ x: 4, y: 13, stand: null })
    expect(openFarm({ ...shut, '4,25': rock }).handle.nearestObject('rock')).toMatchObject({ x: 4, y: 25 })
  })

  it('places the farmer on an open tile only, and only in solo', () => {
    const { source, handle, session } = openFarm({ '4,12': { kind: 'rock', hp: 2 } })
    expect(handle.place(4, 13, 'up')).toBe(true)
    expect(handle.player).toMatchObject({ x: 4.5 * UNITS_PER_TILE, y: 13.5 * UNITS_PER_TILE, facing: 'up', moveX: 0, moveY: 0 })
    session.frame(100)
    expect(handle.player).toMatchObject({ x: 4.5 * UNITS_PER_TILE, y: 13.5 * UNITS_PER_TILE })
    expect(handle.place(4, 12)).toBe(false)
    expect(handle.place(0, 0)).toBe(false)
    expect(handle.place(-1, 500)).toBe(false)
    expect(handle.player?.y).toBe(13.5 * UNITS_PER_TILE)
    source.session = { mode: 'coop', playerId: PLAYER, state: session.state, send: () => {}, frame: () => [], status: session.status, dispose: () => {} }
    expect(handle.place(4, 14)).toBe(false)
  })

  it('lists the seed mounds (rule 16.5 vector)', () => {
    const { handle, session } = openFarm()
    expect(handle.mounds).toHaveLength(14)
    expect(handle.mounds?.[0]).toMatchObject({ x: 43, y: 19, crop: 'emberquill', count: 1, found: false, stand: { x: 43, y: 20, facing: 'up' } })
    const first = cachesOf(1)[0]
    if (first === undefined) throw new Error('no caches')
    session.state().objects[String(first.tile)] = null
    expect(handle.mounds?.[0]?.found).toBe(true)
    expect(objectAt(session.state(), first.tile)).toBeNull()
  })

  it('writes a farm for this browser from the menu only', () => {
    const data = new Map([[STORAGE_KEYS.playerKey as string, PLAYER]])
    const kv = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
      removeItem: (key: string) => void data.delete(key),
    }
    const source = emptyProbe()
    const handle = installDevHandle({}, source, undefined, () => kv)
    expect(handle.writeFarm({ day: 99 })).toBe(false)
    expect(data.has(STORAGE_KEYS.save)).toBe(false)
    expect(handle.writeFarm({ seed: 5, bag: [{ item: 'chest', count: 1 }] })).toBe(true)
    const state = fromSave(JSON.parse(data.get(STORAGE_KEYS.save) ?? 'null'))
    expect(state?.seed).toBe(5)
    expect(state?.absent[PLAYER]?.inventory.some((slot) => slot?.item === 'chest')).toBe(true)

    source.session = openFarm().session
    expect(handle.writeFarm({ seed: 6 })).toBe(false)
    expect(data.get(STORAGE_KEYS.save)).toContain('"seed":5')
  })
})
