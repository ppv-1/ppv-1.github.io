# AM4 art

> History. Paths are as they were before 2026-12-27: tet's `src/{engine,render,net,ui}` is now in `src/tet/`, its specs in `specs/tet/`, `playtest/farm-x.mjs` is `playtest/farm/x.mjs`, and the rules of `CLAUDE.md` are in `specs/guide/`.

## Result
The spritesheet holds the 76 new ids of almanac.md rule 13. The totals are 226 ids and 318 frames.

- `npx vitest run tools`: `Tests  33 passed (33)`
- `npx tsc --noEmit -p tools` and `npx eslint tools`: no output, exit 0.
- `node tools/farm-art/bake.ts --check`: `up to date: 512x277 px, 318 frames, plus preview.png`
- Contact sheet: `playtest/out/almanac-art.png`.

## Interfaces
All ids are in `SPRITE_IDS` in `src/farm/assets/ids.ts`. Each new id has one frame.

- Anchor (0.5, 1), map: `board` (16x32), `channel.*`, `crop.*`, `highlight.aura`. Put `board` and sort it as you do for `bin`.
- Anchor (0.5, 0.5): `item.*`, `icon.*`, `rarity.*`, `ping.*`, `fx.*`.
- Channel: draw `channel.{dry,wet}.hub` first. Draw an arm (`n`, `e`, `s`, `w`) for each side with a channel or a pond tile. The arm order has no effect.
- Draw `channel.grate` last, and only on path. Use `wet` for a fed tile.
- Tools: level 1 is `item.hoe` and `item.wateringCan`. Levels 2 and 3 add `.2` and `.3`.
- `icon.basket.{1..3}` and `icon.sluice.{1..3}` show the upgrade level.
- `rarity.*`: the marker is in the lower left corner of its 16x16 frame. Draw the frame at the same centre as the item or the ripe crop. Common has no marker.
- `icon.weather.snow` is rain in winter. The other five names are the engine weather names.
- `highlight.aura`: draw one on each tile that the crop helps.
- The renderer animates the ids that follow:
- `fx.rain`, `fx.snow`: move the sprites. One sprite holds three or four drops.
- `ping.*`: move or fade for `PING_MS`.
- `rarity.*`: a slow twinkle is optional.
- With reduced motion, show no `fx.*` and keep the others still.
- No sprite needs a tint. The warm, cool and dark weather tints are a renderer layer.

## Open
- AM8: look at `board` beside the shop in the game. A composed image shows the shop sign clear of the board.
- AM10: look at `rarity.*` in a hotbar slot. The stack count must not cover the marker.

## Do not
- Do not edit `src/farm/assets/**`. Change `tools/farm-art/**` and run `npm run farm:art`.
- Do not mix dry and wet pieces on one tile.
- Do not draw an arm without its hub.
