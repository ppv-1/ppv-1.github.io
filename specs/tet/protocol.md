# Protocol spec

Status: Phase 1 draft for sign-off. Engine contract: [engine.md](engine.md), [`src/tet/engine/types.ts`](../../src/tet/engine/types.ts).

## Purpose

Define the WebSocket protocol between the tet client and the Node `ws` relay for real-time 1v1 Versus, exactly enough that `src/tet/net/protocol.ts`, `server/` and the client can be written and tested independently.

## Scope

Rooms by code, the shared seed and start signal, relaying each player's input stream and attacks, the result, limits and validation. The server never simulates a game (D4).

## Definitions

| Term | Meaning |
|---|---|
| slot | A player's seat in a room: 0 (creator) or 1 (joiner). Fixed while connected |
| stream | A player's ordered `InputEvent` log (key events and garbage arrivals), in that player's game time |
| watermark `upTo` | Game time such that every event with `t < upTo` has been sent. The remote copy may advance to `upTo` |
| local game | The engine instance driven by this player's keys |
| remote game | The engine instance on the opponent's client that replays this player's stream for the mini view |
| frame | One JSON text WebSocket message |

## Rules

### 1. Transport

1. Server listens on `PORT` (env), default 8787. Client connects to `VITE_WS_URL`, default `ws://localhost:8787` (D9).
2. Every frame is one UTF-8 JSON object with a string `type`. Binary frames are invalid.
3. Shared code (`src/tet/net/protocol.ts`, `src/tet/engine/`) uses erasable syntax only and relative imports with `.ts` (D10). `protocol.ts` imports engine types with `import type`.

### 2. Room code

1. 6 characters from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (32 symbols, no I, O, 0, 1). Regex `^[A-HJ-NP-Z2-9]{6}$`.
2. Server draws each character with `crypto.randomInt(32)` and redraws on a collision with a live room.
3. `join` uppercases and trims the code before validation.

### 3. Room state machine

| Phase | Meaning | Entered when |
|---|---|---|
| `waiting` | 1 player in the room | `create`; or the other player left a `lobby` or `result` room |
| `lobby` | 2 players, choosing ready | Second player joins a `waiting` room |
| `countdown` | Seed sent, counting down `countdownMs` | Both players ready |
| `playing` | Both clients simulate | `countdownMs` after `start` was sent |
| `result` | A winner is known | `topOut`, leave, disconnect, stall or invalid stream during `countdown`/`playing` |

Transitions (server side):
1. `create` from a client with no room: new room, phase `waiting`, client in slot 0. Reply `room`.
2. `join` with a live code of a `waiting` room: client takes the free slot, phase `lobby`. Send `room` to both. Any other phase: `error room-full`. Unknown code: `error no-room`.
3. `ready { ready, handling }` in `lobby` or `result`: store the flag and handling, send `room` to both. When both are ready: draw `seed = crypto.randomInt(0, 2 ** 32)`, clear both ready flags and both stream counters, phase `countdown`, send `start` to both, start the countdown timer.
4. Countdown end: phase `playing` (no message). Each client starts its local game at game time 0 exactly `countdownMs` after it received `start`.
5. `topOut` from slot s in `countdown` or `playing`: winner = 1 - s, reason `topOut`. Send `result` to both, phase `result`.
6. Disconnect or `leave` in `countdown` or `playing`: the other player wins, reason `disconnect` or `leave`; send `result` to the remaining player; phase `result` then at once `waiting` with the remaining player (send `room`).
7. Disconnect or `leave` in `lobby` or `result`: remove the player; phase `waiting`; send `room` to the remaining player. In `waiting`: the room is deleted.
8. After `result`, both players may send `ready` again; rule 3 starts a rematch with a new seed. There is no other way out of `result` except leaving.
9. Only the first terminal condition counts; later `topOut` or disconnects in `result` do not change the result.

### 4. Version

`PROTOCOL_VERSION = 1`. The server sends `welcome { v: 1 }` on connect. `create` and `join` carry `v`. A different `v` gets `error bad-version` and the server closes with code 4001.

### 5. Messages

Engine types used: `InputEvent`, `HandlingSettings` from `src/tet/engine/types.ts` (rule 9 also uses `GameState`, `GameEvent`, `GarbageInputEvent`).

```ts
export type Slot = 0 | 1
export type RoomPhase = 'waiting' | 'lobby' | 'countdown' | 'playing' | 'result'
export type ResultReason = 'topOut' | 'leave' | 'disconnect' | 'stall' | 'invalid'
export type ErrorCode =
  | 'bad-message' | 'bad-version' | 'bad-phase' | 'no-room' | 'room-full'
  | 'server-full' | 'rate-limit' | 'already-in-room'

// Client -> server
export interface CreateMsg { type: 'create'; v: 1 }
export interface JoinMsg { type: 'join'; v: 1; code: string }
export interface ReadyMsg { type: 'ready'; ready: boolean; handling: HandlingSettings }
export interface InputsMsg { type: 'inputs'; seq: number; upTo: number; events: InputEvent[] }
export interface AttackMsg { type: 'attack'; t: number; lines: number }
export interface TopOutMsg { type: 'topOut'; t: number }
export interface LeaveMsg { type: 'leave' }
export type ClientMessage = CreateMsg | JoinMsg | ReadyMsg | InputsMsg | AttackMsg | TopOutMsg | LeaveMsg

// Server -> client
export interface WelcomeMsg { type: 'welcome'; v: 1 }
export interface PlayerInfo { ready: boolean }
export interface RoomMsg {
  type: 'room'; code: string; you: Slot; phase: RoomPhase
  players: [PlayerInfo | null, PlayerInfo | null] // index = slot, null = empty seat
}
export interface StartMsg {
  type: 'start'; seed: number; countdownMs: number
  handling: [HandlingSettings, HandlingSettings] // index = slot
}
export interface OpponentInputsMsg { type: 'opponentInputs'; seq: number; upTo: number; events: InputEvent[] }
export interface GarbageMsg { type: 'garbage'; lines: number }
export interface ResultMsg { type: 'result'; winner: Slot; reason: ResultReason }
export interface ErrorMsg { type: 'error'; code: ErrorCode; message: string }
export type ServerMessage =
  | WelcomeMsg | RoomMsg | StartMsg | OpponentInputsMsg | GarbageMsg | ResultMsg | ErrorMsg
```

`protocol.ts` also exports `PROTOCOL_VERSION`, the limits in rule 7 as constants, and two pure validators: `parseClientMessage(text: string): ClientMessage | null` and `parseServerMessage(text: string): ServerMessage | null`. Both return null for any broken rule-6 field rule or unknown `type`, and ignore extra fields.

### 6. Validation and the server's response

| Message | Allowed phases | Field rules |
|---|---|---|
| `create` | no room | `v === 1` |
| `join` | no room | `v === 1`; `code` string, matches rule 2 after uppercase/trim |
| `ready` | `lobby`, `result` | `ready` boolean; `handling.das` integer 0..500, `arr` integer 0..200, `sdf` integer 1..40 or `'instant'` |
| `inputs` | `countdown`, `playing` | `seq` = previous + 1 (first is 0 after each `start`); `upTo` integer, >= previous `upTo` (initially 0), <= 2^31 - 1; `events` array of <= 256 valid `InputEvent`s with `t` integer, non-decreasing, `previousUpTo <= t < upTo`; key events have a known `type` and `action`; garbage events have `rows` integer 1..20 |
| `attack` | `playing` | `t` integer >= 0; `lines` integer 1..20 |
| `topOut` | `countdown`, `playing` | `t` integer >= 0 |
| `leave` | any room | none |

Server actions:
1. Not JSON, not an object, unknown `type`, or a field rule broken (except `inputs` during play, rule 6.4): send `error bad-message`, ignore the frame. The 5th invalid frame on one connection closes it with 4002.
2. Valid but wrong phase: `error bad-phase`, ignore. `create`/`join` while in a room: `error already-in-room`.
3. Valid `inputs`: forward to the opponent as `opponentInputs` with the same `seq`, `upTo`, `events`, unchanged and in arrival order.
4. Invalid `inputs` in `countdown`/`playing`: the sender loses, reason `invalid` (the remote game can no longer be trusted).
5. Valid `attack`: forward `garbage { lines }` to the opponent. The server does not check it against the stream.
6. The server never sends to a socket that is not `OPEN`.

### 7. Limits

| Name | Value | On breach |
|---|---|---|
| `MAX_FRAME_BYTES` | 16384 bytes | `ws` `maxPayload`; the socket closes with 1009 |
| `RATE_LIMIT` | 60 frames per 1000 ms fixed window per connection | `error rate-limit`, close 4008 |
| `MAX_EVENTS_PER_BATCH` | 256 | `inputs` invalid (rule 6) |
| `MAX_ROOMS` | 500 | `create` gets `error server-full` |
| `COUNTDOWN_MS` | 3000 ms | - |
| `INPUT_BATCH_MS` | 50 ms (client send interval) | - |
| `STALL_MS` | 10000 ms without `inputs` from a player in `playing` | that player loses, reason `stall` |
| `ROOM_IDLE_MS` | 600000 ms with no frame from either player in `waiting`, `lobby` or `result` | close both with 4010, delete room |
| `NO_ROOM_IDLE_MS` | 60000 ms connected without a room | close 4010 |
| `HEARTBEAT_MS` | 15000 ms | server sends a `ws` ping; a socket with no pong since the previous ping is terminated (a disconnect) |
| `MAX_BUFFERED_BYTES` | 1048576 bytes (1 MiB) queued but unsent to one socket (`ws` `bufferedAmount`) | instead of sending, the server terminates that socket (a disconnect) |

Close codes: 1000 normal, 1009 too big, 4001 bad version, 4002 too many invalid frames, 4008 rate limit, 4010 idle. All server timings are options of `startRelay` so tests can shorten them.

### 8. Input stream, batching and watermark (D4, D5)

1. Each client keeps its local log. Key events are stamped with the local game time `t >= state.time` at which they are passed to `advance`.
2. Every `INPUT_BATCH_MS` of real time during `playing`, and right before sending `topOut`, the client sends `inputs` with all log events not yet sent and `upTo = state.time` of the local game. It sends a batch even when `events` is empty, so the watermark advances while the player presses nothing (D5b).
3. Received `garbage { lines }`: the client appends `{ type: 'garbage', t: state.time, rows: lines }` to its local log and passes it to the next `advance`. Because it is in the log, it reaches the opponent in a later batch. Since `t >= upTo` of every batch already sent, ordering holds.
4. Local `attack` GameEvents: the client sends one `attack { t, lines }` per event, at once. `attack` events from the remote game are ignored (they are drawn only).
5. Remote game: on `start`, the client creates `createGame({ seed, lineGoal: null, garbage: true, handling: start.handling[opponentSlot] })`. On each `opponentInputs` it calls `advance(remote, msg.events, msg.upTo)`. The local game uses the same seed with its own handling (D5a), so both players get the same piece sequence.
6. Top-out: when the local game emits `topOut`, the client sends the final `inputs` then `topOut { t }`. The server's `result` is authoritative (D5c); a remote game that tops out is only drawn.
7. Events in `countdown` are allowed but clients send none (game time starts at the end of the countdown).
8. Hidden tab: the client keeps its rule-8.2 send timer running while the tab is hidden (a `setInterval`, not `requestAnimationFrame`), advancing the local game to real elapsed game time before each send. On `visibilitychange` to visible it advances and sends one batch at once, without waiting for the timer. `STALL_MS` = 10000 ms leaves a 10x margin over the usual hidden-tab throttle of 1 timer run per 1000 ms; heavier throttling after minutes hidden may exceed it, and the player then loses by `stall` (accepted, assumption 9).

### 9. Client modules (tasks N6, N7)

```ts
// src/tet/net/client.ts
export interface SocketLike {            // the subset of the DOM WebSocket used; tests pass a fake
  readonly readyState: number            // 1 = OPEN
  send(data: string): void
  close(code?: number): void
  onopen: (() => void) | null
  onmessage: ((ev: { data: unknown }) => void) | null
  onclose: ((ev: { code: number }) => void) | null
}
export interface ClientHandlers {
  onOpen(): void
  onMessage(msg: ServerMessage): void
  onClose(code: number): void
}
export interface Client {
  send(msg: ClientMessage): void
  close(code?: number): void
}
export function createClient(
  url: string,
  handlers: ClientHandlers,
  connect?: (url: string) => SocketLike,  // default: url => new WebSocket(url)
): Client

// src/tet/net/stream.ts
export interface Stream {
  stampGarbage(lines: number): GarbageInputEvent
  record(events: readonly InputEvent[]): void
  nextBatch(): InputsMsg
  feedOpponent(msg: OpponentInputsMsg): GameEvent[]
}
export function createStream(local: GameState, remote: GameState): Stream
```

Client rules:
1. `createClient` opens one socket at once and never reconnects.
2. `onMessage` receives only frames for which `parseServerMessage` returns non-null; any other frame is dropped with one `console.warn`.
3. `send` serialises with `JSON.stringify` and sends only while `readyState === 1`; otherwise it drops the message and does not throw.
4. `close(code = 1000)` closes the socket. `onClose` is called exactly once per client with the close event's code (1006 when the socket closes without a close frame), also after a local `close`.

Stream rules (one `Stream` per match; create a new one on each `start`):
1. `stampGarbage(lines)` returns `{ type: 'garbage', t: local.time, rows: lines }` and does not log it. The caller passes it to the next `advance(local, ...)`.
2. `record(events)` appends to the log. The caller calls it after each `advance(local, events, untilMs)` with exactly those `events` in the same order (engine.md rule 20.6). So every logged `t` is below `local.time`.
3. `nextBatch()` returns `{ type: 'inputs', seq, upTo: local.time, events }`, where `events` = every logged event not yet returned, in log order, and `seq` is 0 for the first call and +1 for each later call. It returns a batch even when `events` is empty.
4. `feedOpponent(msg)` calls `advance(remote, msg.events, msg.upTo)` and returns its events. A `RangeError` from `advance` propagates.
5. The stream reads `local.time` and mutates only `remote` (through `advance`); it never calls `advance` on `local`, never uses a timer and never touches a socket.

## Acceptance criteria

All [unit] criteria run in Vitest with an in-process server from `startRelay({ port: 0, ... })` and two real `ws` clients, unless noted.

- P-AC-1 [unit] On connect the client receives `welcome { v: 1 }`.
- P-AC-2 [unit] `create` returns `room` with a code matching `^[A-HJ-NP-Z2-9]{6}$`, `you: 0`, phase `waiting`, players `[{ready:false}, null]`.
- P-AC-3 [unit] A second client `join`s with the code in lower case and both receive `room` with phase `lobby`.
- P-AC-4 [unit] `join` with an unknown code gets `error no-room`; a third client joining a full room gets `error room-full`.
- P-AC-5 [unit] `create` with `v: 2` gets `error bad-version` and the socket closes with 4001.
- P-AC-6 [unit] Both `ready: true`: both receive the same `start` with an integer seed in 0..2^32-1, `countdownMs` as configured, and `handling` indexed by slot equal to what each sent.
- P-AC-7 [unit] Two rematches in one room produce `start` messages with seeds from the injected seed source (option `seed: () => number`), proving a new draw each time.
- P-AC-8 [unit] `inputs` from slot 0 arrive at slot 1 as `opponentInputs` with identical `seq`, `upTo` and `events`, in order, and are not echoed to slot 0.
- P-AC-9 [unit] An `inputs` with a gap in `seq`, a decreasing `upTo`, an event `t` outside `[previousUpTo, upTo)`, or 257 events makes the sender lose with reason `invalid`.
- P-AC-10 [unit] `attack { lines: 3 }` from slot 1 reaches slot 0 as `garbage { lines: 3 }` only.
- P-AC-11 [unit] `topOut` from slot 0 gives both `result { winner: 1, reason: 'topOut' }`; a later `topOut` from slot 1 changes nothing.
- P-AC-12 [unit] Closing slot 1's socket during `playing` gives slot 0 `result { winner: 0, reason: 'disconnect' }` then `room` with phase `waiting`.
- P-AC-13 [unit] `leave` in `lobby` gives the other player `room` phase `waiting`; `leave` by the last player deletes the room (room count 0).
- P-AC-14 [unit] Messages in the wrong phase (`inputs` in `lobby`, `ready` in `playing`) get `error bad-phase` and change nothing.
- P-AC-15 [unit] Non-JSON and schema-invalid frames get `error bad-message`; the 5th closes with 4002.
- P-AC-16 [unit] A frame over 16384 bytes closes the socket with 1009.
- P-AC-17 [unit] 61 frames within 1000 ms get `error rate-limit` and close 4008.
- P-AC-18 [unit] With `maxRooms: 2`, a third `create` gets `error server-full`.
- P-AC-19 [unit] With `stallMs: 200`, a player who sends no `inputs` for 200 ms in `playing` loses with reason `stall`.
- P-AC-20 [unit] With short idle options, a room idle in `lobby` closes both sockets with 4010, and a connection without a room closes with 4010.
- P-AC-21 [unit] A client that stops answering pings is terminated within 2 heartbeat intervals and counts as a disconnect.
- P-AC-22 [unit] `parseClientMessage` and `parseServerMessage` accept one valid example of every message type and reject each broken field rule of rule 6 (no server needed).
- P-AC-23 [unit] Stream round trip (no server needed): feeding a recorded local log through the batching helper in 50 ms batches into a second engine with the sender's handling gives the same `hashBoard` as the local game, including garbage events stamped at receipt.
- P-AC-24 [playtest] Two visible browser pages in one room: both mini views follow the opponent, garbage sent both ways appears on both boards, and the player who tops out sees a loss while the other sees a win.
- P-AC-25 [unit] `createClient` with a fake `SocketLike`: `send` of a valid message writes its `JSON.stringify` while open and writes nothing when not open; an invalid incoming frame is not passed to `onMessage`; a close with code 4010 calls `onClose(4010)` exactly once.
- P-AC-26 [unit] `createStream`: three `nextBatch` calls give `seq` 0, 1, 2 and `upTo` = `local.time` each time; recorded events appear in exactly one batch, in log order; a batch with nothing recorded has `events` [].
- P-AC-27 [unit] With `local.time` 1234, `stampGarbage(4)` returns `{ type: 'garbage', t: 1234, rows: 4 }`; after it is passed to `advance` and `record`ed, it is in the next batch and none after.
- P-AC-28 [playtest] A page hidden for 15 s during play does not lose by `stall`, and within 1000 ms of becoming visible the opponent's mini view equals its board.
- P-AC-29 [unit] In a match, a client that stops reading while its opponent floods valid `inputs` is terminated once more than `MAX_BUFFERED_BYTES` is queued for it, well before a heartbeat, and the opponent gets `result` with reason `disconnect`.

## Task breakdown

| Task | Files | Covers | Check |
|---|---|---|---|
| N1 Wire types, constants, validators | `src/tet/net/protocol.ts`, `src/tet/net/protocol.test.ts` | P-AC-22 | `npx vitest run src/tet/net/protocol.test.ts` |
| N2 Room codes and registry (pure) | `server/src/rooms.ts`, `server/src/rooms.test.ts` | code format, `MAX_ROOMS` | `npx vitest run server/src/rooms.test.ts` |
| N3 Relay server: `startRelay(options)`, connect, welcome, create, join, leave, version | `server/src/relay.ts`, `server/src/index.ts`, `server/src/relay.test.ts` | P-AC-1..5, 13, 18 | `npx vitest run server/src/relay.test.ts` |
| N4 Ready, start, countdown, relay of inputs and attacks, result, rematch, disconnect | `server/src/relay.ts`, `server/src/match.test.ts` | P-AC-6..12, 14 | `npx vitest run server/src/match.test.ts` |
| N5 Limits: invalid frames, size, rate, stall, idle, heartbeat | `server/src/relay.ts`, `server/src/limits.test.ts` | P-AC-15..17, 19..21, 29 | `npx vitest run server/src/limits.test.ts` |
| N6 Client socket wrapper, rule 9 (connect, typed send, parsed receive, reconnect not attempted) | `src/tet/net/client.ts`, `src/tet/net/client.test.ts` | P-AC-25; P-AC-1, 3 from the client side | `npx vitest run src/tet/net/client.test.ts` |
| N7 Stream helper, rule 9: batching, watermark, garbage stamping, remote game feeding | `src/tet/net/stream.ts`, `src/tet/net/stream.test.ts` | P-AC-23, 26, 27 | `npx vitest run src/tet/net/stream.test.ts` |

Each task ends with `npm run typecheck` (client and server). `startRelay(options: RelayOptions): Promise<{ port: number; roomCount(): number; close(): Promise<void> }>`; options: `port`, `countdownMs`, `heartbeatMs`, `stallMs`, `roomIdleMs`, `noRoomIdleMs`, `maxRooms`, `rateLimit`, `seed`. `server/src/index.ts` only reads `PORT` and calls `startRelay`. P-AC-24 and P-AC-28 are checked in the Versus playtest (PLAN.md).

## Assumptions

1. Slots are fixed; a newcomer takes the free seat. The creator has no extra powers.
2. Ready carries the handling snapshot, so handling can change between matches but not during one.
3. A disconnect or leave during the countdown is also a loss (same rule as play).
4. After a result, the room stays for a rematch; both must ready again.
5. An invalid `inputs` batch during play is a forfeit, because dropping it would desync the remote game forever.
6. No anti-cheat: the server does not check attacks or streams against a simulation (no ranked play).
7. No reconnect: a dropped connection during play is a loss.
8. Countdown is 3000 ms and clients align game time 0 to receipt of `start` + `countdownMs`; no clock sync is needed because each game runs in its own time.
9. A stalled stream (10 s) is a loss so a frozen or hidden tab cannot hold a room forever.
10. Room codes are 6 symbols (32^6 ~ 1.07e9 codes) to make guessing impractical at 500 rooms.
11. `createClient` takes an optional socket factory so the session can be tested with a fake socket and no server.
12. The stream helper does not own the local game or any timer: the session drives `advance` and the send interval, and the helper only builds batches and feeds the remote game. Garbage is logged through `record` like key events, so the log always equals what `advance` received.
13. (Build reading, rules 4 and 6) Bad version: the relay looks at the raw frame before parsing. A `create` or `join` with a numeric `v` other than 1 gets `bad-version` and close 4001. A missing or non-numeric `v` gets `bad-message`. The same look tells an invalid `inputs` batch during countdown or play (forfeit, reason `invalid`) from other bad frames.
14. (Build reading, rule 3.3) On a ready change the relay sends `room` to both players first, then `start` when both are ready.
15. (Build reading) The fifth invalid frame gets its `bad-message` error first, then the socket closes with 4002. Binary frames count as invalid.
16. (Build reading) The room idle timer restarts on any frame from either player and on entering a phase; it does not run in `countdown` or `playing`. The no-room timer restarts after a `leave`.
17. (Build reading) When a player leaves or disconnects, the other player's ready flag is cleared and the phase returns to `waiting`.
18. (Build reading, rule 6) After a result, a `topOut` from the other player gets `bad-phase` and the result does not change.
19. (Build reading) The `rateLimit` option of `startRelay` is the number of frames allowed per fixed 1000 ms window.
20. (Build reading) `parseServerMessage` checks `room` codes against the room-code pattern and checks `opponentInputs` with the same batch rules as `inputs`.

## Out of scope

Accounts, names, chat, spectators, matchmaking, ranked play, reconnect, server-side simulation, TLS termination (use a reverse proxy).

## Open questions

None.
