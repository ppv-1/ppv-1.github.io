# 1. Product architecture audit

## 1.1 What exists (CONFIRMED)

```mermaid
flowchart LR
  subgraph Pages["GitHub Pages (static, manual deploy)"]
    L["/ landing<br/>HTML + CSS, no script"]
    T["/tet/<br/>React shell + Pixi"]
    F["/farm/<br/>React shell + Pixi"]
  end
  subgraph Render["Render free web service: one Node process"]
    G["gateway.ts<br/>public port, path router"]
    R["relay.ts<br/>ws, tet Versus"]
    C["Colyseus 0.18<br/>FarmRoom, 20 steps/s"]
    A["account routes<br/>/world/open, /world/delete"]
    G -->|"/"| R
    G -->|"/farm"| C
    G -->|"/farm"| A
  end
  FB[("Firebase<br/>Auth + Firestore, Spark plan")]
  T -- "wss /" --> G
  F -- "wss /farm" --> G
  F -- "solo cloud sync (client SDK)" --> FB
  C -- "admin SDK: world saves, leases" --> FB
```

| Layer | tet | Tillwick | Shared today |
|---|---|---|---|
| Rules | `src/engine/` (1 ms ticks) | `src/farm/engine/` (10 ms ticks) | nothing, by rule |
| Render | `src/render/` | `src/farm/render/` | nothing |
| Net model | Client-authoritative: each client simulates itself, relay forwards input logs | Server-authoritative: server steps the engine, clients predict | the gateway and the process |
| Persistence | `localStorage` settings and best run | `localStorage` save, optional Firestore | nothing |
| Server | `server/src/relay.ts` (420 lines) | `farm-server/src/room.ts` (897 lines) + accounts | `gateway.ts`, `host.ts` |
| Browser tests | `playtest/sprint, versus, settings` | 40 `farm-*` scripts | `playtest/lib.mjs` |

Separation of concerns inside each game is strong and enforced by tooling, not by convention: `eslint.config.js` (`local/boundaries`) resolves every import. This is the best structural asset in the repo and should be kept as the model for any shared layer.

## 1.2 Can it carry more games?

**Client: yes, with duplication.** A third game is a new Vite input in `vite.config.ts`, a new page and a new folder. It would copy, for the third time, these honestly generic pieces (CONFIRMED duplicates):

| Generic piece | tet | Tillwick |
|---|---|---|
| Safe storage / `KeyValueStore` | `src/ui/storage.ts` | `src/farm/ui/storage.ts:7-67`, `src/farm/account/cache.ts:84-108` |
| Key capture DOM wiring | `src/ui/input/keys.ts:104-129` | `src/farm/ui/input/keys-dom.ts:46-78` |
| Pixi boot and React mount | `src/render/playfield.ts:167-191`, `PlayfieldView.tsx` | `src/farm/render/app.ts:7-36`, `FarmView.tsx` |
| Room code alphabet and length | `src/net/protocol.ts:37-38` | `src/farm/protocol/constants.ts:11-12` |

Correctly game-specific, do not share: engines, tick accumulators, key routers, connection state machines, HUD, sizing.

**Server: only by editing the gateway.** `gateway.ts:28-37` routes two hard-coded targets. Duplicated between the two servers: room-code generation, a fixed-window rate limiter, `isObj`/int validators, version check, heartbeat. Reconnect exists only in the farm.

**Recommendation.** Share by extraction when game 3 starts, not before (two copies are cheaper than a wrong abstraction):
- `src/shared/` with three zones in ESLint (plain, pixi, react). It needs its own zone above the `src/` deny-list (`eslint.config.js:76`) and an `allowDirs` entry in each strict zone that uses it (`:43-66`).
- A server kit: `createRegistry` (`server/src/rooms.ts`), `rate-limit.ts`, `http-util.ts`, room codes, and a route table for the gateway (`{ prefix, port }[]`).
- Per game, configurable, never shared: authority model, tick rate, protocol, persistence, caps.

## 1.3 Multiplayer infrastructure

```mermaid
sequenceDiagram
  participant P as Player page
  participant G as Gateway
  participant S as Game server (relay or Colyseus)
  P->>G: WebSocket upgrade (path picks the game)
  G->>S: raw TCP pipe, headers replayed, noDelay
  S-->>P: welcome / join, version checked
  loop tet: 50 ms input batches
    P->>S: inputs (seq, upTo)
    S-->>P: opponentInputs, garbage
  end
  loop farm: every 50 ms step
    P->>S: act (seq, intent)
    S-->>P: state patch + events
  end
  Note over S: redeploy: all sockets closed.<br/>tet: both players forfeit.<br/>farm: 4001, no auto-rejoin.
```

| Topic | State | Label |
|---|---|---|
| Lifecycle, tet | Heartbeat 15 s; idle 60 s without a room, 10 min in one; stall 10 s. No reconnect: a drop forfeits (`relay.ts:387-391`) | CONFIRMED |
| Lifecycle, farm | Ping 3 s; seat held 30 s; takeover by player key (`room.ts:470-481, 521`); shutdown sends 4001 which the client treats as final (`coop-session.ts:394`) | CONFIRMED |
| Authority | Farm validates fields, increasing `seq`, owns time and `timeScale`. tet trusts the client: it can send 20-line attacks and never top out (accepted in `specs/protocol.md` assumption 6) | CONFIRMED |
| Guest identity | A guest's player key is client-supplied and synced to the room (`schema.ts:179`); a dropped seat, the host's included, can be taken with the key alone. `sync.md` assumption 1 accepts it | CONFIRMED |
| Caps | tet: 500 rooms, 60 frames/s, 16 kB frames, no connection cap. Farm: 30 messages/s per player (dropped, never disconnects), **no global room or connection cap**, no body limit at matchmaking | CONFIRMED |
| Origin / per-IP | CORS reflects any origin (`http-util.ts:10`); no per-IP limit anywhere | CONFIRMED |
| Persistence | Saved worlds: every 60 s, day end, member change, close; a crash loses about 60 s and a 90 s lease delays reopening. Guest rooms depend on the host's last snapshot (about 30 s) | CONFIRMED |
| Process safety | No `unhandledRejection` handler; Colyseus's own is disabled (`server.ts:58`); code outside `runStep`'s try block (`room.ts:806-820, 253`) can end the process | CONFIRMED |
| Horizontal scale | Blocked by: tet's in-memory registry (`relay.ts:95`), Colyseus local presence and driver (`server.ts:58`), `WorldRegistry` (`server.ts:42`), a gateway that only targets localhost, `numInstances: 1`. The Firestore lease already stops two servers writing one world | CONFIRMED |
| Isolation | One process: a crash or event-loop stall in either game hits both | CONFIRMED |

### Capacity (measured locally, see 07)

At 200 sockets (34 farm rooms of 4 walking players, 32 tet matches) one host process used 21% of one core and 126 MB; farm patch interval p99 was 51.7 ms against a 50 ms step, and tet relay delay p99 2.1 ms. Idle process: 103 MB.

- ESTIMATE: about 0.5% of a core and 0.6 MB per small active farm room on this machine.
- HYPOTHESIS: on Render's free plan (a fraction of one core) CPU, not memory, runs out first, at a few tens of rooms. Not measured there.
- Not measured: large late-game farms. A save can reach 715,638 characters; `toSave` + `JSON.stringify` on the event loop every 60 s per world, and a full schema walk on non-move intents (comment at `room.ts:806`: "several ms on a big farm"), are the likely first stalls. The first room created after start blocked the loop for 839 ms once (cold code).

### What to make generic, what to keep per game

| Generic (build once) | Configurable per game |
|---|---|
| Gateway route table, process guard, request filters | Authority model (relay, server-authoritative, lockstep) |
| Room codes and registry with a global cap | Tick rate and patch policy |
| Rate limiter, per-IP connection cap, origin allowlist | Reconnect window and takeover rules |
| Heartbeat and idle policy | Persistence (none, host snapshot, cloud world) |
| Version handshake with a "server is older/newer" answer | Message schema and validation |
| Metrics endpoint (rooms, sockets, event-loop delay) | Caps per room |

Do not force tet onto Colyseus or the farm onto the relay: the relay is 420 lines and fits a 1v1 input-stream game; Colyseus fits shared state.

## 1.4 Frontend and performance

| Item | Measured | Label |
|---|---|---|
| Landing `/` | 4 requests, 353 kB, of which 329 kB is Tillwick's TTF for one card (`src/site/landing.css:25`); no script | CONFIRMED |
| `/tet/` | 6 requests, 626 kB raw (about 186 kB gzip script); canvas at 102 ms locally | CONFIRMED |
| `/farm/` menu | 8 requests, 1.67 MB raw; script 1.30 MB raw, about 367 kB gzip; then atlas 312 kB (10 kB gzip) and sheet 40 kB on play | CONFIRMED |
| Shared chunk | 498 kB (156 kB gzip): React, react-dom, Pixi core | CONFIRMED |
| Farm chunk | 757 kB (211 kB gzip). It was 348 kB in the committed `docs/`, which predates the roadmap | CONFIRMED |
| `@colyseus/sdk` | Statically imported at `src/farm/App.tsx:9`, so solo players download it | CONFIRMED |
| Atlas data | Shipped twice: inlined in script (`src/farm/ui/panels/icon-frame.ts:3-4`) and fetched (`src/farm/render/atlas.ts:10-23`) | CONFIRMED |
| Firebase | Lazy, 345 kB (77 kB gzip), only when accounts are on (`src/farm/account/index.ts:104`) | CONFIRMED |
| Font | 329 kB uncompressed TTF; a WOFF2 subset would be a fraction | CONFIRMED size, ESTIMATE saving |
| Runtime | One rAF loop per game; HUD reaches React at most every 100 ms; terrain baked per 16x16 chunk and culled; sprites pooled. No per-frame allocation found in the files read | CONFIRMED |
| Caching | GitHub Pages sets short cache lifetimes and cannot be configured; hashed asset names make this safe but repeat visits revalidate | HYPOTHESIS (not measured against the live site) |

## 1.5 Data, auth and error handling

- **Auth (CONFIRMED sound):** rules allow reads to members and writes to one's own solo worlds with key, size, revision and timestamp checks (`firestore.rules:40-50`); the server verifies ID tokens with revocation (`farm-server/src/accounts/firebase.ts:72`); delete routes use the verified uid. The one query (`array-contains` on `memberUids`) needs only the automatic index.
- **Quota (CONFIRMED arithmetic):** 1,440 writes a day per always-open world; 20,000 daily writes is about 13 such worlds or 333 world-hours. The world list downloads and validates every full save to show a date (`src/farm/account/firebase.ts:195`, `accounts.ts:259,315`). No write-rate limit in the rules.
- **Client persistence:** solo saves every 60 s and on hide, synchronously; a cloud autosave rewrites `localStorage` three times (`solo-world.ts:286, 229, 245`).
- **Recovery gaps (CONFIRMED):** no React error boundary; Tillwick's `tick()` runs `step()` before scheduling the next frame with no guard (`play-loop.ts:147-151`); WebGL context loss shows "reload" and never clears; a co-op session whose graphics fail stops ticking its connection (already in `CLAUDE.md` as a gap).
- **Good (CONFIRMED):** corrupt and newer saves are told apart and never overwritten silently; migrations run on a copy; a failed SDK import falls back to device copies; conflict handling for cloud worlds is revision-checked with a backup.

## 1.6 Deployment

- The page is deployed by hand through `pages.yaml` (intended). The server deploys itself on every merge (`render.yaml`). The two are coupled by `PROTOCOL_VERSION`, so the safe sequence depends on a person remembering it (F4).
- `docs/` is still committed (40 files) although the deploy workflow builds its own. It is stale against `master` and every local `npm run build` dirties the tree. Recommendation: stop tracking it once you confirm Pages uses the Actions source.
- The free instance sleeps after 15 minutes idle and takes about a minute to wake (decisions log). This is the largest latency a real player meets; it is a plan limit, not a code issue.
