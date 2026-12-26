# AM1 engine base

> History. Paths are as they were before 2026-12-27: tet's `src/{engine,render,net,ui}` is now in `src/tet/`, its specs in `specs/tet/`, `playtest/farm-x.mjs` is `playtest/farm/x.mjs`, and the rules of `CLAUDE.md` are in `specs/guide/`.

## Result

- The engine compiles against the new types. On default settings a player sees one change: the board tile blocks a step.
- Command: npx vitest run src/farm/engine. Last lines: Test Files 27 passed (27), Tests 457 passed (457).
- Command: npx eslint src/farm/engine. Exit 0, no output.
- Command: npx tsc --noEmit. No error under src/farm/engine.
- Tested here: AL-AC-18, 31, 32, 35, 43 and 44.
- AL-AC-19 is tested with settings and gold only. Each PR adds its own intents to the replay test.

## Interfaces

- settings.ts: the five contract functions.
- farm.ts: createFarm(seed, settings, startingGold). It throws RangeError for a bad value.
- replay.ts: replay(seed, log, untilMs, settings, startingGold).
- clock.ts: dayMinuteOf and nextDate now need the settings as the second argument.
- common.ts: zeroTally, addTally, copyStack, SHOP_CROP_IDS, UPGRADE_LINES, isShopItemId.
- map.ts: BOARD_TILE. Use playerInReach(player, BOARD_TILE.x, BOARD_TILE.y), as economy.ts does for the bin.
- index.ts exports zeroTally, SHOP_CROP_IDS, UPGRADE_LINES, BOARD_TILE, settings.ts and the AM2 lookups.
- test-helpers.ts: makeState accepts settings. addPlayer accepts today and thisSeason.

## Open

- U1 writes upgrades.ts. A tested draft is in the session scratchpad, folder later/.
- T1 writes signals.ts. A draft is in the same folder. T1 also fills tallies and seasonTallies in dayEnded.
- O1 writes orders.ts and fills paidBack. M1 writes pack-shop.ts.
- W1 replaces the fixed weather 'clear' in endDay with weatherToday(state), after the date changes.
- C1 adds the channel to shopStock. checkBuy and applyBuy then need no change.
- R1 adds rarity to canAdd, addItems, moveStack, applyShip, sellPrice and the dayEnded breakdown.
- U1, O1, C1 and M1 move their reasons from Pending to ALL_REASONS in reject.test.ts.

## Do not

- Do not keep a rarity on a withered crop. fromSave refuses that save. R1 must delete it in endDay step 6.
- Do not decrease the order amounts after release. fromSave refuses progress above the amount of its order.
- Do not write a plot and a channel on the same tile. fromSave refuses that save.
- Do not use isPlayerRecord to check the energy of one farm. It accepts 200. A join cuts the energy.
