// Browser copies of solo worlds (specs/farm/accounts.md rule 6.4): written before every cloud write, so the browser
// always holds the newest save. The store may be null or throw (private mode, quota): nothing here throws.
import type { KeyValue } from './types.ts'

export const WORLD_KEY_PREFIX = 'farm.world.'
export const WORLD_INDEX_KEY = 'farm.worlds'
const BACKUP_SUFFIX = '.backup'

/** One browser copy of a solo world. */
export interface CacheEntry {
  /** The engine player id of the account that owns this copy; another account never sees it. */
  playerId: string
  name: string
  /** The member name this account plays under in this world. */
  memberName: string
  /** The cloud revision this copy is based on. */
  baseRev: number
  /**
   * Writer ids of the cloud writes this copy has not had confirmed, so a write whose answer was lost is recognised
   * after a reload, in any session. Empty while the copy is clean.
   */
  writers: string[]
  /** True while the copy holds something the cloud has not confirmed. */
  dirty: boolean
  /** JSON text of a FarmSave. */
  save: string
  /** Wall-clock ms of the last local write. */
  savedAt: number
}

export interface BackupEntry {
  save: string
  savedAt: number
}

export interface WorldCache {
  /** Copies owned by `playerId`, in index order. */
  list(playerId: string): { id: string; entry: CacheEntry }[]
  get(id: string, playerId: string): CacheEntry | null
  /** True when the copy was stored. */
  put(id: string, entry: CacheEntry): boolean
  /** The backup stays unless `backupToo`. */
  remove(id: string, backupToo?: boolean): void
  putBackup(id: string, backup: BackupEntry): boolean
  getBackup(id: string): BackupEntry | null
  /** Removes every copy (and backup) of one account. */
  removeAllFor(playerId: string): void
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function parseEntry(text: string | null): CacheEntry | null {
  if (text === null) return null
  let v: unknown
  try {
    v = JSON.parse(text)
  } catch {
    return null
  }
  if (!isObj(v)) return null
  const { playerId, name, memberName, baseRev, writer, dirty, save, savedAt } = v
  const list = v.writers
  const writers = Array.isArray(list) ? list.filter((w): w is string => typeof w === 'string') : typeof writer === 'string' && writer !== '' ? [writer] : []
  if (typeof playerId !== 'string' || typeof name !== 'string' || typeof save !== 'string') return null
  if (typeof baseRev !== 'number' || !Number.isSafeInteger(baseRev) || baseRev < 0) return null
  if (typeof dirty !== 'boolean' || typeof savedAt !== 'number' || !Number.isFinite(savedAt)) return null
  return { playerId, name, memberName: typeof memberName === 'string' ? memberName : '', baseRev, writers, dirty, save, savedAt }
}

function parseBackup(text: string | null): BackupEntry | null {
  if (text === null) return null
  try {
    const v: unknown = JSON.parse(text)
    if (isObj(v) && typeof v.save === 'string' && typeof v.savedAt === 'number') return { save: v.save, savedAt: v.savedAt }
  } catch {
    // unreadable backup: treated as none
  }
  return null
}

export function createWorldCache(kv: KeyValue | null): WorldCache {
  function read(key: string): string | null {
    if (kv === null) return null
    try {
      return kv.getItem(key)
    } catch {
      return null
    }
  }
  function write(key: string, value: string): boolean {
    if (kv === null) return false
    try {
      kv.setItem(key, value)
      return true
    } catch {
      return false
    }
  }
  function drop(key: string): void {
    if (kv === null) return
    try {
      kv.removeItem(key)
    } catch {
      // nothing to do
    }
  }
  function readIndex(): string[] {
    const text = read(WORLD_INDEX_KEY)
    if (text === null) return []
    try {
      const v: unknown = JSON.parse(text)
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
    } catch {
      return []
    }
  }
  function writeIndex(ids: string[]): void {
    write(WORLD_INDEX_KEY, JSON.stringify(ids))
  }
  const entryKey = (id: string): string => WORLD_KEY_PREFIX + id

  return {
    list(playerId) {
      const out: { id: string; entry: CacheEntry }[] = []
      for (const id of readIndex()) {
        const entry = parseEntry(read(entryKey(id)))
        if (entry !== null && entry.playerId === playerId) out.push({ id, entry })
      }
      return out
    },
    get(id, playerId) {
      const entry = parseEntry(read(entryKey(id)))
      return entry !== null && entry.playerId === playerId ? entry : null
    },
    put(id, entry) {
      const ok = write(entryKey(id), JSON.stringify(entry))
      if (ok) {
        const ids = readIndex()
        if (!ids.includes(id)) writeIndex([...ids, id])
      }
      return ok
    },
    remove(id, backupToo = false) {
      drop(entryKey(id))
      if (backupToo) drop(entryKey(id) + BACKUP_SUFFIX)
      writeIndex(readIndex().filter((x) => x !== id))
    },
    putBackup(id, backup) {
      return write(entryKey(id) + BACKUP_SUFFIX, JSON.stringify(backup))
    },
    getBackup(id) {
      return parseBackup(read(entryKey(id) + BACKUP_SUFFIX))
    },
    removeAllFor(playerId) {
      const keep: string[] = []
      for (const id of readIndex()) {
        const entry = parseEntry(read(entryKey(id)))
        if (entry !== null && entry.playerId !== playerId) {
          keep.push(id)
          continue
        }
        drop(entryKey(id))
        drop(entryKey(id) + BACKUP_SUFFIX)
      }
      writeIndex(keep)
    },
  }
}
