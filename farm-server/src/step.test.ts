import { describe, expect, it } from 'vitest'
import { createFarm } from '../../src/farm/engine/index.ts'
import type { FarmState, Intent } from '../../src/farm/engine/index.ts'
import { MAX_CATCHUP_MS } from '../../src/farm/protocol/index.ts'
import { createStepClock, floorTick, runStep } from './step.ts'
import type { QueueEntry } from './step.ts'

const join = (id: string): Intent => ({ type: 'join', t: 0, playerId: id, name: 'Ada', record: null })
const move = (id: string, dx: -1 | 0 | 1): Intent => ({ type: 'move', t: 0, playerId: id, dx, dy: 0 })

function fresh(timeScale = 1): { state: FarmState; clock: ReturnType<typeof createStepClock>; queue: QueueEntry[] } {
  const state = createFarm(7)
  return { state, clock: createStepClock(1000, state.time, timeScale), queue: [] }
}

describe('floorTick', () => {
  it('rounds down to a multiple of TICK_MS', () => {
    expect(floorTick(0)).toBe(0)
    expect(floorTick(9.9)).toBe(0)
    expect(floorTick(57)).toBe(50)
  })
})

describe('step core (N-AC-10)', () => {
  it('a step 50 ms after create advances 50 game ms', () => {
    const { state, clock, queue } = fresh()
    const r = runStep(state, clock, queue, 1050)
    expect(r.advanced).toBe(true)
    expect(state.time).toBe(50)
  })

  it('a 2 s stall advances MAX_CATCHUP_MS and re-bases', () => {
    const { state, clock, queue } = fresh()
    runStep(state, clock, queue, 3000)
    expect(state.time).toBe(MAX_CATCHUP_MS)
    expect(clock.baseReal).toBe(3000)
    expect(clock.baseGame).toBe(MAX_CATCHUP_MS)
    runStep(state, clock, queue, 3050)
    expect(state.time).toBe(MAX_CATCHUP_MS + 50)
  })

  it('time scale 10 advances 500 ms per 50 ms step and scales the cap', () => {
    const { state, clock, queue } = fresh(10)
    runStep(state, clock, queue, 1050)
    expect(state.time).toBe(500)
    runStep(state, clock, queue, 1100)
    expect(state.time).toBe(1000)
    runStep(state, clock, queue, 10_000)
    expect(state.time).toBe(1000 + MAX_CATCHUP_MS * 10)
  })

  it('drained intents carry t = the pre-step time and the queue is emptied', () => {
    const { state, clock, queue } = fresh()
    queue.push({ playerId: 'p1', seq: 0, intent: join('p1') })
    const first = runStep(state, clock, queue, 1050)
    expect(first.intents.map((i) => i.t)).toEqual([0])
    expect(first.events.some((e) => e.type === 'playerJoined')).toBe(true)
    queue.push({ playerId: 'p1', seq: 3, intent: move('p1', 1) }, { playerId: 'p1', seq: 4, intent: null })
    const second = runStep(state, clock, queue, 1100)
    expect(second.intents).toHaveLength(1)
    expect(second.intents[0]?.t).toBe(50)
    expect(second.acks.get('p1')).toBe(4)
    expect(queue).toHaveLength(0)
    expect(state.players['p1']?.moveX).toBe(1)
  })

  it('keeps the queue when game time does not advance', () => {
    const { state, clock, queue } = fresh()
    queue.push({ playerId: 'p1', seq: 1, intent: join('p1') })
    const r = runStep(state, clock, queue, 1000)
    expect(r.advanced).toBe(false)
    expect(queue).toHaveLength(1)
    const early = runStep(state, clock, queue, 900)
    expect(early.advanced).toBe(false)
    expect(state.time).toBe(0)
  })

  it('drops an intent that fails isIntent instead of throwing', () => {
    const { state, clock, queue } = fresh()
    queue.push({ playerId: 'p1', seq: 1, intent: { type: 'move', t: 0, playerId: 'p1', dx: 5 } as unknown as Intent })
    const r = runStep(state, clock, queue, 1050)
    expect(r.intents).toHaveLength(0)
    expect(r.acks.get('p1')).toBe(1)
  })
})
