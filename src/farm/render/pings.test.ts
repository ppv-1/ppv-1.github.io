import { describe, expect, it } from 'vitest'
import { PING_MS } from '../engine/index.ts'
import type { GameEvent } from '../engine/index.ts'
import { HOP_MS, HOP_PX, pingHop, placePing, updatePings, type Pings } from './pings.ts'

const pinged = (playerId: string, tx: number, kind: 'look' | 'cheer' = 'look'): GameEvent => ({ type: 'pinged', t: 0, playerId, kind, tx, ty: 2 })

describe('pings (almanac.md rule 7)', () => {
  it('keeps one mark per player, and a new ping replaces it with a full life', () => {
    const pings: Pings = new Map()
    updatePings(pings, [pinged('a', 1), pinged('b', 5)], 1000)
    updatePings(pings, [pinged('a', 9, 'cheer')], 2000)
    expect(pings.get('a')).toEqual({ kind: 'cheer', tx: 9, ty: 2, startMs: 2000 })
    updatePings(pings, [], 1000 + PING_MS)
    expect([...pings.keys()]).toEqual(['a'])
    updatePings(pings, [], 2000 + PING_MS)
    expect(pings.size).toBe(0)
  })

  it('hops, and stays still with reduced motion', () => {
    expect([0, HOP_MS / 2, HOP_MS].map((t) => pingHop(t, false))).toEqual([0, HOP_PX, 0])
    expect(pingHop(HOP_MS / 2, true)).toBe(0)
  })

  it('leaves a mark in view in place and brings a far one to the edge, clear of the HUD', () => {
    const camera = { zoom: 3, offsetX: 0, offsetY: 0, widthPx: 1280, heightPx: 720 }
    expect(placePing(600, 20, camera)).toEqual({ x: 600, y: 20, arrow: '' })
    expect(placePing(5000, 300, camera)).toEqual({ x: 1232, y: 300, arrow: ' →' })
    expect(placePing(-40, -900, camera)).toEqual({ x: 48, y: 192, arrow: ' ←' })
    expect(placePing(600, 900, camera)).toEqual({ x: 600, y: 528, arrow: ' ↓' })
    expect(placePing(600, -5, camera).arrow).toBe(' ↑')
  })
})
