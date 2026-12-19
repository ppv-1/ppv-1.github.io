import { describe, expect, it } from 'vitest'
import {
  CROP_CODES,
  FACING_CODES,
  ITEM_CODES,
  SEASON_CODES,
  decodeCrop,
  decodeFacing,
  decodeItem,
  decodeSeason,
  encodeCrop,
  encodeFacing,
  encodeItem,
  encodeSeason,
} from './codes.ts'

const BAD_CODES: readonly number[] = [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 255, 2 ** 40]

describe('code tables (rule 5)', () => {
  it('N-AC-1 item codes are bijective and place brindlehusk at the rule-5 codes', () => {
    ITEM_CODES.forEach((item, code) => {
      expect(encodeItem(item)).toBe(code)
      expect(decodeItem(code)).toBe(item)
    })
    expect(new Set(ITEM_CODES).size).toBe(ITEM_CODES.length)
    expect(ITEM_CODES).toHaveLength(15)
    expect(encodeItem(null)).toBe(0)
    expect(encodeItem('brindlehuskSeed')).toBe(6)
    expect(encodeItem('brindlehusk')).toBe(12)
    expect(encodeItem('hoe')).toBe(1)
    expect(encodeItem('snowknot')).toBe(14)
  })

  it('N-AC-1 crop codes are bijective and include brindlehusk at code 4', () => {
    CROP_CODES.forEach((crop, code) => {
      expect(encodeCrop(crop)).toBe(code)
      expect(decodeCrop(code)).toBe(crop)
    })
    expect(new Set(CROP_CODES).size).toBe(CROP_CODES.length)
    expect(encodeCrop(null)).toBe(0)
    expect(encodeCrop('brindlehusk')).toBe(4)
  })

  it('N-AC-1 season and facing codes are bijective', () => {
    SEASON_CODES.forEach((s, code) => {
      expect(encodeSeason(s)).toBe(code)
      expect(decodeSeason(code)).toBe(s)
    })
    expect(SEASON_CODES).toEqual(['spring', 'summer', 'autumn', 'winter'])
    FACING_CODES.forEach((f, code) => {
      expect(encodeFacing(f)).toBe(code)
      expect(decodeFacing(code)).toBe(f)
    })
    expect(FACING_CODES).toEqual(['up', 'down', 'left', 'right'])
  })

  it('N-AC-1 decoders return undefined for unknown codes without throwing', () => {
    const outOfRange = [...BAD_CODES, ITEM_CODES.length, CROP_CODES.length, 4]
    for (const code of outOfRange) {
      if (code >= ITEM_CODES.length || !Number.isInteger(code) || code < 0) expect(decodeItem(code)).toBeUndefined()
      if (code >= CROP_CODES.length || !Number.isInteger(code) || code < 0) expect(decodeCrop(code)).toBeUndefined()
      if (code >= 4 || !Number.isInteger(code) || code < 0) {
        expect(decodeSeason(code)).toBeUndefined()
        expect(decodeFacing(code)).toBeUndefined()
      }
    }
    // Values a decoder may see from a hostile or broken peer.
    const junk: unknown[] = ['1', null, undefined, {}, [1]]
    for (const v of junk) {
      expect(() => decodeItem(v as number)).not.toThrow()
      expect(decodeItem(v as number)).toBeUndefined()
      expect(decodeCrop(v as number)).toBeUndefined()
      expect(decodeSeason(v as number)).toBeUndefined()
      expect(decodeFacing(v as number)).toBeUndefined()
    }
  })
})
