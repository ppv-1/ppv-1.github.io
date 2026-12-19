import { describe, expect, it } from 'vitest'
import type { ConnInput, ConnState } from './connection.ts'
import { classifyError, createConnState, REASON_TEXT, stepConn } from './connection.ts'

const unreachable = { kind: 'unreachable' } as const

function run(s: ConnState, input: ConnInput) {
  return stepConn(s, input)
}
function started(now = 0): ConnState {
  return run(createConnState(), { type: 'start', now }).state
}

describe('stepConn first connect (N-AC-26)', () => {
  it('start: connecting, attempt 1, in flight, effect attempt', () => {
    const r = run(createConnState(), { type: 'start', now: 100 })
    expect(r.effect).toBe('attempt')
    expect(r.state).toMatchObject({ phase: 'connecting', since: 100, attempt: 1, inFlight: true, retryAt: null, reason: null })
  })

  it('goes waking at exactly 4000 ms, not before', () => {
    const s = started(0)
    expect(run(s, { type: 'tick', now: 3999 }).state.phase).toBe('connecting')
    const w = run(s, { type: 'tick', now: 4000 }).state
    expect(w.phase).toBe('waking')
    expect(w.reason).toBe('waking')
  })

  it('success from connecting and from waking gives running with no reason', () => {
    expect(run(started(), { type: 'succeeded', now: 5 }).state).toMatchObject({ phase: 'running', reason: null })
    const w = run(started(), { type: 'tick', now: 4000 }).state
    expect(run(w, { type: 'succeeded', now: 4100 }).state).toMatchObject({ phase: 'running', reason: null })
  })

  it('unreachable schedules retries at 1000, 2000, 4000, 8000, 8000', () => {
    let s = started(0)
    let now = 0
    const delays: number[] = []
    for (let i = 0; i < 5; i += 1) {
      s = run(s, { type: 'failed', now, error: unreachable }).state
      expect(s.inFlight).toBe(false)
      delays.push((s.retryAt ?? 0) - now)
      now = s.retryAt ?? 0
      const r = run(s, { type: 'tick', now })
      expect(r.effect).toBe('attempt')
      expect(r.state.attempt).toBe(i + 2)
      expect(r.state.inFlight).toBe(true)
      expect(r.state.retryAt).toBeNull()
      s = r.state
    }
    expect(delays).toEqual([1000, 2000, 4000, 8000, 8000])
  })

  it('does not retry before retryAt', () => {
    const s = run(started(0), { type: 'failed', now: 0, error: unreachable }).state
    const r = run(s, { type: 'tick', now: 999 })
    expect(r.effect).toBeNull()
    expect(r.state.inFlight).toBe(false)
  })

  it('stays in waking while retrying', () => {
    let s = run(started(0), { type: 'tick', now: 4000 }).state
    s = run(s, { type: 'failed', now: 4000, error: unreachable }).state
    expect(s.phase).toBe('waking')
  })

  it('errors with timeout when the next retry would pass 120000 ms', () => {
    const s: ConnState = { phase: 'waking', since: 0, attempt: 5, inFlight: true, retryAt: null, reason: 'waking' }
    // delay for attempt 5 is 8000: 112000 + 8000 is not < 120000
    expect(run(s, { type: 'failed', now: 112000, error: unreachable }).state).toMatchObject({ phase: 'error', reason: 'timeout' })
    expect(run(s, { type: 'failed', now: 111999, error: unreachable }).state.phase).toBe('waking')
  })

  it('errors with timeout on a tick at 120000 ms', () => {
    const s: ConnState = { phase: 'waking', since: 0, attempt: 5, inFlight: true, retryAt: null, reason: 'waking' }
    expect(run(s, { type: 'tick', now: 119999 }).state.phase).toBe('waking')
    expect(run(s, { type: 'tick', now: 120000 }).state).toMatchObject({ phase: 'error', reason: 'timeout' })
  })

  it.each(['full', 'notFound', 'version', 'badSave', 'duplicate', 'unknown'] as const)('failed %s gives error with that reason', (kind) => {
    expect(run(started(), { type: 'failed', now: 10, error: { kind } }).state).toMatchObject({ phase: 'error', reason: kind })
  })

  it('ignores results that arrive when nothing is awaited', () => {
    const s = run(started(0), { type: 'failed', now: 0, error: unreachable }).state
    expect(run(s, { type: 'succeeded', now: 1 }).state).toEqual(s)
  })
})

describe('stepConn running and reconnect (N-AC-26)', () => {
  const running = (): ConnState => run(started(0), { type: 'succeeded', now: 1 }).state

  it('dropped starts a reconnect', () => {
    const r = run(running(), { type: 'dropped', now: 1000 })
    expect(r.effect).toBe('reconnect')
    expect(r.state).toMatchObject({ phase: 'reconnecting', since: 1000, attempt: 1, inFlight: true, reason: 'reconnecting' })
  })

  it('succeeds back to running', () => {
    const s = run(running(), { type: 'dropped', now: 1000 }).state
    expect(run(s, { type: 'succeeded', now: 1100 }).state).toMatchObject({ phase: 'running', reason: null })
  })

  it('retries with the same delays and the reconnect effect', () => {
    let s = run(running(), { type: 'dropped', now: 1000 }).state
    s = run(s, { type: 'failed', now: 1000, error: unreachable }).state
    expect(s.retryAt).toBe(2000)
    const r = run(s, { type: 'tick', now: 2000 })
    expect(r.effect).toBe('reconnect')
    expect(r.state.attempt).toBe(2)
  })

  it('gives up with lost when the next retry would pass 30000 ms', () => {
    const s: ConnState = { phase: 'reconnecting', since: 0, attempt: 5, inFlight: true, retryAt: null, reason: 'reconnecting' }
    expect(run(s, { type: 'failed', now: 22000, error: unreachable }).state).toMatchObject({ phase: 'error', reason: 'lost' })
    expect(run(s, { type: 'failed', now: 21999, error: unreachable }).state.phase).toBe('reconnecting')
  })

  it('a non-unreachable failure is lost', () => {
    const s = run(running(), { type: 'dropped', now: 0 }).state
    expect(run(s, { type: 'failed', now: 5, error: { kind: 'notFound' } }).state).toMatchObject({ phase: 'error', reason: 'lost' })
  })

  it('a tick at 30000 ms of reconnecting is lost', () => {
    const s = run(running(), { type: 'dropped', now: 0 }).state
    expect(run(s, { type: 'tick', now: 29999 }).state.phase).toBe('reconnecting')
    expect(run(s, { type: 'tick', now: 30000 }).state).toMatchObject({ phase: 'error', reason: 'lost' })
  })
})

describe('stepConn ended and terminal states', () => {
  it('ended from any live phase records the reason', () => {
    for (const s of [createConnState(), started(), run(started(), { type: 'succeeded', now: 1 }).state]) {
      expect(run(s, { type: 'ended', now: 9, reason: 'hostLeft' }).state).toMatchObject({ phase: 'ended', reason: 'hostLeft' })
    }
    expect(run(started(), { type: 'ended', now: 9, reason: null }).state.reason).toBeNull()
  })

  it('ended and error ignore everything', () => {
    const ended = run(started(), { type: 'ended', now: 1, reason: null }).state
    const error = run(started(), { type: 'failed', now: 1, error: { kind: 'full' } }).state
    for (const s of [ended, error]) {
      for (const input of [{ type: 'start', now: 5 }, { type: 'tick', now: 999999 }, { type: 'dropped', now: 5 }, { type: 'ended', now: 5, reason: 'lost' }] as const) {
        const r = run(s, input)
        expect(r.state).toEqual(s)
        expect(r.effect).toBeNull()
      }
    }
  })

  it('does not mutate its input', () => {
    const s = started(0)
    const copy = { ...s }
    run(s, { type: 'tick', now: 5000 })
    expect(s).toEqual(copy)
  })
})

describe('classifyError (N-AC-26)', () => {
  it.each([
    [{ code: 522, message: 'room "ABC234" is locked' }, 'full'],
    [{ code: 522, message: 'room "ZZZZZZ" not found' }, 'notFound'],
    [{ code: 4100, message: 'x' }, 'version'],
    [{ code: 4102, message: 'x' }, 'badSave'],
    [{ code: 4103, message: 'x' }, 'duplicate'],
    [{ code: 4106, message: 'x' }, 'full'],
    [{ code: 4101, message: 'x' }, 'unknown'],
    [{ code: 4104, message: 'x' }, 'unknown'],
    [{ code: 0, message: 'x' }, 'unreachable'],
    [{ code: 500 }, 'unreachable'],
    [{ code: 503 }, 'unreachable'],
    [{ code: 599 }, 'unreachable'],
    [new TypeError('fetch failed'), 'unreachable'],
    ['boom', 'unreachable'],
    [null, 'unreachable'],
    [undefined, 'unreachable'],
    [{ code: 'x' }, 'unreachable'],
    [{ code: 404, message: 'x' }, 'unknown'],
    [{ code: 522, message: 'other' }, 'unknown'],
  ])('%j -> %s', (e, kind) => {
    expect(classifyError(e).kind).toBe(kind)
  })
})

describe('REASON_TEXT', () => {
  it('has a non-empty text for every reason', () => {
    expect(Object.keys(REASON_TEXT)).toHaveLength(21)
    for (const text of Object.values(REASON_TEXT)) expect(text.length).toBeGreaterThan(5)
    expect(REASON_TEXT.waking).toBe('Waking the farm server. This can take a minute.')
    expect(REASON_TEXT.reconnecting).toBe('Connection lost. Reconnecting\u2026')
  })
})
