// Protocol constants: specs/farm/sync.md rule 2 (the rows not marked "net") and ERR (rule 8).

/** Sent as `v` in create and join options; a mismatch is refused with ERR.version (rule 11). */
export const PROTOCOL_VERSION = 1
/** The one Colyseus room type. */
export const ROOM_NAME = 'farm'

/** 32 symbols: no I, O, 0 or 1. */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const ROOM_CODE_LENGTH = 6
/** Code draws in onCreate before ERR.noCode (rule 4.3). */
export const MAX_CODE_TRIES = 20

/** Lowercase hex characters of a player key (16 random bytes). */
export const PLAYER_KEY_LENGTH = 32
export const PLAYER_KEY_STORAGE_KEY = 'farm.playerKey'

/** Real ms between server steps: 5 engine ticks. */
export const SIM_INTERVAL_MS = 50
export const PATCH_RATE_MS = 50
/** Game ms one step may advance, scaled by the time scale. */
export const MAX_CATCHUP_MS = 250
/** Test only; the default time scale is 1. */
export const MAX_TIME_SCALE = 1000

/** WebSocket `maxPayload`; bigger frames close with 1009. */
export const MAX_MESSAGE_BYTES = 4096
/** Limit on `JSON.stringify(options.save).length`. */
export const MAX_SAVE_CHARS = 262144
export const MAX_SEQ = 2147483647

/** Fixed window per connection (rule 9.4): the 31st message in a window is refused. */
export const RATE_LIMIT_MESSAGES = 30
export const RATE_WINDOW_MS = 1000

export const RECONNECT_WINDOW_S = 30
/** Real ms between periodic host snapshots. */
export const SNAPSHOT_INTERVAL_MS = 30000
/** Player records kept in a snapshot (rule 15.4). */
export const MAX_SAVE_RECORDS = 8
/** Player keys one room keeps a record of, present plus absent (rule 8.5). */
export const MAX_KNOWN_KEYS = 16

export const DEFAULT_FARM_PORT = 2567
export const DEFAULT_FARM_URL = 'http://localhost:2567'

/** Close and error codes the server uses in `ServerError` (rule 8). */
export const ERR = {
  version: 4100,
  badOptions: 4101,
  badSave: 4102,
  duplicate: 4103,
  noCode: 4104,
  closing: 4105,
  full: 4106,
} as const

/** One of the ERR values. */
export type ErrCode = (typeof ERR)[keyof typeof ERR]
