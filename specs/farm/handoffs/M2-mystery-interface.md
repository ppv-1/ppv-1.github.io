# M2 mystery seeds, interface

> History. Paths are as they were before 2026-12-27: tet's `src/{engine,render,net,ui}` is now in `src/tet/`, its specs in `specs/tet/`, `playtest/farm-x.mjs` is `playtest/farm/x.mjs`, and the rules of `CLAUDE.md` are in `specs/guide/`.

## Result

- A player can buy a pack, see the packets turn over, and plant the six pack crops. Other players get one toast. The field draws them with rarity markers.
- `npx tsc --noEmit` and `npx eslint src/farm`: exit 0. `npx vitest run src/farm farm-server`: 131 files, 1406 tests passed.
- Playtests, all exit 0: `farm-mystery` 44 checks, `farm-solo` 139, `farm-upgrades` 23, `farm-channels` 25, `farm-rarity` 35.
- Two old checks changed. `farm-solo` skips the new table when it counts crops. `farm-upgrades` counts reasons in the Upgrades part only.

## Files

- New in `src/farm/ui/panels/`: `packs.ts` (rows, texts, table) and its test, `MysterySection.tsx` (shop part and reveal), `press-guard.ts` (moved out of `UpgradesSection.tsx`, now shared).
- New: `playtest/farm-mystery.mjs`.
- `PlayScreen.tsx`, `PlayOverlays.tsx`, `ShopPanel.tsx`: the opened pack, the toast, and the slot between the seeds and the channels.
- `guide.ts`, `GuidePanel.tsx`: section "Mystery seeds" with the table. `rows.ts`: "Every season". `inventory-pick.ts`: the bag line says what a crop does.
- `render/sprites.ts`: `CROP_LIST` comes from `CROPS`. `render/overlay.ts`, `ui/target.ts`: `ringTiles` and the aura.
- `specs/farm/almanac.md` rules 17.4, 17.8 to 17.11, `specs/farm/ui.md` rule 17: the decisions below.

## How to check

- Run `node playtest/farm-mystery.mjs`. Look at the screenshots in `playtest/out/farm-mystery/` (1280x720 and 800x700).

## Decisions

- The warning, the bag line and "Sold out until tomorrow." stand once above the three rows, not on each row.
- Until the last packet is open, the bag line shows the old counts and the result line is empty. If not, they give the seeds away.
- A press in the first 250 ms does not skip. Thus a double click on Buy does not skip the reveal.
- The ring is on soil tiles only. `auraTiles` also gives path tiles.

## Open

- The toast for a pack of 10 is long and shows for 2.5 s, as all toasts do.
- Not checked: a real screen reader, a window narrower than 800 px, a slow co-op connection.
- Main session: add `farm-mystery.mjs` to the command table in `CLAUDE.md`.

## Do not

- Do not return the value of `scrollIntoView` from an effect. New Edge returns a promise, and React then stops the page.
