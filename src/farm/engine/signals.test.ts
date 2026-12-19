import { describe, expect, it } from 'vitest'
import { applyPing, checkPing } from './signals.ts'
import { addPlayer, cloneState, makeState } from './test-helpers.ts'
import type { GameEvent, PingIntent } from './types.ts'

describe('ping (almanac.md rule 7.1)', () => {
  it('emits pinged for any map tile and changes nothing', () => {
    const state = makeState({ time: 70 })
    addPlayer(state, 'p1')
    const before = cloneState(state)
    const ping: PingIntent = { type: 'ping', t: 70, playerId: 'p1', kind: 'look', tx: 39, ty: 27 }
    const events: GameEvent[] = []
    expect(checkPing(state, ping)).toBeNull()
    applyPing(state, ping, events)
    expect(events).toEqual([{ type: 'pinged', t: 70, playerId: 'p1', kind: 'look', tx: 39, ty: 27 }])
    expect(state).toEqual(before)
  })

  it('is refused for an unknown or sleeping player', () => {
    const state = makeState()
    const ping: PingIntent = { type: 'ping', t: 0, playerId: 'p1', kind: 'cheer', tx: 0, ty: 0 }
    expect(checkPing(state, ping)).toBe('unknownPlayer')
    addPlayer(state, 'p1', { asleep: true })
    expect(checkPing(state, ping)).toBe('asleep')
  })
})
