# Architecture: who owns what and may import what

Part of the [guide index](../../CLAUDE.md).

| Path | Owns | May import |
|---|---|---|
| `src/tet/engine/` | Pure rules: `types.ts`, RNG, 7-bag, pieces and SRS kicks, board, `advance` (the fixed-tick step), T-spin, combo/B2B, garbage maths, replay | nothing outside `src/tet/engine/` |
| `src/tet/render/` | PixiJS v8 playfield and mini opponent view; slices the mino strip; effects (flash, shake) | `src/tet/engine/` |
| `src/tet/net/` | WebSocket client and `protocol.ts` (wire types shared with the server) | `src/tet/engine/` |
| `src/tet/ui/`, `src/tet/main.tsx`, `src/tet/App.tsx`, `src/tet/style.css`, `index.html` | React shell: menus, HUD, screens, settings, key capture (`input/`), loop helpers (`loop/`), session controllers (`session/`), dev handle (`dev.ts`, DEV builds only) | engine, render, net |
| `server/` | Node + `ws` relay: rooms by code, shared seed, relays inputs and garbage | `src/tet/net/protocol.ts`, `src/tet/engine/` |
| `src/farm/engine/` | Tillwick's pure rules: `types.ts`, clock, map, crops, inventory, economy, day end, save, replay | nothing outside itself, no package |
| `src/farm/protocol/` | Colyseus schema, message types, validators, state converters, `FarmSession` types (shared with the farm server) | farm engine, `@colyseus/schema` |
| `src/farm/render/` | PixiJS farm view | farm engine, `src/farm/assets/`, `pixi.js` |
| `src/farm/account/` | Optional sign-in, cloud worlds, solo cloud sync; `firebase.ts` is the only client file with the provider SDK, loaded on demand | farm engine, protocol; `firebase` in `firebase.ts` only |
| `src/farm/net/` | Colyseus client, connection states, prediction, interpolation, co-op session | farm engine, protocol, `@colyseus/sdk` |
| `src/farm/ui/`, `src/farm/main.tsx`, `src/farm/App.tsx`, `src/farm/style.css`, `farm/index.html` | Tillwick's React shell: screens, HUD, panels, input, camera, solo session, DEV handle, the bundled font (`ui/fonts/`) | anything under `src/farm/`, React |
| `src/gravity/engine/` | Gravity Line's pure rules: 120 Hz movement simulation, box collision, the course as data | nothing outside itself, no package |
| `src/gravity/render/` | Raw WebGL2 view (PixiJS is 2D): shaders, instanced boxes, the runner | gravity engine, no package |
| `src/gravity/` (rest), `gravity/index.html` | React shell, session loop, input, camera, settings, leaderboard, level editor (`editor/`), community levels (`community/`), feature flags (`flags.ts`) | anything under `src/gravity/`, React; `firebase` in `leaderboard.ts` and `community/cloud.ts` only |
| `farm-server/` | Colyseus room and server, the path gateway, the production host, accounts and world saves (`src/accounts/`) | farm engine, protocol, `@colyseus/*`, `ws`; `server/src/relay.ts` (host only); `firebase-admin` in `src/accounts/firebase.ts` only |
| `tools/farm-art/`, generated `src/farm/assets/` | Pixel art as data and the bake script | Node built-ins |
| `index.html`, `src/site/`, `tet/index.html` | Landing page (static HTML and CSS, no script); tet's page | no code from either game; by URL only, each game's font files and `src/farm/assets/preview.png` |
| `playtest/` | Playwright scripts for the browser playtests, and tet's test-only autoplayer | `src/tet/engine/` (shape data and constants only); otherwise it drives the running app |
| Root config (`package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `eslint.config.js`, `server/tsconfig.json`, `farm-server/tsconfig.json`, `tools/tsconfig.json`, `render.yaml`, `firebase.json`, `firestore.rules`, `firestore.indexes.json`, `.env.production`, `.mcp.json`, `.gitignore`) and this file | Main session only. Agents ask before changing it. | n/a |

Dependency rules:
- **Each engine imports nothing outside its own folder**, and never imports `pixi.js`, `react` or DOM APIs.
- `pixi.js` is imported only under `src/tet/render/` and `src/farm/render/`. React is imported only under `src/tet/ui/`, `src/farm/ui/` and `src/gravity/` (plus each game's `App.tsx` and `main.tsx`).
- PixiJS renders the playfield only, mounted in one React component per game.
- Account secrets (`FIREBASE_SERVICE_ACCOUNT`) live only in the server's environment: never in client code, `VITE_*`, `.env.production`, `docs/` or git.
- The games never import each other. ESLint resolves every import and enforces all of the above (`local/boundaries` in `eslint.config.js`).

`docs/` is build output: never write specs or notes there. The specs are listed in the [spec index](../README.md).
