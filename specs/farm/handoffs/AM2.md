# AM2 engine-generators

> History. Paths are as they were before 2026-12-27: tet's `src/{engine,render,net,ui}` is now in `src/tet/`, its specs in `specs/tet/`, `playtest/farm-x.mjs` is `playtest/farm/x.mjs`, and the rules of `CLAUDE.md` are in `specs/guide/`.

## Result

- Six new modules exist in src/farm/engine/ with co-located tests: stream, weather, board, rarity, packs, channels.
- Command: npx vitest run on the six test files. Last line: Tests 29 passed (29).
- Command: npx eslint on the twelve files. Exit 0, no output.
- Command: npx tsc --noEmit. No error in the twelve files.
- Every spec vector is a test: rules 1.3, 2.4, 3.10, 3.11, 15.14 and 17.12.
- Also tested: AL-AC-15 (234, 610 and 840 served soil tiles) and the 100,000 rarity rolls.
- The 100,000 rolls and the 1,000-seed tests finish in well under one second each.

## Interfaces

- stream.ts: stream(seed, index, salt) gives { rng }.
- weather.ts: seasonIndexOf, dayIndexOf, weatherOn, weatherToday, weatherTomorrow.
- board.ts: boardOf(seed, year, season, size, settings). It gives [] when orders are off.
- rarity.ts: rarityOf, withRarity, rollRarity, settingsLuck.
- packs.ts: bagOf, drawSeeds, bagLeft.
- channels.ts: hasChannel, canHoldChannel, fedChannels, wateredByChannels.
- weatherOn and boardOf take a Pick of the settings, so a full WorldSettings also works.

## Open

- AM6 must handle frost. fedChannels and wateredByChannels ignore the weather, as the contract says.
- AM6 must pass the luck factor to rollRarity. It multiplies settingsLuck and the charmwort factor. The function caps the product at MAX_LUCK.
- channels.ts uses tileAt and spawnTile from map.ts. If AM1 makes the board tile Q a new terrain, tileAt must return 'board' for it. Board is not path, so canHoldChannel gives false for it.
- The harvest order amount scales the base 15 plus the random spread. Rule 3.2 does not say this in words, but the vector 15 for spring 1 agrees.

## Do not

- Do not call nextInt on a stream result twice and expect the first value again. The holder changes.
- Do not use state.rng for weather, orders, rarity or packs.
- Do not cache bagLeft across packDraws changes.
