// Engine data types. Types only: no runtime values. Spec: specs/engine.md.
// Frozen after Phase 1 sign-off; changes need the user's approval.

/** The seven piece kinds. Order Z L O S I J T matches the mino strip slots 0..6. */
export type PieceKind = 'Z' | 'L' | 'O' | 'S' | 'I' | 'J' | 'T'

/** Rotation state: 0 = spawn, 1 = R (one clockwise turn), 2 = two turns, 3 = L (one counter-clockwise turn). */
export type Rotation = 0 | 1 | 2 | 3

/** What a filled board cell holds: the kind of the piece that locked there, or 'G' for a garbage cell. */
export type CellKind = PieceKind | 'G'

/** One board cell: null when empty. */
export type BoardCell = CellKind | null

/** A cell coordinate or offset. +x is right, +y is up (specs/engine.md rule 1). */
export interface Cell {
  /** Column, 0..9 on the board (offsets may be negative). */ x: number
  /** Row, 0 = bottom, 0..39 on the board; rows 0..19 are visible (offsets may be negative). */ y: number
}

/** The playfield: 10 columns x 40 rows (20 visible + 20 hidden buffer). */
export interface Board {
  /** Always 10 (cells). */ width: number
  /** Always 40 (rows). */ height: number
  /** Row-major cells, length 400, index = y * 10 + x, y = 0 is the bottom row. */ cells: BoardCell[]
}

/** A piece placement. Absolute cells = origin + shape offsets of (kind, rotation). */
export interface Piece {
  /** Piece kind. */ kind: PieceKind
  /** Rotation state. */ rotation: Rotation
  /** Origin column; in a valid state every absolute cell is in 0..9. */ x: number
  /** Origin row, 0 = bottom. */ y: number
}

/** Last successful action of the active piece, used by the T-spin rule. */
export type LastAction = 'spawn' | 'shift' | 'fall' | 'rotate' | 'rotate180'

/** The falling piece with its lifecycle timers (specs/engine.md rule 8). */
export interface ActivePiece extends Piece {
  /** Lowest origin row reached since spawn; a lower row restores lock resets. */ lowestY: number
  /** Grounded time accumulated toward lock, ms, 0..500. */ lockTimer: number
  /** Lock resets used at the current lowest row, 0..15. */ lockResets: number
  /** Time since the last downward step while airborne, ms, 0..1000. */ fallTimer: number
  /** Last successful action. */ lastAction: LastAction
  /** Winning kick test index (0..4) of the last successful rotation, or -1 if the last action was not a rotation. */
  lastKick: number
  /** Finesse-counted presses (moveLeft, moveRight, rotateCW, rotateCCW, rotate180) since spawn, >= 0. */
  finesseInputs: number
  /** True once soft drop was pressed during this piece's life; disables the finesse check. */
  softDropUsed: boolean
}

/** Soft drop factor: integer 1..40 (multiple of gravity speed), or 'instant' (drop to the floor without locking). */
export type SoftDropFactor = number | 'instant'

/** Per-player handling settings. Sent to the opponent before play so the remote replay matches. */
export interface HandlingSettings {
  /** Delayed auto shift, integer ms, 0..500, default 133. */ das: number
  /** Auto repeat rate, integer ms per cell, 0..200, default 10; 0 = shift to the wall at once. */ arr: number
  /** Soft drop factor, default 20. */ sdf: SoftDropFactor
}

/** Everything that, with the event log, fully determines a game. JSON-serialisable. */
export interface GameConfig {
  /** RNG seed, integer 0..4294967295. */ seed: number
  /** Lines to finish (Sprint: 40), integer 1..1000, or null for no goal (Versus). */ lineGoal: number | null
  /** True to accept incoming garbage events (Versus). */ garbage: boolean
  /** Handling of the player whose inputs drive this game. */ handling: HandlingSettings
}

/** A player action bound to a key. */
export type InputAction =
  | 'moveLeft'
  | 'moveRight'
  | 'softDrop'
  | 'hardDrop'
  | 'rotateCW'
  | 'rotateCCW'
  | 'rotate180'
  | 'hold'

/** A key press or release of an action at game time t. */
export interface KeyInputEvent {
  /** 'press' on key down, 'release' on key up. OS key repeat must not be sent. */ type: 'press' | 'release'
  /** Game time, integer ms >= 0. */ t: number
  /** The action. */ action: InputAction
}

/** Incoming garbage arriving at game time t (stamped by the receiving client). */
export interface GarbageInputEvent {
  /** Discriminator. */ type: 'garbage'
  /** Game time of arrival, integer ms >= 0. */ t: number
  /** Garbage rows, integer 1..20. */ rows: number
}

/** One entry of a player's input log. Plain JSON; events with equal t apply in log order. */
export type InputEvent = KeyInputEvent | GarbageInputEvent

/** Key and auto-shift state (specs/engine.md rule 9). */
export interface InputState {
  /** Which actions are currently held down. */ held: Record<InputAction, boolean>
  /** Active horizontal direction: -1 left, 0 none, 1 right. */ dir: -1 | 0 | 1
  /** Time the active direction has been charging, ms, 0..das. Carries across pieces. */ dasTimer: number
  /** Time since the last auto-repeat shift, ms, 0..arr. */ arrTimer: number
}

/** A batch of incoming garbage not yet in the board. */
export interface GarbageBatch {
  /** Rows still queued, integer >= 1. */ rows: number
  /** Hole column for every row of this batch, 0..9. */ hole: number
  /** Game time the batch arrived, ms. */ arrivedAt: number
}

/** Classification of one lock (specs/engine.md rule 14). */
export type ClearKind =
  | 'none'
  | 'single'
  | 'double'
  | 'triple'
  | 'quad'
  | 'tspinZero'
  | 'tspinSingle'
  | 'tspinDouble'
  | 'tspinTriple'
  | 'miniZero'
  | 'miniSingle'
  | 'miniDouble'

/** Why a game topped out. */
export type TopOutReason = 'blockOut' | 'lockOut' | 'garbageOut'

/** Counters read by the HUD and results screen. All integers >= 0. */
export interface Stats {
  /** Lines cleared in total. */ linesCleared: number
  /** Pieces locked. */ piecesPlaced: number
  /** Extra inputs over the finesse minimum, summed over pieces. */ finesseFaults: number
  /** Attack rows produced, before cancelling. */ attackTotal: number
  /** Attack rows sent to the opponent, after cancelling. */ attackSent: number
  /** Incoming rows cancelled by own attacks. */ garbageCancelled: number
  /** Incoming rows that arrived (garbage events accepted). */ garbageReceived: number
  /** Incoming rows that entered the board. */ garbageEntered: number
  /** Highest combo reached (combo counter, -1 if no line was ever cleared). */ maxCombo: number
  /** Number of locks of each clear kind. */ clears: Record<ClearKind, number>
}

/** Complete game state. Plain JSON data, mutated in place only by the engine. */
export interface GameState {
  /** The config the game was created with. */ config: GameConfig
  /** Game time, integer ms since start. */ time: number
  /** The playfield. */ board: Board
  /** Falling piece, or null after top-out or finish. */ active: ActivePiece | null
  /** Held kind, or null. */ hold: PieceKind | null
  /** True after a hold until the next lock (hold is greyed out). */ holdUsed: boolean
  /** Upcoming pieces, length >= 5; the preview shows queue[0..4]. */ queue: PieceKind[]
  /** mulberry32 state of the bag stream, u32. */ bagRng: number
  /** mulberry32 state of the garbage-hole stream, u32. */ garbageRng: number
  /** Incoming garbage waiting to enter, oldest first. Total rows = the incoming meter. */
  pendingGarbage: GarbageBatch[]
  /** Key and auto-shift state. */ input: InputState
  /** Combo counter: -1 = none, 0 = first clear of a chain, n = n-th consecutive clearing lock after it. */
  combo: number
  /** Back-to-back chain: 0 = inactive, n >= 1 = n consecutive difficult clears. */ b2b: number
  /** Counters. */ stats: Stats
  /** True once the player topped out. */ toppedOut: boolean
  /** Reason of the top-out, or null. */ topOutReason: TopOutReason | null
  /** True once lineGoal was reached. */ finished: boolean
  /** Game time of the finishing lock, integer ms, or null. */ finishTime: number | null
}

/** Fields every GameEvent has. `type` is the discriminator. */
export interface EventBase {
  /** Game time the event happened, integer ms (specs/engine.md rule 7.2). */ t: number
}

/** Emitted when a piece spawns. */
export interface SpawnEvent extends EventBase {
  /** Discriminator. */ type: 'spawn'
  /** Kind that spawned. */ kind: PieceKind
  /** True if it came out of hold. */ fromHold: boolean
}

/** Emitted after a successful horizontal shift. */
export interface ShiftEvent extends EventBase {
  /** Discriminator. */ type: 'shift'
  /** Signed cells moved, -9..9, never 0. */ dx: number
}

/** Emitted after a successful rotation. */
export interface RotateEvent extends EventBase {
  /** Discriminator. */ type: 'rotate'
  /** New rotation state. */ rotation: Rotation
  /** Winning kick test index, 0..4. */ kick: number
  /** True for a 180-degree rotation. */ half: boolean
}

/** Emitted after a successful hold, before the spawn it causes. */
export interface HoldEvent extends EventBase {
  /** Discriminator. */ type: 'hold'
  /** Kind now in hold. */ held: PieceKind
}

/** Emitted on hard drop, before the lock (drives shake). */
export interface HardDropEvent extends EventBase {
  /** Discriminator. */ type: 'hardDrop'
  /** Rows dropped, 0..39. */ distance: number
  /** Absolute cells where the piece lands. */ cells: Cell[]
}

/** Emitted when a piece locks. */
export interface LockEvent extends EventBase {
  /** Discriminator. */ type: 'lock'
  /** Locked kind. */ kind: PieceKind
  /** Absolute cells before any line clear. */ cells: Cell[]
  /** Classification of this lock. */ clear: ClearKind
}

/** Emitted when a lock clears lines (drives the flash). */
export interface LineClearEvent extends EventBase {
  /** Discriminator. */ type: 'lineClear'
  /** Removed row indices before removal, ascending, each 0..39. */ rows: number[]
  /** Contents of the removed rows before removal, aligned with `rows`; each inner array has 10 cells, index = x. */
  kinds: CellKind[][]
  /** Classification. */ clear: ClearKind
  /** Lines cleared, 1..4. */ lines: number
  /** Combo counter after this clear, >= 0. */ combo: number
  /** True if the back-to-back bonus applied. */ b2b: boolean
  /** Attack rows before cancelling, >= 0. */ attack: number
}

/** Emitted when own attack cancels incoming garbage. */
export interface GarbageCancelledEvent extends EventBase {
  /** Discriminator. */ type: 'garbageCancelled'
  /** Rows cancelled, >= 1. */ lines: number
}

/** Emitted when rows must be sent to the opponent. */
export interface AttackEvent extends EventBase {
  /** Discriminator. */ type: 'attack'
  /** Rows to send after cancelling, >= 1. */ lines: number
}

/** Emitted when an incoming garbage batch is queued. */
export interface GarbageQueuedEvent extends EventBase {
  /** Discriminator. */ type: 'garbageQueued'
  /** Rows queued, 1..20. */ rows: number
  /** Hole column, 0..9. */ hole: number
}

/** Emitted when queued garbage rises into the board (drives shake). */
export interface GarbageEnteredEvent extends EventBase {
  /** Discriminator. */ type: 'garbageEntered'
  /** Rows that entered, 1..8. */ rows: number
}

/** Emitted when a piece used more inputs than the finesse minimum. */
export interface FinesseFaultEvent extends EventBase {
  /** Discriminator. */ type: 'finesseFault'
  /** Extra inputs over the minimum, >= 1. */ extra: number
}

/** Emitted once when the player tops out. */
export interface TopOutEvent extends EventBase {
  /** Discriminator. */ type: 'topOut'
  /** Why. */ reason: TopOutReason
  /**
   * Cells that caused the top-out, length >= 1, sorted by y then x (specs/engine.md rule 8.13).
   * blockOut: spawn-position cells that overlap filled cells; lockOut: the locked piece's 4 cells;
   * garbageOut: filled cells that the rising garbage would push above row 39. May lie in hidden rows 20..39.
   */
  topOutCells: Cell[]
}

/** Emitted once when lineGoal is reached. */
export interface FinishedEvent extends EventBase {
  /** Discriminator. */ type: 'finished'
  /** Finish time, integer ms (equals t). */ timeMs: number
}

/** Something that happened during advance; read by render, HUD, audio and net. */
export type GameEvent =
  | SpawnEvent
  | ShiftEvent
  | RotateEvent
  | HoldEvent
  | HardDropEvent
  | LockEvent
  | LineClearEvent
  | GarbageCancelledEvent
  | AttackEvent
  | GarbageQueuedEvent
  | GarbageEnteredEvent
  | FinesseFaultEvent
  | TopOutEvent
  | FinishedEvent

/** A recorded game: replaying it gives an identical final state. */
export interface ReplayLog {
  /** Format version, always 1. */ version: 1
  /** Config of the recorded game. */ config: GameConfig
  /** Every input event passed to advance, in order. */ events: InputEvent[]
  /** Game time to advance to, integer ms. */ endTime: number
}

/** Result of replaying a log. */
export interface ReplayResult {
  /** Final state. */ state: GameState
  /** Every event emitted, in order. */ events: GameEvent[]
}
