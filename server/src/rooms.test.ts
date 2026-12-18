import { describe, it, expect } from 'vitest'
import { createRegistry, generateRoomCode } from './rooms.ts'

describe('generateRoomCode', () => {
  it('uses only the 32 allowed symbols, 6 long', () => {
    for (let i = 0; i < 200; i++) expect(generateRoomCode(() => false)).toMatch(/^[A-HJ-NP-Z2-9]{6}$/)
  })
  it('maps draws to the alphabet in order', () => {
    const seq = [0, 1, 2, 31, 8, 9]
    let i = 0
    expect(generateRoomCode(() => false, () => seq[i++] ?? 0)).toBe('ABC9JK')
  })
  it('redraws on a collision', () => {
    const draws = [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1]
    let i = 0
    const code = generateRoomCode((c) => c === 'AAAAAA', () => draws[i++] ?? 0)
    expect(code).toBe('BBBBBB')
  })
})

describe('createRegistry', () => {
  it('creates, gets, deletes and counts', () => {
    const reg = createRegistry<{ code: string }>(5)
    const room = reg.create((code) => ({ code }))
    expect(room).not.toBeNull()
    expect(reg.size()).toBe(1)
    expect(reg.get(room?.code ?? '')).toBe(room)
    reg.delete(room?.code ?? '')
    expect(reg.size()).toBe(0)
    expect(reg.get(room?.code ?? '')).toBeUndefined()
  })
  it('refuses beyond maxRooms and accepts again after a delete', () => {
    const reg = createRegistry<string>(2)
    const a = reg.create((c) => c)
    reg.create((c) => c)
    expect(reg.create((c) => c)).toBeNull()
    reg.delete(a ?? '')
    expect(reg.create((c) => c)).not.toBeNull()
  })
  it('never hands out a live code twice', () => {
    const draws = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 2, 2, 2, 2, 2]
    let i = 0
    const reg = createRegistry<string>(5, () => draws[i++] ?? 0)
    expect(reg.create((c) => c)).toBe('AAAAAA')
    expect(reg.create((c) => c)).toBe('CCCCCC')
  })
})
