# Versus spec

Status: Phase 1 draft for sign-off. Rules: [engine.md](engine.md). Wire format and room states: [protocol.md](protocol.md). Screens, loop, renderer: [ui.md](ui.md).

## Purpose

Define the player-facing behaviour of real-time 1v1 Versus: the flow from room creation to rematch, what the play screen shows, how garbage, cancelling and the opponent mini view look to the player, and what happens on errors, disconnects and hidden tabs. The client follows protocol.md; this file never restates a message field.

## Scope

`src/tet/ui/session/versus.ts` (session controller and its pure reducer), `src/tet/ui/screens/` Versus screens and HUD, use of `src/tet/net/client.ts` and `src/tet/net/stream.ts`. Server behaviour is protocol.md only.

## Definitions

| Term | Meaning |
|---|---|
| local game | Engine instance driven by this player's keys (`config.garbage` true, `lineGoal` null) |
| remote game | Engine instance replaying the opponent's stream; drawn as the mini view |
| session phase | `connecting`, `entry`, `waiting`, `lobby`, `countdown`, `playing`, `result`, `error` |
| meter | The pending-garbage column left of the board (ui.md rule 5.4) |
| `startAt` | `real now` of receiving `start`, plus `countdownMs` = real time of game time 0 |

## Rules

### 1. Session phases (client, in step with protocol.md rule 3)

| Phase | Entered when | Screen |
|---|---|---|
| `connecting` | The Versus entry screen opens; socket created | Entry, "Connecting" |
| `entry` | `welcome` received | Entry: create, join |
| `waiting` | `room` with phase `waiting` | Room: code shown, "Waiting for opponent" |
| `lobby` | `room` with phase `lobby` | Room: two seats, Ready |
| `countdown` | `start` received | Play: digits over the board |
| `playing` | `real now >= startAt` | Play |
| `result` | `result` received | Result (rule 7) |
| `error` | Rule 8 | Error panel with Back |

1. `room` mirrors the server phase for `waiting` and `lobby` only. A `room` with phase `result` (ready flags changed) keeps the session in `result`. `countdown` and `playing` are never taken from `room`; they come from `start` and the local clock.
2. The room screen is derived from the session phase plus one flag `showResult`, set by `result` and cleared by `start` or leave. While `showResult` is true the result screen is shown in `waiting` and `lobby` too (rule 7.4).

### 2. Create and join

1. Entry screen: button "Create room"; field "Room code" with button "Join". The field uppercases and trims on input, accepts only the 32 code symbols (protocol rule 2), at most 6 characters. "Join" is enabled only when the value matches `^[A-HJ-NP-Z2-9]{6}$`; no frame is sent otherwise.
2. "Create" sends `create`; "Join" sends `join`. Both send `v: 1` from `PROTOCOL_VERSION`.
3. `room` with `you` and `code` moves to `waiting` or `lobby`. The code is shown as `ABC DEF` with a "Copy code" button (copies the 6 symbols without the space).
4. Errors keep the player on the entry screen with a text from the table in rule 8.

### 3. Lobby and ready

1. The lobby shows two seats: "You" and "Opponent", each "Ready" or "Not ready" (from `players`). An empty seat says "Empty".
2. One toggle button "Ready" / "Not ready". Each click sends `ready { ready, handling }` with the saved settings at that moment (ui.md rule 10). The button is disabled while the opponent seat is empty.
3. "Settings" is enabled only while the player is not ready, and returns to the same room screen (ui.md rule 1). The socket and session stay alive meanwhile.
4. "Leave" sends `leave`, closes the socket, and goes to the menu.
5. When both are ready the server sends `start`; there is no client action between.

### 4. Countdown and start

1. On `start`: create the local game `{ seed, lineGoal: null, garbage: true, handling: handling[you] }` and the remote game with `handling[1 - you]`, same `seed`. Reset the stream helper (`seq` 0, nothing sent). Show the play screen with both boards (first pieces visible, game time 0).
2. Countdown digits come from `startAt - real now` with the labels of sprint.md rule 2.2 ("Go" at game time 0). Nothing is sent during the countdown.
3. Keys physically held at `startAt` enter as `press` at game time 0 (ui.md rule 12.4).
4. Local and remote games start at game time 0 at `startAt` on their own clock; there is no clock sync (protocol assumption 8).

### 5. Play screen

| Element | Source | Behaviour |
|---|---|---|
| Own board, hold, next, ghost | local state | As in ui.md rule 5 |
| Meter | `sum(pendingGarbage.rows)` of the local state | 1 cell per row from the bottom of the board, max 20 drawn (ui.md rule 5.4) |
| Mini view | remote state | Opponent board and active piece at half cell size (ui.md rule 5.7) |
| Stats | local state | Time `m:ss`, lines cleared, PPS, rows sent (`stats.attackSent`), rows received (`stats.garbageReceived`) |
| "Leave" and Escape | UI | Confirm dialog (rule 8.5) |

1. Escape opens "Leave match?"; Enter leaves, Escape or "Stay" closes. The game keeps running while the dialog is open, with all actions released and key capture disabled.
2. A notice under the stats says "Keep this tab visible during a match".
3. No finish by line count; the only end is a `result`.

### 6. Garbage, cancel, mini view (player's view)

1. **Incoming.** A `garbage { lines }` frame becomes `{ type: 'garbage', t: state.time, rows: lines }` in the local log (protocol 8.3) and is passed at the next `advance`. The meter grows at the next frame after that advance. The engine queues a batch with its hole (engine.md 17.6).
2. **Cancel.** The player does nothing special: a line-clearing lock first cancels pending rows, oldest batch first (engine.md 17.3). The meter shrinks in the frame of that lock. Only `attack` events (rows left after cancelling) are sent.
3. **Entry.** Pending garbage enters the board only on a lock that clears no lines, at most 8 rows per lock (engine.md 17.4). The meter loses the entered rows and the board rises in the same frame.
4. **Outgoing.** Each local `attack` event is sent as one `attack { t, lines }` at once (protocol 8.4). Rows sent are shown in the stats.
5. **Mini view.** Drawn from the remote game, advanced only to the latest `upTo`, so it trails by at most the batch interval (50 ms) plus network delay. It shows locked cells, garbage rows rising, and the active piece; no ghost, no hold, no queue, no flash, no shake. It shows the topped-out style when the remote game tops out.
6. Remote `attack` events draw nothing and send nothing (protocol 8.4).
7. Both games share one piece sequence because both use the same seed (protocol 8.5); the first 5 pieces of both queues are equal at game time 0.

### 7. Result and what follows

1. The local game topping out: flush `inputs`, send `topOut { t }`, stop advancing and sending, show "Waiting for result". The server's `result` decides; the local game never decides.
2. `result` stops the loop, releases all actions, freezes both boards and shows the result screen over them.
3. Result text, `won = winner === you`:

| Reason | Winner sees | Loser sees |
|---|---|---|
| `topOut` | "You win: opponent topped out" | "You lose: you topped out" |
| `leave` | "You win: opponent left" | (not shown, the leaver is gone) |
| `disconnect` | "You win: opponent disconnected" | "Connection lost" |
| `stall` | "You win: opponent stopped responding" | "You lose: no input received. Keep this tab visible" |
| `invalid` | "You win: opponent out of sync" | "You lose: out of sync with the server" |

4. After `leave` or `disconnect` the server sends `room` with phase `waiting` straight after `result`. The result screen stays (`showResult`), the opponent seat shows "Empty", "Ready" is disabled, "Leave" returns to the menu. A newcomer turns the phase into `lobby` and enables "Ready" on the same screen.
5. Rematch: "Ready" on the result screen sends `ready` like the lobby; when both are ready the next `start` clears `showResult` and begins rule 4 with a new seed. Game objects of the finished match are discarded at `start`.
6. Result screen contents: banner, reason text, your rows sent and received, lines, PPS, time, buttons "Ready for rematch" and "Leave".
7. Escape does nothing on the result screen, as in the lobby; only the "Leave" button leaves the room.

### 8. Errors, disconnects and leaving

| Situation | Behaviour |
|---|---|
| Socket cannot open, or closes before `welcome` | Phase `error`: "Cannot reach the server at <url>" with "Retry" and "Back" |
| `error no-room` | Entry: "No room with that code" |
| `error room-full` | Entry: "That room is full" |
| `error server-full` | Entry: "The server is full, try again later" |
| `error bad-version` or close 4001 | Error: "Version mismatch, reload the page" |
| `error rate-limit` or close 4008 | Error: "Too many messages, slow down" |
| Close 4002 | Error: "Connection closed after invalid messages" |
| Close 4010 | Error: "Room closed after being idle" |
| `error bad-phase`, `already-in-room`, `bad-message` | Ignored for the player; logged with `console.warn` |
| Socket closes unexpectedly in `countdown` or `playing` | Error: "Connection lost, you forfeit"; loops stopped |
| Socket closes unexpectedly otherwise | Error: "Connection lost" |

5. "Leave" in `countdown` or `playing` asks for confirmation (rule 5.1), then sends `leave`, closes with 1000, shows the menu. In other phases it leaves at once.
6. There is no reconnect (protocol assumption 7). The URL is `VITE_WS_URL`, default `ws://localhost:8787`.

### 9. Hidden tab and slow frames (F4)

1. Versus never clamps. The local game is advanced to real elapsed game time (`floor(real now - startAt)`) on every tick, in chunks of at most 1000 ms per `advance` call, so game time always equals real time since `startAt`.
2. Two drivers call the same idempotent `tick`: `requestAnimationFrame` (render) and `setInterval` every `INPUT_BATCH_MS` (50 ms), which also sends the batch. A hidden tab has no frames, but the interval (browsers throttle it to about 1 per second) keeps simulating and sending, so the opponent's watermark keeps advancing and `STALL_MS` (10 s) is not hit.
3. On becoming visible the next tick catches up fully; nothing is skipped, so the stream never loses time.
4. Actions are released on blur and hidden (ui.md rule 11). Browsers may throttle timers further after minutes hidden; a player hidden for over 10 s may forfeit by `stall`. The room screen and the play screen say so (rule 5.2).

Presentation of the entry, room, lobby, result and leave screens follows ui.md rule 15 (design review, 2026-12-18), which replaces the wording above where they differ: one Ready control with a fixed label, one result card, reasons for disabled controls.

## Acceptance criteria

Unit criteria use the pure reducer `reduceVersus`, a fake clock and a fake socket (no server), unless noted.

- V-AC-1 [unit] `welcome` moves `connecting` to `entry`; a close or error before `welcome` moves to `error` "Cannot reach the server".
- V-AC-2 [unit] `room` `{ waiting, you: 0, code }` moves to `waiting` with the code and slot stored; `room` `{ lobby }` moves to `lobby`; `room` `{ result }` in `result` keeps `result`.
- V-AC-3 [unit] The join field normalises `" abcd23 "` to `ABCD23`; `canJoin` is true only for `^[A-HJ-NP-Z2-9]{6}$`; codes with `I`, `O`, `0`, `1` or length 5 or 7 are false and send nothing.
- V-AC-4 [unit] Every `ErrorCode` and every close code in rule 8 maps to the text in the table; `bad-phase`, `already-in-room`, `bad-message` map to no player text.
- V-AC-5 [unit] The ready toggle sends `ready { ready: true, handling }` with the current settings snapshot; a second click sends `ready: false`; it is disabled with an empty opponent seat.
- V-AC-6 [unit] `start` creates two games with equal `seed`, `lineGoal` null, `garbage` true, and `handling[you]` for the local and `handling[1 - you]` for the remote; their first 5 queue entries are equal.
- V-AC-7 [unit] With `start` received at real time R and `countdownMs` 3000, the labels are "3", "2", "1" until R + 3000, game time is 0 at R + 3000 and 1000 at R + 4000.
- V-AC-8 [unit] No `inputs` frame is produced before `startAt`; a key held at `startAt` yields `press` t 0 in the first batch.
- V-AC-9 [unit] Batches go out every 50 ms of fake time with `seq` 0, 1, 2 and `upTo` = local `state.time`; an empty batch is sent when no key moved; `seq` restarts at 0 after the next `start`.
- V-AC-10 [unit] A `garbage { lines: 4 }` frame received when `state.time` is 1234 logs `{ type: 'garbage', t: 1234, rows: 4 }`, appears in the next batch, and the next `advance` raises `pendingGarbage` total by 4.
- V-AC-11 [unit] A local `attack { lines: 2 }` event sends exactly one `attack` frame with that `t` and `lines`; a remote-game `attack` event sends none.
- V-AC-12 [unit] With 4 rows pending, a local clear with attack 3 leaves 1 pending and sends no frame; with 5 rows pending 2 and attack 5 leaves 0 pending and sends one `attack` of 3 (engine cancel plus net).
- V-AC-13 [unit] `opponentInputs` advances the remote game to `upTo`; after feeding the sender's whole stream the remote `hashBoard` equals the sender's local `hashBoard` (P-AC-23 through the session).
- V-AC-14 [unit] On a local `topOut` event the session sends the final `inputs` then one `topOut { t }`, then sends nothing more and shows "Waiting for result".
- V-AC-15 [unit] `resultText(reason, won)` returns the table of rule 7.3 for all 10 reachable combinations.
- V-AC-16 [unit] `result` stops both loops (no timer left), releases held actions, and later key events pass nothing to the engine.
- V-AC-17 [unit] After a `result`, two `ready` toggles and a new `start` give fresh games with `time` 0 and the new seed, and `showResult` false.
- V-AC-18 [unit] `result` with `disconnect` followed by `room` `{ waiting }` keeps `showResult` true, the opponent seat empty and "Ready" disabled; a later `room` `{ lobby }` enables it.
- V-AC-19 [unit] An unexpected socket close in `playing` gives phase `error` "Connection lost, you forfeit", with loops stopped and the socket not reused.
- V-AC-20 [unit] Leave in `playing` sends no frame until confirmed; on confirm it sends `leave`, closes with 1000 and routes to the menu; in `lobby` it needs no confirmation.
- V-AC-21 [unit] A 5000 ms gap between ticks advances the local game by exactly 5000 ms in chunks of at most 1000 ms, sends one batch with `upTo` 5000 greater, and replaying the sent stream into a fresh game gives the same `hashBoard`.
- V-AC-22 [unit] While the leave dialog is open, key events pass nothing to the engine and held actions were released once; closing it re-enables capture.
- V-AC-23 [unit] `showResult` is true from `result` until `start` or leave, regardless of `room` messages in between.
- V-AC-24 [playtest] Page A creates a room, page B joins with the code in lower case; both show two seats and the same code.
- V-AC-25 [playtest] Both ready: both pages show 3, 2, 1, then play; `window.__tet.state.queue.slice(0, 5)` is equal on both pages.
- V-AC-26 [playtest] Garbage both ways: A sends rows and B's meter grows then rows enter B's board; B sends rows and A's meter grows; a screenshot of both pages shows each page's own board and the other's mini view; both with no console error.
- V-AC-27 [playtest] After A idles for 1 s, B's mini view board equals A's board (`__tet.opponent.board` on B equals `__tet.state.board` on A).
- V-AC-28 [playtest] Own attack cancels incoming rows: with rows pending on A, A clears lines and the meter shrinks without a row being sent to B (B's `garbageReceived` unchanged).
- V-AC-29 [playtest] When one player tops out, that page shows "You lose", the other "You win", both boards in topped-out style.
- V-AC-30 [playtest] Closing page B during play gives page A "You win: opponent disconnected" and then an empty opponent seat.
- V-AC-31 [playtest] A rematch from the result screen starts a new countdown with a different first-5 queue than the previous match (seed from the server).
- V-AC-32 [playtest] With the server stopped, the Versus entry shows "Cannot reach the server" and Back returns to the menu.
- V-AC-33 [playtest] A page hidden for 3 s during play (other page in front) does not desync: after returning, both pages' boards agree as in V-AC-27.

## Task breakdown

Tasks U10, U11, I3, I4, I5, I8 in [PLAN.md](PLAN.md) (net tasks N1 to N7 are protocol.md).

## Assumptions

1. The client shows its own texts for errors; the server `message` field is never shown.
2. No names or avatars: seats are "You" and "Opponent".
3. Settings may be opened from the lobby (not ready) because handling is sent with `ready`; the session lives above the screens.
4. During the countdown the boards show the first piece; nothing can be moved.
5. Escape in a match opens the leave dialog; it does not pause.
6. The mini view omits ghost, hold, queue and effects to keep it cheap and unambiguous.
7. After a result the room stays for rematch (protocol assumption 4); there is no "find another room" action, the player leaves.
8. `ws://` to a `https://` page is blocked by browsers; a deployed client needs a `wss://` `VITE_WS_URL`.

## Out of scope

Names, chat, spectators, matchmaking, ranked play, bots, reconnect, replay viewing, sounds, more than two players.

## Open questions

1. Whether the opponent's stats (pieces, PPS) should show on the result screen: they would be read from the remote game at the last watermark; left out for now.
