# Gravity Line: level editor and community levels

Approved by the user on 2026-12-26. Rules of the game itself: [game.md](game.md). Players build levels in the game, prove that they can be finished and submit them. The site owner approves each one; then everyone can play it.

## Rules

1. **Flags.** `src/gravity/flags.ts` has `EDITOR_ON` (build, drafts, test) and `COMMUNITY_ON` (submit, review, community list, `?level=` links, likes). Off means no menu entry, no download of the code and no request; a `?level=` link opens the normal menu. Both are on in local development. `/gravity/?preview=1` turns both on in one browser, `?preview=0` off again. It hides unfinished work and protects nothing; the Firestore rules do that.
2. **Level text.** `engine/level-format.ts`. JSON of whole numbers, version 1: sizes in half metres, places in quarter metres, turns in 15° steps, slopes in 5° steps up to 45°. `parseLevel` refuses anything else: unknown kinds, sizes outside 0.5 to 200 m, parts beyond 480 m, more than 400 parts, more than 20 checkpoints, no finish, texts over 30,000 characters. Every level from storage or the network passes through it.
3. **Parts.** Block, wall and tower (any size, turn and slope), red block, and three plates that lie on a surface: jump pad (launch 10 to 40 m/s), checkpoint, finish. One start. The fall limit is 25 m under the lowest top. Open levels get the far skyline. A closed level lets only red blocks hold a grapple.
4. **Editor.** A free camera; parts are placed where it points, against the surface it hits, on a half-metre grid. Turn, tilt, resize, pick up, copy, delete, undo and redo by key, and exact numbers in a panel. Ready-made groups: arch, gallows, bridge, room. Every change is saved in this browser at once, up to 10 drafts (`gravity.drafts`).
5. **Proof.** Test plays the level with the normal game. Reaching the finish in 5 s to 5 min keeps the time and the recording with the exact text. Submit needs a proof for the current text.
6. **Submission.** Needs an account and a player name. A level has a name (3 to 24 characters, as for players) and an optional line of text (up to 120 plain characters). One account has three slots, `gravitySubmissions/<uid>-<0..2>`: a slot is waiting, rejected with a note, or free. A new submission may take a waiting or rejected slot.
7. **Review.** Accounts listed in `gravityAdmins` (by hand, in the Firebase console) see the Review page. They play a submission with the creator's run as the ghost, then approve or reject it. Approving creates, in one step, `gravityLevels/<id>`, `gravityLevelData/<id>`, the creator's row and ghost on the board `u-<id>-1`, and frees the slot. It fails if the creator changed the submission meanwhile.
8. **Approved levels are final.** Only the like count and `hidden` can change. Hiding takes a level off the list and closes its link.
9. **Community page.** 20 levels at a time, newest or most liked first. The text of a level is read only when it is played. Each has a link, `/gravity/?level=<id>`. An account can like a level once and take it back.
10. **Names.** Changing the player name renames rows on built-in boards at once, and on a community board when that player next opens it. The author name on a level stays as approved.

## Acceptance criteria

- GE-AC-1 [unit] A level survives a round trip through its text. Damaged, oversized and hostile texts are refused.
- GE-AC-2 [unit] Every edit can be undone and redone. `pick` finds the right part and face, turned boxes included.
- GE-AC-3 [playtest] `node playtest/gravity-board.mjs`: the rules refuse approval by others, a fourth slot, any change to an approved level, times on a level that is not approved, and hidden levels in the list.
- GE-AC-4 [playtest] `node playtest/gravity-editor.mjs`: a level is built, tested, submitted, approved, opened by its link and finished by a second account, with 0 console errors.
- GE-AC-5 [playtest] The same script on the production build: with the flags off nothing shows, loads or is requested; `?preview=1` and `?preview=0` switch.

## Out of scope

Moving objects, building together, touch, cloud drafts, comments, a report button.
