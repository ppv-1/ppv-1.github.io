# Gravity Line

Single-player 3D movement platformer. Page: `gravity/index.html`. Specs: `specs/gravity/game.md`, `specs/gravity/editor.md`.

| Where | Holds |
|---|---|
| `engine/player.ts` | Movement at 120 Hz: the heart of the game |
| `engine/world.ts` | Box collision and raycasts |
| `engine/maps/` | One file per map, listed in `maps/index.ts`; `kit.ts` has the building blocks |
| `render/` | Raw WebGL2, no package |
| `session.ts` | The loop: input, fixed steps, camera, drawing, HUD text |
| `keys.ts`, `ghost.ts` | Bindings; recording and replaying the best run |
| `editor/`, `community/` | Level editor and community levels, off until released: switches in `flags.ts`, `?preview=1` shows them |
| `leaderboard.ts`, `community/cloud.ts` | The only files here that may import `firebase` |

- New map: a file in `engine/maps/`, a line in its `index.ts`. See "Adding a map" in the spec.
- Every level from storage or the network goes through `parseLevel` in `engine/level-format.ts`.
- Raise a map's `version` when a change makes old times unfair.
- A change to `firestore.rules` is deployed by the user, together with the page.

Test: `npx vitest run --project gravity`. It does not prove that a map can be finished: play it. Menus and HUD: `node playtest/gravity/menus.mjs`. With Java 21+: `node playtest/gravity/board.mjs`, `node playtest/gravity/editor.mjs`.
