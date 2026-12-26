# AM3 protocol

> History. Paths are as they were before 2026-12-27: tet's `src/{engine,render,net,ui}` is now in `src/tet/`, its specs in `specs/tet/`, `playtest/farm-x.mjs` is `playtest/farm/x.mjs`, and the rules of `CLAUDE.md` are in `specs/guide/`.

## Result
- The protocol folder has the almanac wire format. `npx vitest run src/farm/protocol` gives "Tests 73 passed (73)".
- `npx eslint src/farm/protocol` prints no error. `npx tsc --noEmit` prints 0 lines for src/farm/protocol.
- PROTOCOL_VERSION is 5. ACCOUNT_PROTOCOL_VERSION is 6.
- ITEM_CODES has 28 entries: 15 channel, 16 to 21 pack seeds, 22 to 27 pack produce. CROP_CODES has 13 entries. Old codes keep their numbers.
- The schema has all fields of almanac.md rule 11.3. Tallies, rng and absent are not synced.
- A lifted channel removes its map key. A second apply of the same state records no change.
- Rarity code 0 decodes to an absent key. An unknown code decodes the same way.
- A wire value out of range decodes to a default: setting, level 1, order size 1. The decoder drops a channel key that is not a tile index.
- New actions: deliver, upgrade, buyPack, ping. `buy` also accepts `channel` and pack seeds. The engine refuses a pack seed with notInStock.
- The event parser knows the 7 new events and the new fields of dayEnded, harvested, shipped. It refuses a rarity of "common".
- The biggest legal farm measures 98370 characters. The cap MAX_SAVE_CHARS stays 262144. The test prints the size.
- AL-AC-20, 21 and 22 pass. AL-AC-36 passes at the parser level.

## Interfaces
- codes.ts: `PACK_SIZES`, `encodeRarity`, `decodeRarity`.
- schema.ts: `rarity` on FarmPlot and FarmBinEntry. `invRarity` on FarmPlayer. New FarmRoomState fields upgrades, orderSize, orderProgress, ribbons, channels, settings, packDraws, packBought.
- messages.ts: `CreateOptions.settings` and `CreateOptions.startingGold`. Both are present exactly when the options make a new farm. `parseCreateOptions` returns ERR.badOptions when a new farm has them absent or bad. A save, or `world: { open }`, makes the parser ignore them.
- /world/open uses `parseCreateOptions` too. Its settings are top-level fields, next to `world: { create, key }`.
- `pruneSave` now clones the whole save. It keeps tallies and rarity.

## Open
- AM7: pass `parsed.settings` and `parsed.startingGold` to `createFarm` in room.ts and open-world.ts. Use the save settings when there is a save.
- AM7: the page and the server must use the same two version numbers. Update any playtest that sends 3 or 4.
- AM7: the /world/open body limit is 16 KiB in http-util.ts. The new fields fit. It needs no change.
- AM7: a save of 98370 characters fits MAX_SAVE_CHARS and the Firestore limit of 1 MiB. The cap needs no change.

## Do not
- Do not put `rarity: 'common'` in a stack, a plot, a bin entry or an event. The parser refuses it.
- Do not sync tallies. The client builds zeros.
- Do not change the order of SETTING_VALUES or UPGRADE_PRICES. UPGRADE_LINES comes from the engine. The wire positions depend on it.
- Do not add the settings to WorldChoice. They are top-level options.
