# Tillwick server and production host

Colyseus room server, plus the host that Render runs for both online games. Specs: `specs/farm/sync.md`, `specs/farm/accounts.md`, `specs/farm/site.md` rule 5.

| File in `src/` | Holds |
|---|---|
| `host.ts` | Production entry (`npm run host`): gateway, tet's relay and this server on one `PORT` |
| `gateway.ts` | `/farm` goes to Colyseus, everything else to the relay |
| `index.ts`, `server.ts` | This server alone (`npm run farm:server`) |
| `room.ts` | One farm: joins, intents, steps, saves |
| `open-world.ts`, `world-session.ts` | Saved worlds and their lease |
| `accounts/` | Backend; `firebase-admin` only in `accounts/firebase.ts`, `memory.ts` for tests |

- Runs TypeScript directly on Node 24: no build step, decorators, `enum` or parameter properties.
- `render.yaml` starts `farm-server/src/host.ts`. Moving that file breaks production.
- The server is authoritative: never trust a client value that the protocol did not validate.
- `/world/open` always answers 200, with refusals in the body.
- `test-helpers.ts` boots a real server in-process.

Test: `npx vitest run farm-server`. Browser: `node playtest/farm/coop.mjs`.
