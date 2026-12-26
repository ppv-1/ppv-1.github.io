# Gravity Line

Single-player 3D movement platformer. Page: `gravity/index.html`. Spec: `specs/gravity/game.md`.

| Where | Holds |
|---|---|
| `engine/player.ts` | Movement at 120 Hz: the heart of the game |
| `engine/world.ts` | Box collision and raycasts |
| `engine/maps/` | One file per map, listed in `maps/index.ts`; `kit.ts` has the building blocks |
| `render/` | Raw WebGL2, no package |
| `session.ts` | The loop: input, fixed steps, camera, drawing, HUD text |
| `keys.ts`, `ghost.ts` | Bindings; recording and replaying the best run |
| `leaderboard.ts` | The only file here that may import `firebase` |

- New map: a file in `engine/maps/`, a line in its `index.ts`. See "Adding a map" in the spec.
- Raise a map's `version` when a change makes old times unfair.
- A change to `firestore.rules` is deployed by the user, together with the page.

Test: `npx vitest run --project gravity`. It does not prove that a map can be finished: play it. Leaderboard: `node playtest/gravity/board.mjs` (Java 21+).
