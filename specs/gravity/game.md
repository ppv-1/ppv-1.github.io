# Gravity Line spec

A single-player 3D movement platformer at `/gravity/`. Requested by the user on 2026-12-26. Rules: [CLAUDE.md](../../CLAUDE.md). Movement comes first; everything else serves it. Numbers live in `src/gravity/engine/constants.ts`.

## Rules

1. **Simulation.** `src/gravity/engine/` is pure: 120 fixed steps per second, one velocity vector per player, no clock, no DOM. The shell accumulates real time, runs whole steps and draws an interpolated position. The same inputs give the same run at any frame rate.
2. **World.** Solid oriented boxes, in metres. The player is a capsule built from spheres. A step is split so that no sphere moves more than half its radius between collision checks. A surface is ground when its normal has y > 0.7.
3. **Velocity.** Nothing resets horizontal velocity. A move only adds forces, turns the vector, or removes the part that points into a surface. Going from one ground plane to another keeps speed.
4. **Ground.** Speed above the run speed bleeds off slowly instead of being clamped. Downhill raises the run speed, uphill lowers it. Jumps have coyote time and an input buffer.
5. **Slide.** Lower body, low friction, full gravity along the slope, limited steering. A slow entry gets one push, with a cooldown. The player stays low under a low ceiling.
6. **Slide jump and hop.** A jump keeps all horizontal speed. A jump just after landing skips ground friction and adds a little speed, less the faster the player already is.
7. **Wall run.** Starts by itself in the air near a near-vertical wall with speed along it. Gravity is weak at first and grows. Ends when the wall ends, speed is too low, time is up or the player steers away.
8. **Wall bounce.** Jump near a wall: an impulse away from it, the speed along it kept, part of the speed into it returned, and steering from the held direction. Repeated bounces off one wall lose height until another surface is touched.
9. **Grapple.** Held button. A ray along the camera finds the surface; a nearby anchor within a small cone wins. The rope is a damped spring that only pulls, and it reels in. Releasing keeps velocity. The rope breaks when geometry blocks it.
10. **Air.** Input adds acceleration along the held direction up to a small speed in that direction, so turning while strafing gains speed. Gain stops at a soft cap; turning does not.
11. **Dive.** Turns velocity down and forward and falls faster. Releasing pulls out: downward speed turns back into forward speed. Landing a dive into a slide keeps part of the fall speed.
12. **Super jump.** On the ground above a minimum speed: spends part of the horizontal speed for height. Holding back spends more (higher), forward spends less (further). It costs momentum and has a cooldown.
13. **Course.** One course with a start, checkpoints, a finish and at least two routes through each section. A fall returns the player to the last checkpoint; R returns to the start and resets the clock.
14. **Controls.** WASD, mouse, Space, Shift sprint, Ctrl or C slide, C dive in the air, left mouse grapple, E super jump, R reset. The settings page, open from the start and pause menu, has a mouse sensitivity slider (0.2 to 3 times, stored under `gravity.look`), lists every control and rebinds it to a key or mouse button; a key in use swaps, Esc cancels, and the choice is stored under `gravity.keys`. C also slides because Ctrl+W closes a browser tab; full screen locks those keys where the browser allows it, and leaving the page while playing asks first. The mouse is captured with raw movement where the system has it; if the browser refuses, the HUD says so and the next click tries again.
15. **Look.** Drawn on paper: graphite hatching by light, ink edges, mist for depth, one vermilion accent for things to grapple, the scarf and the finish. No art files.
16. **Feedback.** Field of view and trails grow with speed; small roll on walls and dip on landing. All three are off with `prefers-reduced-motion`. The HUD shows speed, state, super jump readiness, time and the controls.
17. **Leaderboard.** Reaching the finish releases the mouse and asks for a name (1 to 16 characters, remembered in the browser). Saving adds `{ name, ms, at }` to the Firestore collection `gravityRuns`; the board shows the ten fastest and marks the new one. The start and pause menu opens it too. No sign-in: `firestore.rules` lets anyone read ten runs and add one between 10 s and 1 h, and nobody change or delete one. Times come from the browser, so they can be forged. Firebase is contacted only when the board opens or for the ghost. Without the `VITE_FIREBASE_*` values the board says it is not connected and the game works as before.
18. **Ghost.** A run records the runner's position and state 20 times a second, up to 5 minutes. Saving the time also saves the recording as `gravityGhosts/<run id>`, in one step with its run. The game replays the fastest run of the board that has a recording as a pale, see-through runner, on the player's own clock: it starts when the player starts and waits in a pause. It has no collision, rope or shadow, and its name and time stand under the clock. A new best replaces it at once. "Race the ghost of the best run" in the settings turns it off (`gravity.ghost`, on at first); while it is off, playing contacts no Firebase.

## Acceptance criteria

- GL-AC-1 [unit] Rules 3 to 12 each have a test that measures velocity or height.
- GL-AC-2 [unit] No tunnelling at the speed cap; standing still on ground and slope does not drift.
- GL-AC-3 [unit] A scripted player, using inputs only, finishes the course; the same inputs give the same final state.
- GL-AC-4 [manual, not done yet] In a browser with real keys and mouse, every move works, the course can be finished, and there are 0 console errors.
- GL-AC-6 [playtest] `node playtest/gravity-board.mjs` exits 0: the rules allow and deny as rule 17 says, and a finished run in the browser is saved and listed (Firestore emulator).
- GL-AC-7 [unit, playtest] A replay stays within 0.6 m of the run it recorded; `gravity-board.mjs` saves a run, sees its ghost named in the next one, and turns it off.
- GL-AC-5 [build] `docs/gravity/index.html` is built.

## Out of scope

Sound, gamepad, touch, server-checked times, name moderation, moving geometry, rope wrapping round corners, ledge climbing.
