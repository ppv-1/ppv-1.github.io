import { describe, expect, it } from 'vitest'
import { advance, claimedTile, createFarm, hashState, tileIndex } from '../../src/farm/engine/index.ts'
import type { FarmState, Intent } from '../../src/farm/engine/index.ts'
import { stepBack } from '../../src/farm/engine/movement.ts'
import { MAX_CATCHUP_MS, STEP_BACK_AGAIN_MS } from '../../src/farm/protocol/index.ts'
import { createStepClock, floorTick, runStep } from './step.ts'
import type { QueueEntry, StepResult } from './step.ts'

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

describe('a move that arrives after the step it was meant to prevent (rule 13.1a, N-AC-37)', () => {
  const go = (dx: -1 | 0 | 1, dy: -1 | 0 | 1, run = false): Intent => ({ type: 'move', run, t: 0, playerId: 'p1', dx, dy })
  const RIGHT = go(1, 0)
  const STOP = go(0, 0)

  /** p1 at spawn 0, tile (4,5), walks right from 100 ms: on the centre of (5,5) at 340, of (6,5) at 590, of (7,5) at 840. */
  function walk() {
    const f = fresh()
    const results: StepResult[] = []
    let seq = 0
    const to = (until: number): void => {
      while (f.state.time < until) results.push(runStep(f.state, f.clock, f.queue, 1000 + f.state.time + 10))
    }
    const send = (intent: Intent, at: number, tile?: number): void => {
      to(at)
      f.queue.push({ playerId: 'p1', seq: ++seq, at: 1000 + at, tile, intent })
    }
    f.queue.push({ playerId: 'p1', seq: 0, intent: join('p1') })
    to(50)
    send(RIGHT, 100)
    send(RIGHT, 100)
    const me = () => {
      const p = f.state.players['p1']
      if (p === undefined) throw new Error('no player')
      return p
    }
    return { ...f, results, to, send, me }
  }
  const T6 = tileIndex(6, 5)

  it.each([60, 150, 200])('a stop %i ms late ends on the tile the player saw', (late) => {
    const w = walk()
    w.send(STOP, 590 + late, T6)
    w.to(590 + late + 10)
    expect([w.me().x, w.me().y, w.me().moveX]).toEqual([6500, 5500, 0])
    w.to(2000)
    expect(w.me().x).toBe(6500)
  })

  it('later than STEP_BACK_MS, or without a tile, the step is finished', () => {
    for (const [late, tile] of [[220, T6], [60, undefined]] as const) {
      const w = walk()
      w.send(STOP, 590 + late, tile)
      w.to(2000)
      expect(w.me().x).toBe(7500)
      expect(w.results.flatMap((r) => r.backs)).toEqual([])
    }
  })

  it('a late turn turns on the tile the player saw and walks on from there', () => {
    const w = walk()
    w.send(go(0, 1), 650, T6)
    w.to(700)
    expect([w.me().x, w.me().y, w.me().facing]).toEqual([6500, 5700, 'down'])
  })

  it('takes back only the step in progress: a claim further back, or ahead, changes nothing', () => {
    for (const tile of [tileIndex(5, 5), tileIndex(4, 5), tileIndex(7, 5), 0]) {
      const w = walk()
      w.send(STOP, 650, tile)
      w.to(2000)
      expect(w.me().x).toBe(7500)
    }
  })

  it('not once the player did something during the step', () => {
    const w = walk()
    w.send({ type: 'selectSlot', t: 0, playerId: 'p1', slot: 2 }, 620)
    w.send(STOP, 650, T6)
    w.to(2000)
    expect(w.me().x).toBe(7500)
  })

  it('a client that keeps taking steps back is never ahead of an honest one, and does it at most once per STEP_BACK_AGAIN_MS', () => {
    const w = walk()
    const honest = walk()
    for (let t = 600; t < 3000; t += 30) {
      const here = claimedTile(w.me())
      w.send(STOP, t, tileIndex(here.x - 1, here.y))
      w.send(RIGHT, t, tileIndex(here.x - 1, here.y))
      w.to(t + 10)
      honest.to(t + 10)
      expect(w.me().x).toBeLessThanOrEqual(honest.me().x)
    }
    const backs = w.results.flatMap((r) => r.backs)
    expect(backs.length).toBeGreaterThan(1)
    backs.forEach((b, i) => {
      const before = backs[i - 1]
      if (before !== undefined && before.tile === b.tile) expect(b.t - before.t).toBeGreaterThanOrEqual(STEP_BACK_AGAIN_MS)
    })
  })

  it('the intents and the steps taken back replay to the same farm', () => {
    const w = walk()
    w.send(go(0, 1), 650, T6)
    w.send(STOP, 960, tileIndex(6, 6))
    w.to(1500)
    const backs = w.results.flatMap((r) => r.backs)
    expect(backs).toHaveLength(2)
    const log = w.results.flatMap((r) => r.intents)
    const again = createFarm(7)
    const run = (until: number): void => {
      const n = log.filter((i) => i.t < until).length
      advance(again, log.splice(0, n), until)
    }
    for (const b of backs) {
      run(b.t)
      const move = log.find((i) => i.type === 'move' && i.playerId === b.playerId)
      if (move?.type !== 'move') throw new Error('no move')
      expect(stepBack(again, move, b.tile, Infinity)).toBe(true)
    }
    run(w.state.time)
    expect(hashState(again)).toBe(hashState(w.state))
  })
})
