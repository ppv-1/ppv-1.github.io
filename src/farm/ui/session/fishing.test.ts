import { describe, expect, it, vi } from 'vitest'
import { advance, REEL_MAX_MS, REEL_MIN_MS, TICK_MS } from '../../engine/index.ts'
import type { FarmState, GameEvent, Intent } from '../../engine/index.ts'
import type { LocalAction } from '../../protocol/session.ts'
import { CATCH_CARD_MS, createFishing, RIPPLE_CALM_MS, RIPPLE_HIT_MS, RIPPLE_MS, RIPPLES, turnAt } from './fishing.ts'
import { ME, pondFarm, WATER } from './test-pantry.ts'

vi.mock('../../engine/constants.ts', async (original) => ({ ...(await original<object>()), FISHING_ON: true }))

const FRAME = 10

/** A farm at a pond that runs on the engine, one tick a frame, with the fishing game over it. */
function setUp({ calm = false }: { calm?: boolean } = {}) {
  const state: FarmState = pondFarm()
  const sent: LocalAction[] = []
  let pending: LocalAction[] = [{ type: 'cast', tx: WATER.x, ty: WATER.y }]
  const fishing = createFishing((action) => {
    sent.push(action)
    pending.push(action)
  })
  let now = 0
  let bites = 0
  const all: GameEvent[] = []
  const world = {
    state,
    sent,
    fishing,
    all,
    paused: false,
    bites: () => bites,
    send: (action: LocalAction) => pending.push(action),
    frame() {
      now += FRAME
      let events: GameEvent[] = []
      if (!world.paused) {
        const intents = pending.map((action) => ({ ...action, t: state.time, playerId: ME }) as Intent)
        pending = []
        events = advance(state, intents, state.time + TICK_MS)
        all.push(...events)
      }
      if (fishing.frame({ nowMs: now, state, me: ME, events, calm, stopped: world.paused })) bites += 1
    },
    /** Runs to `ms` after the bite. */
    to(ms: number) {
      while (bites === 0) world.frame()
      while ((fishing.game()?.sinceBiteMs ?? Infinity) < ms) world.frame()
    },
    /** A press this long after the bite, to the millisecond. */
    pressAt(ms: number) {
      world.to(Math.floor(ms / FRAME) * FRAME)
      return fishing.press(now + (ms % FRAME))
    },
    finish() {
      for (let i = 0; i < 100 && fishing.game()?.phase !== 'result'; i++) world.frame()
    },
  }
  world.frame()
  return world
}

function play(presses: readonly number[], calm = false) {
  const world = setUp({ calm })
  for (const ms of presses) world.pressAt(ms)
  world.to(RIPPLES * RIPPLE_MS + RIPPLE_CALM_MS + FRAME)
  world.finish()
  return { ...world, hits: world.sent.map((action) => (action.type === 'reel' ? action.hits : null)) }
}

describe('the three ripples (PP-AC-26)', () => {
  it('gives 3 for presses at the touches, sends one reel and shows the catch', () => {
    const { hits, fishing, state, all } = play([1000, 2000, 3000])
    expect(hits).toEqual([3])
    expect(fishing.game()).toMatchObject({ phase: 'result', hits: 3, marks: ['hit', 'hit', 'hit'], caught: { fish: 'siltwink', rarity: 'rare' } })
    expect(all.map((e) => e.type)).toEqual(expect.arrayContaining(['lineCast', 'reeled']))
    expect(state.players[ME]?.inventory).toContainEqual({ item: 'siltwink', count: 1, rarity: 'rare' })
  })

  it.each([1, 2, 3])('takes ripple %i at 149 ms off and not at 151', (ring) => {
    const touch = ring * RIPPLE_MS
    for (const [off, hit] of [[-151, 0], [-149, 1], [149, 1], [151, 0]] as const) expect(play([touch + off]).hits, `${off}`).toEqual([hit])
  })

  it('uses a ring up with its first press', () => {
    const early = play([700, 1000, 2000, 3000])
    expect(early.hits).toEqual([2])
    expect(early.fishing.game()?.marks).toEqual(['miss', 'hit', 'hit'])
    expect(play([1000, 1050, 1100]).hits).toEqual([1])
  })

  it('counts a held key once: only its first press comes here', () => {
    expect(play([1000]).hits).toEqual([1])
    expect(play([]).hits).toEqual([0])
  })

  it('does nothing with a press before the bite or before the first turn', () => {
    const world = setUp()
    expect(world.fishing.game()?.phase).toBe('wait')
    for (let i = 0; i < 20; i++) expect(world.fishing.press(i * FRAME)).toBe(true)
    expect(world.pressAt(499)).toBe(true)
    world.pressAt(1000)
    expect(world.fishing.game()?.marks).toEqual(['hit', 'open', 'open'])
    expect(world.sent).toEqual([])
  })

  it('gives a turn from halfway to halfway', () => {
    expect([0, 499, 500, 1499, 1500, 2500, 3499, 3500].map(turnAt)).toEqual([0, 0, 1, 1, 2, 3, 3, 4])
  })

  it('lets a fish go without a press', () => {
    const { hits, fishing, all } = play([])
    expect(hits).toEqual([0])
    expect(fishing.game()).toMatchObject({ phase: 'result', caught: { fish: null } })
    expect(all.find((e) => e.type === 'reeled')).toMatchObject({ fish: null })
  })

  it('never reels before the farm allows it, however early the last press', () => {
    expect(REEL_MIN_MS).toBeLessThanOrEqual(2 * RIPPLE_MS + RIPPLE_MS / 2)
    const world = setUp()
    for (const ms of [1000, 2000, 2501]) world.pressAt(ms)
    world.finish()
    expect(world.sent).toEqual([{ type: 'reel', hits: 2 }])
    expect(world.all.some((e) => e.type === 'rejected')).toBe(false)
    expect(world.fishing.game()?.caught?.fish).not.toBeNull()
  })

  it('stands still while the farm is paused', () => {
    const world = setUp()
    world.to(900)
    world.paused = true
    for (let i = 0; i < 300; i++) world.frame()
    expect(world.fishing.game()).toMatchObject({ sinceBiteMs: 900, marks: ['open', 'open', 'open'] })
    world.paused = false
    world.pressAt(1000)
    expect(world.fishing.game()?.marks[0]).toBe('hit')
  })
})

describe('reduced motion (PP-AC-27)', () => {
  it('has a window of 300 ms on each side and sends the same reel', () => {
    expect([RIPPLE_HIT_MS, RIPPLE_CALM_MS]).toEqual([150, 300])
    expect(play([701, 2000, 3299], true).hits).toEqual([3])
    expect(play([699, 2301], true).hits).toEqual([0])
    expect(play([1000, 2000, 3000], true).sent).toEqual(play([1000, 2000, 3000]).sent)
  })
})

describe('around the game', () => {
  it('ends without a reel when the player walks away', () => {
    for (const at of [null, 1200]) {
      const world = setUp()
      if (at !== null) world.pressAt(at)
      world.send({ type: 'move', dx: 0, dy: -1, run: false })
      world.frame()
      expect(world.fishing.game()).toBeNull()
      expect(world.fishing.press(0)).toBe(false)
      expect(world.sent).toEqual([])
    }
  })

  it('keeps a late press for the last ripple from casting again, then lets the next cast through', () => {
    const world = setUp()
    world.to(3000 + RIPPLE_HIT_MS + 3 * FRAME)
    expect(world.fishing.game()?.phase).toBe('result')
    expect(world.pressAt(3300)).toBe(true)
    expect(world.pressAt(3500)).toBe(false)
    world.send({ type: 'cast', tx: WATER.x, ty: WATER.y })
    world.frame()
    expect(world.fishing.game()).toMatchObject({ phase: 'wait', marks: ['open', 'open', 'open'], caught: null })
  })

  it('closes the result after four seconds', () => {
    const { fishing, frame, finish, to } = setUp()
    to(3100)
    finish()
    for (let ms = FRAME; ms < CATCH_CARD_MS; ms += FRAME) frame()
    expect(fishing.game()?.phase).toBe('result')
    frame()
    expect(fishing.game()).toBeNull()
  })

  it('does not start again on a line that a slow server still shows', () => {
    const state = pondFarm()
    const me = state.players[ME]
    if (me === undefined) throw new Error('no player')
    me.line = { tx: WATER.x, ty: WATER.y, biteAt: 0 }
    const fishing = createFishing(() => undefined)
    let now = 0
    const frame = (events: GameEvent[] = []) => {
      now += 100
      state.clockMs += 100
      return fishing.frame({ nowMs: now, state, me: ME, events, calm: false, stopped: false })
    }
    expect(frame()).toBe(true)
    while (fishing.game()?.phase === 'play') frame()
    expect(fishing.game()?.phase).toBe('sent')
    frame([{ type: 'reeled', t: 0, playerId: ME, tx: WATER.x, ty: WATER.y, fish: null }])
    expect(frame()).toBe(false)
    expect(fishing.game()?.phase).toBe('result')
  })

  it('gives up on an answer that never comes, and on a refused reel', () => {
    const lost = (events: GameEvent[], frames: number) => {
      const state = pondFarm()
      const me = state.players[ME]
      if (me === undefined) throw new Error('no player')
      me.line = { tx: WATER.x, ty: WATER.y, biteAt: 0 }
      const fishing = createFishing(() => undefined)
      let now = 0
      const frame = (e: GameEvent[] = []) => {
        now += 100
        state.clockMs += 100
        fishing.frame({ nowMs: now, state, me: ME, events: e, calm: false, stopped: false })
      }
      while (fishing.game()?.phase !== 'sent') frame()
      me.line = null
      frame(events)
      for (let i = 0; i < frames; i++) frame()
      return fishing.game()
    }
    expect(lost([], 1)).not.toBeNull()
    expect(lost([], REEL_MAX_MS / 100)).toBeNull()
    expect(lost([{ type: 'rejected', t: 0, playerId: ME, intent: 'reel', reason: 'noLine' }], 0)).toBeNull()
  })

  it('leaves the lines of others alone', () => {
    const world = setUp()
    world.to(100)
    world.fishing.frame({ nowMs: 0, state: world.state, me: ME, events: [{ type: 'reeled', t: 0, playerId: 'ada', tx: 1, ty: 1, fish: 'wickfin' }], calm: false, stopped: false })
    expect(world.fishing.game()?.phase).toBe('play')
  })
})
