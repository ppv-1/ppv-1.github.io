import { describe, expect, it } from 'vitest'
import { createFarm, toSave } from '../../engine/index.ts'
import type { CloudStatus } from '../../protocol/session.ts'
import { createSoloSession } from './solo.ts'

const PLAYER = 'a'.repeat(32)

describe('solo session over a saved world (W-AC-13)', () => {
  it('writes through the given sink and reports the cloud only when it has one', () => {
    const written: number[] = []
    const store = { write: () => (written.push(1), true) }
    const plain = createSoloSession({ playerId: PLAYER, name: 'Bo', save: toSave(createFarm(1)), store, nowMs: 0 })
    expect('cloud' in plain.status()).toBe(false)
    let cloud: CloudStatus = { state: 'saved', at: 5 }
    const session = createSoloSession({ playerId: PLAYER, name: 'Bo', save: toSave(createFarm(1)), store, cloud: () => cloud, nowMs: 0 })
    expect(session.status().cloud).toEqual({ state: 'saved', at: 5 })
    cloud = { state: 'conflict', at: 5 }
    expect(session.status().cloud?.state).toBe('conflict')
    expect(session.saveNow()).toBe(true)
    expect(written).toHaveLength(1)
  })
})
