# Tillwick client

Farm sim, solo or co-op for 1 to 4. The code slug is always `farm`. Specs: `specs/farm/`; the later updates amend the game and ui specs and win where they differ.

| Folder | Holds | Start at |
|---|---|---|
| `engine/` | Pure rules (own note) | `engine/index.ts` |
| `protocol/` | Wire types shared with `farm-server/` (own note) | `protocol/index.ts` |
| `render/` | PixiJS farm view; only place here for `pixi.js` | `render/index.ts` |
| `net/` | Colyseus client, prediction, co-op session | `net/coop-session.ts` |
| `account/` | Optional sign-in and cloud saves; the SDK only in `account/firebase.ts` | `account/index.ts` |
| `ui/` | React: `screens/`, `hud/`, `panels/`, `input/`, `session/`, `audio/` | `ui/screens/PlayScreen.tsx` |
| `assets/` | Generated. Never edit by hand; run `npm run farm:art` | |

- Pure logic sits in `.ts` beside the `.tsx` that shows it, so it can be tested in Node.
- `ui/dev.ts` is the playtest handle (`window.__farm`), DEV builds only.
- UI, HUD and art work: opus with the design skills (`specs/guide/agents.md`).
- Player-facing text and `docs/` never name another farming game.

Test: `npx vitest run src/farm/<folder>`. Browser: `node playtest/farm/solo.mjs`, `node playtest/farm/coop.mjs`.
