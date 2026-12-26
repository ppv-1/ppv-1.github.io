import { describe, expect, it } from 'vitest'
import { hashBoard, replay } from '../../engine/index.ts'
import type { GameState } from '../../engine/index.ts'
import type { FrameInput, Playfield } from '../../render/index.ts'
import { createKeyRouter } from '../input/keys.ts'
import type { ActionEdge, KeyLikeEvent } from '../input/keys.ts'
import { defaultSettings } from '../settings.ts'
import type { Settings } from '../settings.ts'
import { BEST_KEY, createMemoryStore } from '../storage.ts'
import type { KeyValueStore } from '../storage.ts'
import { createSprintSession } from './sprint.ts'
import type { SprintSession } from './sprint.ts'

function setup(opts: { store?: KeyValueStore; seeds?: number[]; settings?: Settings } = {}) {
  let time = 1000
  let pending: (() => void) | null = null
  let frameCalls = 0
  const store = opts.store ?? createMemoryStore()
  const settings = opts.settings ?? defaultSettings(false)
  const seeds = opts.seeds ?? [11, 22, 33, 44]
  let seedIndex = 0
  const drawn: number[] = []
  const router = createKeyRouter(settings.keys)
  const session: SprintSession = createSprintSession({
    now: () => time,
    epochNow: () => 1_700_000_000_000,
    requestFrame: (cb) => {
      pending = cb
      frameCalls += 1
      return frameCalls
    },
    cancelFrame: () => {
      pending = null
    },
    store,
    seed: () => {
      const seed = seeds[seedIndex % seeds.length] as number
      seedIndex += 1
      drawn.push(seed)
      return seed
    },
    getSettings: () => settings,
    router,
  })
  const frame = (advanceMs = 16): void => {
    time += advanceMs
    const cb = pending
    pending = null
    cb?.()
  }
  const run = (ms: number): void => {
    for (let spent = 0; spent < ms; spent += 16) frame(16)
  }
  const key = (code: string, down: boolean): ActionEdge[] => {
    const event: KeyLikeEvent = { code, repeat: false, ctrlKey: false, metaKey: false, altKey: false, timeStamp: time, preventDefault() {} }
    const edges = down ? router.keyDown(event) : router.keyUp(event)
    session.onEdges(edges)
    return edges
  }
  const state = (): GameState => {
    const s = session.getState()
    if (s === null) throw new Error('no state')
    return s as GameState
  }
  return {
    session,
    router,
    store,
    drawn,
    key,
    frame,
    run,
    state,
    hasPendingFrame: () => pending !== null,
    now: () => time,
    advanceClock: (ms: number) => {
      time += ms
    },
  }
}

describe('sprint session', () => {
  it('S-AC-5/6: first run has a 3000 ms countdown and the right config', () => {
    const t = setup()
    t.session.begin()
    expect(t.session.getSnapshot().phase).toBe('countdown')
    expect(t.session.getSnapshot().countdownLabel).toBe('3')
    expect(t.state().config).toEqual({ seed: 11, lineGoal: 40, garbage: false, handling: defaultSettings(false).handling })
    t.run(2900)
    expect(t.session.getSnapshot().phase).toBe('countdown')
    t.run(160)
    expect(t.session.getSnapshot().phase).toBe('playing')
  })

  it('S-AC-5/9: restart gives a 1000 ms countdown, a fresh state and a new seed; before begin it does nothing', () => {
    const t = setup()
    t.session.restart()
    expect(t.session.getSnapshot().phase).toBe('idle')
    expect(t.drawn).toEqual([])
    t.session.begin()
    for (const phaseTarget of ['countdown', 'playing', 'finished', 'toppedOut'] as const) {
      t.run(3200)
      if (phaseTarget === 'finished' || phaseTarget === 'toppedOut') {
        const s = t.state()
        if (phaseTarget === 'finished') {
          s.finished = true
          s.finishTime = 5000
        } else {
          s.toppedOut = true
          s.topOutReason = 'blockOut'
        }
        t.frame()
        expect(t.session.getSnapshot().phase).toBe(phaseTarget)
      }
      const drawnBefore = t.drawn.length
      t.key('KeyR', true)
      t.key('KeyR', false)
      expect(t.session.getSnapshot().phase).toBe('countdown')
      expect(t.state().time).toBe(0)
      expect(t.state().stats.piecesPlaced).toBe(0)
      expect(t.drawn.length).toBe(drawnBefore + 1)
      expect(t.session.getSnapshot().countdownLabel).toBe('1')
      t.run(1100)
      expect(t.session.getSnapshot().phase).toBe('playing')
    }
  })

  it('S-AC-7: keys during the countdown never reach the engine; a key held at the end enters at t 0', () => {
    const t = setup()
    t.session.begin()
    t.run(500)
    t.key('ArrowLeft', true)
    t.key('KeyC', true)
    t.key('KeyC', false)
    t.run(2600)
    expect(t.session.getSnapshot().phase).toBe('playing')
    t.run(48)
    const s = t.state()
    expect(s.input.held.moveLeft).toBe(true)
    expect(s.input.held.hold).toBe(false)
    expect(s.holdUsed).toBe(false)
    const log = replay({ version: 1, config: s.config, events: [{ type: 'press', action: 'moveLeft', t: 0 }], endTime: s.time })
    expect(JSON.stringify(log.state)).toBe(JSON.stringify(s))
  })

  it('S-AC-8: finishing stores the best run, shows finishTime and freezes the state', () => {
    const t = setup()
    t.session.begin()
    t.run(3200)
    const s = t.state()
    s.finished = true
    s.finishTime = 61001
    s.stats.piecesPlaced = 100
    s.stats.linesCleared = 42
    t.frame()
    const snap = t.session.getSnapshot()
    expect(snap.phase).toBe('finished')
    expect(snap.finish?.timeText).toBe('1:01.001')
    expect(snap.finish?.lines).toBe(42)
    expect(snap.finish?.newBest).toBe(true)
    expect(snap.hud.linesLeft).toBe(0)
    const before = JSON.stringify(s)
    t.run(500)
    expect(JSON.stringify(t.state())).toBe(before)
  })

  it('S-AC-11: equal or slower runs leave storage unchanged, a faster one replaces it', () => {
    const store = createMemoryStore()
    const finishWith = (ms: number): { newBest: boolean | undefined } => {
      const t = setup({ store })
      t.session.begin()
      t.run(3200)
      const s = t.state()
      s.finished = true
      s.finishTime = ms
      s.stats.piecesPlaced = 90
      t.frame()
      return { newBest: t.session.getSnapshot().finish?.newBest }
    }
    expect(finishWith(50000).newBest).toBe(true)
    const stored = store.getItem(BEST_KEY)
    expect(finishWith(50000).newBest).toBe(false)
    expect(finishWith(60000).newBest).toBe(false)
    expect(store.getItem(BEST_KEY)).toBe(stored)
    expect(finishWith(49999).newBest).toBe(true)
    expect(store.getItem(BEST_KEY)).not.toBe(stored)
  })

  it('S-AC-13: top-out, restart and exit write nothing', () => {
    const store = createMemoryStore()
    const t = setup({ store })
    t.session.begin()
    t.run(3200)
    const s = t.state()
    s.toppedOut = true
    s.topOutReason = 'lockOut'
    t.frame()
    expect(t.session.getSnapshot().phase).toBe('toppedOut')
    expect(t.session.getSnapshot().toppedOut?.reasonText).toBe('A piece locked above the board')
    t.key('KeyR', true)
    t.session.dispose()
    expect(store.dump()).toEqual({})
  })

  it('S-AC-14: a store whose setItem throws still finishes, saved false, newBest true', () => {
    const store: KeyValueStore = {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota')
      },
    }
    const t = setup({ store })
    t.session.begin()
    t.run(3200)
    const s = t.state()
    s.finished = true
    s.finishTime = 40000
    s.stats.piecesPlaced = 99
    t.frame()
    expect(t.session.getSnapshot().phase).toBe('finished')
    expect(t.session.getSnapshot().finish).toMatchObject({ saved: false, newBest: true })
  })

  it('S-AC-15: a 5000 ms real gap advances game time by at most 250 ms, with no second jump', () => {
    const t = setup()
    t.session.begin()
    t.run(3200)
    const before = t.state().time
    t.frame(5000)
    expect(t.state().time - before).toBeLessThanOrEqual(250)
    const mid = t.state().time
    t.frame(16)
    expect(t.state().time - mid).toBeLessThanOrEqual(20)
  })

  it('S-AC-25: a countdown that ends while hidden starts the run at game time 0 on the first visible frame', () => {
    const t = setup()
    t.session.begin()
    t.run(2000)
    t.session.setHidden(true)
    t.advanceClock(5000)
    t.frame(0)
    t.session.setHidden(false)
    t.frame(0)
    expect(t.session.getSnapshot().phase).toBe('playing')
    expect(t.state().time).toBe(0)
  })

  it('S-AC-16: hidden freezes game time and held actions release once; visible resumes without a jump', () => {
    const t = setup()
    t.session.begin()
    t.run(3200)
    t.key('ArrowLeft', true)
    t.run(100)
    const releases = t.router.releaseAll(t.now())
    t.session.onEdges(releases)
    expect(releases.map((e) => e.action)).toEqual(['moveLeft'])
    expect(t.router.releaseAll(t.now())).toEqual([])
    t.session.setHidden(true)
    const frozen = t.state().time
    t.advanceClock(3000)
    t.frame(0)
    expect(t.state().time).toBe(frozen)
    t.session.setHidden(false)
    t.frame(16)
    expect(t.state().time - frozen).toBeLessThanOrEqual(40)
    expect(t.state().input.held.moveLeft).toBe(false)
  })

  it('S-AC-17: dispose leaves no frame callback, no listener, and the router off', () => {
    const t = setup()
    let notified = 0
    t.session.subscribe(() => {
      notified += 1
    })
    t.session.begin()
    t.run(100)
    t.session.dispose()
    expect(t.hasPendingFrame()).toBe(false)
    expect(t.router.isEnabled()).toBe(false)
    const n = notified
    t.session.restart()
    t.frame()
    expect(notified).toBe(n)
  })

  it('S-AC-18: replay of the session log reproduces the final board hash', () => {
    const t = setup()
    t.session.begin()
    t.run(3200)
    const keys: Array<[string, number]> = [
      ['ArrowLeft', 0], ['Space', 100], ['ArrowRight', 40], ['Space', 80], ['KeyZ', 20], ['KeyC', 30], ['Space', 60], ['ArrowUp', 10], ['Space', 50],
    ]
    for (const [code, wait] of keys) {
      t.key(code, true)
      t.run(wait + 16)
      t.key(code, false)
      t.run(32)
    }
    const s = t.state()
    const log = t.session.getLog()
    expect(log.length).toBeGreaterThan(10)
    const result = replay({ version: 1, config: s.config, events: [...log], endTime: s.time })
    expect(hashBoard(result.state.board)).toBe(hashBoard(s.board))
    expect(JSON.stringify(result.state)).toBe(JSON.stringify(s))
  })
})

describe('sprint session rendering', () => {
  it('draws the state each frame and writes the timer text node', () => {
    const t = setup()
    const frames: FrameInput[] = []
    const playfield = {
      render: (f: FrameInput) => {
        frames.push({ ...f })
      },
      reset: () => {},
    } as unknown as Playfield
    const node = { textContent: '' as string | null }
    t.session.setPlayfield(playfield)
    t.session.setTimerNode(node)
    t.session.begin()
    t.run(3300)
    t.run(160)
    expect(frames.length).toBeGreaterThan(5)
    expect(node.textContent).toMatch(/^0:00\.\d{3}$/)
    expect(node.textContent).not.toBe('0:00.000')
  })
})
