import { describe, expect, it } from 'vitest'
import { advance } from '../../engine/index.ts'
import type { Axis, Facing, Intent } from '../../engine/index.ts'
import { addPlayer, makeState } from '../../engine/test-helpers.ts'
import { createWalker, TURN_HOLD_MS } from './walker.ts'

/** The walker against the real engine, at 10 ms per frame, starting on (10,10). */
function rig(facing: Facing) {
  const state = makeState()
  const p = addPlayer(state, 'p', { tile: { x: 10, y: 10 }, facing })
  let pending: Intent[] = []
  let sends = 0
  const walker = createWalker((action) => {
    sends++
    pending.push({ ...action, t: state.time, playerId: 'p' } as Intent)
  })
  return {
    p,
    walker,
    sends: () => sends,
    press: (dx: Axis, dy: Axis, run = false) => walker.command(dx, dy, run, state.time),
    run(ms: number) {
      for (const end = state.time + ms; state.time < end; ) {
        const intents = pending
        pending = []
        advance(state, intents, state.time + 10)
        walker.frame(state.time, p)
      }
    },
    tile: () => [(p.x - 500) / 1000, (p.y - 500) / 1000],
  }
}

describe('walker (FU-AC-6)', () => {
  it('a tap in a new direction turns without a step', () => {
    const r = rig('down')
    r.press(1, 0)
    r.run(TURN_HOLD_MS - 20)
    r.press(0, 0)
    r.run(1000)
    expect(r.tile()).toEqual([10, 10])
    expect(r.p.facing).toBe('right')
  })

  it('a tap in the faced direction is one tile', () => {
    const r = rig('right')
    r.press(1, 0)
    r.run(50)
    r.press(0, 0)
    r.run(1000)
    expect(r.tile()).toEqual([11, 10])
  })

  it('holding a new direction starts walking after TURN_HOLD_MS, and sends nothing more while walking', () => {
    const r = rig('down')
    r.press(1, 0)
    r.run(TURN_HOLD_MS)
    expect(r.tile()).toEqual([10, 10])
    r.run(30)
    expect(r.p.x).toBeGreaterThan(10500)
    expect(r.sends()).toBe(2)
    r.run(1000)
    expect(r.sends()).toBe(2)
  })

  it('a run survives the turn and the repeated send', () => {
    const r = rig('down')
    r.press(1, 0, true)
    r.run(TURN_HOLD_MS + 30)
    expect(r.p).toMatchObject({ facing: 'right', run: true })
    expect(r.p.x).toBeGreaterThan(10500)
  })

  it('holding against a wall does not send again', () => {
    const r = rig('up')
    r.p.x = 4500
    r.p.y = 5500
    r.press(0, -1)
    r.run(1000)
    expect(r.sends()).toBe(1)
    expect(r.tile()).toEqual([4, 5])
  })

  it('a tap in another direction while a step finishes turns at its end', () => {
    const r = rig('right')
    r.press(1, 0)
    r.run(50)
    r.press(0, 0)
    r.press(0, -1)
    r.run(50)
    r.press(0, 0)
    r.run(1000)
    expect(r.tile()).toEqual([11, 10])
    expect(r.p.facing).toBe('up')
  })

  it('a new press replaces a kept turn; reset forgets everything', () => {
    const r = rig('right')
    r.press(1, 0)
    r.run(50)
    r.press(0, -1)
    r.press(0, 0)
    r.press(1, 0)
    r.press(0, 0)
    r.run(1000)
    expect(r.p.facing).toBe('right')
    r.press(0, 1)
    const before = r.sends()
    r.walker.reset()
    r.run(1000)
    expect(r.sends()).toBe(before)
  })

  it('does nothing for an absent or asleep player', () => {
    const r = rig('down')
    r.press(1, 0)
    const before = r.sends()
    r.walker.frame(10_000, undefined)
    r.walker.frame(10_000, { ...r.p, asleep: true })
    expect(r.sends()).toBe(before)
  })
})
