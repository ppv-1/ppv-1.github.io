# Accounts and saved worlds (Tillwick)

Status: written and approved for build on 2026-12-19 (the user asked for no approval stop). Builds on [sync.md](sync.md), [ui.md](ui.md), [site.md](site.md). Shared code: `src/farm/protocol/world.ts`. tet has no accounts. The roadmap updates [clearing.md](clearing.md), [stock.md](stock.md), [pantry.md](pantry.md) and [ledger.md](ledger.md) amend this spec (where they differ, they win), and all four are released together in one release (user decision, 2026-12-25).

## Purpose

An optional sign-in, so a player opens the same world, solo or co-op, from any browser. A player who never signs in keeps the behaviour of sync.md and ui.md unchanged and downloads no provider code.

## Provider decision: Firebase (Auth + Firestore), Spark plan

Official pages read on 2026-12-19. [unverified] = not found on an official page.

| | Firebase | Supabase | Appwrite Cloud |
|---|---|---|---|
| Free project after a week with no players | No pause rule on the [plans page](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans) | [Pauses](https://supabase.com/pricing) after 1 week | [Pauses](https://appwrite.io/pricing.md) after 1 week |
| Free quota | [50,000 reads, 20,000 writes a day, 1 GiB, 10 GiB egress a month](https://firebase.google.com/docs/firestore/quotas); [3,000 daily users](https://firebase.google.com/docs/auth/limits) | [500 MB, 5 GB egress, 50,000 monthly users](https://supabase.com/pricing) | [2 GB, 5 GB bandwidth, 75,000 monthly users](https://appwrite.io/pricing.md) |
| Against a 60 s autosave | 1 write a minute: about 333 world-hours a day | No write count; egress is the limit | Database operation quota [unverified] |
| Largest record, our limit 917,504 characters | [1 MiB document](https://firebase.google.com/docs/firestore/quotas) | [about 1 GB text](https://www.postgresql.org/docs/current/datatype-character.html) | [unverified] |
| Token check in Node 24 | [Admin SDK](https://firebase.google.com/docs/auth/admin/verify-id-tokens), tokens last [an hour](https://firebase.google.com/docs/auth/admin/manage-sessions) | [JWKS](https://supabase.com/docs/guides/auth/jwts) | [JWT, 15 minutes](https://appwrite.io/docs/products/auth/jwt); offline check [unverified] |
| Access per world member | Security rules | Row level security | Document permissions |
| Local emulator | [Emulator Suite](https://firebase.google.com/docs/emulator-suite/install_and_configure), Java only | [Docker](https://supabase.com/docs/guides/local-development) | [Docker](https://appwrite.io/docs/advanced/self-hosting) |
| Client size | Measured in the build, see PLAN.md | [unverified] | [unverified] |
| Sign-in with no paid email | Google popup; email and password, [150 reset mails a day](https://firebase.google.com/docs/auth/limits) | Built-in mail limit [unverified] | [unverified] |

The week-long pause decides it: a paused project loses sign-in until someone restores it by hand. Cost of the choice: the farm server needs a service account, and whether a new Spark project can create a Standard database without billing in every region is [unverified].

Dependencies, exact: `firebase@13.5.1` (client, loaded on demand), `firebase-admin@14.7.0` (farm server, loaded only when configured). Tests run `firebase-tools@15.40.0` through `npx`; it is not a dependency. It needs Java 21 (16.x needs Java 25).

## Rules

### 1. Constants

`src/farm/protocol/constants.ts`: `MAX_WORLDS_PER_ACCOUNT` 10, `MAX_WORLD_MEMBERS` 12, `MAX_WORLD_GUEST_RECORDS` 4, `MAX_WORLD_NAME_LENGTH` 24, `WORLD_SAVE_INTERVAL_MS` 60000, `WORLD_SAVE_RETRY_MS` 10000, `WORLD_LEASE_MS` 90000, `ACCOUNT_PROTOCOL_VERSION` 52.

### 2. Accounts and player ids

1. Sign-in methods: Google popup; email and password with a reset mail. A session survives a reload. The provider SDK loads only when the player presses Sign in, or on start when this browser was signed in before (`farm.account` = `1`). With no client configuration the Sign in button is not shown.
2. An account's engine `playerId` is `accountPlayerId(uid)`: SHA-256 of a salted uid cut to 32 hex characters, with `a` at index 12 and `f` at index 16. A browser key is a UUID v4, which always holds `4` and `8..b` there, so the two kinds never meet.
3. `farm.playerKey`, `farm.save` and `farm.save.backup` are never changed by signing in, out, uploading or deleting the account.
4. Upload: at the first sign-in of an account in a browser that holds an `ok` `farm.save`, the player is asked once whether to copy it to the account; the menu keeps an upload button after that. The copy is a new solo world made with `rekeySave(save, playerKey, accountPlayerId)`.

### 3. World record

Firestore collection `worlds`, one document per world (`WorldDoc`), plus `live: { holder, until } | null`, the server's lease.

1. The save is JSON text in the same document, so one write keeps save, revision and members together. It is not indexed.
2. A world id is `<owner uid>-<slot>`, slot 0 to 9. An account therefore owns at most 10 worlds, with no counter to keep in step.
3. `kind` is `solo` or `coop`. A solo world has one member, its owner, and is written by the owner's browser. A co-op world is written only by the farm server. Opening a solo world to friends turns it into a co-op world for good; the UI says so first.

### 4. Server identity

1. A signed-in client sends `v: 56` (`ACCOUNT_PROTOCOL_VERSION`) and `token`. A server without accounts therefore answers `version`, and never makes a stray room for it.
2. `v: 55` (`PROTOCOL_VERSION`) with an account `playerId` is refused with `ERR.auth`, both on create and join.
3. With a token the server verifies signature, audience, issuer, expiry and that the account still exists, then derives the `playerId`. A refused token, or a claimed `playerId` that differs from the derived one, gives `ERR.auth`. A provider that cannot be reached gives `ERR.cloudDown`.
4. The check runs on create and again on join. A reconnect inside the 30 s window uses the Colyseus seat token.

### 5. Opening a world

1. `create` with `world: { create: name, key }` makes a co-op world in the first free slot (`ERR.worldLimit` when none). `key` is random and the same for each retry, so a lost answer opens the world already made instead of making another (the key is also the new document's first `writer`, so this holds across a server restart). `world: { open: id }` opens one. A world that does not exist and a world the account is not a member of give the same `ERR.notMember`.
2. The server loads the save itself. Account options that carry a `save` are refused.
3. One room per world. The client opens a world with `POST /world/open` (the same options, as JSON); it answers 200 with `{ code }`, or with `{ error, message }` when refused, and the client joins by that code. A plain 200 also for the second opener matters, because browsers log any failed request as a console error. In one process the room itself refuses a second open with `ERR.worldOpen` and the code as message, which the route turns into `{ code }`; openers that arrive while the first is still opening, or while a room is still writing its last save, wait for it. Across processes the lease decides: an unexpired lease of another holder gives `ERR.worldBusy`, which the client retries as if the server were waking.
4. A save that is unreadable gives `ERR.badSave`, a newer one `ERR.newerSave`; the document is not changed, not even its lease or kind.
5. A signed-in player who joins a saved world becomes a member with the next write, which starts at once. The 13th account gets `ERR.memberLimit`. A player without an account can join by code and is never a member.

### 6. Saving

1. Every loaded save passes `readSaveText` (`fromSave`). Text that fails is never overwritten.
2. Server writes: at day end, every 60 s, when a member is added, and when the room closes (also on SIGTERM). One write at a time; a request during a write makes one more write after it. A failed write is retried after 10 s. The last write of a closing room is tried for at most 4 s, inside the host's 5 s shutdown wait.
3. A server write is a transaction. It needs `live.holder` to be this room and `rev` to be the last one it wrote; it stores `rev + 1` and a new lease end. If not, the room has lost the world: it writes nothing more and ends with `worldLost`.
4. Solo writes go to localStorage first (`farm.world.<id>`), then to the cloud. A failed local write still tries the cloud. A cloud failure never stops or slows play.
5. A solo cloud write needs `rev` to be the one it started from. If the cloud is exactly one ahead and was written by the same `writer`, it is our own write whose answer was lost, and the copy is carried on from there. Anything else is a conflict: both in-game dates and save times are shown, and the player picks. The other copy goes to `farm.world.<id>.backup`. When the cloud copy has become a co-op world, only the cloud copy can be picked.
6. Records: a saved world keeps the record of every member, plus the 4 most recently seen players without an account. The 8-record limit of sync.md rule 15.4 stays for browser snapshots only, so no member loses a bag.
7. Account sessions send no browser snapshots: `farm.save` is not touched.

### 7. Rooms of saved worlds, and the client

1. A saved world has no host: `hostId` is empty and the room goes on while anyone is connected. A room without a saved world still ends when its host leaves (sync.md rule 15.3).
2. The farm stands still while no player is connected, also inside the reconnect window.
3. The room sends `cloud { state, at }` to each player on join and on each change.
4. The client lists worlds of a signed-in player newest first, with in-game date and last played time. If the cloud cannot be reached it lists the solo worlds kept in this browser, which can be played.
5. `SessionStatus.cloud` is `saved`, `saving`, `offline`, `failed` or `conflict`. The pause sheet always shows it; the HUD shows it when it is `offline`, `failed` or `conflict`.

### 8. Deleting an account

`POST <farm url>/account/delete` with `{ token }`. For each world of the account: the only member → the world is deleted; otherwise the member and its record are removed and an owner hands over to the earliest other member. Then the account itself is deleted. While this runs the server refuses the account every room, and waits for an open of it that had already started. Each step can be repeated, so a failed request is safe to send again. 200 done (also when the account is already gone), 401 bad token, 503 no accounts or provider down. The browser then signs out and removes `farm.world.*` of that account.

### 8a. Deleting one world

1. `POST <farm url>/world/delete` with `{ token, world }` does the first step of rule 8 for one world: the only member → the world is deleted; otherwise the member and its record are removed, and an owner hands over to the earliest other member. A running world is handled as in rule 8. Nobody can delete a farm that others still play.
2. Answers: 200 done, also when the world is gone or the account is not a member, so a lost answer can be sent again and nothing is told about other worlds; 400 bad body; 401 bad token; 503 no accounts, provider down or world busy. It is its own path, so a server without it answers 404 and cannot take the request for an account deletion.
3. The browser then removes its copy and backup of that world. A failed request changes nothing in the browser.
4. A deleted world frees its slot. A world that was handed over keeps the slot of the account that made it, which may no longer read it: making a world skips such a slot.
5. A slot can hold a new world while another browser still has a copy of the deleted one. A copy with another farm `seed` is not a copy of this world: the cloud copy is played, and unsent changes go to the backup.

### 9. Access rules (`firestore.rules`)

Deny by default. A member may read a world. An owner may create a solo world in a free slot of their own at `rev` 1, and update their own solo world with `rev + 1`, with every other field except `save`, `name`, `writer`, `updatedAt` unchanged. No client may delete, write a co-op world, change members, kind, owner or lease.

### 10. Configuration

| Name | Where | Secret |
|---|---|---|
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID` | GitHub Actions secrets, read by the deploy workflow when it builds the site. Never in git, `.env.production` or a committed `docs/`. For local dev: `.env.development.local` (git-ignored, and not read by a build) | Kept out of the repo (user decision), but visible in the deployed page: [public by design](https://firebase.google.com/docs/projects/api-keys) |
| `VITE_FIREBASE_EMULATORS` (`authPort,firestorePort`) | dev and tests, DEV builds only | No |
| `FIREBASE_PROJECT_ID` | farm server | No |
| `FIREBASE_SERVICE_ACCOUNT` (the JSON text) | farm server, Render dashboard only | **Yes** |
| `FIRESTORE_EMULATOR_HOST`, `FIREBASE_AUTH_EMULATOR_HOST` | tests | No. The server refuses them unless the project id starts with `demo-`, because an auth emulator accepts unsigned tokens |

Provider code lives in `src/farm/account/firebase.ts` and `farm-server/src/accounts/firebase.ts` only; ESLint enforces it.

### 11. Failure cases

| Case | Result |
|---|---|
| Provider blocked or down, signed out | Nothing changes |
| SDK does not load, signed in before | Menu says so; solo worlds of this browser and guest play work |
| Cloud down in a solo world | `offline`, play goes on, the copy is sent later |
| Cloud down in a co-op room | `failed`, play goes on, retry every 10 s |
| Server killed without SIGTERM | At most 60 s are lost; the world opens again within 90 s |
| Two devices, or two tabs, in one solo world | The second write is a conflict, the player picks; no tab overwrites the other's unsent copy without a backup |
| Browser storage full | The cloud still gets every save; an older browser copy is dropped, so it can never replace a newer cloud copy. A conflict is not settled until its backup is written |
| Account deleted while a member plays | That player is sent out, the others go on |

## Acceptance criteria

- W-AC-1 [unit] `accountPlayerId` is stable, a valid player key, tagged, different per uid; no UUID v4 key is tagged.
- W-AC-2 [unit] Option parsing follows rules 4.1, 4.2 and 5.2.
- W-AC-3 [unit] Ten slots per account; `parseWorldDoc` keeps unreadable save text and refuses wrong shapes.
- W-AC-4 [unit] `readSaveText`, `rekeySave`, `pruneWorldSave` follow rules 2.4, 6.1, 6.6, with 12 members and 6 guests.
- W-AC-5 [unit] Server: a forged, an expired and an unknown token, a claimed `playerId` of another account, and an account `playerId` without a token are refused on create and join.
- W-AC-6 [unit] A non-member and an unknown world both get `notMember`; with no provider `accountsOff`; the 11th world `worldLimit`; the 13th member `memberLimit`.
- W-AC-7 [unit] Two members who open a world at the same moment land in one room; an open during the closing write waits and sees that write; a foreign lease gives `worldBusy`, and opens after it runs out.
- W-AC-8 [unit] Writes at day end, interval, join, close and shutdown; after a server restart the non-owner opens the world and both inventories are intact.
- W-AC-9 [unit] A write with a stale revision or a lost lease is refused, and the room ends with `worldLost`. A failed write is retried. Unreadable and newer saves stay byte for byte the same.
- W-AC-10 [unit] The opener leaves, the others go on; with nobody connected `time` does not move; a room without a world still ends with its host.
- W-AC-11 [unit] 12 members and 6 guests: every member record is in the save.
- W-AC-12 [unit] Deletion follows rule 8, also while the world runs, and when repeated.
- W-AC-19 [unit] Deleting one world follows rule 8a, also while it runs and when repeated; other worlds and the account stay.
- W-AC-13 [unit] Solo sync: local first, states, one write in flight, retry, lost answer, conflict, both picks with the backup kept, co-op conversion.
- W-AC-14 [unit] The SDK loader is not called for a guest. Worlds kept in the browser are listed and playable when the cloud is down.
- W-AC-15 [unit] The co-op session opens a world, follows `worldOpen` to the code, retries `worldBusy`, and never calls `storeSave` for a world.
- W-AC-16 [emulator] `node playtest/farm/rules.mjs`: every allow and deny of rule 9.
- W-AC-17 [playtest] `node playtest/farm/accounts.mjs` against the emulators: sign in, play, save, and the same date, gold, plots and bag in a new browser context; two accounts, room closed, server restarted, the non-owner reopens with both bags; two members open at once and share one room; a world is deleted, and one that is left goes on for the other member while its maker can still make a new one; 0 console errors.
- W-AC-18 [build] tet's bundle does not grow, the provider SDK is in its own chunk, no secret is in `docs/` or tracked files.

## Decisions

1. Host leaves: a saved world goes on for the others, because the server holds the save. A world without an account ends as before.
2. An account owns at most 10 worlds. Deleting one frees its place (rule 8a); a full account is told so.
3. A deleted owner's world goes to the next member instead of taking the others' farm away.

## Known limits

- An account that left a world it had made cannot read that slot, so the browser logs one refused read (403) each time that account makes a solo world. The alternative, letting it read the slot, would show it a farm it has left.
- A Firestore rule cannot see that an account was deleted, so its last token can still write its own solo slots for up to an hour.
- A solo save is written by its owner's browser, who can edit it, as with localStorage today.
- Closing the page right after an action can leave the cloud up to 60 s behind; the browser copy is sent at the next open on that device.
