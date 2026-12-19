import { describe, expect, it } from 'vitest'
import { createFarm, toSave } from '../../engine/index.ts'
import { createSoloSession, AUTOSAVE_INTERVAL_MS, MAX_FRAME_MS } from './solo.ts'
import { createSaveStore } from '../storage.ts'
import { memoryStore } from './test-store.ts'
import type { MemoryStore } from './test-store.ts'

const PLAYER = 'b'.repeat(32)

function setup(store: MemoryStore = memoryStore(), wall = { now: 5000 }): {
  store: MemoryStore
  wall: { now: number }
  session: ReturnType<typeof createSoloSession>
} {
  const session = createSoloSession({
    playerId: PLAYER,
    name: 'Bo',
    save: toSave(createFarm(9)),
    store,
    nowMs: 0,
    wallNow: () => wall.now,
  })
  return { store, wall, session }
}

/** Runs unpaused 200 ms frames until `ms` real ms have passed; returns the new now. */
function play(session: ReturnType<typeof createSoloSession>, from: number, ms: number): number {
  let now = from
  for (let left = ms; left > 0; left -= 200) {
    now += Math.min(200, left)
    session.frame(now)
  }
  return now
}

describe('autosave policy (FU-AC-19)', () => {
  it('writes after dayEnded', () => {
    const { store, session } = setup()
    session.setTimeScale(1000)
    let now = 0
    let ended = false
    while (!ended) {
      now += 16
      ended = session.frame(now).some((e) => e.type === 'dayEnded')
    }
    expect(store.saves).toHaveLength(1)
    expect(store.saves[0]?.day).toBe(session.state().day)
  })

  it('writes when the menu reason is set, not for other reasons or a repeat', () => {
    const { store, session } = setup()
    session.frame(10)
    session.setPaused('hidden', true)
    session.setPaused('summary', true)
    expect(store.saves).toHaveLength(0)
    session.setPaused('menu', true)
    expect(store.saves).toHaveLength(1)
    session.setPaused('menu', true)
    expect(store.saves).toHaveLength(1)
    session.setPaused('menu', false)
    session.setPaused('menu', true)
    expect(store.saves).toHaveLength(2)
  })

  it('writes on saveNow and once on dispose', () => {
    const { store, session } = setup()
    session.frame(10)
    expect(session.saveNow()).toBe(true)
    expect(store.saves).toHaveLength(1)
    session.dispose()
    session.dispose()
    expect(store.saves).toHaveLength(2)
    expect(session.saveNow()).toBe(false)
    session.setPaused('menu', true)
    expect(store.saves).toHaveLength(2)
  })

  it('writes after 60 000 ms of unpaused frames, not while paused', () => {
    const { store, session } = setup()
    let now = play(session, 0, AUTOSAVE_INTERVAL_MS - 200)
    expect(store.saves).toHaveLength(0)
    session.setPaused('hidden', true)
    now = play(session, now, 120000)
    expect(store.saves).toHaveLength(0)
    session.setPaused('hidden', false)
    now = play(session, now, 200)
    expect(store.saves).toHaveLength(1)
    // A long gap counts only the clamped frame time.
    now += 100000
    session.frame(now)
    expect(store.saves).toHaveLength(1)
    play(session, now, AUTOSAVE_INTERVAL_MS - MAX_FRAME_MS)
    expect(store.saves).toHaveLength(2)
  })

  it('a manual save restarts the timer', () => {
    const { store, session } = setup()
    let now = play(session, 0, 40000)
    session.saveNow()
    now = play(session, now, 40000)
    expect(store.saves).toHaveLength(1)
    play(session, now, 20000)
    expect(store.saves).toHaveLength(2)
  })
})

describe('save failure (FU-AC-20)', () => {
  it('a failed write sets saveFailed with no exception; the next good write clears it', () => {
    const { store, session } = setup()
    session.frame(10)
    store.fail = true
    expect(() => session.saveNow()).not.toThrow()
    expect(session.saveNow()).toBe(false)
    expect(session.saveFailed()).toBe(true)
    store.fail = false
    expect(session.saveNow()).toBe(true)
    expect(session.saveFailed()).toBe(false)
  })

  it('a throwing localStorage gives write false and saveFailed true', () => {
    const kv = {
      getItem: (): string | null => null,
      setItem: (): void => {
        throw new Error('quota')
      },
      removeItem: (): void => {},
    }
    const session = createSoloSession({
      playerId: PLAYER,
      name: 'Bo',
      save: toSave(createFarm(1)),
      store: createSaveStore(kv),
      nowMs: 0,
    })
    expect(session.saveNow()).toBe(false)
    expect(session.saveFailed()).toBe(true)
    expect(session.status().savedAt).toBeNull()
  })

  it('a null store runs with no exception', () => {
    const session = createSoloSession({
      playerId: PLAYER,
      name: 'Bo',
      save: toSave(createFarm(1)),
      store: createSaveStore(null),
      nowMs: 0,
    })
    expect(() => {
      play(session, 0, AUTOSAVE_INTERVAL_MS + 400)
      session.setPaused('menu', true)
      session.saveNow()
      session.dispose()
    }).not.toThrow()
    expect(session.saveFailed()).toBe(true)
  })
})

describe('status and dispose', () => {
  it('reports the solo status with savedAt from wallNow', () => {
    const { wall, session } = setup()
    session.frame(10)
    expect(session.status()).toEqual({
      phase: 'running',
      roomCode: null,
      players: [{ id: PLAYER, name: 'Bo', connected: true, isHost: true, isLocal: true }],
      reasonCode: null,
      reason: null,
      savedAt: null,
      isHost: true,
      canRetry: false,
    })
    wall.now = 123456
    session.saveNow()
    expect(session.status().savedAt).toBe(123456)
    wall.now = 200000
    session.dispose()
    expect(session.status().phase).toBe('ended')
    expect(session.status().savedAt).toBe(200000)
  })

  it('after dispose every method is a no-op', () => {
    const { store, session } = setup()
    session.frame(10)
    session.dispose()
    const time = session.state().time
    session.send({ type: 'selectSlot', slot: 4 })
    expect(session.frame(5000)).toHaveLength(0)
    expect(session.state().time).toBe(time)
    session.setTimeScale(10)
    expect(session.timeScale()).toBe(1)
    expect(store.saves).toHaveLength(1)
    expect(session.log().every((intent) => intent.type !== 'selectSlot')).toBe(true)
  })
})
