import { describe, it, expect } from 'vitest'
import { parseClientMessage, parseServerMessage } from './protocol.ts'

const HANDLING = { das: 133, arr: 10, sdf: 20 }
const cm = (o: unknown): ReturnType<typeof parseClientMessage> => parseClientMessage(JSON.stringify(o))
const sm = (o: unknown): ReturnType<typeof parseServerMessage> => parseServerMessage(JSON.stringify(o))
const inputs = (over: Record<string, unknown> = {}): unknown => ({
  type: 'inputs', seq: 0, upTo: 100,
  events: [{ type: 'press', t: 5, action: 'moveLeft' }, { type: 'garbage', t: 5, rows: 3 }],
  ...over,
})

describe('parseClientMessage accepts valid examples', () => {
  it('create', () => expect(cm({ type: 'create', v: 1 })).toEqual({ type: 'create', v: 1 }))
  it('join normalises the code', () => {
    expect(cm({ type: 'join', v: 1, code: ' abc234 ' })).toEqual({ type: 'join', v: 1, code: 'ABC234' })
  })
  it('ready with numeric and instant sdf', () => {
    expect(cm({ type: 'ready', ready: true, handling: HANDLING })).toEqual({ type: 'ready', ready: true, handling: HANDLING })
    const h = { das: 0, arr: 0, sdf: 'instant' }
    expect(cm({ type: 'ready', ready: false, handling: h })).toEqual({ type: 'ready', ready: false, handling: h })
  })
  it('inputs, including an empty batch', () => {
    expect(cm(inputs())).toEqual(inputs())
    expect(cm({ type: 'inputs', seq: 3, upTo: 0, events: [] })).toEqual({ type: 'inputs', seq: 3, upTo: 0, events: [] })
  })
  it('attack, topOut, leave', () => {
    expect(cm({ type: 'attack', t: 0, lines: 3 })).toEqual({ type: 'attack', t: 0, lines: 3 })
    expect(cm({ type: 'topOut', t: 900 })).toEqual({ type: 'topOut', t: 900 })
    expect(cm({ type: 'leave' })).toEqual({ type: 'leave' })
  })
  it('ignores extra fields', () => {
    expect(cm({ type: 'leave', extra: 1 })).toEqual({ type: 'leave' })
  })
})

describe('parseClientMessage rejects broken fields', () => {
  it('non-JSON, non-object, unknown type', () => {
    expect(parseClientMessage('nope')).toBeNull()
    expect(parseClientMessage('[1]')).toBeNull()
    expect(parseClientMessage('5')).toBeNull()
    expect(cm({ type: 'dance' })).toBeNull()
    expect(cm({})).toBeNull()
  })
  it('wrong version', () => {
    expect(cm({ type: 'create', v: 2 })).toBeNull()
    expect(cm({ type: 'join', v: 2, code: 'ABC234' })).toBeNull()
  })
  it('bad room codes', () => {
    for (const code of ['ABC23', 'ABC2345', 'ABCDE0', 'ABCDEI', 'ABCDEO', 'ABCDE1', 5, null]) {
      expect(cm({ type: 'join', v: 1, code })).toBeNull()
    }
  })
  it('bad ready fields', () => {
    expect(cm({ type: 'ready', ready: 'yes', handling: HANDLING })).toBeNull()
    for (const bad of [
      { das: 501, arr: 10, sdf: 20 }, { das: -1, arr: 10, sdf: 20 }, { das: 1.5, arr: 10, sdf: 20 },
      { das: 100, arr: 201, sdf: 20 }, { das: 100, arr: 10, sdf: 0 }, { das: 100, arr: 10, sdf: 41 },
      { das: 100, arr: 10, sdf: 'fast' }, { das: 100, arr: 10 }, null,
    ]) {
      expect(cm({ type: 'ready', ready: true, handling: bad })).toBeNull()
    }
  })
  it('bad inputs fields', () => {
    expect(cm(inputs({ seq: -1 }))).toBeNull()
    expect(cm(inputs({ seq: 1.5 }))).toBeNull()
    expect(cm(inputs({ upTo: 2 ** 31 }))).toBeNull()
    expect(cm(inputs({ upTo: 'x' }))).toBeNull()
    expect(cm(inputs({ events: 'x' }))).toBeNull()
    expect(cm(inputs({ events: [{ type: 'press', t: 100, action: 'hold' }] }))).toBeNull()
    expect(cm(inputs({ events: [{ type: 'press', t: -1, action: 'hold' }] }))).toBeNull()
    expect(cm(inputs({ events: [{ type: 'press', t: 1.5, action: 'hold' }] }))).toBeNull()
    expect(cm(inputs({ events: [{ type: 'press', t: 9, action: 'hold' }, { type: 'press', t: 8, action: 'hold' }] }))).toBeNull()
    expect(cm(inputs({ events: [{ type: 'tap', t: 1, action: 'hold' }] }))).toBeNull()
    expect(cm(inputs({ events: [{ type: 'press', t: 1, action: 'jump' }] }))).toBeNull()
    expect(cm(inputs({ events: [{ type: 'garbage', t: 1, rows: 0 }] }))).toBeNull()
    expect(cm(inputs({ events: [{ type: 'garbage', t: 1, rows: 21 }] }))).toBeNull()
    expect(cm(inputs({ events: [null] }))).toBeNull()
  })
  it('257 events', () => {
    const events = Array.from({ length: 257 }, () => ({ type: 'press', t: 1, action: 'hold' }))
    expect(cm(inputs({ events }))).toBeNull()
    expect(cm(inputs({ events: events.slice(0, 256) }))).not.toBeNull()
  })
  it('bad attack and topOut', () => {
    expect(cm({ type: 'attack', t: -1, lines: 3 })).toBeNull()
    expect(cm({ type: 'attack', t: 0, lines: 0 })).toBeNull()
    expect(cm({ type: 'attack', t: 0, lines: 21 })).toBeNull()
    expect(cm({ type: 'attack', t: 0.5, lines: 3 })).toBeNull()
    expect(cm({ type: 'topOut', t: -5 })).toBeNull()
    expect(cm({ type: 'topOut' })).toBeNull()
  })
})

describe('parseServerMessage', () => {
  const room = { type: 'room', code: 'ABC234', you: 1, phase: 'lobby', players: [{ ready: true }, { ready: false }] }
  it('accepts one valid example of every type', () => {
    expect(sm({ type: 'welcome', v: 1 })).toEqual({ type: 'welcome', v: 1 })
    expect(sm(room)).toEqual(room)
    expect(sm({ ...room, players: [{ ready: false }, null] })).not.toBeNull()
    const start = { type: 'start', seed: 4294967295, countdownMs: 3000, handling: [HANDLING, { das: 1, arr: 0, sdf: 'instant' }] }
    expect(sm(start)).toEqual(start)
    const oi = { type: 'opponentInputs', seq: 2, upTo: 50, events: [{ type: 'release', t: 10, action: 'softDrop' }] }
    expect(sm(oi)).toEqual(oi)
    expect(sm({ type: 'garbage', lines: 4 })).toEqual({ type: 'garbage', lines: 4 })
    expect(sm({ type: 'result', winner: 0, reason: 'stall' })).toEqual({ type: 'result', winner: 0, reason: 'stall' })
    const err = { type: 'error', code: 'no-room', message: 'x' }
    expect(sm(err)).toEqual(err)
  })
  it('rejects broken fields', () => {
    expect(parseServerMessage('{')).toBeNull()
    expect(sm({ type: 'welcome', v: 2 })).toBeNull()
    expect(sm({ ...room, code: 'abc' })).toBeNull()
    expect(sm({ ...room, you: 2 })).toBeNull()
    expect(sm({ ...room, phase: 'lounge' })).toBeNull()
    expect(sm({ ...room, players: [{ ready: true }] })).toBeNull()
    expect(sm({ ...room, players: [{ ready: 1 }, null] })).toBeNull()
    expect(sm({ type: 'start', seed: 2 ** 32, countdownMs: 3000, handling: [HANDLING, HANDLING] })).toBeNull()
    expect(sm({ type: 'start', seed: 1, countdownMs: 3000, handling: [HANDLING] })).toBeNull()
    expect(sm({ type: 'start', seed: 1, countdownMs: 3000, handling: [HANDLING, { das: 1 }] })).toBeNull()
    expect(sm({ type: 'opponentInputs', seq: 0, upTo: 5, events: [{ type: 'press', t: 5, action: 'hold' }] })).toBeNull()
    expect(sm({ type: 'garbage', lines: 0 })).toBeNull()
    expect(sm({ type: 'result', winner: 2, reason: 'stall' })).toBeNull()
    expect(sm({ type: 'result', winner: 1, reason: 'quit' })).toBeNull()
    expect(sm({ type: 'error', code: 'oops', message: 'x' })).toBeNull()
    expect(sm({ type: 'error', code: 'no-room' })).toBeNull()
    expect(sm({ type: 'create', v: 1 })).toBeNull()
  })
})
