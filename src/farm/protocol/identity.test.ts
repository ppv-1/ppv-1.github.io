import { describe, expect, it } from 'vitest'
import { PLAYER_KEY_STORAGE_KEY, ROOM_CODE_ALPHABET } from './constants.ts'
import {
  cleanName,
  isPlayerKey,
  loadOrCreatePlayerKey,
  makePlayerKey,
  makeRoomCode,
  normalizeRoomCode,
  type KeyStorage,
} from './identity.ts'

const KEY_A = '00112233445566778899aabbccddeeff'

/** Bytes 0x00, 0x11, ..., 0xff: makePlayerKey gives KEY_A. */
function bytesA(n: number): Uint8Array {
  return Uint8Array.from({ length: n }, (_, i) => i * 0x11)
}

function memoryStorage(initial: Record<string, string> = {}): KeyStorage & { data: Record<string, string> } {
  const data = { ...initial }
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = v
    },
  }
}

describe('player key (rule 3.1, 3.2)', () => {
  it('N-AC-3 makePlayerKey turns 16 bytes into 32 lowercase hex chars', () => {
    expect(makePlayerKey(bytesA(16))).toBe(KEY_A)
    expect(makePlayerKey(new Uint8Array(16))).toBe('0'.repeat(32))
    expect(makePlayerKey(new Uint8Array(16).fill(255))).toBe('f'.repeat(32))
  })

  it('N-AC-3 makePlayerKey throws RangeError for another length', () => {
    expect(() => makePlayerKey(new Uint8Array(15))).toThrow(RangeError)
    expect(() => makePlayerKey(new Uint8Array(17))).toThrow(RangeError)
    expect(() => makePlayerKey(new Uint8Array(0))).toThrow(RangeError)
  })

  it('N-AC-3 isPlayerKey accepts only 32 lowercase hex chars', () => {
    expect(isPlayerKey(KEY_A)).toBe(true)
    expect(isPlayerKey(KEY_A.toUpperCase())).toBe(false)
    expect(isPlayerKey(KEY_A.slice(1))).toBe(false)
    expect(isPlayerKey(`${KEY_A}0`)).toBe(false)
    expect(isPlayerKey(`${KEY_A.slice(1)}g`)).toBe(false)
    expect(isPlayerKey(`${KEY_A}\n`)).toBe(false)
    expect(isPlayerKey(null)).toBe(false)
    expect(isPlayerKey(123)).toBe(false)
    expect(isPlayerKey(undefined)).toBe(false)
  })

  it('N-AC-3 loadOrCreatePlayerKey keeps a stored key and draws nothing', () => {
    const storage = memoryStorage({ [PLAYER_KEY_STORAGE_KEY]: 'ffeeddccbbaa99887766554433221100' })
    let draws = 0
    const key = loadOrCreatePlayerKey(storage, (n) => {
      draws += 1
      return bytesA(n)
    })
    expect(key).toBe('ffeeddccbbaa99887766554433221100')
    expect(draws).toBe(0)
  })

  it('N-AC-3 loadOrCreatePlayerKey makes and stores a key when none is stored', () => {
    const storage = memoryStorage()
    const requested: number[] = []
    const key = loadOrCreatePlayerKey(storage, (n) => {
      requested.push(n)
      return bytesA(n)
    })
    expect(key).toBe(KEY_A)
    expect(requested).toEqual([16])
    expect(storage.data[PLAYER_KEY_STORAGE_KEY]).toBe(KEY_A)
  })

  it('N-AC-3 loadOrCreatePlayerKey replaces a malformed stored key', () => {
    const storage = memoryStorage({ [PLAYER_KEY_STORAGE_KEY]: 'NOT-A-KEY' })
    expect(loadOrCreatePlayerKey(storage, bytesA)).toBe(KEY_A)
    expect(storage.data[PLAYER_KEY_STORAGE_KEY]).toBe(KEY_A)
  })

  it('N-AC-3 loadOrCreatePlayerKey survives a throwing storage', () => {
    const throwing: KeyStorage = {
      getItem: () => {
        throw new Error('SecurityError')
      },
      setItem: () => {
        throw new Error('SecurityError')
      },
    }
    expect(loadOrCreatePlayerKey(throwing, bytesA)).toBe(KEY_A)
    const writeFails: KeyStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
    }
    expect(loadOrCreatePlayerKey(writeFails, bytesA)).toBe(KEY_A)
  })
})

describe('cleanName (rule 3.3)', () => {
  it('N-AC-3 matches every rule-3.3 example', () => {
    expect(cleanName('  Ada\n  Lovelace ')).toBe('Ada Lovelace')
    expect(cleanName('\u202Eevil')).toBe('evil')
    expect(cleanName('   ')).toBeNull()
    expect(cleanName('a'.repeat(20))).toBe('a'.repeat(16))
    expect(cleanName(`${'a'.repeat(15)}😀`)).toBe('a'.repeat(15))
  })

  it('N-AC-3 returns null for a non-string or an empty result', () => {
    expect(cleanName(42)).toBeNull()
    expect(cleanName(null)).toBeNull()
    expect(cleanName(undefined)).toBeNull()
    expect(cleanName({})).toBeNull()
    expect(cleanName('')).toBeNull()
    expect(cleanName('\u200B\uFEFF\u2066')).toBeNull()
  })

  it('N-AC-3 removes every listed control and mark, and collapses whitespace runs', () => {
    expect(cleanName('a\u0000b\u0007c\u001Fd\u007Fe\u0080f\u009Fg')).toBe('abcdefg')
    expect(cleanName('Bo\u200Bb\u200F\u2028\u202A\u2069\uFEFF')).toBe('Bob')
    expect(cleanName('a\t\t b')).toBe('a b')
    expect(cleanName('Ada\nLovelace')).toBe('Ada Lovelace')
    // NEL (U+0085) is a C1 control that `\s` does not match: it becomes a space like tab and newline.
    expect(cleanName('Ada\u0085Lovelace')).toBe('Ada Lovelace')
    expect(cleanName('\u0085Ada\u0085\u0085')).toBe('Ada')
    expect(cleanName('Ada\u0007Lovelace')).toBe('AdaLovelace')
    for (let code = 0; code <= 0x9f; code++) {
      if (code > 0x1f && code < 0x7f) continue
      expect(cleanName(`a${String.fromCharCode(code)}b`)).toMatch(/^a ?b$/)
    }
  })

  it('N-AC-3 trims again after the cut and keeps a whole surrogate pair', () => {
    expect(cleanName(`${'a'.repeat(15)} b`)).toBe('a'.repeat(15))
    expect(cleanName(`${'a'.repeat(14)}😀`)).toBe(`${'a'.repeat(14)}😀`)
    expect(cleanName('a'.repeat(16))).toBe('a'.repeat(16))
  })
})

describe('room codes (rule 4)', () => {
  it('N-AC-2 makeRoomCode with a fixed randomInt gives the expected code', () => {
    const picks = [0, 1, 8, 13, 24, 31]
    const asked: number[] = []
    let i = 0
    const code = makeRoomCode((n) => {
      asked.push(n)
      return picks[i++] ?? 0
    })
    expect(code).toBe('ABJP29')
    expect(asked).toEqual([32, 32, 32, 32, 32, 32])
  })

  it('N-AC-2 10000 draws all match the code pattern', () => {
    // Small LCG so the test is deterministic without Math.random.
    let s = 12345
    const randomInt = (n: number): number => {
      s = (s * 1103515245 + 12345) % 2147483648
      return s % n
    }
    for (let k = 0; k < 10000; k++) expect(makeRoomCode(randomInt)).toMatch(/^[A-HJ-NP-Z2-9]{6}$/)
    expect(ROOM_CODE_ALPHABET).toHaveLength(32)
  })

  it('N-AC-2 normalizeRoomCode matches the rule-4.2 examples', () => {
    expect(normalizeRoomCode(' ab-c d23 ')).toBe('ABCD23')
    expect(normalizeRoomCode('ABC0EF')).toBeNull()
    expect(normalizeRoomCode('xyz789')).toBe('XYZ789')
  })

  it('N-AC-2 normalizeRoomCode rejects I, O, 0, 1, length 5 and 7, and non-strings', () => {
    for (const bad of ['ABCDEI', 'ABCDEO', 'ABCDE0', 'ABCDE1', 'ABCDE', 'ABCDEFG', 'ABC_EF', '']) {
      expect(normalizeRoomCode(bad)).toBeNull()
    }
    for (const bad of [null, undefined, 123456, {}, ['ABCDEF']]) expect(normalizeRoomCode(bad)).toBeNull()
  })
})
