import { describe, expect, it } from 'vitest'
import { createFarm, toSave } from '../../engine/index.ts'
import { createSaveStore, STORAGE_KEYS, type KeyValueStore } from '../storage.ts'
import { beginHostChain, chainSaveWriter, continueStep, newFarmStep, replaceText } from './start-flow.ts'

function mapKv(): KeyValueStore & { map: Map<string, string> } {
  const map = new Map<string, string>()
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  }
}

describe('start flow reads the store when pressed (rule 2.7)', () => {
  it('New farm confirms when another tab saved after the menu mounted', () => {
    const kv = mapKv()
    const store = createSaveStore(kv)
    const atMount = store.load()
    expect(atMount.kind).toBe('none')
    kv.setItem(STORAGE_KEYS.save, JSON.stringify(toSave(createFarm(7))))
    const step = newFarmStep(store)
    expect(step.confirm).toBe(true)
    expect(step.load.kind).toBe('ok')
  })

  it('names the farm that a new one replaces, and nothing without one', () => {
    const kv = mapKv()
    const store = createSaveStore(kv)
    expect(replaceText(store.load())).toBeNull()
    expect(replaceText(createSaveStore(null).load())).toBeNull()
    kv.setItem(STORAGE_KEYS.save, JSON.stringify(toSave(createFarm(7))))
    expect(replaceText(store.load())).toBe('The current farm (Spring 1, year 1) is replaced and kept as a backup.')
    kv.setItem(STORAGE_KEYS.save, 'not json {')
    expect(replaceText(store.load())).toBe('The current farm (unreadable) is replaced and kept as a backup.')
  })

  it('New farm starts at once with no save', () => {
    expect(newFarmStep(createSaveStore(mapKv())).confirm).toBe(false)
  })

  it('Continue starts from the newest save', () => {
    const kv = mapKv()
    const store = createSaveStore(kv)
    const older = createFarm(1)
    store.write(toSave(older))
    const newer = createFarm(1)
    newer.gold = 999
    kv.setItem(STORAGE_KEYS.save, JSON.stringify(toSave(newer)))
    expect(continueStep(store).save?.gold).toBe(999)
    kv.removeItem(STORAGE_KEYS.save)
    expect(continueStep(store).save).toBeNull()
  })
})

describe('host chain backs up at most once (rule 2.7)', () => {
  it('a Retry of a failed new-farm Host never replaces the backup', () => {
    const kv = mapKv()
    const store = createSaveStore(kv)
    const original = JSON.stringify(toSave(createFarm(3)))
    kv.setItem(STORAGE_KEYS.save, original)

    const chain = beginHostChain(store, false)
    expect(chain.hostSave).toBeNull()
    const write = chainSaveWriter(store, chain)
    expect(write(toSave(createFarm(4)))).toBe(true)
    expect(kv.map.get(STORAGE_KEYS.backup)).toBe(original)

    // The attempt fails and the player presses Retry: the same chain is reused.
    const retryWrite = chainSaveWriter(store, chain)
    expect(retryWrite(toSave(createFarm(5)))).toBe(true)
    expect(kv.map.get(STORAGE_KEYS.backup)).toBe(original)
  })

  it('a failed write keeps the backup pending', () => {
    const kv = mapKv()
    const store = createSaveStore(kv)
    kv.setItem(STORAGE_KEYS.save, 'not json')
    const chain = beginHostChain(store, false)
    expect(chain.backupPending).toBe(true)
    const failing = { ...store, replace: () => false }
    expect(chainSaveWriter(failing, chain)(toSave(createFarm(1)))).toBe(false)
    expect(chain.backupPending).toBe(true)
  })

  it('hosting my farm brings the save and needs no backup', () => {
    const store = createSaveStore(mapKv())
    store.write(toSave(createFarm(2)))
    const chain = beginHostChain(store, true)
    expect(chain.hostSave).not.toBeNull()
    expect(chain.backupPending).toBe(false)
  })
})
