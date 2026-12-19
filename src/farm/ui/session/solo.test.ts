import { describe, expect, it, vi } from 'vitest'
import { replay, TICK_MS } from '../../engine/index.ts'
import type { FarmState, GameEvent, Intent } from '../../engine/index.ts'
import type * as Engine from '../../engine/index.ts'
import type { LocalAction } from '../../protocol/session.ts'
import { createSoloSession, MAX_CHUNK_MS, MAX_FRAME_MS, MAX_TIME_SCALE, MIN_TIME_SCALE } from './solo.ts'
import { memoryStore } from './test-store.ts'

// Record the span of every advance call while still running the real engine.
const spans = vi.hoisted(() => ({ list: [] as number[] }))
vi.mock('../../engine/index.ts', async (importOriginal) => {
  const real = await importOriginal<typeof Engine>()
  return {
    ...real,
    advance: (state: FarmState, intents: readonly Intent[], untilMs: number): GameEvent[] => {
      spans.list.push(untilMs - state.time)
      return real.advance(state, intents, untilMs)
    },
  }
})

const PLAYER = 'a'.repeat(32)

function newSession(seed = 1, nowMs = 0): ReturnType<typeof createSoloSession> {
  return createSoloSession({ playerId: PLAYER, name: 'Bo', start: { kind: 'new', seed }, store: memoryStore(), nowMs })
}

/** Small deterministic generator so the random test is repeatable. */
function lcg(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

describe('solo session timing', () => {
  it('FU-AC-13: random gaps and sends match a replay of the log, each event once', () => {
    const session = newSession(1, 1000)
    const rand = lcg(42)
    const actions: LocalAction[] = [
      { type: 'move', run: false, dx: 1, dy: 0 },
      { type: 'move', run: false, dx: 0, dy: 1 },
      { type: 'move', run: false, dx: -1, dy: -1 },
      { type: 'move', run: false, dx: 0, dy: 0 },
      { type: 'selectSlot', slot: 1 },
      { type: 'selectSlot', slot: 0 },
      { type: 'useItem', tx: 10, ty: 10 },
      { type: 'harvest', tx: 10, ty: 10 },
    ]
    let now = 1000
    let total = 0
    const seen: GameEvent[] = []
    while (total < 20000) {
      const gap = 1 + Math.floor(rand() * 40)
      now += gap
      total += gap
      if (rand() < 0.2) session.send(actions[Math.floor(rand() * actions.length)] as LocalAction)
      for (const event of session.frame(now)) seen.push(event)
    }
    const state = session.state()
    expect(state.time).toBe(Math.floor(total / TICK_MS) * TICK_MS)
    const expected = replay(1, session.log(), state.time)
    expect(JSON.stringify(state)).toBe(JSON.stringify(expected.state))
    expect(seen).toEqual(expected.events)
    expect(seen.some((e) => e.type === 'playerJoined')).toBe(true)
  })

  it('FU-AC-14: a 5000 ms gap advances 250 ms, a negative gap 0, no advance over 1000 ms', () => {
    const session = newSession(1, 0)
    session.frame(5000)
    expect(session.state().time).toBe(MAX_FRAME_MS)
    session.frame(4000)
    expect(session.state().time).toBe(MAX_FRAME_MS)
    session.frame(4100)
    expect(session.state().time).toBe(MAX_FRAME_MS + 100)

    spans.list.length = 0
    session.setTimeScale(MAX_TIME_SCALE)
    session.frame(4100 + MAX_FRAME_MS)
    expect(session.state().time).toBe(MAX_FRAME_MS + 100 + MAX_FRAME_MS * MAX_TIME_SCALE)
    expect(spans.list.length).toBeGreaterThan(1)
    for (const span of spans.list) expect(span).toBeLessThanOrEqual(MAX_CHUNK_MS)
  })

  it('FU-AC-15: at scale 100 ten 16 ms frames advance 16 000 ms; bad scales throw', () => {
    const session = newSession(1, 0)
    session.setTimeScale(100)
    expect(session.timeScale()).toBe(100)
    for (let i = 1; i <= 10; i += 1) session.frame(i * 16)
    expect(session.state().time).toBe(16000)
    for (const bad of [0, 1001, 1.5, Number.NaN]) {
      expect(() => session.setTimeScale(bad)).toThrow(RangeError)
    }
    expect(session.timeScale()).toBe(100)
    session.setTimeScale(MIN_TIME_SCALE)
    expect(session.timeScale()).toBe(1)
  })

  it('FU-AC-16: at scale 1000 the frame with dayEnded stops after it and pauses for the summary', () => {
    const session = newSession(1, 0)
    session.setTimeScale(1000)
    let now = 0
    let ended: readonly GameEvent[] = []
    for (let i = 0; i < 200 && ended.length === 0; i += 1) {
      now += 16
      const events = session.frame(now)
      if (events.some((e) => e.type === 'dayEnded')) ended = events
    }
    expect(ended.some((e) => e.type === 'dayEnded')).toBe(true)
    const day = session.state().day
    const time = session.state().time
    // Stopped within the chunk that held the day end: less than one chunk into the new day.
    expect(session.state().clockMs).toBeLessThan(MAX_CHUNK_MS)
    expect(session.isPaused()).toBe(true)
    for (let i = 0; i < 5; i += 1) {
      now += 16
      expect(session.frame(now)).toHaveLength(0)
    }
    expect(session.state().time).toBe(time)
    session.setPaused('summary', false)
    expect(session.isPaused()).toBe(false)
    now += 16
    session.frame(now)
    expect(session.state().time).toBe(time + 16000)
    expect(session.state().day).toBe(day)
  })
})

describe('solo session pause and join', () => {
  it('FU-AC-17: menu and hidden stop the clock; a paused send applies after resume', () => {
    const session = newSession(1, 0)
    session.frame(20)
    expect(session.state().time).toBe(20)
    for (const reason of ['menu', 'hidden'] as const) {
      session.setPaused(reason, true)
      expect(session.isPaused()).toBe(true)
      const before = session.state().time
      session.frame(1000)
      session.frame(1100)
      expect(session.state().time).toBe(before)
      session.setPaused(reason, false)
      expect(session.isPaused()).toBe(false)
      session.frame(1120)
      expect(session.state().time).toBe(before + 20)
      session.frame(0)
      session.frame(20)
    }
    session.setPaused('menu', true)
    session.setPaused('hidden', true)
    session.setPaused('menu', false)
    expect(session.isPaused()).toBe(true)
    session.send({ type: 'selectSlot', slot: 2 })
    session.frame(200)
    expect(session.state().players[PLAYER]?.selectedSlot).toBe(0)
    session.setPaused('hidden', false)
    session.frame(200)
    session.frame(220)
    expect(session.state().players[PLAYER]?.selectedSlot).toBe(2)
  })

  it('FU-AC-17: a new farm joins the player key with the starter kit', () => {
    const session = newSession(3, 0)
    expect(session.mode).toBe('solo')
    expect(session.playerId).toBe(PLAYER)
    const events = session.frame(10)
    const joined = events.find((e) => e.type === 'playerJoined')
    expect(joined).toMatchObject({ type: 'playerJoined', playerId: PLAYER, name: 'Bo', restored: false })
    const player = session.state().players[PLAYER]
    expect(player?.inventory.some((slot) => slot?.item === 'hoe')).toBe(true)
    expect(session.log()[0]).toEqual({ type: 'join', t: 0, playerId: PLAYER, name: 'Bo', record: null })
  })

  it('FU-AC-17: a save restores the record', () => {
    const store = memoryStore()
    const first = createSoloSession({ playerId: PLAYER, name: 'Bo', start: { kind: 'new', seed: 5 }, store, nowMs: 0 })
    first.frame(10)
    first.send({ type: 'selectSlot', slot: 3 })
    first.frame(30)
    expect(first.saveNow()).toBe(true)
    const save = store.saves[store.saves.length - 1]
    if (save === undefined) throw new Error('no save written')
    const second = createSoloSession({ playerId: PLAYER, name: 'Cy', start: { kind: 'save', save }, store, nowMs: 50 })
    expect(second.state().time).toBe(save.time)
    const events = second.frame(60)
    expect(events.find((e) => e.type === 'playerJoined')).toMatchObject({ playerId: PLAYER, name: 'Cy', restored: true })
    expect(second.state().players[PLAYER]?.selectedSlot).toBe(3)
  })
})
