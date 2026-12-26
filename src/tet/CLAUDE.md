# tet

Block stacking: 40-Line Sprint and Versus. Page: `tet/index.html`. Specs: `specs/tet/`.

| Folder | Holds | Start at |
|---|---|---|
| `engine/` | Pure rules in 1 ms ticks; `advance(state, events, untilMs)` | `index.ts` (public API) |
| `render/` | PixiJS playfield; only place for `pixi.js` | `index.ts`, `slices.ts` (mino strip) |
| `net/` | WebSocket client and wire types, shared with `server/` | `protocol.ts` |
| `ui/` | React shell; `session/` holds the game controllers | `session/sprint.ts`, `session/versus.ts` |

- `engine/types.ts` is frozen: ask the user first. Its comments still name the engine spec by its old path, without the tet folder.
- Render and UI only read `GameState`. Effects come from the events that `advance` returns.
- The relay never simulates. Each client runs its own game and streams inputs.
- The mino strip is imported with `?inline` so the asset's file name never ships.
- `ui/dev.ts` is the playtest handle (`window.__tet`), DEV builds only.
- Browsers stop animation frames in hidden tabs: a two-player check needs two visible pages.

Test: `npx vitest run src/tet server`. Browser: `node playtest/tet/sprint.mjs`, `node playtest/tet/versus.mjs`.
