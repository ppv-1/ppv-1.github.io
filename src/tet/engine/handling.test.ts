import { describe, expect, it } from 'vitest'
import { advance } from './index.ts'
import { newGame, ofType, press, release, setActive } from './test-helpers.ts'

function xAt(s: ReturnType<typeof newGame>): number | undefined {
  return s.active?.x
}

describe('DAS and ARR', () => {
  it('E-AC-16: the worked example (DAS 133, ARR 10)', () => {
    const s = newGame({ das: 133, arr: 10 })
    setActive(s, 'T', 0, 4, 19)
    const ev = advance(s, [press(0, 'moveRight')], 1)
    expect(xAt(s)).toBe(5)
    ev.push(...advance(s, [], 132))
    expect(xAt(s)).toBe(5)
    ev.push(...advance(s, [], 133))
    expect(xAt(s)).toBe(6)
    ev.push(...advance(s, [], 143))
    expect(xAt(s)).toBe(7)
    ev.push(...advance(s, [], 153))
    expect(xAt(s)).toBe(8)
    ev.push(...advance(s, [], 400))
    expect(xAt(s)).toBe(8)
    const shifts = ofType(ev, 'shift')
    expect(shifts.map((e) => e.t)).toEqual([0, 133, 143, 153])
    expect(shifts[1].t).toBe(133)
  })

  it('E-AC-17: ARR 0 reaches the wall when DAS charges', () => {
    const s = newGame({ das: 133, arr: 0 })
    setActive(s, 'T', 0, 4, 19)
    advance(s, [press(0, 'moveRight')], 132)
    expect(xAt(s)).toBe(5)
    const ev = advance(s, [], 133)
    expect(xAt(s)).toBe(8)
    expect(ofType(ev, 'shift')).toEqual([{ type: 'shift', t: 133, dx: 3 }])
  })

  it('E-AC-18: newest direction wins; releasing it restarts DAS for the other with no tap', () => {
    const s = newGame({ das: 133, arr: 10 })
    setActive(s, 'T', 0, 4, 19)
    advance(s, [press(0, 'moveLeft')], 50)
    expect(xAt(s)).toBe(3)
    const ev = advance(s, [press(50, 'moveRight')], 51)
    expect(xAt(s)).toBe(4)
    expect(ofType(ev, 'shift')).toEqual([{ type: 'shift', t: 50, dx: 1 }])
    const ev2 = advance(s, [release(100, 'moveRight')], 232)
    expect(ofType(ev2, 'shift')).toEqual([])
    expect(xAt(s)).toBe(4)
    const ev3 = advance(s, [], 233)
    expect(ofType(ev3, 'shift')).toEqual([{ type: 'shift', t: 233, dx: -1 }])
  })

  it('releasing the only held direction stops repeating', () => {
    const s = newGame({ das: 50, arr: 10 })
    setActive(s, 'T', 0, 4, 19)
    advance(s, [press(0, 'moveRight'), release(20, 'moveRight')], 300)
    expect(xAt(s)).toBe(5)
    expect(s.input.dir).toBe(0)
  })

  it('E-AC-19: ARR 0 with right charged moves the next piece to the wall at t + 1', () => {
    const s = newGame({ das: 133, arr: 0 })
    advance(s, [press(0, 'moveRight')], 200)
    let ev = advance(s, [press(200, 'hardDrop')], 201)
    expect(ofType(ev, 'spawn')[0]).toMatchObject({ t: 200, kind: 'O' })
    expect(ofType(ev, 'shift')).toEqual([{ type: 'shift', t: 201, dx: 4 }])
    expect(s.active).toMatchObject({ kind: 'O', x: 8 })
    ev = advance(s, [], 300)
    expect(ofType(ev, 'shift')).toEqual([])
  })

  it('E-AC-20: a held, uncharged direction never taps the new piece', () => {
    const s = newGame({ das: 133, arr: 10 })
    advance(s, [press(0, 'moveRight'), press(50, 'hardDrop')], 51)
    expect(s.active).toMatchObject({ kind: 'O', x: 4 })
    advance(s, [], 132)
    expect(xAt(s)).toBe(4)
    const ev = advance(s, [], 133)
    expect(ofType(ev, 'shift')).toEqual([{ type: 'shift', t: 133, dx: 1 }])
    expect(xAt(s)).toBe(5)
  })

  it('E-AC-21: DAS 0, ARR 0 taps at t and reaches the wall at t + 1', () => {
    const s = newGame({ das: 0, arr: 0 })
    setActive(s, 'T', 0, 4, 19)
    const ev = advance(s, [press(10, 'moveRight')], 11)
    expect(ofType(ev, 'shift')).toEqual([
      { type: 'shift', t: 10, dx: 1 },
      { type: 'shift', t: 11, dx: 3 },
    ])
    expect(xAt(s)).toBe(8)
  })
})

describe('soft drop', () => {
  it('E-AC-23: sdf 20 drops one row at once, then one per 50 ms', () => {
    const s = newGame({ sdf: 20 })
    setActive(s, 'T', 0, 4, 19)
    advance(s, [press(0, 'softDrop')], 1)
    expect(s.active?.y).toBe(18)
    advance(s, [], 49)
    expect(s.active?.y).toBe(18)
    advance(s, [], 50)
    expect(s.active?.y).toBe(17)
    advance(s, [], 99)
    expect(s.active?.y).toBe(17)
    advance(s, [], 100)
    expect(s.active?.y).toBe(16)
    expect(s.active?.softDropUsed).toBe(true)
  })

  it('E-AC-23: sdf instant reaches the ghost row at t 0 and locks only after 500 ms grounded', () => {
    const s = newGame({ sdf: 'instant' })
    setActive(s, 'T', 0, 4, 19)
    let ev = advance(s, [press(0, 'softDrop')], 1)
    expect(ofType(ev, 'lock')).toEqual([])
    expect(s.active?.y).toBe(0)
    // The lock emitted by the tick at T = 499 happens at t = 500 (rule 7.1b).
    ev = advance(s, [], 499)
    expect(ofType(ev, 'lock')).toEqual([])
    ev = advance(s, [], 500)
    expect(ofType(ev, 'lock')[0].t).toBe(500)
  })

  it('releasing soft drop returns to gravity and keeps fallTimer', () => {
    const s = newGame({ sdf: 20 })
    setActive(s, 'T', 0, 4, 19)
    advance(s, [press(0, 'softDrop'), release(30, 'softDrop')], 31)
    // Ticks 0..29 count soft drop, tick 30 counts gravity: 31 ms, kept across the release.
    expect(s.active).toMatchObject({ y: 18, fallTimer: 31 })
    advance(s, [], 999)
    expect(s.active?.y).toBe(18)
    advance(s, [], 1000)
    expect(s.active?.y).toBe(17)
  })
})
