# Commands

Part of the [guide index](../../CLAUDE.md).

| Task | Command |
|---|---|
| Typecheck, lint, tests, art and paths for the games that differ from `master`, one line per check | `npm run verify` |
| The same for named games, or for everything | `npm run verify -- gravity`, `npm run verify -- --all` |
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

`npm run verify` compares your branch and uncommitted files with `master`. A change to one game never runs the tests of another. Three things are shared: a change to tet or Tillwick also runs the two test files of the production host, which serves both; root config such as `package.json` runs everything; docs, playtests and the landing page run only the path check. The rules are in `tools/verify-areas.ts`. If your branch already touched several games, name the one you want.

Tests of one game: `npx vitest run --project gravity` (`tet`, `farm`, `host`, `tools`). One folder or file: `npx vitest run src/farm/engine`. That filter matches any part of a path, so `server` also finds `farm-server`.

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
| Accounts, on the official Firebase emulators (Java 21+; the first run downloads them through `npx`) | `farm/rules`, `farm/accounts-server`, `farm/account-client`, `farm/accounts`, `gravity/board` (Gravity Line's rules and leaderboard), `gravity/editor` (its editor, community levels and flags) |
| Gravity Line, no emulator | `gravity/menus` (menus, focus, touch, HUD contrast; the landing footer) |
| Balance bots | `farm/econ/run`, then `farm/econ/report`; `farm/econ/tables` |
