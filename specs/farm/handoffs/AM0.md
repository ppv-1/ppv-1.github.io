# AM0 base integration

> History. Paths are as they were before 2026-12-27: tet's `src/{engine,render,net,ui}` is now in `src/tet/`, its specs in `specs/tet/`, `playtest/farm-x.mjs` is `playtest/farm/x.mjs`, and the rules of `CLAUDE.md` are in `specs/guide/`.

## Result

- The base changes nothing that a player can see or do on default settings.
- The map keeps the path at (16,4). The terrain type `board` and the constant `BOARD_TILE` exist.
- The server makes each new farm with the settings from the create options.
- The page always sends `DEFAULT_SETTINGS` and `STARTING_GOLD`.
- The prediction uses the settings of the farm.

## Interfaces

- `predictLocal` in `src/farm/net/predict.ts` takes the settings as its last argument.
- `NEW_FARM` in `src/farm/net/coop-session.ts` holds the create values.
- `REJECT_MESSAGES` in `src/farm/ui/messages.ts` has a text for each new reason.

## Open

- O1 changes row 4 of `MAP_ROWS` to `F.###D###...====Q....B........~~~~~....F`.
- O1 adds the tests for the character Q, and the save test that refuses a channel on tile (16,4).
- S1 replaces `NEW_FARM` with the choice of the player.
- S2 shows the settings of the farm in `guide.ts`, `snapshot.ts` and `summarize.ts`. These files use the default constants.

## Do not

- Do not draw the board and block its tile in different PRs.
