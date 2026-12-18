// Game core: create, spawn, hold, hard drop, lock, the tick loop (specs/engine.md rules 7, 8).
import { cancelAndSend, clearKindOf, enterGarbage, queueGarbage, scoreLock } from './attack.ts'
import { appendBag, refillQueue } from './bag.ts'
import {
  clearFullRows,
  collides,
  createBoard,
  dropDistance,
  isGrounded,
  pieceCells,
  writePiece,
} from './board.ts'
import {
  ARR_MAX_MS,
  ARR_MIN_MS,
  DAS_MAX_MS,
  DAS_MIN_MS,
  GARBAGE_EVENT_MAX_ROWS,
  LINE_GOAL_MAX,
  LINE_GOAL_MIN,
  LOCK_DELAY_MS,
  SDF_MAX,
  SDF_MIN,
  SEED_MAX,
  SPAWN_X,
  SPAWN_Y,
  SPAWN_Y_FALLBACK,
  VISIBLE_ROWS,
} from './constants.ts'
import { finesseMinimum } from './finesse.ts'
import { autoRepeatStep, directionPress, directionRelease, dropStep, softDropPress } from './handling.ts'
import { moveDown, topOut } from './moves.ts'
import { shapeOf } from './pieces.ts'
import { bagSeed, garbageSeed } from './rng.ts'
import { tryRotate } from './rotate.ts'
import { classifyTspin } from './tspin.ts'
import type {
  ActivePiece,
  Cell,
  CellKind,
  ClearKind,
  GameConfig,
  GameEvent,
  GameState,
  InputAction,
  InputEvent,
  PieceKind,
  Stats,
} from './types.ts'

const INPUT_ACTIONS: readonly InputAction[] = [
  'moveLeft',
  'moveRight',
  'softDrop',
  'hardDrop',
  'rotateCW',
  'rotateCCW',
  'rotate180',
  'hold',
]

const CLEAR_KINDS: readonly ClearKind[] = [
  'none',
  'single',
  'double',
  'triple',
  'quad',
  'tspinZero',
  'tspinSingle',
  'tspinDouble',
  'tspinTriple',
  'miniZero',
  'miniSingle',
  'miniDouble',
]

function isIntIn(v: unknown, min: number, max: number): boolean {
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max
}

function validateConfig(config: GameConfig): void {
  if (!isIntIn(config.seed, 0, SEED_MAX)) throw new RangeError('seed must be an integer 0..2^32-1')
  if (config.lineGoal !== null && !isIntIn(config.lineGoal, LINE_GOAL_MIN, LINE_GOAL_MAX)) {
    throw new RangeError('lineGoal must be null or an integer 1..1000')
  }
  const h = config.handling
  if (!isIntIn(h.das, DAS_MIN_MS, DAS_MAX_MS)) throw new RangeError('das out of range')
  if (!isIntIn(h.arr, ARR_MIN_MS, ARR_MAX_MS)) throw new RangeError('arr out of range')
  if (h.sdf !== 'instant' && !isIntIn(h.sdf, SDF_MIN, SDF_MAX)) throw new RangeError('sdf out of range')
}

function emptyStats(): Stats {
  const clears = {} as Record<ClearKind, number>
  for (const k of CLEAR_KINDS) clears[k] = 0
  return {
    linesCleared: 0,
    piecesPlaced: 0,
    finesseFaults: 0,
    attackTotal: 0,
    attackSent: 0,
    garbageCancelled: 0,
    garbageReceived: 0,
    garbageEntered: 0,
    maxCombo: -1,
    clears,
  }
}

export function createGame(config: GameConfig): GameState {
  validateConfig(config)
  const queue: PieceKind[] = []
  const bagRng = appendBag(queue, bagSeed(config.seed))
  const held = {} as Record<InputAction, boolean>
  for (const a of INPUT_ACTIONS) held[a] = false
  const state: GameState = {
    config: {
      seed: config.seed,
      lineGoal: config.lineGoal,
      garbage: config.garbage,
      handling: { das: config.handling.das, arr: config.handling.arr, sdf: config.handling.sdf },
    },
    time: 0,
    board: createBoard(),
    active: null,
    hold: null,
    holdUsed: false,
    queue,
    bagRng,
    garbageRng: garbageSeed(config.seed),
    pendingGarbage: [],
    input: { held, dir: 0, dasTimer: 0, arrTimer: 0 },
    combo: -1,
    b2b: 0,
    stats: emptyStats(),
    toppedOut: false,
    topOutReason: null,
    finished: false,
    finishTime: null,
  }
  spawn(state, takeNext(state), false, [], 0)
  return state
}

function takeNext(state: GameState): PieceKind {
  const kind = state.queue.shift() as PieceKind
  state.bagRng = refillQueue(state.queue, state.bagRng)
  return kind
}

/** Rule 8.1. */
function spawn(state: GameState, kind: PieceKind, fromHold: boolean, out: GameEvent[], t: number): void {
  const board = state.board
  let y = SPAWN_Y
  if (collides(board, kind, 0, SPAWN_X, y)) {
    if (collides(board, kind, 0, SPAWN_X, SPAWN_Y_FALLBACK)) {
      const cells: Cell[] = []
      for (const c of shapeOf(kind, 0)) {
        const x = SPAWN_X + c.x
        const cy = SPAWN_Y + c.y
        if (board.cells[cy * board.width + x] !== null) cells.push({ x, y: cy })
      }
      topOut(state, 'blockOut', cells, out, t)
      return
    }
    y = SPAWN_Y_FALLBACK
  }
  const active: ActivePiece = {
    kind,
    rotation: 0,
    x: SPAWN_X,
    y,
    lowestY: y,
    lockTimer: 0,
    lockResets: 0,
    fallTimer: 0,
    lastAction: 'spawn',
    lastKick: -1,
    finesseInputs: 0,
    softDropUsed: false,
  }
  state.active = active
  out.push({ type: 'spawn', t, kind, fromHold })
}

/** Rule 8.11. */
function holdPiece(state: GameState, out: GameEvent[], t: number): void {
  const p = state.active
  if (p === null || state.holdUsed) return
  const prev = state.hold
  state.hold = p.kind
  state.holdUsed = true
  out.push({ type: 'hold', t, held: p.kind })
  if (prev === null) spawn(state, takeNext(state), false, out, t)
  else spawn(state, prev, true, out, t)
}

/** Rule 8.10. */
function hardDrop(state: GameState, out: GameEvent[], t: number): void {
  const p = state.active
  if (p === null) return
  const d = dropDistance(state.board, p)
  if (d > 0) moveDown(p, d)
  out.push({ type: 'hardDrop', t, distance: d, cells: pieceCells(p) })
  lockPiece(state, out, t)
}

/** Rule 16.5. */
function checkFinesse(state: GameState, p: ActivePiece, cells: readonly Cell[], out: GameEvent[], t: number): void {
  if (p.softDropUsed) return
  const min = finesseMinimum(p.kind, cells)
  if (min < 0 || p.finesseInputs <= min) return
  const extra = p.finesseInputs - min
  state.stats.finesseFaults += extra
  out.push({ type: 'finesseFault', t, extra })
}

/** Rule 8.12. */
function lockPiece(state: GameState, out: GameEvent[], t: number): void {
  const p = state.active
  if (p === null) return
  const board = state.board
  const spin = classifyTspin(board, p)
  const cells = pieceCells(p)
  let lockOut = true
  for (const c of cells) if (c.y < VISIBLE_ROWS) lockOut = false
  writePiece(board, p)
  state.stats.piecesPlaced += 1
  checkFinesse(state, p, cells, out, t)
  const rows: number[] = []
  const kinds: CellKind[][] = []
  const lines = clearFullRows(board, rows, kinds)
  const clear = clearKindOf(spin, lines)
  const score = scoreLock(state, clear, lines)
  out.push({ type: 'lock', t, kind: p.kind, cells, clear })
  if (lines > 0) {
    out.push({ type: 'lineClear', t, rows, kinds, clear, lines, combo: state.combo, b2b: score.b2b, attack: score.attack })
    cancelAndSend(state, score.attack, out, t)
    const goal = state.config.lineGoal
    if (goal !== null && state.stats.linesCleared >= goal) {
      state.finished = true
      state.finishTime = t
      state.active = null
      out.push({ type: 'finished', t, timeMs: t })
      return
    }
  } else {
    if (lockOut) {
      topOut(state, 'lockOut', cells.map((c) => ({ x: c.x, y: c.y })), out, t)
      return
    }
    if (!enterGarbage(state, out, t)) return
  }
  state.holdUsed = false
  spawn(state, takeNext(state), false, out, t)
}

function applyEvent(state: GameState, ev: InputEvent, out: GameEvent[]): void {
  const t = ev.t
  if (ev.type === 'garbage') {
    queueGarbage(state, ev.rows, t, out)
    return
  }
  const held = state.input.held
  const action = ev.action
  if (ev.type === 'release') {
    if (!held[action]) return
    held[action] = false
    if (action === 'moveLeft') directionRelease(state, -1)
    else if (action === 'moveRight') directionRelease(state, 1)
    return
  }
  if (held[action]) return
  held[action] = true
  const p = state.active
  if (p === null) return
  switch (action) {
    case 'moveLeft':
    case 'moveRight':
      p.finesseInputs += 1
      directionPress(state, action === 'moveLeft' ? -1 : 1, out, t)
      return
    case 'softDrop':
      softDropPress(state)
      return
    case 'hardDrop':
      hardDrop(state, out, t)
      return
    case 'rotateCW':
      p.finesseInputs += 1
      tryRotate(state, 1, out, t)
      return
    case 'rotateCCW':
      p.finesseInputs += 1
      tryRotate(state, 3, out, t)
      return
    case 'rotate180':
      p.finesseInputs += 1
      tryRotate(state, 2, out, t)
      return
    case 'hold':
      holdPiece(state, out, t)
      return
  }
}

/** Timer phase of the tick at T; actions happen at t = T + 1 (rule 7.1b). */
function timerPhase(state: GameState, out: GameEvent[], t: number): void {
  autoRepeatStep(state, out, t)
  const p = state.active
  if (p === null) return
  if (isGrounded(state.board, p)) {
    p.lockTimer += 1
    if (p.lockTimer >= LOCK_DELAY_MS) {
      lockPiece(state, out, t)
      // The next piece exists from time t; its own timers start with the next tick.
      return
    }
  }
  dropStep(state)
}

function validateEvents(state: GameState, events: readonly InputEvent[], untilMs: number): void {
  if (typeof untilMs !== 'number' || !Number.isFinite(untilMs) || untilMs < state.time) {
    throw new RangeError('untilMs must be a finite number >= state.time')
  }
  let prev = state.time
  for (const ev of events) {
    if (!Number.isInteger(ev.t) || ev.t < prev || ev.t >= untilMs) {
      throw new RangeError('event t must be an integer, non-decreasing, in state.time..untilMs-1')
    }
    prev = ev.t
    if (ev.type === 'garbage') {
      if (!isIntIn(ev.rows, 1, GARBAGE_EVENT_MAX_ROWS)) throw new RangeError('garbage rows must be 1..20')
    } else if ((ev.type !== 'press' && ev.type !== 'release') || !INPUT_ACTIONS.includes(ev.action)) {
      throw new RangeError('unknown input event')
    }
  }
}

/** Rule 7. Mutates `state` in place and returns the events in emission order. */
export function advance(state: GameState, events: readonly InputEvent[], untilMs: number): GameEvent[] {
  validateEvents(state, events, untilMs)
  const out: GameEvent[] = []
  let next = 0
  while (state.time < untilMs) {
    if (state.toppedOut || state.finished) {
      // Ended games only advance time; their remaining events are ignored (rule 7.4).
      state.time = Math.ceil(untilMs)
      break
    }
    const T = state.time
    while (next < events.length && events[next].t === T) {
      if (!state.toppedOut && !state.finished) applyEvent(state, events[next], out)
      next++
    }
    if (!state.toppedOut && !state.finished) timerPhase(state, out, T + 1)
    state.time = T + 1
  }
  return out
}
