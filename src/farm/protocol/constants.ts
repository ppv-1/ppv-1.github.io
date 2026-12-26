// Protocol constants: specs/farm/sync.md rule 2 (the rows not marked "net") and ERR (rule 8).

/** Sent as `v` in create and join options; a mismatch is refused with ERR.version (rule 11). 55: the shop never closes and a new farm has 150 energy. */
export const PROTOCOL_VERSION = 55
/** Sent instead by a signed-in client, so a server without accounts refuses it (specs/farm/accounts.md rule 4.1). */
export const ACCOUNT_PROTOCOL_VERSION = 56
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

/** Real ms between server steps: 5 engine ticks. Each step sends its own patch. */
export const SIM_INTERVAL_MS = 50
/** Game ms one step may advance, scaled by the time scale. */
export const MAX_CATCHUP_MS = 250
/** A late stop or turn takes back a step begun at most this many game ms ago (rule 13.1a): the round trip it hides. */
export const STEP_BACK_MS = 200
/** Game ms before one player may take back a step from the same tile again. */
export const STEP_BACK_AGAIN_MS = 500
/** Test only; the default time scale is 1. */
export const MAX_TIME_SCALE = 1000

/** WebSocket `maxPayload`; bigger frames close with 1009. */
export const MAX_MESSAGE_BYTES = 4096
/** Limit on `JSON.stringify(options.save).length`; firestore.rules holds the same number (clearing.md rule 11.5). */
export const MAX_SAVE_CHARS = 917504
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

/** Saved worlds (specs/farm/accounts.md rule 1). */
export const MAX_WORLDS_PER_ACCOUNT = 10
export const MAX_WORLD_MEMBERS = 12
/** Records of players without an account that a saved world keeps. */
export const MAX_WORLD_GUEST_RECORDS = 4
export const MAX_WORLD_NAME_LENGTH = 24
/** Real ms between periodic cloud writes of one room. */
export const WORLD_SAVE_INTERVAL_MS = 60000
/** Wait before a failed cloud write is tried again. */
export const WORLD_SAVE_RETRY_MS = 10000
/** How long a server holds a world after its last write; longer than one save interval. */
export const WORLD_LEASE_MS = 90000
export const MAX_TOKEN_CHARS = 8192
/** POST, JSON `{ token }`: deletes the account and its cloud data (rule 8). */
export const DELETE_ACCOUNT_PATH = '/account/delete'
/** POST, JSON `{ token, world }`: takes one world out of the account (accounts.md rule 8a). */
export const DELETE_WORLD_PATH = '/world/delete'
/** Opens or makes a saved world and answers with its room code; the client then joins by that code (accounts.md rule 5.1). */
export const OPEN_WORLD_PATH = '/world/open'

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
  /** The token is missing, forged or expired, or the player id is not the account's. */ auth: 4107,
  /** The account is not a member of that world. */ notMember: 4108,
  /** The world is already running; the message is its room code. */ worldOpen: 4109,
  /** Another server process still holds the world; trying again later works. */ worldBusy: 4110,
  /** This server has no account provider set up. */ accountsOff: 4111,
  /** The account already owns MAX_WORLDS_PER_ACCOUNT worlds. */ worldLimit: 4112,
  /** The world already has MAX_WORLD_MEMBERS members. */ memberLimit: 4113,
  /** The world was saved by a newer version of the game. */ newerSave: 4114,
  /** The provider did not answer. */ cloudDown: 4115,
} as const

/** One of the ERR values. */
export type ErrCode = (typeof ERR)[keyof typeof ERR]
