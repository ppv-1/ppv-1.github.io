import { describe, expect, it } from 'vitest'
import { finesseMinimum, footprintKey } from './finesse.ts'
import { advance, getPieceCells } from './index.ts'
import { newGame, ofType, press, release, setActive } from './test-helpers.ts'
import type { GameEvent, InputEvent, PieceKind } from './types.ts'

function play(kind: PieceKind, inputs: InputEvent[], dropAt: number): { faults: number; events: GameEvent[] } {
  const s = newGame()
  setActive(s, kind, 0, 4, 19)
  const events = advance(s, [...inputs, press(dropAt, 'hardDrop')], dropAt + 1)
  return { faults: s.stats.finesseFaults, events }
}

describe('finesse', () => {
  it('E-AC-50: T flat at x 1 with one held left press: 0 faults', () => {
    const r = play('T', [press(0, 'moveLeft')], 300)
    expect(ofType(r.events, 'lock')[0].cells.map((c) => c.x).sort()).toEqual([0, 1, 1, 2])
    expect(r.faults).toBe(0)
    expect(ofType(r.events, 'finesseFault')).toEqual([])
  })

  it('E-AC-50: T flat at x 1 with 3 left taps: +2', () => {
    const taps = [0, 10, 20].flatMap((t) => [press(t, 'moveLeft'), release(t + 1, 'moveLeft')])
    const r = play('T', taps, 300)
    expect(r.faults).toBe(2)
    expect(ofType(r.events, 'finesseFault')).toEqual([{ type: 'finesseFault', t: 300, extra: 2 }])
  })

  it('E-AC-50: O at the spawn column with 0 presses: 0', () => {
    expect(play('O', [], 5).faults).toBe(0)
  })

  it('E-AC-50: T to state L with 3 CW presses: +2', () => {
    const cw = [0, 10, 20].flatMap((t) => [press(t, 'rotateCW'), release(t + 1, 'rotateCW')])
    expect(play('T', cw, 300).faults).toBe(2)
  })

  it('E-AC-50: any piece with soft drop used: 0', () => {
    const cw = [0, 10, 20].flatMap((t) => [press(t, 'rotateCW'), release(t + 1, 'rotateCW')])
    expect(play('T', [...cw, press(30, 'softDrop')], 300).faults).toBe(0)
    const taps = [0, 10, 20].flatMap((t) => [press(t, 'moveLeft'), release(t + 1, 'moveLeft')])
    expect(play('L', [...taps, press(25, 'softDrop')], 300).faults).toBe(0)
  })

  it('symmetric states share a footprint and minimum', () => {
    const i0 = getPieceCells({ kind: 'I', rotation: 0, x: 4, y: 0 })
    const i2 = getPieceCells({ kind: 'I', rotation: 2, x: 4, y: 1 })
    expect(footprintKey(i2)).toBe(footprintKey(i0))
    expect(finesseMinimum('I', i0)).toBe(0)
    expect(finesseMinimum('S', getPieceCells({ kind: 'S', rotation: 2, x: 4, y: 1 }))).toBe(0)
    expect(finesseMinimum('O', getPieceCells({ kind: 'O', rotation: 3, x: 0, y: 0 }))).toBe(1)
    expect(finesseMinimum('T', getPieceCells({ kind: 'T', rotation: 2, x: 4, y: 1 }))).toBe(1)
  })
})
