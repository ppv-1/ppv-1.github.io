// The DEV handle and the solo session with the Pond and pantry switches on.
import { describe, expect, it, vi } from 'vitest'
import { fromSave, tileAt } from '../engine/index.ts'
import { devFarm } from './dev-seed.ts'
import type { DevFarm } from './dev-seed.ts'
import { createDevHandle } from './dev.ts'
import { createFishing } from './session/fishing.ts'
import type { Probe } from './session/probe.ts'
import { createSoloSession } from './session/solo.ts'
import { memoryStore } from './session/test-store.ts'

vi.mock('../engine/constants.ts', async (original) => ({ ...(await original<object>()), FISHING_ON: true, MACHINES_ON: true, PANTRY_ORDERS_ON: true }))

const PLAYER = 'e'.repeat(32)
const PRESS = { x: 9, y: 10, kind: 'pulpPress' } as const

function open(options: DevFarm) {
  const save = devFarm(options, PLAYER, 'Bo')
  if (save === null) throw new Error('refused')
  expect(fromSave(save)).not.toBeNull()
  const session = createSoloSession({ playerId: PLAYER, name: 'Bo', save, store: memoryStore(), nowMs: 0 })
  session.frame(100)
  const probe: Probe = { screen: 'play', overlay: null, session, renderer: null, camera: null, target: null }
  return { save, session, probe, handle: createDevHandle(probe) }
}

describe('devFarm with the pantry update', () => {
  it('places machines, empty, busy and done, and a farm that had more players', () => {
    const { save, handle } = open({
      mostPlayers: 3,
      fished: 2,
      orderExtras: { catch: true, make: true },
      machines: [PRESS, { x: 11, y: 10, kind: 'sunRack', load: { item: 'dewbulb', rarity: 'epic', minutesLeft: 90 } }, { x: 13, y: 10, kind: 'emberBox', load: { item: 'siltwink' } }],
    })
    expect(save).toMatchObject({ mostPlayers: 3, orders: { extras: { catch: true, make: true } } })
    expect(save.orders.progress).toHaveLength(7)
    expect(save.players[0]?.thisSeason.fished).toBe(2)
    expect(handle.machines).toMatchObject([
      { x: 9, y: 10, kind: 'pulpPress', load: null, status: 'empty', minutesLeft: 0 },
      { x: 11, y: 10, status: 'busy', load: { item: 'dewbulb', rarity: 'epic', readyAt: 90 }, minutesLeft: 90 },
      { x: 13, y: 10, status: 'done', minutesLeft: 0 },
    ])
    expect(handle.switches).toMatchObject({ fishing: true, machines: true, pantryOrders: true })
    expect(handle.place(9, 10)).toBe(false)
  })

  it('refuses what cannot be', () => {
    expect(devFarm({ machines: [{ ...PRESS, load: { item: 'siltwink' } }] }, PLAYER, 'Bo')).toBeNull()
    expect(devFarm({ machines: [0, 1, 2, 3, 4].map((i) => ({ ...PRESS, x: 9 + i })) }, PLAYER, 'Bo')).toBeNull()
  })
})

describe('time', () => {
  it('jumps inside the day only', () => {
    const { handle } = open({ machines: [{ ...PRESS, load: { item: 'dewbulb', minutesLeft: 360 } }] })
    expect(handle.skipMinutes(360)).toBe(true)
    expect(handle.machines?.[0]?.status).toBe('done')
    expect(handle.clock).toMatchObject({ hour: 12, day: 1 })
    for (const n of [0, -5, 1.5, 840]) expect(handle.skipMinutes(n)).toBe(false)
  })
})

describe('the solo session carries cast and reel', () => {
  it('lands a fish from a pond of the handle, with a bite at once', () => {
    const { session, probe, handle } = open({ bag: [{ item: 'withyRod', count: 1 }] })
    const slot = handle.player?.inventory.findIndex((stack) => stack?.item === 'withyRod') ?? -1
    const home = handle.ponds?.home
    if (home === null || home === undefined) throw new Error('no pond')
    expect(handle.ponds?.far).not.toBeNull()
    expect(handle.place(home.x, home.y, home.facing)).toBe(true)
    const [dx, dy] = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[home.facing] as [number, number]
    const water = { x: home.x + dx, y: home.y + dy }
    expect(tileAt(water.x, water.y)).toBe('water')
    session.send({ type: 'selectSlot', slot })
    session.send({ type: 'cast', tx: water.x, ty: water.y })
    expect(handle.biteNow()).toBe(false)

    const fishing = createFishing((action) => session.send(action))
    let now = 100
    const frame = () => {
      now += 10
      const events = session.frame(now)
      fishing.frame({ nowMs: now, state: session.state(), me: PLAYER, events, calm: false, stopped: session.isPaused() })
      probe.fishing = fishing.game()
    }
    frame()
    expect(handle.fishing).toMatchObject({ phase: 'wait', fish: null })
    expect(handle.biteNow()).toBe(true)
    for (const touch of [1000, 2000, 3000]) {
      while ((handle.fishing?.sinceBiteMs ?? 0) < touch) frame()
      fishing.press(now)
    }
    for (let i = 0; i < 5; i++) frame()
    expect(handle.fishing).toMatchObject({ phase: 'result', hits: 3, marks: ['hit', 'hit', 'hit'], calm: false })
    expect(handle.fishing?.fish).not.toBeNull()
    expect(handle.player?.inventory.some((stack) => stack?.item === handle.fishing?.fish)).toBe(true)
  })
})
