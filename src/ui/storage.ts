// Safe storage wrapper (ui.md rule 14.3). Storage is injected so tests run in Node.

/** The slice of the Web Storage API the app uses. */
export interface KeyValueStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

/** Every key the app writes starts with this prefix (ui.md rule 14.1). */
export const STORAGE_PREFIX = 'tet.'
export const SETTINGS_KEY = 'tet.settings'
export const BEST_KEY = 'tet.sprint.best'
/** Format version of every stored value. */
export const STORAGE_VERSION = 1

/** Read a key; a throwing store reads as missing. */
export function safeGet(store: KeyValueStore, key: string): string | null {
  try {
    return store.getItem(key)
  } catch {
    return null
  }
}

/** Write a key; returns false when the store throws (quota, private mode, disabled). */
export function safeSet(store: KeyValueStore, key: string, value: string): boolean {
  try {
    store.setItem(key, value)
    return true
  } catch {
    return false
  }
}

/** In-memory store: the fallback when localStorage is unavailable, and the test double. */
export function createMemoryStore(initial: Record<string, string> = {}): KeyValueStore & { dump(): Record<string, string> } {
  const data = new Map<string, string>(Object.entries(initial))
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value)
    },
    dump: () => Object.fromEntries(data),
  }
}

/** The browser's localStorage, or a memory store when even touching it throws. */
export function browserStore(): KeyValueStore {
  try {
    const store = globalThis.localStorage as KeyValueStore | undefined
    if (store) {
      // Touch it once: some browsers throw only on access.
      store.getItem(SETTINGS_KEY)
      return store
    }
  } catch {
    // fall through to memory
  }
  return createMemoryStore()
}
