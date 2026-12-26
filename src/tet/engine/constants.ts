// Every rule number of specs/tet/engine.md rule 2. Names match the spec table.
import type { InputAction } from './types.ts'

export const BOARD_WIDTH = 10
export const VISIBLE_ROWS = 20
export const BUFFER_ROWS = 20
export const BOARD_HEIGHT = 40
export const TICK_MS = 1
export const GRAVITY_MS = 1000
export const LOCK_DELAY_MS = 500
export const LOCK_RESET_CAP = 15
export const NEXT_COUNT = 5
export const BAG_SIZE = 7
export const QUEUE_REFILL_BELOW = 7
export const SPAWN_X = 4
export const SPAWN_Y = 19
export const SPAWN_Y_FALLBACK = 20
export const DEFAULT_DAS_MS = 133
export const DEFAULT_ARR_MS = 10
export const DEFAULT_SDF = 20
export const DAS_MIN_MS = 0
export const DAS_MAX_MS = 500
export const ARR_MIN_MS = 0
export const ARR_MAX_MS = 200
export const SDF_MIN = 1
export const SDF_MAX = 40
export const DEFAULT_LINE_GOAL = 40
export const LINE_GOAL_MIN = 1
export const LINE_GOAL_MAX = 1000
export const GARBAGE_MAX_PER_LOCK = 8
export const GARBAGE_EVENT_MAX_ROWS = 20
export const B2B_BONUS = 1
/** Index = combo; the last value applies for combo >= 11. */
export const COMBO_BONUS: readonly number[] = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 4, 5]
export const RNG_INCREMENT = 0x6d2b79f5
export const GARBAGE_SEED_SALT = 0x9e3779b9
export const FNV_OFFSET = 0x811c9dc5
export const FNV_PRIME = 0x01000193
export const REPLAY_VERSION = 1
export const SEED_MAX = 0xffffffff

/** The keyed actions, in the order held keys are pressed and released. Shared by the engine, the wire parser and the UI. */
export const INPUT_ACTIONS: readonly InputAction[] = [
  'moveLeft',
  'moveRight',
  'softDrop',
  'hardDrop',
  'rotateCW',
  'rotateCCW',
  'rotate180',
  'hold',
]
