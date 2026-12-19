import { describe, expect, it } from 'vitest'
import { createFarm, toSave } from '../engine/index.ts'
import { createSoloSession } from './session/solo.ts'
import { countHudCommit, hudCommitCount } from './session/probe.ts'
import type { Probe } from './session/probe.ts'
import { memoryStore } from './session/test-store.ts'
import { DEV_HANDLE_KEY, installDevHandle } from './dev.ts'
import type { DevHandle } from './dev.ts'
import type { FarmSession } from '../protocol/session.ts'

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
