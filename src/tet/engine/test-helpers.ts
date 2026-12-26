// Shared builders for the engine tests. Not exported from index.ts and never shipped.
import { defaultHandling } from './index.ts'
import { createGame } from './game.ts'
import type {
  ActivePiece,
  CellKind,
  GameConfig,
  GameEvent,
  GameState,
  HandlingSettings,
  InputAction,
  InputEvent,
  LastAction,
  PieceKind,
  Rotation,
} from './types.ts'

export function newGame(handling: Partial<HandlingSettings> = {}, config: Partial<GameConfig> = {}): GameState {
  return createGame({
    seed: 0,
    lineGoal: null,
    garbage: false,
    ...config,
    handling: { ...defaultHandling(), ...handling },
  })
}

export function press(t: number, action: InputAction): InputEvent {
  return { type: 'press', t, action }
}

export function release(t: number, action: InputAction): InputEvent {
  return { type: 'release', t, action }
}

export function garbage(t: number, rows: number): InputEvent {
  return { type: 'garbage', t, rows }
}

/** Replaces the active piece with a fresh one, as if it had just spawned there. */
export function setActive(
  state: GameState,
  kind: PieceKind,
  rotation: Rotation,
  x: number,
  y: number,
  lastAction: LastAction = 'spawn',
  lastKick = -1,
): ActivePiece {
  const p: ActivePiece = {
    kind,
    rotation,
    x,
    y,
    lowestY: y,
    lockTimer: 0,
    lockResets: 0,
    fallTimer: 0,
    lastAction,
    lastKick,
    finesseInputs: 0,
    softDropUsed: false,
  }
  state.active = p
  return p
}

export function fillCells(state: GameState, cells: readonly (readonly [number, number])[], kind: CellKind = 'G'): void {
  for (const [x, y] of cells) state.board.cells[y * 10 + x] = kind
}

/** Fills row y with 'G' except the listed columns. */
export function fillRow(state: GameState, y: number, except: readonly number[] = []): void {
  for (let x = 0; x < 10; x++) state.board.cells[y * 10 + x] = except.includes(x) ? null : 'G'
}

export function ofType<K extends GameEvent['type']>(events: GameEvent[], type: K): Extract<GameEvent, { type: K }>[] {
  return events.filter((e): e is Extract<GameEvent, { type: K }> => e.type === type)
}

export function snapshot(state: GameState): string {
  return JSON.stringify(state)
}
