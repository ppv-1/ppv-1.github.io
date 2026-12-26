import { describe, expect, it } from 'vitest'
import { advance } from './index.ts'
import { newGame, ofType, press, release, setActive } from './test-helpers.ts'
import type { InputEvent } from './types.ts'

describe('lock delay', () => {
  it('E-AC-27: grounded by a gravity fall at g, locks at g + 500', () => {
    const s = newGame()
    setActive(s, 'T', 0, 4, 1)
    let ev = advance(s, [], 999)
    expect(s.active?.y).toBe(1)
    expect(ev).toEqual([])
    ev = advance(s, [], 1000)
    expect(s.active?.y).toBe(0) // the fall happened at t = 1000
    expect(ofType(ev, 'lock')).toEqual([])
    ev = advance(s, [], 1499)
    expect(ofType(ev, 'lock')).toEqual([])
    ev = advance(s, [], 1500)
    expect(ofType(ev, 'lock').map((e) => e.t)).toEqual([1500])
  })

  it('E-AC-27: grounded by a soft-drop press at g, locks at g + 500', () => {
    const s = newGame()
    setActive(s, 'T', 0, 4, 1)
    let ev = advance(s, [press(200, 'softDrop')], 699)
    expect(ofType(ev, 'lock')).toEqual([])
    ev = advance(s, [], 700)
    expect(ofType(ev, 'lock').map((e) => e.t)).toEqual([700])
  })

  it('E-AC-28: 15 counted resets, then the 16th shift does not reset and the piece locks 500 ms after the 15th', () => {
    const s = newGame()
    setActive(s, 'T', 0, 4, 0)
    const shiftTimes: number[] = []
    const events: InputEvent[] = []
    for (let i = 0; i < 16; i++) {
      const t = 100 + 400 * i
      const action = i % 2 === 0 ? 'moveLeft' : 'moveRight'
      shiftTimes.push(t)
      events.push(press(t, action), release(t + 1, action))
    }
    const fifteenth = shiftTimes[14]
    const sixteenth = shiftTimes[15]
    let ev = advance(s, events.filter((e) => e.t <= fifteenth), fifteenth + 1)
    expect(ofType(ev, 'shift')).toHaveLength(15)
    expect(ofType(ev, 'lock')).toEqual([])
    expect(s.active).toMatchObject({ lockResets: 15, lockTimer: 1 })
    ev = advance(s, events.filter((e) => e.t > fifteenth && e.t <= sixteenth), sixteenth + 1)
    expect(ofType(ev, 'shift')).toEqual([{ type: 'shift', t: sixteenth, dx: 1 }])
    expect(s.active).toMatchObject({ lockResets: 15, lockTimer: sixteenth + 1 - fifteenth })
    const rest = events.filter((e) => e.t > sixteenth)
    ev = advance(s, rest, fifteenth + 499)
    expect(ofType(ev, 'lock')).toEqual([])
    ev = advance(s, [], fifteenth + 500)
    expect(ofType(ev, 'lock').map((e) => e.t)).toEqual([fifteenth + 500])
  })

  it('E-AC-29: a fall to a new lowest row restores the reset cap', () => {
    const s = newGame()
    const p = setActive(s, 'T', 0, 4, 5)
    p.lockResets = 15
    p.lockTimer = 200
    advance(s, [press(0, 'softDrop')], 1)
    expect(s.active).toMatchObject({ y: 4, lowestY: 4, lockResets: 0, lockTimer: 0 })
  })

  it('E-AC-30: airborne shifts and rotations and failed moves never count a reset', () => {
    const s = newGame()
    const p = setActive(s, 'T', 0, 4, 10)
    p.lockResets = 3
    p.lockTimer = 77
    const ev = advance(s, [press(0, 'moveLeft'), press(0, 'rotateCW'), press(0, 'rotate180')], 1)
    expect(ofType(ev, 'shift')).toHaveLength(1)
    expect(ofType(ev, 'rotate')).toHaveLength(2)
    expect(s.active).toMatchObject({ lockResets: 3, lockTimer: 77 })

    const g = newGame()
    const q = setActive(g, 'T', 0, 1, 0)
    q.lockResets = 3
    q.lockTimer = 100
    const ev2 = advance(g, [press(0, 'moveLeft')], 1)
    expect(ofType(ev2, 'shift')).toEqual([])
    expect(g.active).toMatchObject({ lockResets: 3, lockTimer: 101 })
  })

  it('a grounded successful move resets the timer and counts once', () => {
    const s = newGame()
    const p = setActive(s, 'T', 0, 4, 0)
    p.lockTimer = 300
    advance(s, [press(0, 'moveRight')], 1)
    expect(s.active).toMatchObject({ x: 5, lockResets: 1, lockTimer: 1 })
  })
})
