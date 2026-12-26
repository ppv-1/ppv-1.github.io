# C2 water channels, interface

> History. Paths are as they were before 2026-12-27: tet's `src/{engine,render,net,ui}` is now in `src/tet/`, its specs in `specs/tet/`, `playtest/farm-x.mjs` is `playtest/farm/x.mjs`, and the rules of `CLAUDE.md` are in `specs/guide/`.

## Result

- A player can buy, lay, see and lift channels. All C1 open points are closed, except the version numbers.
- Canvas: each channel is a hub with arms toward neighbouring channels and the pond. Path channels have a grate.
- Three states: dry (not fed), wet (fed), frozen (fed on a frost day). Frozen is new art, five sprites.
- Shop: heading "Channels" with one row. The sluice is the fourth row of "Upgrades".
- Hint: "Lay channel" with a channel in hand, "Lift channel" with the hoe on one.
- A held hoe never lifts a channel. Only a fresh press lifts (ui.md 7.9e, almanac.md 5.3).
- How to play has "Water channels" and a frost line. The frost summary says "Channels are frozen and water nothing."
- Specs amended first: almanac.md 5.3, 8a, art counts (231 ids, 323 frames), ui.md 7.9e, art.md rule 10.

## Files

- src/farm/render/channels.ts, channels.test.ts (new); index.ts, sprites.ts, textures.ts, effects.ts
- tools/farm-art (manifest, art/terrain.ts, tests); src/farm/assets rebaked
- src/farm/ui/panels: rows.ts, ShopPanel.tsx, upgrades.ts, guide.ts; screens: PlayOverlays.tsx, PlayScreen.tsx
- src/farm/ui/hud: hint.ts, weather-text.ts; src/farm/ui/input/repeater.ts
- playtest/farm-channels.mjs (new); farm-upgrades.mjs and farm-weather.mjs updated

## How to check

- npx tsc --noEmit, then -p tools and -p farm-server. Exit 0.
- npx eslint src/farm tools. No error.
- npx vitest run src/farm farm-server tools. 124 files, 1325 tests passed.
- npm run farm:art -- --check. Up to date.
- node playtest/farm-channels.mjs, then farm-solo.mjs, farm-upgrades.mjs. All exit 0, 0 console errors.
- Screenshots: playtest/out/farm-channels/ (1280x720 and 800x700).

## Open points

- Co-op was not played in a browser. The layer reads state.channels by content, so a rebuilt room state works.
- farm-weather.mjs was not run. It still lacks createWithDefaults after "New farm".
- Night and frost tints change the bed colours. The playtest reads colours by blue and red balance only.
- Main session: increase PROTOCOL_VERSION and ACCOUNT_PROTOCOL_VERSION.
- A held channel (in hand) still lays along a walked row. This was left on purpose.
