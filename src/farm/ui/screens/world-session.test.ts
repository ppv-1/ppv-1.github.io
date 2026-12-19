import { describe, expect, it, vi } from 'vitest'
import type { Conflict, SoloWorld } from '../../account/types.ts'
import { createFarm, toSave } from '../../engine/index.ts'
import type { CloudStatus } from '../../protocol/session.ts'
import { createStoreGate, leaveWorld, prepareShare, SHARE_CONFLICT_TEXT, SHARE_NOT_SENT_TEXT } from './world-session.ts'

const SAVE = toSave(createFarm(1))
const CONFLICT: Conflict = { mine: { date: null, savedAt: 1 }, theirs: { date: null, savedAt: 2 }, canKeepMine: true }

function fakeWorld(over: { state?: CloudStatus['state']; conflict?: Conflict | null; flushed?: boolean } = {}) {
  const calls: string[] = []
  const world: SoloWorld = {
    id: 'u-0',
    name: 'Rosehill',
    save: () => SAVE,
    store: { write: () => true },
    cloud: () => ({ state: over.state ?? 'saved', at: null }),
    conflict: () => over.conflict ?? null,
    resolve: () => Promise.resolve({ ok: true, value: SAVE }),
    flush: () => {
      calls.push('flush')
      return Promise.resolve(over.flushed ?? true)
    },
    close: () => {
      calls.push('close')
    },
  }
  return { world, calls }
}

describe('createStoreGate (FU-AC-45)', () => {
  it('writes nothing while closed and goes on after it opens again', () => {
    const write = vi.fn(() => false)
    const gate = createStoreGate({ write })
    expect(gate.store.write(SAVE)).toBe(false)
    gate.setOpen(false)
    expect(gate.store.write(SAVE)).toBe(true)
    expect(write).toHaveBeenCalledTimes(1)
    gate.setOpen(true)
    gate.store.write(SAVE)
    expect(write).toHaveBeenCalledTimes(2)
  })
})

describe('leaveWorld (FU-AC-45)', () => {
  it('waits for a write on its way, then closes', async () => {
    const { world, calls } = fakeWorld({ state: 'saving' })
    await leaveWorld(world)
    expect(calls).toEqual(['flush', 'close'])
  })

  it('does not wait when saved, offline or in conflict', async () => {
    for (const state of ['saved', 'offline', 'conflict'] as const) {
      const { world, calls } = fakeWorld({ state })
      await leaveWorld(world)
      expect(calls).toEqual(['close'])
    }
  })
})

describe('prepareShare (FU-AC-45)', () => {
  it('flushes, then closes', async () => {
    const { world, calls } = fakeWorld()
    expect(await prepareShare({ openSolo: () => Promise.resolve({ ok: true, value: world }) }, 'u-0')).toEqual({ ok: true })
    expect(calls).toEqual(['flush', 'close'])
  })

  it('stops on a failed flush and on a conflict, and still closes the world', async () => {
    const failed = fakeWorld({ flushed: false })
    const r1 = await prepareShare({ openSolo: () => Promise.resolve({ ok: true, value: failed.world }) }, 'u-0')
    expect(r1).toEqual({ ok: false, text: SHARE_NOT_SENT_TEXT })
    expect(failed.calls).toEqual(['flush', 'close'])
    const conflict = fakeWorld({ conflict: CONFLICT })
    const r2 = await prepareShare({ openSolo: () => Promise.resolve({ ok: true, value: conflict.world }) }, 'u-0')
    expect(r2).toEqual({ ok: false, text: SHARE_CONFLICT_TEXT })
    expect(conflict.calls).toEqual(['close'])
  })

  it('passes an open error on', async () => {
    expect(await prepareShare({ openSolo: () => Promise.resolve({ ok: false, error: 'offline' }) }, 'u-0')).toEqual({ ok: false, error: 'offline' })
  })
})
