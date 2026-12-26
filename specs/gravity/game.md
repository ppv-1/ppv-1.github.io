# Gravity Line spec

A single-player 3D movement platformer at `/gravity/`. Requested by the user on 2026-12-26. Rules: [CLAUDE.md](../../CLAUDE.md). Movement comes first; everything else serves it. Numbers live in `src/gravity/engine/constants.ts`.

## Rules

1. **Simulation.** `src/gravity/engine/` is pure: 120 fixed steps per second, one velocity vector per player, no clock, no DOM. The shell accumulates real time, runs whole steps and draws an interpolated position. The same inputs give the same run at any frame rate.
2. **World.** Solid oriented boxes, in metres. The player is a capsule built from spheres. A step is split so that no sphere moves more than half its radius between collision checks. A surface is ground when its normal has y > 0.7.
3. **Velocity.** Nothing resets horizontal velocity. A move only adds forces, turns the vector, or removes the part that points into a surface. Going from one ground plane to another keeps speed.
4. **Ground.** Speed above the run speed bleeds off slowly instead of being clamped. Downhill raises the run speed, uphill lowers it. Jumps have coyote time and an input buffer.
5. **Slide.** Lower body, low friction, full gravity along the slope, limited steering. A slow entry gets one push, with a cooldown. The player stays low under a low ceiling.
6. **Slide jump and bunny hop.** A jump keeps all horizontal speed. A jump just after landing skips ground friction and adds a little speed, less the faster the player already is. Holding jump above 8 m/s hops on every landing and keeps the speed, without the gain. The HUD counts hops in a row; staying on the ground for more than 0.1 s ends the chain. There is no key of its own.
7. **Wall run.** Starts by itself in the air near a near-vertical wall with speed along it. Gravity is weak at first and grows. Ends when the wall ends, speed is too low, time is up or the player steers away.
8. **Wall bounce.** Jump near a wall: an impulse away from it, the speed along it kept, part of the speed into it returned, and steering from the held direction. Repeated bounces off one wall lose height until another surface is touched.
9. **Grapple.** Held button. A ray along the camera finds the surface; a nearby anchor within a small cone wins. The rope is a damped spring that only pulls, and it reels in. Releasing keeps velocity. The rope breaks when geometry blocks it.
10. **Air.** Input adds acceleration along the held direction up to a small speed in that direction, so turning while strafing gains speed. Gain stops at a soft cap; turning does not.
11. **Dive.** Turns velocity down and forward and falls faster. Releasing pulls out: downward speed turns back into forward speed. Landing a dive into a slide keeps part of the fall speed.
12. **Super jump.** On the ground above a minimum speed: spends part of the horizontal speed for height. Holding back spends more (higher), forward spends less (further). It costs momentum and has a cooldown.
13. **Course.** Every map has a start, checkpoints, a finish and at least two routes through each section. A fall returns the player to the last checkpoint; R returns to the start and resets the clock. The clock starts with the first input of any kind except looking around, runs in steps of 1/120 s and is shown to the millisecond, with minutes only from one minute up.
14. **Controls.** WASD, mouse, Space, Shift sprint, Ctrl or C slide, C dive in the air, left mouse grapple, E super jump, scroll up tap strafe, R reset. The settings page, open from the start and pause menu, has a mouse sensitivity slider (0.2 to 3 times, stored under `gravity.look`), lists every control and rebinds it to a key, mouse button or the wheel; every control has an optional second key, empty at first; a key in use swaps, unless that would leave a control without any; Delete clears a second key, Esc cancels, and the choice is stored under `gravity.keys`. C also slides because Ctrl+W closes a browser tab; full screen locks those keys where the browser allows it, and leaving the page while playing asks first. The mouse is captured with raw movement where the system has it; if the browser refuses, the HUD says so and the next click tries again.
15. **Look.** Drawn on paper: graphite hatching by light, ink edges, mist for depth, one vermilion accent for things to grapple, the scarf and the finish. No art files.
16. **Feedback.** Field of view and trails grow with speed; small roll on walls and dip on landing. All three are off with `prefers-reduced-motion`. The HUD shows speed, state, super jump readiness, time and the controls. Speed, state and time stand on a translucent paper backing: the drawing shows through, and their text keeps a contrast of at least 4.5:1 over any part of the drawing.
17. **Leaderboard and accounts.** Each map has its own board: the ten fastest players, one row each with their best time. Everyone can play and read the boards without an account; saving a time needs one. Sign-in is Firebase Auth as in Tillwick (Google, or email and password), and one sign-in counts for both games. Reaching the finish releases the mouse. A signed-in player's run is saved by itself. An account without a name chooses one first; a signed-out player is offered to sign in, which keeps the finished run, or to run again. A name is unique among accounts whatever its case, 1 to 16 characters out of A to Z, digits, single spaces and `. _ -` (no look-alikes from other alphabets), and the same on every map. It can be changed, which frees the old one and renames the player's rows (`gravityProfiles/<uid>`, `gravityNames/<lower-case name>`). An account keeps its ten best times per map, which only its owner sees; a slower one is not kept. All of it is one document per account, `gravityMaps/<board>/gravityPlayers/<uid>`: `{ name, best, times, at }`. `firestore.rules` holds the owner, the ten times, `best` as the first of them, never slower than before, between 5 s and 1 h, in whole milliseconds. The account id is public with the row; the email is not. Times come from the browser, so they can be forged. Firebase is contacted only when the board opens or for the ghost. Without the `VITE_FIREBASE_*` values the board says it is not connected and the game works as before. Runs saved before accounts (`gravityRuns`) belong to nobody and are no longer shown.
18. **Ghost.** A run records the runner's position and state 20 times a second, up to 5 minutes. A map has one recording, `gravityMaps/<board>/gravityGhosts/best`: `{ uid, data, ms, at }`. A run sends its recording only when it beats the recorded time, in one step with that time, and overwrites the old one; the rules refuse a slower one. The game replays it as a pale, see-through runner, on the player's own clock: it starts when the player starts and waits in a pause. It has no collision, rope or shadow, and its name and time stand under the clock. A new best replaces it at once. "Race the ghost of the best run" in the settings turns it off (`gravity.ghost`, on at first); while it is off, playing contacts no Firebase.
19. **Maps.** There are eight, in two groups in the picker. Open: First Line, High Dive (a turn, a climb, a long dive), Rooftops (jump pads and double jumps) and Highwire (chained swings, thin beams for walking). Closed on every side: Undercroft (a beam, baffles, a shaft, pits), Slipway (fast slides), Crosswall (wall runs that change sides) and The Well (straight up). `anchorsOnly` on a map lets only the red blocks hold a grapple; closed maps use it, as every ceiling would hold one otherwise. `hall` in `kit.ts` makes the walls, floors, ceilings and beams of a closed map, and `lamp` a red block under a ceiling. A map is one file in `src/gravity/engine/maps/`, listed in `maps/index.ts`. Nothing else changes: the menu shows a picker from two maps on, and each map has its own leaderboard and ghost. `maps.test.ts` checks every listed map. The menu remembers the chosen map (`gravity.map`); choosing another ends the current run. A board is named by map id and version, at `gravityMaps/<id>-<version>`. Raise `version` when a change makes old times unfair; the old board stays in the database.

20. **Tap strafe.** Each notch of the wheel (scroll up; can be rebound) is one tap of forward. In free flight a tap turns the flight path by up to 0.52 rad (30°) towards forward plus the held A or D, at a cost of 4 % of speed per radian. Taps work in full for 0.8 s after leaving the ground, a wall or a pad and fade out over the next 0.7 s. Taps closer than 0.04 s are ignored, so a free-spinning wheel has no advantage. No effect on the ground, on a wall, on the rope or in a dive.
21. **Jump pads.** A box of kind `pad` with a `launch` speed; `pad(x, y, s, up)` in `kit.ts`. Touching its top throws the player up at that speed and keeps the horizontal speed, whether running, sliding or falling. Red rings mark it. A pad also gives one extra jump in the air, shown in the HUD: it adds 3 m/s of rise and gives at least 10, keeps the horizontal speed and opens the tap strafe window again. A wall jump comes first when a wall is near; landing takes the extra jump away.
22. **Menus.** Every panel stays inside the window and scrolls when it is taller, down to 720x450 (200% zoom of 1440x900). Opening a panel, pausing and finishing move the keyboard focus to the panel's heading; going back to the menu returns it to the button that opened the page; opening the sign-in form moves it to the first choice. Without a fine pointer the menu shows "Gravity Line needs a keyboard and a mouse." in place of the play buttons. A touch during play pauses the run, so nobody is left without the menu.

### Adding a map

1. Write `src/gravity/engine/maps/<id>.ts`. The parts (`block`, `ramp`, `pad`, `anchor`, `gallows`, `bridge`, `arch`, `piers`, `skyline`) are in `kit.ts`; `first-line.ts` shows them in use.

   ```ts
   import { arch, block, DEEP, ramp, skyline } from './kit.ts'
   import type { MapDef } from './kit.ts'

   export const LONG_FALL: MapDef = {
     id: 'long-fall',
     version: 1,
     name: 'Long Fall',
     hint: 'One slide, one jump.',
     spawn: { x: 0, y: 60.2, s: 0, yaw: 0 },
     killY: -16,
     boxes: [
       // x from -8 to 8, up from the mist to 60, along the course from -8 to 10.
       block([-8, 8], [DEEP, 60], [-8, 10], { kind: 'tower', checkpoint: 0 }),
       // Centre x 0, 12 wide, top edge from (10 along, 60 high) to (90 along, 24 high).
       ramp(0, 12, [10, 60], [90, 24]),
       block([-10, 10], [DEEP, 20], [106, 140], { kind: 'tower' }),
       block([-3, 3], [19.5, 20.06], [125, 135], { kind: 'finish' }),
       ...arch(-4, 4, 20, 130, 7),
       ...skyline(-40, 200),
     ],
   }
   ```

2. Add `LONG_FALL` to the list in `maps/index.ts`.
3. Run `npx vitest run src/gravity`. It proves the map is well formed, not that it can be finished: play it to the end. The leaderboard takes no time under 5 s.

## Acceptance criteria

- GL-AC-1 [unit] Rules 3 to 12, 20 and 21 each have a test that measures velocity or height.
- GL-AC-2 [unit] No tunnelling at the speed cap; standing still on ground and slope does not drift.
- GL-AC-3 [unit] A scripted player, using inputs only, finishes the course; the same inputs give the same final state.
- GL-AC-4 [manual, not done yet] In a browser with real keys and mouse, every move works, the course can be finished, and there are 0 console errors.
- GL-AC-6 [playtest] `node playtest/gravity/board.mjs` exits 0: the rules allow and deny as rule 17 says; in the browser a signed-out run offers sign-in, the same run is saved by itself after a name is chosen, a taken name is refused, a new name replaces the old one, and the board shows one row per player (Firebase emulators).
- GL-AC-7 [unit, playtest] A replay stays within 0.6 m of the run it recorded; `gravity/board.mjs` saves a run, sees its ghost named in the next one, and turns it off.
- GL-AC-8 [unit, playtest] Every listed map has a unique id, a finish, and solid ground at its start and checkpoints; `gravity/board.mjs` adds a map to the list and sees the picker, its own board and its own ghost.
- GL-AC-9 [playtest] `node playtest/gravity/menus.mjs` exits 0: HUD contrast on a dark map, and every part of rule 22.
- GL-AC-5 [build] `docs/gravity/index.html` is built.

## Out of scope

Sound, gamepad, touch, server-checked times, name moderation, moving geometry, rope wrapping round corners, ledge climbing.
