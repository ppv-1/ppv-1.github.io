# Commands

Part of the [guide index](../../CLAUDE.md).

| Task | Command |
|---|---|
| Every check at once, one line each (typecheck, lint, tests, art, paths) | `npm run verify` |
| Client dev server | `npm run dev` |
| Production build (writes `docs/`, the GitHub Pages folder) | `npm run build` |
| Typecheck client, tet server, farm server and tools | `npm run typecheck` |
| Unit tests, one run | `npm test` |
| Lint (also enforces the [dependency rules](architecture.md)) | `npm run lint` |
| Server dev, restarts on change | `npm run server:dev` |
| Server, one run | `npm run server` |
| Farm server (Colyseus, port 2567): dev, one run | `npm run farm:server:dev`, `npm run farm:server` |
| Production host: gateway, tet relay and farm server on `PORT` | `npm run host` |
| Bake the farm spritesheet (`-- --check` fails if it is stale) | `npm run farm:art` |

Direct forms used in verification: `npx tsc --noEmit` (client), `npx tsc --noEmit -p server`, `-p farm-server`, `-p tools`. Both servers and the art tools run TypeScript directly on Node 24 (type stripping). There is no server build step, so no decorators.

One area only: `npx vitest run src/farm/engine`, or any other folder or file.

## Playtests

They use installed Edge, and each script starts and stops its own servers on free ports. Where Edge is missing, many of the farm scripts accept `PW_CHROMIUM`, the path of an installed Chromium. Helpers and traps: [playtest/CLAUDE.md](../../playtest/CLAUDE.md).

| Area | Scripts, run as `node playtest/<path>.mjs` |
|---|---|
| tet | `tet/sprint`, `tet/versus`, `tet/settings` |
| Tillwick, core | `farm/solo`, `farm/coop`, `farm/settings`, `farm/perf`, `farm/audio` |
| Tillwick, almanac | `farm/upgrades`, `farm/weather`, `farm/orders`, `farm/channels`, `farm/rarity`, `farm/recap`, `farm/mystery` |
| Tillwick, Clearing | `farm/overgrowth`, `farm/clearing`, `farm/wild`, `farm/storage`, `farm/balance` |
| Tillwick, Stock | `farm/stock-save`, `farm/pens`, `farm/orchard`, `farm/compost`, `farm/decor`, `farm/stock-orders` |
| Tillwick, Pond and pantry | `farm/pantry-base`, `farm/fishing`, `farm/machines`, `farm/pantry-orders`, `farm/pantry` |
| Tillwick, Ledger | `farm/ledger-base`, `farm/skills`, `farm/log`, `farm/year`, `farm/measure` |
| Built site (after `npm run build`) | `site/production`, `site/farm-site` |
| Accounts, on the official Firebase emulators (Java 21+; the first run downloads them through `npx`) | `farm/rules`, `farm/accounts-server`, `farm/account-client`, `farm/accounts`, `gravity/board` (Gravity Line's leaderboard) |
| Balance bots | `farm/econ/run`, then `farm/econ/report`; `farm/econ/tables` |
