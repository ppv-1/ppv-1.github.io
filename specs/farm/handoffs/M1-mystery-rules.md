# M1 mystery seeds, rules

> History. Paths are as they were before 2026-12-27: tet's `src/{engine,render,net,ui}` is now in `src/tet/`, its specs in `specs/tet/`, `playtest/farm-x.mjs` is `playtest/farm/x.mjs`, and the rules of `CLAUDE.md` are in `specs/guide/`.

## Result

- The engine does almanac.md rule 17 without its interface: packs, the bag and the five crop effects.
- Commands: npx vitest run src/farm farm-server, npm run typecheck, npx eslint src/farm farm-server.
- Last line of the tests: Tests 1 failed | 1359 passed (1360). The failure is the 5 s timeout in `farm-server/src/accounts/config.test.ts`. That file passes when it runs with one other file. The other two commands give exit 0.
- Tested here: AL-AC-47 to 54, and AL-AC-19 for packs. A room test buys a pack with two clients. No browser check ran.
- The protocol, the save format and the server code needed no change.

## Files

- New in `src/farm/engine/`: `crop-effects.ts`. `pack-shop.ts` now has the rules. Each has a test file.
- Changed: `actions.ts`, `day-end.ts`, `crops.ts`, `map.ts`, `channels.ts`, `index.ts`.

## Interfaces for M2

- To buy, send `{ type: 'buyPack', size }`. The size is 3, 5 or 10. `PACK_PRICES[size]` is the price.
- For the disabled reason, call `validateIntent` with that intent. `REJECT_MESSAGES` has all the texts.
- `packOpened { playerId, size, seeds, cost }` goes to all players. `seeds` is in draw order. Turn the packets over in that order.
- `bagLeft(state)` gives the count of each pack crop left in the current bag. `state.packBought` is true until the next morning.
- `auraTiles(state, tile)` gives the tiles for `highlight.aura`. It gives `[]` for a crop that helps no tile now.
- `CROPS[id].effect` is `waters`, `refreshes`, `hurries`, `luck`, `copies` or null. `ZESTROOT_ENERGY` and `CHARM_LUCK` have the numbers.
- The effects send no event of their own. Energy and crops change in the state, together with `harvested`.

## Texts still missing

- The heading "Mystery seeds", the three pack rows, and the "Left in this bag" line.
- "Can sell for less than it costs." on the pack row.
- One line for each crop that says what it does. With `rarity` at `off`, the charmwort line must say that it has no effect.
- The toast "Ada opened a mystery pack: 2 Mistcup, 1 Gildplum.", for other players only.
- The table of the six crops in How to play. `cropRows` in `guide.ts` lists shop crops only.
- `cropFacts` in `rows.ts` lists all four seasons for a pack crop. A shorter text is better.

## Decisions

- `inventoryFull` does not depend on the draw. If it did, a player with a nearly full bag could learn what comes next. The bag must have room for any pack of that size: at most 3, 5 or 6 empty slots. Thus a pack that would fit by luck can be refused.
- A hastebloom can make an echopod ripe. The echopod then copies immediately, by the season of the next morning.
- In a wide harvest, the zestroots and hasteblooms act after all tiles are picked.

## Open

- Main session: increase PROTOCOL_VERSION and ACCOUNT_PROTOCOL_VERSION (rule 11.1).

## Do not

- Do not show the seeds of a pack before `packOpened` arrives.
- Do not call `growCrop` for a group of tiles. Use `growTiles`, or an echopod does not copy.
