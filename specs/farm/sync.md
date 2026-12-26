# Farm co-op sync spec (Tillwick)

Amended by the almanac update: where [almanac.md](almanac.md) differs, it wins.

Status: signed off by the main session on 2026-12-19. Engine contract: [game.md](game.md), [`src/farm/engine/types.ts`](../../src/farm/engine/types.ts) (frozen). Hosting: [site.md](site.md) rule 5. Rules: [CLAUDE.md](../../CLAUDE.md). The roadmap updates [clearing.md](clearing.md), [stock.md](stock.md), [pantry.md](pantry.md) and [ledger.md](ledger.md) amend this spec (where they differ, they win), and all four are released together in one release (user decision, 2026-12-25).

## Purpose

Define 1 to 4 player co-op over Colyseus exactly enough that three agents can build `src/farm/protocol/`, `farm-server/src/` and `src/farm/net/` in parallel, and that the UI and renderer drive solo and co-op through one interface (`FarmSession`, rule 12).

Saved worlds and accounts change some rules for signed-in players only: [accounts.md](accounts.md) rules 4 to 7 (options, `onAuth`, one room per world, server-side saves, no host, the `cloud` message, `ERR` 4107 to 4115). Where the two differ for a room of a saved world, accounts.md wins.

## Scope

The wire contract (room options, messages, synced schema, code tables), the authoritative server room, the client connection, prediction, interpolation, reconnect, co-op saves, and the session interface. Not the solo session implementation, the UI screens or the renderer (they only consume rule 12).

## Definitions

| Term | Meaning |
|---|---|
| player key | A browser's stable random id (rule 3). It is the engine `playerId` in solo and co-op |
| host | The player who created the room. Its save seeds the room; its leaving ends the room |
| guest | Any other player in the room |
| member | A player key the room knows this session: present in the engine, with a connected flag |
| step | One run of the server's simulation callback, every `SIM_INTERVAL_MS` |
| server time | The engine `state.time` of the server's farm, synced as `time` |
| seq | A per-connection action number chosen by the client, 1, 2, 3, ... |
| ack | `lastSeq` of the local player in the synced state: the highest seq the server has processed |
| pending move | A sent `move` action whose seq is above the ack |
| tick floor | `floorTick(n) = Math.floor(n / TICK_MS) * TICK_MS` |

## Rules

### 1. Packages and transport

1. Pins (installed): `@colyseus/core@0.18.30`, `@colyseus/schema@5.0.53`, `@colyseus/ws-transport@0.18.5` (server), `@colyseus/sdk@0.18.10` (client). No decorators. See the appendix.
2. One room type, `ROOM_NAME = 'farm'`. Server: `new Server({ transport: new WebSocketTransport({ maxPayload: MAX_MESSAGE_BYTES }), greet: false })`.
3. Client URL: `resolveFarmUrl(raw: string | undefined): string` in `src/farm/net/url.ts`, called with `import.meta.env.VITE_FARM_URL`. Trim; empty or undefined gives `DEFAULT_FARM_URL`; `ws://` becomes `http://` and `wss://` becomes `https://`; trailing `/` removed; any other scheme gives `DEFAULT_FARM_URL`. Examples: `undefined` → `http://localhost:2567`; `' https://tet-relay.onrender.com/farm/ '` → `https://tet-relay.onrender.com/farm`; `'wss://h/farm'` → `https://h/farm`; `'ftp://x'` → `http://localhost:2567`.
4. The client calls `new Client(url)`; the pathname (`/farm` in production) is kept for matchmaking and the socket.
5. All shared modules use erasable syntax and `.ts` relative imports. `src/farm/protocol/` imports only `src/farm/engine/` and `@colyseus/schema`.

### 2. Constants (`src/farm/protocol/constants.ts` unless marked net)

| Name | Value | Note |
|---|---|---|
| `PROTOCOL_VERSION` | 53 | rule 11 |
| `STEP_BACK_MS` | 200 | rule 9.8 |
| `STEP_BACK_AGAIN_MS` | 500 | rule 9.8 |
| `ROOM_NAME` | `'farm'` | |
| `ROOM_CODE_ALPHABET` | `'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'` | 32 symbols, no I, O, 0, 1 |
| `ROOM_CODE_LENGTH`, `MAX_CODE_TRIES` | 6, 20 | |
| `PLAYER_KEY_LENGTH`, `PLAYER_KEY_STORAGE_KEY` | 32, `'farm.playerKey'` | lowercase hex |
| `SIM_INTERVAL_MS` | 50 | 5 engine ticks per step; each step sends its own patch (rule 13.1b) |
| `MAX_CATCHUP_MS` | 250 | game ms one step may advance (scaled by time scale) |
| `MAX_TIME_SCALE` | 1000 | test only; default 1 |
| `MAX_MESSAGE_BYTES` | 4096 | `maxPayload`; bigger frames close with 1009 |
| `MAX_SAVE_CHARS` | 917504 | `JSON.stringify(options.save).length` limit |
| `MAX_SEQ` | 2147483647 | |
| `RATE_LIMIT_MESSAGES`, `RATE_WINDOW_MS` | 30, 1000 | fixed window per connection |
| `RECONNECT_WINDOW_S` | 30 | |
| `SNAPSHOT_INTERVAL_MS` | 30000 | real ms |
| `MAX_SAVE_RECORDS` | 8 | player records kept in a snapshot |
| `MAX_KNOWN_KEYS` | 16 | player keys one room keeps a record of (present plus absent) |
| `DEFAULT_FARM_PORT`, `DEFAULT_FARM_URL` | 2567, `'http://localhost:2567'` | |
| net: `WAKING_AFTER_MS` | 4000 | |
| net: `RETRY_DELAYS_MS` | `[1000, 2000, 4000, 8000]` | the last repeats |
| net: `ATTEMPT_TIMEOUT_MS`, `CONNECT_TIMEOUT_MS` | 30000, 120000 | |
| net: `RECONNECT_GIVE_UP_MS` | 30000 | `RECONNECT_WINDOW_S * 1000` |
| net: `SAVE_FLUSH_TIMEOUT_MS` | 2000 | |
| net: `MAX_EXTRAPOLATE_MS`, `PENDING_TTL_MS` | 250, 2000 | |
| net: `SNAP_UNITS`, `CORRECTION_MS` | 1000, 150 | prediction |
| net: `INTERP_DELAY_MS`, `INTERP_BUFFER_MS`, `MAX_INTERP_SAMPLES`, `TELEPORT_UNITS` | 100, 1000, 32, 2000 | interpolation |

### 3. Identity

1. `makePlayerKey(bytes: Uint8Array): string`: 16 bytes → 32 lowercase hex chars (throws `RangeError` for another length). `isPlayerKey(v: unknown)`: string matching `^[0-9a-f]{32}$`.
2. `loadOrCreatePlayerKey(storage: { getItem(k: string): string | null; setItem(k: string, v: string): void }, randomBytes: (n: number) => Uint8Array): string`: returns the stored `farm.playerKey` if `isPlayerKey`, else makes, stores and returns a new one. Storage errors (throws) fall back to a new unsaved key.
3. `cleanName(v: unknown): string | null`: not a string → null. Turn the whitespace controls (U+0009..U+000D and U+0085 NEL) into a space; remove every other C0/C1 control (U+0000..U+001F, U+007F..U+009F) and U+200B..U+200F, U+2028..U+202E, U+2066..U+2069, U+FEFF; collapse whitespace runs to one space; trim; cut to `MAX_NAME_LENGTH` code units, dropping a trailing lone high surrogate; trim; empty → null. Examples: `'  Ada\n  Lovelace '` → `'Ada Lovelace'`; `'\u202Eevil'` → `'evil'`; `'Ada\u0085Lovelace'` → `'Ada Lovelace'`; `'Ada\u0007Lovelace'` → `'AdaLovelace'`; `'   '` → null; 20 × `'a'` → 16 × `'a'`; 15 × `'a'` + `'😀'` → 15 × `'a'`.

### 4. Room codes

1. `makeRoomCode(randomInt: (n: number) => number): string`: 6 calls of `randomInt(32)` indexing the alphabet. The server passes `crypto.randomInt`.
2. `normalizeRoomCode(v: unknown): string | null`: string; trim; uppercase; remove spaces and `-`; must match `^[A-HJ-NP-Z2-9]{6}$`, else null. `' ab-c d23 '` → `'ABCD23'`; `'ABC0EF'` → null.
3. In `onCreate` the server draws a code, and redraws while `await matchMaker.getRoomById(code)` is defined, at most `MAX_CODE_TRIES` draws; then `ServerError(ERR.noCode)`. It sets `this.roomId = code` and `this.setPrivate(true)` there.

### 5. Code tables (`src/farm/protocol/codes.ts`)

| Table | Codes |
|---|---|
| `ITEM_CODES` | 0 empty slot; 1 `hoe`; 2 `wateringCan`; 3 `dewbulbSeed`; 4 `sunpodSeed`; 5 `flarecurlSeed`; 6 `brindlehuskSeed`; 7 `duskgourdSeed`; 8 `snowknotSeed`; 9 `dewbulb`; 10 `sunpod`; 11 `flarecurl`; 12 `brindlehusk`; 13 `duskgourd`; 14 `snowknot` |
| `CROP_CODES` | 0 no crop; 1 `dewbulb`; 2 `sunpod`; 3 `flarecurl`; 4 `brindlehusk`; 5 `duskgourd`; 6 `snowknot` |
| `SEASON_CODES` | 0 spring; 1 summer; 2 autumn; 3 winter (`SEASONS` order) |
| `FACING_CODES` | 0 up; 1 down; 2 left; 3 right |

The table above is the first version. Later updates appended codes and added more tables: `codes.ts` is the full list ([almanac.md](almanac.md) rule 11.2, [clearing.md](clearing.md) rule 12, [stock.md](stock.md) rule 12, [pantry.md](pantry.md) rule 10).

Functions: `encodeItem(ItemId | null): number`, `decodeItem(n): ItemId | null | undefined` (undefined for an unknown code), and the same pairs for crop, season, facing. Decoders never throw.

### 6. Synced schema (`src/farm/protocol/schema.ts`)

The block is the first version. `schema.ts` has more fields and schemas now ([almanac.md](almanac.md) rule 11.3, [clearing.md](clearing.md) rule 12, [stock.md](stock.md) rule 12, [pantry.md](pantry.md) rule 10, [ledger.md](ledger.md) rule 10).

```ts
export const PlotSchema = schema({
  watered: t.boolean().default(false),
  crop: t.uint8().default(0),            // CROP_CODES; 0 = crop null
  days: t.uint8().default(0),
  withered: t.boolean().default(false),
}, 'FarmPlot')
export const BinEntrySchema = schema({ item: t.uint8().default(0), count: t.uint32().default(0) }, 'FarmBinEntry')
export const PlayerSchema = schema({
  name: t.string().default(''),
  x: t.uint32().default(0), y: t.uint32().default(0),
  facing: t.uint8().default(1),          // FACING_CODES
  moveX: t.int8().default(0), moveY: t.int8().default(0), run: t.boolean().default(false),
  asleep: t.boolean().default(false),
  energy: t.uint8().default(0), selectedSlot: t.uint8().default(0), spawnIndex: t.uint8().default(0),
  invItem: t.array('uint8'),             // exactly INVENTORY_SLOTS entries, ITEM_CODES
  invCount: t.array('uint8'),            // exactly INVENTORY_SLOTS entries, 0 when empty
  connected: t.boolean().default(true),
  lastSeq: t.uint32().default(0),        // ack
}, 'FarmPlayer')
export const FarmRoomState = schema({
  seed: t.uint32().default(0), time: t.float64().default(0), clockMs: t.uint32().default(0),
  year: t.uint16().default(1), season: t.uint8().default(0), day: t.uint8().default(1),
  gold: t.uint32().default(0), timeScale: t.uint16().default(1), hostId: t.string().default(''),
  bin: t.array(BinEntrySchema),          // engine bin order
  plots: t.map(PlotSchema),              // key String(tile index), every engine plot
  players: t.map(PlayerSchema),          // key = player key; present players only
}, 'FarmRoomState')
export type FarmRoomStateType = SchemaType<typeof FarmRoomState>
```

1. Every numeric field has `.default(...)`. Not synced: `rng` and `absent`.
2. `players` holds exactly the engine's present players. A dropped player stays in it with `connected` false.

### 7. State converters (`src/farm/protocol/convert.ts`)

```ts
export interface MemberMeta { connected: boolean; lastSeq: number }
export interface RoomMeta { hostId: string; timeScale: number; members: Readonly<Record<string, MemberMeta>> }
export function applyToSchema(state: FarmState, meta: RoomMeta, target: FarmRoomStateType): void
export function buildFarmState(source: FarmRoomStateType): FarmState
export function roomMembers(source: FarmRoomStateType): { id: string; name: string; connected: boolean; isHost: boolean }[] // ascending id
```

1. `applyToSchema` assigns a field only when its value differs; creates map entries for new plots and players (with 24-entry inventory arrays); deletes entries whose key is not in the state; replaces a bin entry only where it differs, then trims or extends the array. A player missing from `meta.members` gets `connected` true, `lastSeq` 0.
2. `buildFarmState` returns a new plain `FarmState`: root fields decoded, `rng: 0`, `absent: {}`, plots and players rebuilt from the maps (iterated with `forEach`), inventory slot `null` where the item code is 0. Unknown codes make that slot null, that plot's crop null, that facing `'down'`, that season `'spring'` (defensive only).
3. Round trip: for any engine state `s` built by the engine, `buildFarmState(applyToSchema(s))` deep-equals `{ ...s, rng: 0, absent: {} }`; applying the same state twice changes nothing the second time.

### 8. Room options (create and join)

```ts
export interface CreateOptions { v: number; playerId: string; name: string; save: FarmSave | null }
export interface JoinOptions { v: number; playerId: string; name: string }
export function parseCreateOptions(v: unknown): CreateOptions | ErrCode
export function parseJoinOptions(v: unknown): JoinOptions | ErrCode
export const ERR = { version: 4100, badOptions: 4101, badSave: 4102, duplicate: 4103, noCode: 4104, closing: 4105, full: 4106 } as const
```

1. Checks in order: not an object → `badOptions`; `v !== PROTOCOL_VERSION` → `version`; `playerId` not `isPlayerKey` → `badOptions`; `cleanName(name)` null → `badOptions` (the cleaned name is returned); create only: `save` must be `null` or (`JSON.stringify` length ≤ `MAX_SAVE_CHARS` and `fromSave(save)` non-null), else `badSave`. Rejections use `throw new ServerError(code, message)`.
2. `onCreate(options)`: parse, draw the code (rule 4.3), build the farm: `fromSave(save)` or `createFarm(crypto.randomInt(0, 2 ** 32))`; `hostId = playerId`; `setSimulationInterval(step, SIM_INTERVAL_MS)`; `patchRate = null` (rule 13.1b). `maxClients` stays at Colyseus's default (no limit): Colyseus counts the seat it reserves for a dropped connection's window, so a taken-over seat would hold a slot for the whole window; the player cap is rule 8.3's.
3. `onJoin(client, options)`: the creator's `onJoin` gets the create options. Parse. If the key is a member and connected → `duplicate`. If the key is not a member (or its member is leaving) and the room has `MAX_PLAYERS` members that are not leaving → `full`. If the key is a member and not connected (dropped, inside its window) → takeover: the session maps to this client, `connected` true, `lastSeq` reset to 0, no engine intent; the old connection's reconnection window is void from then on: if the old client reconnects, it is closed with `ERR.duplicate` and holds no seat. Otherwise queue `join { playerId, name, record: null }` (the engine restores a record from `absent`, so the host's save restores every saved player by key).
4. A 5th player is refused with `ERR.full` (rule 8.3), also while a dropped seat's window is open; a takeover of a dropped seat is never refused as full. An unknown code gets `522`, `room "<code>" not found`.
5. A room keeps a record of at most `MAX_KNOWN_KEYS` player keys (present members plus `absent` records), so its memory and its snapshots stay bounded. A join with a key the farm has no record of, when that many are known, is refused with `ERR.full`. The room's last-seen table holds only keys that have an absent record.

### 9. Client to server messages

| Type | Payload | Who | Server action |
|---|---|---|---|
| `act` | `{ seq: number; action: LocalAction; tile?: number }` | any member | rule 9.2 |
| `requestSave` | `{}` (ignored) | host | reply `snapshot` with reason `request`; ignored from a guest |

1. `parseActMessage(v: unknown): ActMessage | null`: object; `seq` safe integer 1..`MAX_SEQ`; `action` object whose `type` is one of `LOCAL_ACTION_TYPES` = `move, selectSlot, moveItem, useItem, harvest, buy, ship, sleep, wake` and whose fields are in the game.md rule 15.1 ranges (`move` dx, dy ∈ {-1,0,1} and `run` a boolean; `selectSlot` slot 0..7; `moveItem` from, to 0..23; `useItem`, `harvest` tx 0..39, ty 0..27; `buy` item a `SeedId`, count 1..99; `ship` slot 0..23, count 1..99; all integers; `tx` is now 0..95 and `ty` 0..63, and the action types and their fields have grown: `LOCAL_ACTION_TYPES` and `parseAction` in `messages.ts`). Returns a fresh object with only the known fields (any `t`, `playerId` or extra field is dropped).
2. Per message, in order: (a) the connection's rate limiter (rule 9.4) refuses → drop; (b) `parseActMessage` null → drop; (c) `seq` ≤ the connection's last received seq → drop; (d) build `toIntent(action, playerId, t)` and queue it. Dropped messages with a readable integer `seq` above the last received are still queued as `{ seq, intent: null }` so the ack passes them. A queue entry is `{ seq, intent }`.
3. The server registers `onMessage('*', ...)` so unknown types are dropped quietly and count toward the rate limit.
4. Rate limiter (pure, `farm-server/src/rate-limit.ts`): `allow(limiter, nowMs): boolean`, fixed windows of `RATE_WINDOW_MS` starting at the first message; the 31st message inside one window is refused. No disconnect.
5. Rejections by the engine (reach, energy, gold, ...) come back only to the sender as a `rejected` event (rule 10.1). A rejected or dropped act still counts as processed for the ack.
6. **The last move wins.** A `move` is state, not an event, so the limiter must not lose the newest one. When the limiter refuses a message of type `act` that `parseActMessage` accepts as a `move` whose `seq` is above the connection's last received, the room keeps that vector as the connection's deferred move; it replaces an older deferred move, and the `{ seq, intent: null }` entry of rule 9.2 is still queued. An accepted `move` on that connection clears the deferred move; so do a drop, a takeover and a leave of that member. At the start of every step call, each deferred move is appended to the queue as a server-made entry `{ seq: 0, intent }` (a `move` intent for that player) and cleared; the room adds at most one such entry per connection per step call. So within one step after a burst, the player's move vector on the server equals the last vector that client sent. Reason: without this a refused `move { dx: 0, dy: 0 }` left the player walking until the next key press (found in the Chrome review, 2026-12-19).
7. **The tile of a move.** With a `move` the client also sends `tile`: the index of the tile its own predicted player stands on or is stepping to at that moment. `parseActMessage` keeps it for a `move` only, and refuses the message if it is not an integer 0..`MAP_W * MAP_H - 1`. It is a claim, used only by rule 9.8; without it the move works as before. A deferred move (rule 9.6) carries no tile.
8. **A late stop or turn** (user decision, 2026-12-26). A `move` reaches the server a round trip after the moment the player saw, so the player may have begun a step the move was meant to prevent. Before the intents of game time `t` run, a `move` with a `tile` that stops the player or points another way than the step takes that step back (`stepBack`, game.md rule 6.12) if: the step in progress left exactly `tile`; it has run for at most `STEP_BACK_MS` game ms at the player's pace; the tile is not blocked (game.md rule 6.3, objects and fixtures included); the player made no intent other than a move since the step began; and the player's last step taken back was not from the same tile less than `STEP_BACK_AGAIN_MS` ago. The move then applies at `t`. Otherwise the step is finished. A step's `backs` (`{ t, playerId, tile }`) and its intents together replay to the same state. The prediction (rule 13.3) keeps the `tile` of a pending move and takes the step back by the same function, so patches between the key release and its ack show no correction. A client that lies gains only the stop a perfectly timed client gets, never distance. N-AC-37 [unit, playtest]: a stop or turn that arrives 60, 150 or 200 ms after the centre ends on the tile the client predicted, with no correction; later than `STEP_BACK_MS` it walks one more tile; a false `tile`, a tile taken since, or an action in between takes nothing back; in the browser with a 100 ms round trip, a stop near a centre ends there on both pages.

### 10. Server to client messages

| Type | Payload | To |
|---|---|---|
| `events` | `{ t: number; events: GameEvent[] }` | each connected member, after each step with events for it |
| `snapshot` | `{ reason: 'dayEnd' \| 'interval' \| 'request' \| 'reconnect'; save: FarmSave }` | host only |
| `ended` | `{ reason: 'hostLeft' \| 'serverError' \| 'worldLost' }` | everyone, just before the room disconnects |

1. `events`: `t` is the server time after the step; `events` is the step's engine events in order, minus `rejected` events whose `playerId` is not the receiver's key. An empty list is not sent.
2. Client validators: `parseEventsMessage`, `parseSnapshotMessage`, `parseEndedMessage` return null on a wrong shape. A snapshot is stored only if `fromSave(save)` is non-null.

### 11. Protocol version

`PROTOCOL_VERSION` is sent as `v` in create and join options (`ACCOUNT_PROTOCOL_VERSION`, 54, by a signed-in client). Raise both whenever client and server would disagree about the rules, as grid movement and running did. A mismatch is refused with `ERR.version`. The client shows reason `version` (rule 14).

### 12. Session interface (`src/farm/protocol/session.ts`, types only)

```ts
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never
/** Every intent except join and leave, without t and playerId. */
export type LocalAction = DistributiveOmit<Exclude<Intent, JoinIntent | LeaveIntent>, 't' | 'playerId'>
export type SessionPhase = 'connecting' | 'waking' | 'running' | 'reconnecting' | 'ended' | 'error'
export type StatusReason =
  | 'waking' | 'reconnecting' | 'full' | 'notFound' | 'version' | 'badSave' | 'duplicate'
  | 'timeout' | 'lost' | 'hostLeft' | 'serverShutdown' | 'serverError' | 'unknown'
export interface SessionPlayer { id: string; name: string; connected: boolean; isHost: boolean; isLocal: boolean }
export interface SessionStatus {
  phase: SessionPhase
  /** Room code in co-op once known; null in solo. */ roomCode: string | null
  /** Present players, ascending id. */ players: readonly SessionPlayer[]
  /** Machine reason, or null. */ reasonCode: StatusReason | null
  /** User-facing text of reasonCode (rule 14), or null. */ reason: string | null
  /** Date.now() ms when this browser last wrote its save, or null. */ savedAt: number | null
  isHost: boolean
  /** True in phase 'error': the UI may offer Retry (call the factory again). */ canRetry: boolean
}
```

```ts
export interface FarmSession {
  readonly mode: 'solo' | 'coop'
  /** The local player's id (the stable player key). */
  readonly playerId: string
  /** Current state to draw; callers never mutate it. In co-op the local player is predicted. */
  state(): FarmState
  /** Queue an action of the local player; the session adds `t` and `playerId`. */
  send(action: LocalAction): void
  /** Advance to real time `nowMs`; returns the engine events since the last call. */
  frame(nowMs: number): readonly GameEvent[]
  /** Lifecycle and connection status for the HUD. */
  status(): SessionStatus
  /** Stop loops, close sockets, flush the save. Idempotent. */
  dispose(): void
}
```

Co-op factory (`src/farm/net/coop-session.ts`):

```ts
export interface CoopOptions {
  url: string; playerId: string; name: string
  role: { kind: 'host'; save: FarmSave | null } | { kind: 'guest'; code: string }
  storeSave(save: FarmSave): void          // host only; the UI writes its one save
  now?(): number                           // real ms, default performance.now
  wallNow?(): number                       // default Date.now, for savedAt
  connect?(url: string): RoomConnector     // test seam; default wraps @colyseus/sdk
}
export function createCoopSession(options: CoopOptions): FarmSession
```

Co-op behaviour:
1. `state()` before the first decoded state is `createFarm(0)` (no players). After, it is `buildFarmState(room.state)` with the local player's `x, y, facing, moveX, moveY, run` replaced by the prediction (rule 13.2) and each remote player's `x, y, facing` by interpolation (rule 13.4). It is rebuilt at most once per `frame` call and is the same object between calls.
2. `send(action)`: dropped unless phase is `running`. A `move` (0,0) right after another (0,0) is dropped; a repeated direction is sent, because the second one starts the walk (game.md rule 6.6). Otherwise `seq += 1`, `room.send('act', { seq, action })`; a `move` also becomes a pending move `{ seq, dx, dy, run, ct: serverNow(now()) }`.
3. `frame(nowMs)`: drives the connection machine (`tick`), returns all `events` received since the last call (in order) and clears them.
4. The phase becomes `running` only when the local player is in `room.state.players`.
5. `dispose()`: first call only. Host in `running`: send `requestSave`, then `room.leave()` when that snapshot is stored or after `SAVE_FLUSH_TIMEOUT_MS`. Guest: `room.leave()` at once. Phase becomes `ended`, reason null. Late connect results are left at once.
6. Host: every valid `snapshot` is passed to `storeSave` and sets `savedAt = wallNow()`. Guests never store and keep `savedAt` null.
7. Solo sessions implement the same interface with `mode: 'solo'`, `roomCode: null`, phase `running` (owner: UI spec).

### 13. Server step, prediction and interpolation

1. **Server step** (pure core in `farm-server/src/step.ts`). The room keeps `baseReal` (real ms at create), `baseGame` (`state.time` at create) and `timeScale`. Each step at real `now`: `target = baseGame + floorTick((now - baseReal) * timeScale)`; if `target - state.time > MAX_CATCHUP_MS * timeScale`, set `target = state.time + MAX_CATCHUP_MS * timeScale` and re-base (`baseReal = now`, `baseGame = target`). If `target <= state.time`, keep the queue and stop. Otherwise drain the queue; every non-null intent gets `t` = the game time at which its message arrived (the same mapping, floored to a tick), kept in queue order and inside `state.time .. target - TICK_MS`; an intent the server made itself gets the `t` of the one before it, or `state.time`; keep those that pass `isIntent`; `events = advance(state, intents, target)`; set each member's `lastSeq` to the highest drained seq of its connection; `applyToSchema`; send `events` (rule 10.1); if `events` holds `dayEnded`, send `snapshot` `dayEnd`; if `now - lastSnapshot >= SNAPSHOT_INTERVAL_MS`, send `snapshot` `interval`. If `advance` throws: broadcast `ended { reason: 'serverError' }` and disconnect. `timeScale` = option, else env `FARM_TIME_SCALE` (integer 1..`MAX_TIME_SCALE`), else 1; it is synced as `timeScale`.
   **13.1b. The patch goes out with the step.** Each step callback ends with `broadcastPatch()`; Colyseus has no patch timer of its own here. With two 50 ms timers the patch timer always fired just before the step, so every result waited a whole extra interval (measured 2026-12-26 without a network: action to synced state 78 ms on average, 30 ms after the change). N-AC-38 [unit]: the patch of a step reaches a client less than half a `SIM_INTERVAL_MS` after that step's `events`.
2. **Server clock (client)** (`src/farm/net/clock.ts`): `observe(clock, serverTime, nowMs)` stores the latest pair; `serverNow(clock, nowMs) = max(lastReturned, floorTick(serverTime + min((nowMs - receivedAt) * timeScale, MAX_EXTRAPOLATE_MS * timeScale)))`; never decreases.
3. **Prediction** (`src/farm/net/predict.ts`): `predictLocal(base: Player, pending: readonly PendingMove[], fromTime: number, toTime: number, others: readonly Player[] = []): Player`. `others` are the other players at their last synced (not interpolated) state: they are copied into the scratch state and keep walking there, so blocking is predicted too. If `base.asleep`, return a copy of `base`. Else build the scratch state `{ seed: 0, time: fromTime, clockMs: 0, year: 1, season: 'spring', day: 1, gold: 0, rng: 0, plots: {}, bin: [], players: { [base.id]: copy(base) }, absent: {} }`; turn each pending move (seq order) into `move { t_i, playerId: base.id, dx, dy }` with `t_i = max(ct_i, t_(i-1), fromTime)`; `until = max(toTime, applyTime(t_last) + TICK_MS)`; if `until > fromTime`, call the engine `advance(scratch, moves, until)`; return the scratch player. On each patch: `base` = the server's local player, `fromTime` = `time`; pending moves with `seq <= lastSeq`, or older than `PENDING_TTL_MS` real ms, are removed. Every frame: `predicted = predictLocal(base, pending, fromTime, serverNow(now))`. The scratch state now also takes the parts of the farm that block or change movement (`PredictFarm` in `predict.ts`).
4. **Correction**: on each patch, `offset = displayed - predicted` per axis, both taken **at the patch's arrival**: `displayed` is what a frame drawn at that moment, before the patch is applied, would show (the old prediction plus what is left of the old offset), and `predicted` is the new prediction. If `max(|ox|, |oy|) > SNAP_UNITS`, the offset is 0 (snap). Otherwise it decays, with `elapsed` counted from the patch's arrival (changed 2026-12-25: measured from the position of the last frame, the walk since that frame counted as an error on every patch, so at a low frame rate the player was shown up to a tile behind and crept for seconds after stopping): `decay(o, elapsed) = sign(o) * Math.floor(|o| * max(0, CORRECTION_MS - elapsed) / CORRECTION_MS)` (0, never -0). Displayed = predicted + decayed offset, never past the predicted claimed centre in the facing direction, so the target tile does not jump ahead. Because of that limit, a step the server refused (another player claimed the tile first) or never received (lost in a reconnect) does not ease along the facing direction: on that patch the player is drawn on the predicted claimed centre at once.
5. **Interpolation** (`src/farm/net/interpolate.ts`): per remote player a buffer of samples `{ time, x, y, facing }` pushed on each patch (`time` = synced `time`), keeping the last `INTERP_BUFFER_MS` of server time and at most `MAX_INTERP_SAMPLES`. `sampleAt(buffer, renderTime)` with `renderTime = serverNow(now) - INTERP_DELAY_MS * timeScale`: before the first sample → first; at or after the last → last; else between `a.time <= renderTime < b.time`: if `max(|b.x-a.x|, |b.y-a.y|) > TELEPORT_UNITS` → `b`; else `x = a.x + Math.trunc((b.x - a.x) * (renderTime - a.time) / (b.time - a.time))`, same for y, `facing = a.facing`. A player who leaves loses its buffer.

Worked examples (spawn 0 is (4500, 5500); row 5 is path, so moving right is free):

| Case | Input | Output |
|---|---|---|
| Predict | base x 4500 facing right, move 0; pending seq 7 dx 1 ct 1020; from 1000 to 1100 | ticks 1000, 1010 idle; move applies at tick 1020 (40 units at once); 8 ticks × 40 → x 4860 |
| Predict, acked | base x 4500 facing right, moveX 1, no pending, 1000 → 1100 | 10 ticks → x 4900 |
| Predict, future move | base facing right, moveX 0; pending ct 1100; 1000 → 1100 | until raised to 1110; start and 1 tick → x 4580 |
| Correction | displayed 4820; patch time 1100, x 4700, moveX 1, lastSeq 7 | offset 120; at +75 ms offset 60, predicted 4980 (serverNow 1170), displayed 5040; at +150 ms offset 0 |
| Snap | displayed 4820; patch puts the player at 3300 (a day-end respawn elsewhere) | offset 1520 > 1000 → displayed = predicted |
| Interpolate | a {1000, x 4500}, b {1050, x 4700}; renderTime 1020 | x 4580, facing a.facing |
| Teleport | a {1000, x 9000}, b {1050, x 4500}; renderTime 1020 | b |
| Edges | samples at 1000 and 1050; renderTime 990 / 1060 | first / last |

### 14. Connection state machine (`src/farm/net/connection.ts`, pure)

```ts
export type ConnPhase = 'idle' | 'connecting' | 'waking' | 'running' | 'reconnecting' | 'ended' | 'error'
export interface ConnState { phase: ConnPhase; since: number; attempt: number; inFlight: boolean; retryAt: number | null; reason: StatusReason | null }
export type ConnError = { kind: 'unreachable' } | { kind: 'full' | 'notFound' | 'version' | 'badSave' | 'duplicate' | 'unknown' }
export type ConnInput =
  | { type: 'start'; now: number } | { type: 'tick'; now: number }
  | { type: 'succeeded'; now: number } | { type: 'failed'; now: number; error: ConnError }
  | { type: 'dropped'; now: number } | { type: 'ended'; now: number; reason: StatusReason | null }
export function stepConn(s: ConnState, input: ConnInput): { state: ConnState; effect: 'attempt' | 'reconnect' | null }
export function classifyError(e: unknown): ConnError
```

| From | Input | To, effect |
|---|---|---|
| `idle` | `start` | `connecting`, since now, attempt 1, inFlight, effect `attempt` |
| `connecting` | `tick`, `now - since >= WAKING_AFTER_MS` | `waking`, reason `waking` |
| `connecting`, `waking` | `succeeded` | `running`, reason null |
| `connecting`, `waking` | `failed` unreachable, `now + delay - since < CONNECT_TIMEOUT_MS` | same phase, inFlight false, `retryAt = now + delay`, `delay = RETRY_DELAYS_MS[min(attempt - 1, 3)]` |
| `connecting`, `waking` | `failed` unreachable otherwise | `error`, reason `timeout` |
| `connecting`, `waking` | `failed` other kind | `error`, reason = kind |
| `connecting`, `waking` | `tick`, `retryAt <= now` | attempt + 1, inFlight, retryAt null, effect `attempt` |
| `connecting`, `waking` | `tick`, `now - since >= CONNECT_TIMEOUT_MS` | `error`, reason `timeout` |
| `running` | `dropped` | `reconnecting`, since now, attempt 1, inFlight, reason `reconnecting`, effect `reconnect` |
| `reconnecting` | `succeeded` | `running`, reason null |
| `reconnecting` | `failed` unreachable, `now + delay - since < RECONNECT_GIVE_UP_MS` | retryAt as above |
| `reconnecting` | `failed` otherwise, or `tick` with `now - since >= RECONNECT_GIVE_UP_MS` | `error`, reason `lost` |
| `reconnecting` | `tick`, `retryAt <= now` | attempt + 1, inFlight, effect `reconnect` |
| any but `ended` | `ended` | `ended`, reason given |
| `ended`, `error` | anything | unchanged, effect null |

1. The wrapper fails an attempt that has not settled after `ATTEMPT_TIMEOUT_MS` with `unreachable`; a result that arrives when the machine is not waiting for it is left at once.
2. `classifyError`: an object with numeric `code` 522 and a `message` containing `locked` → `full`, containing `not found` → `notFound`; codes `ERR.version`, `ERR.badSave`, `ERR.duplicate`, `ERR.full` → that kind; other 4100..4199 codes → `unknown`; no numeric `code`, code 0, or code 500..599 other than 522 → `unreachable`; anything else → `unknown`.
3. Drops: the client turns off SDK auto-reconnect (`room.reconnection.enabled = false`) and keeps `room.reconnectionToken`. A socket close after an `ended` message → `ended` with that reason; close code 4001 → `ended`, `serverShutdown`; close code `ERR.duplicate` (4103, another tab took the seat) → `ended`, `duplicate`, no reconnect; a close the client started → `ended`, null; any other close → `dropped`; the effect `reconnect` calls `client.reconnect(token, FarmRoomState)`.
4. User texts (`REASON_TEXT` in `src/farm/net/connection.ts`):

| Reason | Text |
|---|---|
| `waking` | Waking the farm server. This can take a minute. |
| `reconnecting` | Connection lost. Reconnecting… |
| `full` | That farm is full (4 of 4). |
| `notFound` | No farm has that code. Check it and try again. |
| `version` | This page is out of date. Reload it to play co-op. |
| `badSave` | Your save could not be opened for co-op. |
| `duplicate` | You are already on this farm in another tab. |
| `timeout` | The farm server did not answer. Try again in a minute. |
| `lost` | The connection to the farm was lost. |
| `hostLeft` | The host left, so the farm closed. |
| `serverShutdown` | The farm server restarted. |
| `serverError` | The farm closed after a server error. |
| `unknown` | Something went wrong joining the farm. |

### 15. Drops, reconnect and leaving (server)

1. `onDrop(client)`: member `connected` false; queue `move { dx: 0, dy: 0 }` if the player is awake; `await this.allowReconnection(client, RECONNECT_WINDOW_S)`. Success: `connected` true, connection counters kept; the host also gets `snapshot` `reconnect`. Expiry (rejects): if the key was not taken over (rule 8.3), run rule 15.2 for it.
2. Leave of a guest (consented `onLeave`, or expiry): queue `leave` for its key; remove the member after the step that applies it. Its record goes to `absent`, so it is in later snapshots.
3. Leave of the host (consented, or expiry): broadcast `ended { reason: 'hostLeft' }`, then `this.disconnect()`. The room is gone; its code then gets `notFound`.
4. Snapshots: `pruneSave(save, keep: readonly string[], max): FarmSave` (protocol, pure) keeps the records whose id is in the first `max` entries of `keep`, in the save's id order. `keep` = present keys ascending, then the host, then absent keys by the room's last-seen real time (latest first), then the rest ascending. Snapshot = `pruneSave(toSave(state), keep, MAX_SAVE_RECORDS)`.
5. Server shutdown closes clients with 4001 (Colyseus); no snapshot is sent (the last periodic one stands). The production host shuts down in this order, so that the 4001 close frame reaches every browser through the gateway: the farm server and the relay first, the gateway last (site.md rule 5).

### 16. Server entry points (`farm-server/src/`)

```ts
export interface FarmServerOptions {
  port: number; host?: string; timeScale?: number; now?: () => number
  reconnectWindowS?: number; snapshotIntervalMs?: number; recordLog?: boolean
}
export interface FarmServer {
  port: number
  close(): Promise<void>                    // gracefullyShutdown(false)
  inspect(code: string): { state: FarmState; log: readonly Intent[]; hostId: string } | null // log only with recordLog
}
export function startFarmServer(options: FarmServerOptions): Promise<FarmServer>
```

1. `index.ts`: port from `PORT`, default `DEFAULT_FARM_PORT`; closes on SIGINT and SIGTERM.
2. `host.ts` (site.md rule 5): `startRelay({ port: 0 })`, `startFarmServer({ port: 0, host: '127.0.0.1' })`, `startGateway({ port: Number(process.env.PORT ?? 8787), relayPort, farmPort })`; closes all three on SIGTERM.
3. `recordLog`: every intent passed to `advance`, in order, with its `t`.

## Acceptance criteria

Protocol (pure)
- N-AC-1 [unit] Code tables are bijective over their ids, include `brindlehusk` and `brindlehuskSeed` at the rule-5 codes, and decoders return undefined for unknown codes without throwing.
- N-AC-2 [unit] `makeRoomCode` with a fixed `randomInt` gives the expected code; 10000 draws match `^[A-HJ-NP-Z2-9]{6}$`; `normalizeRoomCode` matches the rule-4.2 examples and rejects I, O, 0, 1, length 5 and 7, and non-strings.
- N-AC-3 [unit] `makePlayerKey`, `isPlayerKey` and `loadOrCreatePlayerKey` keep a stored key, replace a malformed one, and survive a throwing storage; `cleanName` matches every rule-3.3 example.
- N-AC-4 [unit] `parseCreateOptions` and `parseJoinOptions` return `version` for v 0 and 2, `badOptions` for a non-object, a bad key, an empty or whitespace name, and `badSave` for a save that `fromSave` refuses or one over `MAX_SAVE_CHARS`; a valid one returns the cleaned name.
- N-AC-5 [unit] `parseActMessage` accepts one example of each action type (`LOCAL_ACTION_TYPES`), rejects `join` and `leave`, each out-of-range or non-integer field, seq 0, `MAX_SEQ + 1`, 1.5, and strips `t`, `playerId` and extra fields.
- N-AC-6 [unit] `toIntent` of every parsed action passes the engine `isIntent`.
- N-AC-7 [unit] Converter round trip of rule 7.3 for a state with 3 players, 20 plots (each crop, withered, watered), a 3-entry bin and a full inventory; a second `applyToSchema` of the same state records no change; a removed player and a removed bin entry are deleted.
- N-AC-8 [unit] `pruneSave` keeps present players and the host, then the most recently seen, up to 8, in id order; the result passes `fromSave`.
- N-AC-9 [unit] `parseEventsMessage`, `parseSnapshotMessage`, `parseEndedMessage` reject wrong shapes.

Server
- N-AC-10 [unit] Step core: with an injected clock, a step 50 ms after create advances 50 game ms; a 2 s stall advances `MAX_CATCHUP_MS` and re-bases; time scale 10 advances 500 ms per step; drained intents carry `t` = their arrival time inside the step, in order; for random key sequences and any constant latency the server ends on the same tile and facing as the player saw; a step with `target <= time` keeps the queue.
- N-AC-11 [unit] Rate limiter: 30 messages in a window pass, the 31st is refused, the next window passes again.
- N-AC-12 [unit] Server with an SDK client: a create with v 2 fails with code 4100; a bad save fails with 4102; create without a save starts a farm with day 1 and the host present; create with a valid save restores gold, plots and the host's inventory by key.
- N-AC-13 [unit] Room code: the created room id matches the code regex; with `randomInt` forced to repeat a live code, the server redraws; after 20 collisions create fails with 4104; a private room is joinable by `joinById`.
- N-AC-14 [unit] Four clients join; a 5th gets 4106; `joinById('ZZZZZZ')` gets 522 with `not found`; a second connection with a connected key gets 4103. With 3 players, a guest drops and takes over, then a 4th key joins inside the window. A guest reloads (drop and takeover) 3 times inside the window. With 4 players, a dropped one takes over, and is still a connected member after the old window ends.
- N-AC-15 [unit] An `act` with a bad field, an unknown message type and the 31st message in a window change nothing; `lastSeq` still passes their seq; a guest's `requestSave` gets no reply.
- N-AC-16 [unit] Two SDK clients in one room: B sees A's `x` change after A sends `move { dx: 1, dy: 0 }`; after A hoes (4,6), selects slot 2 and uses it on (4,6), B's state has plot `'580'` with crop code 1; A's out-of-reach `useItem` gives A a `rejected` event and B none.
- N-AC-17 [unit] With `recordLog`, after a session with two players, at least one day end and every action type, `hashState(replay(seed, log, state.time).state)` equals `hashState(inspect(code).state)`.
- N-AC-18 [unit] Day-end snapshot: host and guest sleep at the door; the host gets `snapshot` `dayEnd` with day 2; `fromSave` of it is non-null and `toSave(fromSave(s))` deep-equals `s`; an interval snapshot arrives after `snapshotIntervalMs`; `requestSave` replies `request`.
- N-AC-19 [unit] Reconnect inside the window (socket terminated, `client.reconnect(token)` within `reconnectWindowS`): the session id and the engine player are kept, `connected` goes false then true, the player stopped moving.
- N-AC-20 [unit] Reconnect outside the window: the other client gets `playerLeft`; the key's record is in `absent`; a later join with that key restores it (`restored` true).
- N-AC-21 [unit] Host leaving (consented, and by an expired window): the guest gets `ended { reason: 'hostLeft' }`, its socket closes, and `joinById` of the code then gets `not found`.

Net (pure)
- N-AC-22 [unit] `resolveFarmUrl` matches the rule-1.3 examples.
- N-AC-23 [unit] `serverNow` extrapolates, caps at `MAX_EXTRAPOLATE_MS`, is tick-floored and never decreases.
- N-AC-24 [unit] `predictLocal` and the correction match every prediction row of the rule-13 table; an asleep base is returned unchanged; acked and expired pending moves are removed.
- N-AC-25 [unit] `sampleAt` matches the interpolation, teleport and edge rows; the buffer keeps at most 32 samples and 1000 ms.
- N-AC-26 [unit] `stepConn` follows every row of the rule-14 table, including waking at 4000 ms, the delays 1000, 2000, 4000, 8000, 8000, error `timeout` at 120000 ms, error `lost` after 30000 ms of reconnecting; `classifyError` maps the rule-14.2 cases.
- N-AC-27 [unit] Co-op session with a fake connector: `state()` is `createFarm(0)` before state; phase turns `running` only when the local player appears; `send` drops actions outside `running` and a repeated `move` (0,0), numbers seq from 1; `frame` returns received events once, in order; `rejected` events reach only their player; the host's snapshots call `storeSave` and set `savedAt`; `dispose` is idempotent and, for the host, sends `requestSave` before leaving.
- N-AC-28 [unit] Close handling: a close after `ended` gives phase `ended` with its reason; close 4001 gives `serverShutdown`; another close gives `reconnecting`.

Browser
- N-AC-31 [unit] After a takeover, the old client's reconnect with its saved token is closed with 4103; the room has one client for that key, the new client still plays, and the seat count is unchanged.
- N-AC-32 [unit] With `MAX_KNOWN_KEYS` keys known to a room (present plus absent), a join with a new key fails with 4106, a join with a known absent key succeeds, and `classifyError` maps 4106 to `full`. Joining and leaving with 40 new keys never grows the room's last-seen table or `absent` past the cap.
- N-AC-33 [unit] Rule 9.6, against a real room: a client sends `move { dx: 1, dy: 0 }` and then enough other valid acts to use up one rate window, then `move { dx: 0, dy: 0 }`, which the limiter refuses; after the next steps the player's `moveX` is 0 and its `x` stops changing. A refused `move` followed, before the next step, by an accepted `move { dx: 0, dy: 1 }` leaves `moveX` 0 and `moveY` 1 (the accepted one is newer). A refused act that is not a `move` changes nothing.
- N-AC-29 [playtest] Two separate visible pages on the dev site and a local farm server: page A hosts and shows a code; page B joins with it; each page sees the other player move and a tile planted by the other; screenshot of both; no console errors.
- N-AC-30 [playtest] With the farm server stopped, the co-op screen shows the waking text after 4 s and the timeout error with Retry within `CONNECT_TIMEOUT_MS` (shortened by a test option).

## Task breakdown

Tests co-located; each task also runs `npm run typecheck`.

- [x] FP1 Types and stubs: constants, code tables, schema, message and option types, `ERR`, session types, every function typed with throwing bodies | `src/farm/protocol/{constants,codes,schema,messages,identity,convert,session,index}.ts` | covers: API surface | check: `npm run typecheck` | opus
- [x] FP2 Code tables, room codes, player key, names | `codes.ts`, `identity.ts` + tests | covers: N-AC-1..3 | check: `npx vitest run src/farm/protocol/codes.test.ts src/farm/protocol/identity.test.ts` | opus
- [x] FP3 Option and message validators, `toIntent`, `pruneSave` | `messages.ts` + test | covers: N-AC-4..6, 8, 9 | check: `npx vitest run src/farm/protocol/messages.test.ts` | opus
- [x] FP4 Converters and `roomMembers` | `convert.ts` + test | covers: N-AC-7 | check: `npx vitest run src/farm/protocol/convert.test.ts` | opus
- [x] FS1 Step core and rate limiter (pure) | `farm-server/src/{step,rate-limit}.ts` + tests | covers: N-AC-10, 11 | check: `npx vitest run farm-server/src/step.test.ts farm-server/src/rate-limit.test.ts` | sonnet
- [x] FS2 Room create and join, `startFarmServer`, `index.ts` | `room.ts`, `server.ts`, `index.ts` + `room-join.test.ts` | covers: N-AC-12..14 | check: `npx vitest run farm-server/src/room-join.test.ts` | sonnet
- [x] FS3 Actions, sim loop, events, ack, two clients, replay hash | `room.ts` + `room-play.test.ts` | covers: N-AC-15..17 | check: `npx vitest run farm-server/src/room-play.test.ts` | sonnet
- [x] FS4 Snapshots and host leaving | `room.ts` + `room-save.test.ts` | covers: N-AC-18, 21 | check: `npx vitest run farm-server/src/room-save.test.ts` | sonnet
- [x] FS5 Drops, reconnect, takeover | `room.ts` + `room-reconnect.test.ts` | covers: N-AC-19, 20 | check: `npx vitest run farm-server/src/room-reconnect.test.ts` | sonnet
- [x] FS6 Production host entry | `host.ts` + `host.test.ts` (relay frame at `/`, farm create at `/farm`) | covers: site.md ST-AC-8 | check: `npx vitest run farm-server/src/host.test.ts` | sonnet
- [x] FN1 URL, server clock, interpolation | `src/farm/net/{url,clock,interpolate}.ts` + tests | covers: N-AC-22, 23, 25 | check: `npx vitest run src/farm/net/url.test.ts src/farm/net/clock.test.ts src/farm/net/interpolate.test.ts` | sonnet
- [x] FN2 Prediction and correction | `predict.ts` + test | covers: N-AC-24 | check: `npx vitest run src/farm/net/predict.test.ts` | sonnet
- [x] FN3 Connection machine, error classes, reason texts | `connection.ts` + test | covers: N-AC-26 | check: `npx vitest run src/farm/net/connection.test.ts` | sonnet
- [x] FN4 SDK wrapper and co-op session | `colyseus-client.ts`, `coop-session.ts` + `coop-session.test.ts` (fake connector) | covers: N-AC-27, 28 | check: `npx vitest run src/farm/net/coop-session.test.ts` | sonnet
- [x] FS7 Review fixes: void reconnect after takeover, known-keys cap, host shutdown order | `room.ts`, `host.ts`, `src/farm/net/connection.ts`, `ERR.full` + tests | covers: N-AC-31, 32, site.md ST-AC-11 | check: `npx vitest run farm-server src/farm/net` | sonnet
- [x] FS8 The last move wins under the rate limit (rule 9.6) | `farm-server/src/room.ts`, `room-rate.test.ts` | covers: N-AC-33 | check: `npx vitest run farm-server` | sonnet
- [x] FN5 Co-op browser playtest (after the UI exists) | `playtest/farm-coop.mjs` | covers: N-AC-29, 30 | check: `node playtest/farm-coop.mjs` | sonnet

## Assumptions

1. Player keys are not secrets: they appear in synced state and events. A peer could take over a dropped player's seat with its key (rule 8.3). Accepted: co-op among friends. Not so for accounts: their keys work only with a valid token (accounts.md rule 4).
2. An action applies one-way latency after the key press and shows up to one step later. Prediction hides this for movement only. Because `t` is the arrival time, only a change in latency between two keys moves them apart: a key released within that change of a tile centre can then end one tile further on the server, and the player slides there (changed 2026-12-19 for grid movement).
3. A guest brings nothing into the host's farm: its record comes from the host's save by key, else a starter kit. A guest's own solo save is never touched.
4. All players see all inventories (the schema is not filtered).
5. A takeover while the room holds 4 members including the dropped one succeeds: the player cap counts members, not Colyseus's reserved seats.
6. Retry after `error` repeats the original create or join; a host retry makes a new room code.
7. One farm server per process (`matchMaker` is a process singleton), so tests start one at a time.
8. A held Space or E (ui.md rule 7.9) is plain `act` messages, at most one per `ACTION_REPEAT_MIN_MS` (125 ms, 8 a second) plus moves, so it stays inside `RATE_LIMIT_MESSAGES` per `RATE_WINDOW_MS`; the server neither knows nor checks that a key is held.

## Out of scope

Public room lists, matchmaking by skill, chat, kicking, host migration, spectators, per-player state filtering, CORS allow-lists, a solo session implementation (UI spec), and anything game.md lists as out of scope.

## Open questions

1. `setPrivate(true)` rooms joinable by `joinById`, `onMessage('*')`, `t.int8()`, `t.float64()` and `t.array(SchemaClass)` were not exercised by the spike; FS2/FS3 tests check them, and the builder reports if any fails.
2. The exact error the SDK throws when matchmaking HTTP fails or hangs (Render waking) is unverified; rule 14.2 treats a missing or 5xx code as unreachable. FN4 should record the real shape.
3. Whether an open WebSocket with Colyseus pings counts as inbound traffic for Render's 15-minute idle rule is unknown.
4. Resolved at sign-off: prediction runs the engine `advance` on a one-player scratch state (rule 13.3). The engine API is frozen and stays as it is.
5. Resolved at sign-off: `playtest/farm-coop.mjs` (FN5) belongs to the farm-playtest agent; the solo `FarmSession` belongs to the UI session group (ui.md). Owners are listed in [PLAN.md](PLAN.md).

## Appendix: Colyseus facts (verified on this machine by `playtest/out/colyseus-spike/spike.ts`)

| Fact | Detail |
|---|---|
| Pins | `@colyseus/core@0.18.30`, `@colyseus/schema@5.0.53`, `@colyseus/ws-transport@0.18.5`, `@colyseus/sdk@0.18.10`; prebuilt `.mjs`, run by Node 24 type stripping |
| Schema | `schema({ ... }, 'Name')`, `t.ref`, `t.map`, `t.array('uint8')`, `t.boolean()`, `t.string()`; `SchemaType<typeof X>`; every numeric field needs `.default()` (else undefined, NaN); `new X({...})` takes init props |
| Server | `new Server({ transport: new WebSocketTransport({ maxPayload }), greet: false })`, `define`, `await listen(port, host)`, port from `transport.server.address()`, `await gracefullyShutdown(false)`; default `maxPayload` 4096, bigger client messages close with 1009 |
| Room | `maxClients`; `this.roomId = code` only in `onCreate`; uniqueness needs `await matchMaker.getRoomById(code)` (else a duplicate silently joins); `throw new ServerError(code, msg)` in `onCreate`/`onJoin` gives the client `MatchMakeError` with that code; `onMessage`, `setSimulationInterval(cb, 50)`, `setPatchRate(50)` (default 50), `setPrivate(true)`, `client.send`, `broadcast` |
| Client | `new Client('http://host:port/farm')` keeps the pathname; `create('farm', opts, Schema)`, `joinById(code, opts, Schema)`; first state may not be decoded when they resolve: wait for `room.onStateChange.once`; `getStateCallbacks`, `onAdd`, `listen`, `onMessage`, `send`, `leave` |
| Sizes | 100 kB create options reach `onCreate` intact (no matchmaking body limit seen up to 12 MB); 100 kB server-to-client messages arrive intact |
| Errors | full room: 522 `room "<code>" is locked`; unknown code: 522 `room "<code>" not found` |
| Reconnect | unclean close → `onDrop(client, code)`; `await allowReconnection(client, s)` rejects on expiry, then `onLeave`; consented `leave()` → `onLeave`; `room.reconnectionToken` (`roomId:secret`), `client.reconnect(token, Schema)` keeps the session id; SDK auto-reconnect is on by default (`room.reconnection.enabled`) |
| CORS | matchmaking echoes the request `Origin`; override with `matchMaker.controller.getCorsHeaders` |
| Shutdown | clients closed with code 4001 |
