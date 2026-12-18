import { describe, expect, it } from 'vitest'
import type { ErrorCode, ResultReason, RoomMsg, ServerMessage } from '../../net/protocol.ts'
import {
  canJoin,
  canReady,
  closeText,
  errorText,
  INITIAL_VERSUS_STATE,
  normalizeJoinInput,
  reduceVersus,
  resultText,
  seatsOf,
} from './versus-state.ts'
import type { VersusAction, VersusState } from './versus-state.ts'

const run = (actions: VersusAction[], from: VersusState = INITIAL_VERSUS_STATE): VersusState => actions.reduce(reduceVersus, from)
const server = (msg: ServerMessage): VersusAction => ({ type: 'server', msg })
const welcome = server({ type: 'welcome', v: 1 })
const room = (phase: RoomMsg['phase'], players: RoomMsg['players'], you: 0 | 1 = 0): VersusAction =>
  server({ type: 'room', code: 'ABCDEF', you, phase, players })
const ONE: RoomMsg['players'] = [{ ready: false }, null]
const TWO: RoomMsg['players'] = [{ ready: false }, { ready: false }]
const START = server({ type: 'start', seed: 5, countdownMs: 3000, handling: [{ das: 1, arr: 1, sdf: 1 }, { das: 1, arr: 1, sdf: 1 }] })

describe('versus state', () => {
  it('V-AC-1: welcome moves connecting to entry; a close or error before welcome is "Cannot reach the server"', () => {
    expect(run([welcome]).phase).toBe('entry')
    const closed = run([{ type: 'closed', code: 1006, url: 'ws://x:1' }])
    expect(closed.phase).toBe('error')
    expect(closed.error).toEqual({ message: 'Cannot reach the server at ws://x:1', canRetry: true })
  })

  it('V-AC-2: room frames move to waiting and lobby; a result room keeps result', () => {
    const waiting = run([welcome, room('waiting', ONE)])
    expect(waiting).toMatchObject({ phase: 'waiting', code: 'ABCDEF', you: 0 })
    expect(run([welcome, room('waiting', ONE), room('lobby', TWO)]).phase).toBe('lobby')
    const result = run([welcome, room('lobby', TWO), START, server({ type: 'result', winner: 0, reason: 'topOut' }), room('result', [{ ready: true }, { ready: false }])])
    expect(result.phase).toBe('result')
    expect(result.players[0]).toEqual({ ready: true })
  })

  it('V-AC-3: join field normalises and validates', () => {
    expect(normalizeJoinInput(' abcd23 ')).toBe('ABCD23')
    expect(canJoin('ABCD23')).toBe(true)
    for (const bad of ['ABCDE', 'ABCDE2X', 'ABCDI2', 'ABCDO2', 'ABCD02', 'ABCD12', '']) expect(canJoin(bad)).toBe(false)
  })

  it('V-AC-4: every error code and close code maps to its text', () => {
    const texts: Record<ErrorCode, string | null> = {
      'no-room': 'No room with that code',
      'room-full': 'That room is full',
      'server-full': 'The server is full, try again later',
      'bad-version': 'Version mismatch, reload the page',
      'rate-limit': 'Too many messages, slow down',
      'bad-phase': null,
      'already-in-room': null,
      'bad-message': null,
    }
    for (const [code, text] of Object.entries(texts)) expect(errorText(code as ErrorCode)).toBe(text)
    expect(closeText(4001)).toBe('Version mismatch, reload the page')
    expect(closeText(4008)).toBe('Too many messages, slow down')
    expect(closeText(4002)).toBe('Connection closed after invalid messages')
    expect(closeText(4010)).toBe('Room closed after being idle')
    expect(closeText(1006)).toBeNull()
    const entryErr = run([welcome, server({ type: 'error', code: 'no-room', message: 'x' })])
    expect(entryErr).toMatchObject({ phase: 'entry', entryError: 'No room with that code' })
    expect(run([welcome, server({ type: 'error', code: 'bad-phase', message: 'x' })]).phase).toBe('entry')
    expect(run([welcome, server({ type: 'error', code: 'bad-version', message: 'x' })]).error?.message).toBe('Version mismatch, reload the page')
    expect(run([welcome, { type: 'closed', code: 4010, url: 'u' }]).error?.message).toBe('Room closed after being idle')
  })

  it('V-AC-5: Ready needs a filled opponent seat', () => {
    expect(canReady(run([welcome, room('waiting', ONE)]))).toBe(false)
    const lobby = run([welcome, room('lobby', TWO)])
    expect(canReady(lobby)).toBe(true)
    expect(seatsOf(lobby)).toEqual({ you: 'notReady', opponent: 'notReady' })
    expect(seatsOf(run([welcome, room('lobby', [{ ready: true }, { ready: false }])])).you).toBe('ready')
    expect(seatsOf(run([welcome, room('lobby', [{ ready: true }, { ready: false }], 1)])).you).toBe('notReady')
  })

  it('V-AC-15: resultText covers all 10 reachable combinations', () => {
    const win: Record<ResultReason, string> = {
      topOut: 'You win: opponent topped out',
      leave: 'You win: opponent left',
      disconnect: 'You win: opponent disconnected',
      stall: 'You win: opponent stopped responding',
      invalid: 'You win: opponent out of sync',
    }
    const lose: Record<ResultReason, string> = {
      topOut: 'You lose: you topped out',
      leave: 'You lose: you left',
      disconnect: 'Connection lost',
      stall: 'You lose: no input received. Keep this tab visible',
      invalid: 'You lose: out of sync with the server',
    }
    for (const reason of Object.keys(win) as ResultReason[]) {
      expect(resultText(reason, true).text).toBe(win[reason])
      expect(resultText(reason, false).text).toBe(lose[reason])
    }
    expect(resultText('topOut', true)).toEqual({ banner: 'You win', reasonText: 'Opponent topped out', text: 'You win: opponent topped out' })
  })

  it('V-AC-17/23: result sets showResult until start, whatever room frames arrive', () => {
    let s = run([welcome, room('lobby', TWO), START])
    expect(s).toMatchObject({ phase: 'countdown', showResult: false })
    s = run([server({ type: 'result', winner: 1, reason: 'disconnect' }), room('waiting', [{ ready: false }, null])], s)
    expect(s).toMatchObject({ phase: 'waiting', showResult: true })
    expect(seatsOf(s).opponent).toBe('empty')
    expect(canReady(s)).toBe(false)
    s = run([room('lobby', TWO)], s)
    expect(s).toMatchObject({ phase: 'lobby', showResult: true })
    expect(canReady(s)).toBe(true)
    s = run([START], s)
    expect(s).toMatchObject({ phase: 'countdown', showResult: false, result: null })
  })

  it('V-AC-18: a later lobby frame after a disconnect result enables Ready', () => {
    const s = run([welcome, room('lobby', TWO), START, server({ type: 'result', winner: 0, reason: 'disconnect' }), room('waiting', ONE)])
    expect(canReady(s)).toBe(false)
    expect(canReady(run([room('lobby', TWO)], s))).toBe(true)
  })

  it('V-AC-19: an unexpected close in playing or countdown is a forfeit; otherwise "Connection lost"', () => {
    const playing = run([welcome, room('lobby', TWO), START, { type: 'playingBegan' }])
    expect(playing.phase).toBe('playing')
    expect(run([{ type: 'closed', code: 1006, url: 'u' }], playing).error?.message).toBe('Connection lost, you forfeit')
    expect(run([welcome, room('lobby', TWO), { type: 'closed', code: 1006, url: 'u' }]).error?.message).toBe('Connection lost')
    // Once in error, later frames do not change anything.
    const err = run([{ type: 'closed', code: 1006, url: 'u' }], playing)
    expect(run([welcome, room('lobby', TWO)], err)).toBe(err)
  })

  it('local top-out and the leave dialog only apply during a match', () => {
    const lobby = run([welcome, room('lobby', TWO)])
    expect(run([{ type: 'localTopOut' }, { type: 'leaveDialog', open: true }], lobby)).toBe(lobby)
    const playing = run([START, { type: 'playingBegan' }, { type: 'leaveDialog', open: true }, { type: 'localTopOut' }], lobby)
    expect(playing).toMatchObject({ leaveOpen: true, waitingForResult: true })
    expect(run([server({ type: 'result', winner: 1, reason: 'topOut' })], playing)).toMatchObject({ leaveOpen: false, waitingForResult: false })
  })

  it('entry errors clear on the next attempt', () => {
    const s = run([welcome, server({ type: 'error', code: 'room-full', message: '' }), { type: 'attempt' }])
    expect(s.entryError).toBeNull()
  })
})
