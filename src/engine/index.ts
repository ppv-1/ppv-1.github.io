// Public engine API (specs/engine.md rule 19).
import { dropDistance, hashBoard as hashBoardImpl, pieceCells } from './board.ts'
import { DEFAULT_ARR_MS, DEFAULT_DAS_MS, DEFAULT_SDF } from './constants.ts'
import { advance as advanceImpl, createGame as createGameImpl } from './game.ts'
import { shapeOf } from './pieces.ts'
import { replay as replayImpl } from './replay.ts'
import type {
  Board,
  Cell,
  GameConfig,
  GameEvent,
  GameState,
  HandlingSettings,
  InputEvent,
  Piece,
  PieceKind,
  ReplayLog,
  ReplayResult,
  Rotation,
} from './types.ts'

export type * from './types.ts'
export * from './constants.ts'

export function createGame(config: GameConfig): GameState {
  return createGameImpl(config)
}

/** Runs ticks while state.time < untilMs, mutating `state` in place (rule 7). */
export function advance(state: GameState, events: readonly InputEvent[], untilMs: number): GameEvent[] {
  return advanceImpl(state, events, untilMs)
}

/** The active piece moved down while it fits, or null when no piece is active (rule 10). */
export function getGhost(state: GameState): Piece | null {
  const p = state.active
  if (p === null) return null
  return { kind: p.kind, rotation: p.rotation, x: p.x, y: p.y - dropDistance(state.board, p) }
}

/** Absolute board cells of a piece, in the shape table order. */
export function getPieceCells(piece: Piece): Cell[] {
  return pieceCells(piece)
}

/** Shape offsets of (kind, rotation), for previews. Shared and frozen: do not mutate. */
export function getShapeCells(kind: PieceKind, rotation: Rotation): readonly Cell[] {
  return shapeOf(kind, rotation)
}

const MS_PER_SECOND = 1000

/** Rule 16.2. */
export function piecesPerSecond(state: GameState): number {
  const elapsed = state.finishTime ?? state.time
  return elapsed === 0 ? 0 : (state.stats.piecesPlaced * MS_PER_SECOND) / elapsed
}

export function replay(log: ReplayLog): ReplayResult {
  return replayImpl(log)
}

export function hashBoard(board: Board): string {
  return hashBoardImpl(board)
}

export function defaultHandling(): HandlingSettings {
  return { das: DEFAULT_DAS_MS, arr: DEFAULT_ARR_MS, sdf: DEFAULT_SDF }
}
