// In-memory SaveStore for the session tests.
import type { FarmSave } from '../../engine/index.ts'
import type { LoadResult, SaveStore } from '../storage.ts'

export interface MemoryStore extends SaveStore {
  saves: FarmSave[]
  fail: boolean
}

export function memoryStore(): MemoryStore {
  const store: MemoryStore = {
    saves: [],
    fail: false,
    load: (): LoadResult => ({ kind: 'none' }),
    write(save) {
      if (store.fail) return false
      store.saves.push(structuredClone(save))
      return true
    },
    replace(save) {
      return store.write(save)
    },
  }
  return store
}
