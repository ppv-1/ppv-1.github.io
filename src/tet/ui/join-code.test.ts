import { describe, expect, it } from 'vitest'
import { canJoinCode, formatRoomCode, normalizeJoinCode } from './join-code.ts'

describe('join code helpers (V-AC-3)', () => {
  it('normalises case and whitespace', () => {
    expect(normalizeJoinCode(' abcd23 ')).toBe('ABCD23')
  })
  it('drops symbols outside the alphabet and caps at 6', () => {
    expect(normalizeJoinCode('a-b c1o0i')).toBe('ABC')
    expect(normalizeJoinCode('abcdefgh')).toBe('ABCDEF')
  })
  it('canJoinCode accepts only 6 valid symbols', () => {
    expect(canJoinCode('ABCD23')).toBe(true)
    expect(canJoinCode('ABCD2')).toBe(false)
    expect(canJoinCode('ABCD234')).toBe(false)
    for (const bad of ['ABCDE0', 'ABCDE1', 'ABCDEI', 'ABCDEO', 'abcd23', 'ABCDE', 'ABCDE2X', 'ABCDI2', 'ABCDO2', 'ABCD02', 'ABCD12', '']) expect(canJoinCode(bad)).toBe(false)
  })
  it('formats as ABC DEF', () => {
    expect(formatRoomCode('ABCD23')).toBe('ABC D23')
  })
})
