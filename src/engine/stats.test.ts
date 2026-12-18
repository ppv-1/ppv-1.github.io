import { describe, expect, it } from 'vitest'
import { advance, piecesPerSecond } from './index.ts'
import { fillRow, newGame, ofType, press, setActive } from './test-helpers.ts'

describe('Sprint finish', () => {
  it('E-AC-48: the lock that reaches the goal finishes the game; a quad at 38 gives 42', () => {
    const s = newGame({}, { lineGoal: 40 })
    s.stats.linesCleared = 38
    for (let y = 0; y < 4; y++) fillRow(s, y, [9])
    setActive(s, 'I', 1, 8, 10)
    const ev = advance(s, [press(250, 'hardDrop')], 251)
    expect(ofType(ev, 'lineClear')[0].clear).toBe('quad')
    expect(ofType(ev, 'finished')).toEqual([{ type: 'finished', t: 250, timeMs: 250 }])
    expect(ofType(ev, 'spawn')).toEqual([])
    expect(s).toMatchObject({ finished: true, finishTime: 250, active: null })
    expect(s.stats.linesCleared).toBe(42)
    expect(advance(s, [press(300, 'hold')], 1000)).toEqual([])
    expect(s.time).toBe(1000)
    expect(s.finishTime).toBe(250)
  })

  it('a lock below the goal does not finish', () => {
    const s = newGame({}, { lineGoal: 40 })
    s.stats.linesCleared = 30
    for (let y = 0; y < 4; y++) fillRow(s, y, [9])
    setActive(s, 'I', 1, 8, 10)
    advance(s, [press(0, 'hardDrop')], 1)
    expect(s.finished).toBe(false)
    expect(s.stats.linesCleared).toBe(34)
    expect(s.active).not.toBeNull()
  })
})

describe('pieces per second', () => {
  it('E-AC-49: pieces x 1000 / elapsed, 0 at elapsed 0', () => {
    const s = newGame()
    expect(piecesPerSecond(s)).toBe(0)
    s.stats.piecesPlaced = 10
    s.time = 4000
    expect(piecesPerSecond(s)).toBe(2.5)
    s.finishTime = 2000
    expect(piecesPerSecond(s)).toBe(5)
  })
})
