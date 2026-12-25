import { describe, expect, it } from 'vitest'
import { CROPS, ITEM_NAMES, OBJECTS, UPGRADE_LINES } from '../engine/index.ts'
import type { ObjectKind } from '../engine/index.ts'
import {
  CROP_CODES,
  FACING_CODES,
  ITEM_CODES,
  OBJECT_CODES,
  PACK_SIZES,
  SEASON_CODES,
  decodeCrop,
  decodeFacing,
  decodeItem,
  decodeObject,
  decodeRarity,
  decodeSeason,
  encodeCrop,
  encodeFacing,
  encodeItem,
  encodeObject,
  encodeRarity,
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
    expect(ITEM_CODES).toHaveLength(42)
    expect(encodeItem(null)).toBe(0)
    expect(encodeItem('brindlehuskSeed')).toBe(6)
    expect(encodeItem('brindlehusk')).toBe(12)
    expect(encodeItem('hoe')).toBe(1)
    expect(encodeItem('snowknot')).toBe(14)
  })

  it('AL-AC-21 the almanac items sit at codes 15 to 27 in rule 17.2 order, and the old codes stay', () => {
    const packs = ['mistcup', 'zestroot', 'hastebloom', 'charmwort', 'echopod', 'gildplum']
    expect(ITEM_CODES.slice(15, 28)).toEqual(['channel', ...packs.map((c) => `${c}Seed`), ...packs])
    expect(ITEM_CODES.slice(0, 15)).toEqual([null, 'hoe', 'wateringCan', 'dewbulbSeed', 'sunpodSeed', 'flarecurlSeed', 'brindlehuskSeed', 'duskgourdSeed', 'snowknotSeed', 'dewbulb', 'sunpod', 'flarecurl', 'brindlehusk', 'duskgourd', 'snowknot'])
    expect(CROP_CODES.slice(7, 13)).toEqual(packs)
    expect(CROP_CODES).toHaveLength(17)
  })

  it('CL-AC-53 the clearing codes sit at rule 12.2 places, and every item, crop and object has exactly one code', () => {
    const wild = ['larkspindle', 'emberquill', 'tawnyburr', 'hushcap']
    expect(ITEM_CODES.slice(28)).toEqual(['tanglehook', 'rubblemaul', 'wood', 'stone', 'fibre', 'chest', ...wild.map((c) => `${c}Seed`), ...wild])
    expect(CROP_CODES.slice(13)).toEqual(wild)
    expect(OBJECT_CODES).toEqual([null, 'weed', 'log', 'rock', 'stump', 'boulder', 'cache'])
    expect(ITEM_CODES.slice(1).sort()).toEqual(Object.keys(ITEM_NAMES).sort())
    expect(CROP_CODES.slice(1).sort()).toEqual(Object.keys(CROPS).sort())
    expect(OBJECT_CODES.slice(1)).toEqual(Object.keys(OBJECTS))
  })

  it('CL-AC-41 object codes are kind * 16 + hits left; any code no object has reads as cleared', () => {
    expect(encodeObject(null)).toBe(0)
    expect(encodeObject({ kind: 'weed', hp: 1 })).toBe(17)
    expect(encodeObject({ kind: 'cache', hp: 3 })).toBe(99)
    const known = new Map<number, unknown>()
    for (const [kind, { hp: full }] of Object.entries(OBJECTS)) {
      for (let hp = 1; hp <= full; hp++) known.set(encodeObject({ kind: kind as ObjectKind, hp }), { kind, hp })
    }
    expect(known.size).toBe(20)
    for (let code = 0; code < 256; code++) expect(decodeObject(code), String(code)).toEqual(known.get(code) ?? null)
    for (const code of [...BAD_CODES, 33.5]) expect(decodeObject(code)).toBeNull()
  })

  it('AL-AC-21 rarity code 0 is absent; the others are positions in RARITIES; unknown codes are absent', () => {
    expect(encodeRarity(undefined)).toBe(0)
    expect(encodeRarity('common')).toBe(0)
    expect(['rare', 'epic', 'legendary', 'mythic'].map((r) => encodeRarity(r as 'rare'))).toEqual([1, 2, 3, 4])
    expect([0, 1, 2, 3, 4].map(decodeRarity)).toEqual([undefined, 'rare', 'epic', 'legendary', 'mythic'])
    for (const code of [...BAD_CODES, 5]) expect(decodeRarity(code)).toBeUndefined()
  })

  it('AL-AC-21 pack sizes are in wire order, and the upgrade lines are in the engine order the wire uses', () => {
    expect(UPGRADE_LINES).toEqual(['hoe', 'wateringCan', 'basket', 'sluice', 'tanglehook', 'rubblemaul'])
    expect(PACK_SIZES).toEqual([3, 5, 10])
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
