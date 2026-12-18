import { describe, expect, it } from 'vitest'
import { getShapeCells, hashBoard } from '../../engine/index.ts'
import type { GameState } from '../../engine/index.ts'
import type { Client, ClientHandlers } from '../../net/client.ts'
import type { ClientMessage, InputsMsg, RoomMsg, ServerMessage } from '../../net/protocol.ts'
import { createKeyRouter } from '../input/keys.ts'
import type { KeyLikeEvent } from '../input/keys.ts'
import { defaultSettings } from '../settings.ts'
import { createVersusSession } from './versus.ts'
import type { VersusSession } from './versus.ts'

const HANDLING = { das: 133, arr: 10, sdf: 20 } as const

function harness(startTime = 10_000) {
  let time = startTime
  const sent: ClientMessage[] = []
  const closes: number[] = []
  let handlers: ClientHandlers | null = null
  let intervalCb: (() => void) | null = null
  let frameCb: (() => void) | null = null
  const settings = defaultSettings(false)
  const router = createKeyRouter(settings.keys)
  const session: VersusSession = createVersusSession({
    now: () => time,
    requestFrame: (cb) => {
      frameCb = cb
      return 1
    },
    cancelFrame: () => {
      frameCb = null
    },
    setInterval: (cb) => {
      intervalCb = cb
      return 7
    },
    clearInterval: () => {
      intervalCb = null
    },
    createClient: (_url, h): Client => {
      handlers = h
      return {
        send: (msg) => {
          sent.push(msg)
        },
        close: (code) => {
          closes.push(code ?? 1000)
        },
      }
    },
    url: 'ws://test:1',
    getSettings: () => settings,
    router,
  })
  const deliver = (msg: ServerMessage): void => handlers?.onMessage(msg)
  const room = (phase: RoomMsg['phase'], players: RoomMsg['players'], you: 0 | 1 = 0): void =>
    deliver({ type: 'room', code: 'ABCDEF', you, phase, players })
  const state = (): GameState => {
    const s = session.getState()
    if (s === null) throw new Error('no local game')
    return s as GameState
  }
  /** Advance fake time in 50 ms steps, running the interval and (every step) the frame callback. */
  const step = (ms: number): void => {
    for (let spent = 0; spent < ms; spent += 50) {
      time += 50
      intervalCb?.()
      frameCb?.()
    }
  }
  /** One timer run after a long gap (a hidden tab or a stalled frame). */
  const jump = (ms: number): void => {
    time += ms
    intervalCb?.()
  }
  const key = (code: string, down: boolean): void => {
    const event: KeyLikeEvent = { code, repeat: false, ctrlKey: false, metaKey: false, altKey: false, timeStamp: time, preventDefault() {} }
    session.onEdges(down ? router.keyDown(event) : router.keyUp(event))
  }
  const start = (seed = 77, you: 0 | 1 = 0): void => {
    deliver({ type: 'welcome', v: 1 })
    room('lobby', [{ ready: false }, { ready: false }], you)
    deliver({ type: 'start', seed, countdownMs: 3000, handling: [HANDLING, HANDLING] })
  }
  const batches = (): InputsMsg[] => sent.filter((m): m is InputsMsg => m.type === 'inputs')
  return {
    session, router, sent, closes, deliver, room, state, step, jump, key, start, batches,
    close: (code: number) => handlers?.onClose(code),
    now: () => time,
    tickFrame: () => frameCb?.(),
    hasInterval: () => intervalCb !== null,
    hasFrame: () => frameCb !== null,
  }
}

/** A board where a vertical I at column 9 clears 4 rows, with the I placed above it. */
function prepareQuad(s: GameState): void {
  for (let y = 0; y < 4; y++) for (let x = 0; x < 9; x++) s.board.cells[y * 10 + x] = 'G'
  const dx = (getShapeCells('I', 1)[0] as { x: number }).x
  s.active = { ...(s.active as NonNullable<GameState['active']>), kind: 'I', rotation: 1, x: 9 - dx, y: 20 }
}

describe('versus session', () => {
  it('V-AC-6: start creates two games with equal seed, no goal, garbage on, and equal first 5 queue entries', () => {
    const t = harness()
    t.start(123, 1)
    const own = t.session.getState() as GameState
    const opp = t.session.getOpponentState() as GameState
    expect(own.config).toEqual({ seed: 123, lineGoal: null, garbage: true, handling: HANDLING })
    expect(opp.config.seed).toBe(123)
    expect(own.queue.slice(0, 5)).toEqual(opp.queue.slice(0, 5))
    expect(t.session.getSnapshot().state.phase).toBe('countdown')
  })

  it('V-AC-7/8: countdown labels, game time 0 at start + 3000, and no inputs frame before then', () => {
    const t = harness()
    t.start()
    expect(t.session.getSnapshot().countdownLabel).toBe('3')
    t.step(1050)
    expect(t.session.getSnapshot().countdownLabel).toBe('2')
    t.step(1000)
    expect(t.session.getSnapshot().countdownLabel).toBe('1')
    t.key('ArrowLeft', true)
    t.step(900)
    expect(t.batches()).toHaveLength(0)
    expect(t.state().time).toBe(0)
    t.step(100)
    expect(t.session.getSnapshot().state.phase).toBe('playing')
    expect(t.session.getSnapshot().countdownLabel).toBe('Go')
    t.step(900)
    expect(t.state().time).toBeGreaterThan(800)
    const withPress = t.batches().find((b) => b.events.length > 0) as InputsMsg
    expect(withPress.events[0]).toEqual({ type: 'press', action: 'moveLeft', t: 0 })
    expect(t.batches()[0]?.events).toEqual([])
  })

  it('V-AC-9: batches every 50 ms with seq 0, 1, 2 and upTo = local time; seq restarts after the next start', () => {
    const t = harness()
    t.start()
    t.step(3000)
    t.step(150)
    const list = t.batches()
    expect(list.map((b) => b.seq)).toEqual(list.map((_, i) => i))
    expect(list.length).toBeGreaterThanOrEqual(3)
    for (const b of list) expect(b.upTo).toBeLessThanOrEqual(t.state().time)
    expect(list[list.length - 1]?.upTo).toBe(t.state().time)
    expect(list.some((b) => b.events.length === 0)).toBe(true)
    t.deliver({ type: 'result', winner: 0, reason: 'topOut' })
    t.room('result', [{ ready: false }, { ready: false }])
    t.sent.length = 0
    t.deliver({ type: 'start', seed: 5, countdownMs: 3000, handling: [HANDLING, HANDLING] })
    t.step(3100)
    expect(t.batches()[0]?.seq).toBe(0)
  })

  it('V-AC-10: an incoming garbage frame is logged at the current time and raises pending rows', () => {
    const t = harness()
    t.start()
    t.step(3000)
    t.step(1200)
    const before = t.state().time
    t.deliver({ type: 'garbage', lines: 4 })
    t.step(100)
    const logged = t.session.getLog().find((e) => e.type === 'garbage')
    expect(logged).toBeDefined()
    expect(logged?.t).toBeGreaterThanOrEqual(before)
    expect(t.state().pendingGarbage.reduce((n, b) => n + b.rows, 0)).toBe(4)
    expect(t.batches().some((b) => b.events.some((e) => e.type === 'garbage' && e.rows === 4))).toBe(true)
  })

  it('V-AC-11/12: a clear cancels pending rows first and only the surplus is sent', () => {
    const run = (pending: number) => {
      const t = harness()
      t.start()
      t.step(3000)
      t.step(100)
      if (pending > 0) t.deliver({ type: 'garbage', lines: pending })
      t.step(100)
      prepareQuad(t.state())
      t.key('Space', true)
      t.step(100)
      t.key('Space', false)
      t.step(100)
      const attacks = t.sent.filter((m) => m.type === 'attack')
      const pendingLeft = t.state().pendingGarbage.reduce((n, b) => n + b.rows, 0)
      return { attacks, pendingLeft, stats: t.state().stats }
    }
    const free = run(0)
    expect(free.stats.linesCleared).toBe(4)
    expect(free.attacks).toHaveLength(1)
    const attack = free.stats.attackTotal
    expect(attack).toBeGreaterThan(1)
    expect(free.attacks[0]).toMatchObject({ type: 'attack', lines: attack })
    const small = run(attack - 1)
    expect(small.attacks).toEqual([expect.objectContaining({ type: 'attack', lines: 1 })])
    expect(small.pendingLeft).toBe(0)
    const equal = run(attack)
    expect(equal.attacks).toHaveLength(0)
    expect(equal.pendingLeft).toBe(0)
    const big = run(attack + 1)
    expect(big.attacks).toHaveLength(0)
    expect(big.pendingLeft).toBe(1)
  })

  it('V-AC-13/21: the opponent replays the sender stream to the same board, also over a 5000 ms gap', () => {
    const a = harness()
    const b = harness()
    a.start(9, 0)
    b.start(9, 1)
    const forward = (): void => {
      for (const batch of a.batches().splice(0)) b.deliver({ type: 'opponentInputs', seq: batch.seq, upTo: batch.upTo, events: batch.events })
      a.sent.length = 0
    }
    a.step(3000)
    b.step(3000)
    for (const code of ['ArrowLeft', 'Space', 'ArrowRight', 'Space', 'KeyZ', 'Space']) {
      a.key(code, true)
      a.step(100)
      a.key(code, false)
      a.step(50)
      forward()
    }
    const timeBefore = a.state().time
    a.jump(5000)
    expect(a.state().time - timeBefore).toBe(5000)
    expect(a.batches()).toHaveLength(1)
    expect(a.batches()[0]?.upTo).toBe(a.state().time)
    forward()
    const own = a.state()
    const mirrored = b.session.getOpponentState() as GameState
    expect(mirrored.time).toBe(own.time)
    expect(hashBoard(mirrored.board)).toBe(hashBoard(own.board))
    expect(own.stats.piecesPlaced).toBeGreaterThanOrEqual(3)
  })

  it('V-AC-14: a local top-out sends the final inputs then one topOut, then nothing more', () => {
    const t = harness()
    t.start()
    t.step(3000)
    for (let i = 0; i < 60 && !t.state().toppedOut; i++) {
      t.key('Space', true)
      t.step(50)
      t.key('Space', false)
      t.step(50)
    }
    expect(t.state().toppedOut).toBe(true)
    const topOuts = t.sent.filter((m) => m.type === 'topOut')
    expect(topOuts).toHaveLength(1)
    const index = t.sent.findIndex((m) => m.type === 'topOut')
    expect(t.sent[index - 1]?.type).toBe('inputs')
    const count = t.sent.length
    t.step(500)
    expect(t.sent.length).toBe(count)
    expect(t.session.getSnapshot().state.waitingForResult).toBe(true)
  })

  it('V-AC-16: a result stops the interval, releases keys and later keys pass nothing to the engine', () => {
    const t = harness()
    t.start()
    t.step(3200)
    t.key('ArrowLeft', true)
    t.deliver({ type: 'result', winner: 1, reason: 'topOut' })
    expect(t.hasInterval()).toBe(false)
    expect(t.router.isEnabled()).toBe(false)
    const logLength = t.session.getLog().length
    const time = t.state().time
    t.key('ArrowRight', true)
    t.step(300)
    expect(t.session.getLog().length).toBe(logLength)
    expect(t.state().time).toBe(time)
    const snap = t.session.getSnapshot()
    expect(snap.state).toMatchObject({ phase: 'result', showResult: true })
    expect(snap.result).toMatchObject({ won: false, banner: 'You lose' })
    expect(snap.hasGames).toBe(true)
  })

  it('V-AC-17: two ready toggles and a new start give fresh games and clear showResult', () => {
    const t = harness()
    t.start(1)
    t.step(3300)
    t.deliver({ type: 'result', winner: 0, reason: 'topOut' })
    t.room('result', [{ ready: false }, { ready: false }])
    t.session.toggleReady()
    t.session.toggleReady()
    const readies = t.sent.filter((m) => m.type === 'ready')
    expect(readies).toHaveLength(2)
    expect(readies[0]).toMatchObject({ ready: true, handling: HANDLING })
    t.room('result', [{ ready: true }, { ready: false }])
    t.session.toggleReady()
    expect(t.sent.filter((m) => m.type === 'ready').pop()).toMatchObject({ ready: false })
    t.deliver({ type: 'start', seed: 2, countdownMs: 3000, handling: [HANDLING, HANDLING] })
    expect(t.state().time).toBe(0)
    expect(t.state().config.seed).toBe(2)
    expect(t.session.getSnapshot().state.showResult).toBe(false)
    expect(t.hasInterval()).toBe(true)
  })

  it('V-AC-5: Ready is not sent with an empty opponent seat', () => {
    const t = harness()
    t.deliver({ type: 'welcome', v: 1 })
    t.room('waiting', [{ ready: false }, null])
    t.session.toggleReady()
    expect(t.sent).toEqual([])
  })

  it('V-AC-3: join sends nothing for an invalid code and a normalised join otherwise', () => {
    const t = harness()
    t.deliver({ type: 'welcome', v: 1 })
    t.session.join('abcd2')
    t.session.join('ABCDO2')
    expect(t.sent).toEqual([])
    t.session.join(' abcd23 ')
    expect(t.sent).toEqual([{ type: 'join', v: 1, code: 'ABCD23' }])
    t.session.create()
    expect(t.sent[1]).toEqual({ type: 'create', v: 1 })
  })

  it('V-AC-19: an unexpected close in playing gives the forfeit error, stops the loops and is not reused', () => {
    const t = harness()
    t.start()
    t.step(3500)
    t.close(1006)
    const snap = t.session.getSnapshot()
    expect(snap.state.phase).toBe('error')
    expect(snap.state.error?.message).toBe('Connection lost, you forfeit')
    expect(t.hasInterval()).toBe(false)
    t.sent.length = 0
    t.session.create()
    t.session.toggleReady()
    expect(t.sent).toEqual([])
  })

  it('V-AC-20: leave in playing needs confirmation; in the lobby it leaves at once', () => {
    const t = harness()
    t.start()
    t.step(3500)
    t.sent.length = 0
    expect(t.session.requestLeave()).toBe('confirm')
    expect(t.sent.filter((m) => m.type === 'leave')).toHaveLength(0)
    expect(t.closes).toEqual([])
    t.session.confirmLeave()
    expect(t.sent.filter((m) => m.type === 'leave')).toHaveLength(1)
    expect(t.closes).toEqual([1000])
    const lobby = harness()
    lobby.deliver({ type: 'welcome', v: 1 })
    lobby.room('lobby', [{ ready: false }, { ready: false }])
    expect(lobby.session.requestLeave()).toBe('left')
    expect(lobby.sent).toEqual([{ type: 'leave' }])
    expect(lobby.closes).toEqual([1000])
  })

  it('V-AC-22: while the leave dialog is open keys pass nothing; cancelling re-enables capture', () => {
    const t = harness()
    t.start()
    t.step(3500)
    t.key('ArrowLeft', true)
    t.step(50)
    t.session.requestLeave()
    t.step(50)
    expect(t.state().input.held.moveLeft).toBe(false)
    const logLength = t.session.getLog().length
    t.key('ArrowRight', true)
    t.step(100)
    expect(t.state().input.held.moveRight).toBe(false)
    expect(t.session.getLog().length).toBeGreaterThanOrEqual(logLength)
    t.session.cancelLeave()
    expect(t.router.isEnabled()).toBe(true)
    expect(t.session.getSnapshot().state.leaveOpen).toBe(false)
    t.key('KeyZ', true)
    t.step(100)
    expect(t.state().input.held.rotateCCW).toBe(true)
  })

  it('retry after a connect error opens a fresh socket; dispose leaves no timer or frame', () => {
    const t = harness()
    t.close(1006)
    expect(t.session.getSnapshot().state.error?.canRetry).toBe(true)
    t.session.retry()
    expect(t.session.getSnapshot().state.phase).toBe('connecting')
    t.start()
    t.step(100)
    t.session.dispose()
    expect(t.hasInterval()).toBe(false)
    expect(t.hasFrame()).toBe(false)
    expect(t.router.isEnabled()).toBe(false)
    expect(t.closes.length).toBeGreaterThan(0)
  })
})
