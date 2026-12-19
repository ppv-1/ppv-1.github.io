import { describe, expect, it } from 'vitest'
import { PING_COOLDOWN_MS } from '../../engine/index.ts'
import { createPingGate } from './ping-gate.ts'

describe('ping gate (almanac.md rule 7.2)', () => {
  it('lets one ping through per cooldown', () => {
    const gate = createPingGate(true)
    expect(gate.allow(5000)).toBe(true)
    expect(gate.allow(5000 + PING_COOLDOWN_MS - 1)).toBe(false)
    expect(gate.allow(5000 + PING_COOLDOWN_MS)).toBe(true)
  })

  it('does not restart the cooldown for a refused ping', () => {
    const gate = createPingGate(true)
    gate.allow(0)
    gate.allow(900)
    expect(gate.allow(PING_COOLDOWN_MS)).toBe(true)
  })

  it('lets nothing through in solo', () => {
    const gate = createPingGate(false)
    expect(gate.allow(0)).toBe(false)
    expect(gate.allow(10 * PING_COOLDOWN_MS)).toBe(false)
  })
})
