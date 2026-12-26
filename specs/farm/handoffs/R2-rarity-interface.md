# R2 rarity, interface

> History. Paths are as they were before 2026-12-27: tet's `src/{engine,render,net,ui}` is now in `src/tet/`, its specs in `specs/tet/`, `playtest/farm-x.mjs` is `playtest/farm/x.mjs`, and the rules of `CLAUDE.md` are in `specs/guide/`.

## Result

- A player sees the rarity of a crop in the field, the hotbar, the bag, the shipping bin, the order board, the toast and the day summary.
- Every place shows the word and the pips of the marker. Colour is never the only sign.
- Commands: npx tsc --noEmit gives exit 0. npx eslint src/farm gives exit 0.
- Command: npx vitest run src/farm farm-server. Last lines: Test Files 120 passed (120). Tests 1319 passed (1319).
- Command: node playtest/farm-rarity.mjs. Result: 35 checks PASS, 0 console errors, exit 0.
- Command: node playtest/farm-solo.mjs. Result: 139 checks PASS, exit 0.
- Screenshots are in playtest/out/farm-rarity/ (1280x720 and 800x700).

## Files

- New: `ui/panels/rarity-text.ts` (words, toast, ripe note, odds table, Deliver note) and its test.
- New: `ui/panels/icon-frame.test.ts`. New: `playtest/farm-rarity.mjs`.
- `icon-frame.ts` and `ItemIcon.tsx`: the marker is a second background layer. Use `<ItemIcon rarity=...>`.
- `rows.ts`, `ShippingPanel.tsx`, `summarize.ts`, `SummaryPanel.tsx`: names, prices and React keys use item and rarity.
- `orders.ts`, `BoardPanel.tsx`: `deliverActions` uses `deliverStacks`. The button reads "Deliver 7, with 1 epic".
- `hud/snapshot.ts`, `inventory-pick.ts`, `Hotbar.tsx`, `InventoryPanel.tsx`: rarity in the slot views. A new rarity makes a new snapshot.
- `guide.ts`, `GuidePanel.tsx`: section "Rare crops" with the farm's own odds. The section is absent with `rarity` off.
- `PlayScreen.tsx`: toast for epic or better. `PlayOverlays.tsx`: the summary reads `bestRipe` when it draws.
- `render/encode.ts`, `field.ts`, `textures.ts`, `sprites.ts`, `effects.ts`: one marker sprite per rare ripe tile, with a slow twinkle.
- `engine/index.ts`: one new export, `settingsLuck`. No art change: the four `rarity.*` sprites were already baked.
- `playtest/farm-solo.mjs`: the crops table count now skips the rarity table.

## How to check

- Run `node playtest/farm-rarity.mjs`. It edits the save to make rare crops, then plays with real keys.
- Look at the screenshots in `playtest/out/farm-rarity/`.

## Open

- The summary line says "A legendary Dewbulb is ripe." It names a crop that stands ripe now, not one that ripened last night.
- In co-op the summary line follows the live state while the sheet is open (refresh every 250 ms).
- Not checked: co-op toasts on two clients, a window narrower than 800 px, hover and focus states of the new Deliver text.
- Pack crops have no field sprite yet in `CROP_LIST`. Their markers need the mystery seed task.
- The toast uses the player name ("Farmer harvested a mythic Dewbulb."). Solo play shows "Farmer".

## Do not

- Do not write `rarity: 'common'` in a save or an event. Read it with `rarityOf`.
- Do not use the item name alone as a React key for produce.
