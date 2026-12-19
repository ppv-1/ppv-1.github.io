import { describe, expect, it } from 'vitest'
import { advance, createFarm } from '../../src/farm/engine/index.ts'
import type { FarmState, Intent } from '../../src/farm/engine/index.ts'
import { MAX_CATCHUP_MS } from '../../src/farm/protocol/index.ts'
import { createStepClock, floorTick, runStep } from './step.ts'
import type { QueueEntry } from './step.ts'

const join = (id: string): Intent => ({ type: 'join', t: 0, playerId: id, name: 'Ada', record: null })
const move = (id: string, dx: -1 | 0 | 1): Intent => ({ type: 'move', run: false, t: 0, playerId: id, dx, dy: 0 })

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
    expect(state.players['p1']?.facing).toBe('right')
  })

  it('stamps an intent with its arrival time inside the step, in order and never outside it', () => {
    const { state, clock, queue } = fresh()
    queue.push({ playerId: 'p1', seq: 0, intent: join('p1') })
    runStep(state, clock, queue, 1050)
    const at = [1003, 1072, 1061, 1100, 5000]
    at.forEach((a, i) => queue.push({ playerId: 'p1', seq: i + 1, at: a, intent: move('p1', 1) }))
    queue.push({ playerId: 'p1', seq: 0, intent: move('p1', 0) })
    expect(runStep(state, clock, queue, 1100).intents.map((i) => i.t)).toEqual([50, 70, 70, 90, 90, 90])
  })

  it('ends on the same tile and facing as the player saw, whatever the steps and latency (game.md rule 6)', () => {
    let s = 5
    const rand = (n: number): number => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0
      return Math.floor((s / 4294967296) * n)
    }
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const
    for (let run = 0; run < 200; run++) {
      const { state, clock, queue } = fresh()
      queue.push({ playerId: 'p1', seq: 0, intent: join('p1') })
      runStep(state, clock, queue, 1050)
      const local = structuredClone(state)
      const latency = 10 * rand(20)
      const log: Intent[] = []
      let t = 50
      for (let key = 0; key < 8; key++) {
        const [dx, dy] = dirs[rand(4)] as (typeof dirs)[number]
        t += 10 * (1 + rand(30))
        log.push({ type: 'move', run: false, t, playerId: 'p1', dx, dy })
        const hold = 10 * (1 + rand(40))
        if (hold > 100) log.push({ type: 'move', run: false, t: t + 100, playerId: 'p1', dx, dy })
        t += hold
        log.push({ type: 'move', run: false, t, playerId: 'p1', dx: 0, dy: 0 })
      }
      advance(local, log, t + 1000)
      let next = 0
      for (let now = 1100; now <= 1000 + t + latency + 1000; now += 50) {
        for (; next < log.length; next++) {
          const intent = log[next] as Intent
          const at = 1000 + intent.t + latency
          if (at >= now) break
          queue.push({ playerId: 'p1', seq: next + 1, at, intent })
        }
        runStep(state, clock, queue, now)
      }
      const view = (f: typeof state): unknown[] => [f.players['p1']?.x, f.players['p1']?.y, f.players['p1']?.facing, f.players['p1']?.moveX]
      expect(view(state)).toEqual(view(local))
    }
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
    queue.push({ playerId: 'p1', seq: 1, intent: { type: 'move', run: false, t: 0, playerId: 'p1', dx: 5 } as unknown as Intent })
    const r = runStep(state, clock, queue, 1050)
    expect(r.intents).toHaveLength(0)
    expect(r.acks.get('p1')).toBe(1)
  })
})
