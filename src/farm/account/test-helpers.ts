// Shared by the account tests only. Never imported by shipped code.
import { advance, createFarm, toSave } from '../engine/index.ts'
import type { FarmSave } from '../engine/index.ts'
import type { Timer } from './solo-world.ts'
import type { KeyValue } from './types.ts'

export const PID = 'c'.repeat(32)

/** A valid save; `gold` tells two saves apart. */
export function makeSave(gold = 0, seed = 1): FarmSave {
  return { ...toSave(createFarm(seed)), gold }
}

export interface MemoryKv extends KeyValue {
  data: Map<string, string>
  broken: boolean
  /** Writing throws (quota), removing and reading still work. */
  full: boolean
}

export function memoryKv(): MemoryKv {
  const kv: MemoryKv = {
    data: new Map(),
    broken: false,
    full: false,
    getItem(key) {
      if (kv.broken) throw new Error('storage broken')
      return kv.data.get(key) ?? null
    },
    setItem(key, value) {
      if (kv.broken || kv.full) throw new Error('storage broken')
      kv.data.set(key, value)
    },
    removeItem(key) {
      if (kv.broken) throw new Error('storage broken')
      kv.data.delete(key)
    },
  }
  return kv
}

export interface ManualTimer extends Timer {
  /** Runs every pending timer set with exactly `ms`; returns how many ran. */
  fire(ms: number): number
  pending(): number[]
}

export function manualTimer(): ManualTimer {
  let next = 0
  const timers = new Map<number, { fn: () => void; ms: number }>()
  return {
    set(fn, ms) {
      next += 1
      timers.set(next, { fn, ms })
      return next
    },
    clear(handle) {
      timers.delete(handle as number)
    },
    fire(ms) {
      const due = [...timers.entries()].filter(([, t]) => t.ms === ms)
      for (const [id, t] of due) {
        timers.delete(id)
        t.fn()
      }
      return due.length
    },
    pending: () => [...timers.values()].map((t) => t.ms),
  }
}

/** Lets pending promise callbacks run. */
export function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

/** A valid save that holds a record for `playerId`. */
export function saveWithPlayer(playerId: string, gold = 0): FarmSave {
  const state = createFarm(1)
  advance(state, [{ type: 'join', t: 0, playerId, name: 'Ada', record: null }], 100)
  return { ...toSave(state), gold }
}
