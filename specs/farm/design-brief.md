# Tillwick design brief

One page. Applies to `farm/`, the farm's DOM shell, its baked spritesheet and the farm entry on the landing. tet's look (ui.md rule 16) is the anti-reference: no near-black page, no block colours, no Chakra Petch, no square-block wordmark.

## 1. Mood

- A small almanac kept by a careful farmer: warm paper, sturdy wood, deep field green, clear numbers.
- Calm pace. The day passes on the clock, not in alarms. Good news is a short line, not a fanfare.
- The pixel art is chunky and readable at a glance; the shell is printed matter laid next to it.
- It must not feel like: a neon arcade (that is tet's neighbour), a pastel mobile game with candy buttons, or a generic fantasy RPG with ornate gold scrollwork.

## 2. Palette (30 colours; sprites and shell share it)

| # | Role | Hex | # | Role | Hex | # | Role | Hex |
|---|---|---|---|---|---|---|---|---|
| 1 | ink | `#2b2118` | 11 | leaf-dark | `#2f5233` | 21 | pumpkin | `#d97a2e` |
| 2 | bark-dark | `#4a3423` | 12 | leaf-mid | `#4f7f3a` | 22 | sun | `#e8b83a` |
| 3 | bark-mid | `#6e4c30` | 13 | leaf-light | `#86b04a` | 23 | plum | `#6b3f5a` |
| 4 | bark-light | `#94693f` | 14 | sprout | `#c3d873` | 24 | skin-light | `#e8b591` |
| 5 | soil-dark | `#5a3a26` | 15 | water-dark | `#2c4f6b` | 25 | skin-mid | `#b97c58` |
| 6 | soil-mid | `#7d5636` | 16 | water-mid | `#3f7fa0` | 26 | skin-dark | `#7a4b33` |
| 7 | soil-wet | `#3f2a1c` | 17 | water-light | `#7fbfcf` | 27 | stone-dark | `#5b5a54` |
| 8 | straw | `#d9b26a` | 18 | foam | `#d4ecea` | 28 | stone-mid | `#8d8a7e` |
| 9 | paper | `#f1e4c4` | 19 | berry | `#a8344a` | 29 | stone-light | `#bdb8a6` |
| 10 | snow | `#f7f5ee` | 20 | berry-light | `#d8647a` | 30 | night | `#2e3a4f` |

**Shell tokens** (measured WCAG ratios):

| Token | Entry | Used on | Contrast |
|---|---|---|---|
| `--page` | leaf-dark | around the canvas, menu background | |
| `--panel` | paper | panels, cards, dialogs, HUD plates | |
| `--text` | ink | on paper | 12.5:1 |
| `--text-on-page` | paper | on leaf-dark | 7.0:1 |
| `--muted` | bark-mid on paper; sprout on page | hints, secondary labels | 6.1:1; 5.6:1 |
| `--accent` | pumpkin fill, ink label | the one primary button per screen, selected hotbar slot | 5.1:1 |
| `--warning` | berry fill, paper label; berry text on paper | errors, energy low, leave/quit confirm | 5.1:1 |
| `--focus` | 2 px ink inside 2 px sun (two-tone) | every focusable control | sun on page 4.8:1; ink on paper 12.5:1 |
| `--control-edge` | bark-light on paper; straw on page | buttons, inputs, slots (stone-light only for decorative dividers) | 3.8:1; 4.4:1 |

**Season swap** (sprite palette only; shell tokens never change, so contrast holds all year). Night is not a swap: from 18:00 a `night` multiply layer on the canvas deepens to 45 % by 02:00 (reduced motion: one static 30 % step at 20:00).

| Entry | Spring (base) | Summer | Autumn | Winter |
|---|---|---|---|---|
| leaf-mid | `#4f7f3a` | `#3f7334` | `#8a6a2c` | `#5b5a54` |
| leaf-light | `#86b04a` | `#6fa63c` | `#c89a3e` | `#bdb8a6` |
| sprout (grass tips) | `#c3d873` | `#b5cf55` | `#d9a650` | `#f7f5ee` |
| water-light | `#7fbfcf` | `#7fbfcf` | `#6aa6b8` | `#d4ecea` (ice) |

## 3. Type (one font file)

- **First choice: Bitter Pro, variable roman** (slab serif, sturdy almanac numerals). Source: https://github.com/solmatas/BitterPro. Licence: SIL Open Font License 1.1. Ship the variable roman `.woff2` only, subset to Latin, `font-display: swap`, self-hosted under `src/farm/`. System stack after it: `Georgia, "Times New Roman", serif`. No italic is used.
- **Fallback: Atkinson Hyperlegible Next, variable** (Braille Institute; numerals built to be told apart). Source: https://github.com/googlefonts/atkinson-hyperlegible-next. Licence: SIL OFL 1.1. Confirm the `OFL.txt` in the repo before adding.
- **Numerals:** `font-variant-numeric: tabular-nums lining-nums` on every changing number. If the shipped file lacks `tnum`, numbers sit in fixed-width right-aligned boxes. Clock uses a fixed `HH:MM` slot so it never shifts.

| Use | Size at 1440 / under 900 px | Weight | Notes |
|---|---|---|---|
| HUD numbers (time, gold, slot counts) | 20 / 16 px | 700 | tabular; slot counts 13 px 700 with a 1 px paper halo |
| Labels (season, day, slot names) | 14 / 13 px | 600 | sentence case, no letter-spacing |
| Body (panels, hints) | 16 / 15 px | 400 | line-height 1.45 |
| Headings (panel titles, menu) | 28 / 22 px | 800 | menu title "Tillwick" 56 / 40 px 800 |

## 4. Pixel-art rules

| Rule | Value |
|---|---|
| Grid | 16 x 16 px tiles; drawn at integer scale (3x at 1440 x 900, 2x under 900 px), nearest-neighbour, pixel-snapped camera |
| Outline | Selective: each object is outlined in the darkest shade of its own material; ink only on characters and on the outer edge of tall props (house, trees). No outline inside a shape |
| Light | From top-left. Highlights on top and left faces, shadow on bottom and right; a 1-tile drop shadow in `ink` at 35 % under characters, trees and buildings |
| Shading | 3 steps per material (dark, mid, light) plus at most 1 highlight pixel colour. Soil: soil-dark, soil-mid, straw. Wood: bark-dark, bark-mid, bark-light. Water: water-dark, water-mid, water-light, foam. No dithering in large areas, no anti-aliasing |
| Characters | 16 x 24 px (one tile wide, 1.5 tall), 4 facing directions, hair and shirt colour from the palette per player |
| Walk | 4 frames per direction, 120 ms each |
| Tool use | 3 frames (wind-up, strike, settle), 90 / 120 / 150 ms |
| Crops | 5 stages: seed, sprout, young, mature, ripe. Ripe adds a shape change (fruit or bloom drawn), not just a hue |
| Water shimmer | 3 frames, 400 ms each; static frame under reduced motion |
| Not by colour alone | Watered soil = soil-wet plus a 3-pixel sheen mark; ripe = new silhouette plus a small sun-coloured sparkle pixel pair; low energy = bar under 20 % gets a berry fill, a notch pattern and the label "Tired" |

## 5. HUD placement

| Element | 1440 x 900 | 800 x 700 (and any width under 900) |
|---|---|---|
| Clock (time, day, season, year) | Top-right plate, 2 lines: `09:40` / "Spring 3, year 1" | Left of one top strip, 1 line: `09:40 Spr 3 Y1` |
| Gold | Under the clock on the same plate | Middle of the top strip |
| Energy | Vertical bar, bottom-right, above the hotbar line, with numeric `84/100` | Right of the top strip as a short horizontal bar plus number |
| Hotbar (8 slots) | Bottom-centre, 52 px slots, keys 1 to 8 printed in the corner; selected slot: pumpkin border 3 px plus raised 4 px | Bottom-centre, 40 px slots, same marking |
| Room strip (co-op) | Top-left plate: code, player names with a state glyph each, connection word | Top strip collapses to code plus `3/4` and a connection glyph; names move to the pause overlay |
| Player names | Above each character in the canvas, 13 px paper on a 60 % ink tag | Same |

Panels: inventory (`I` or `Tab`), shop (`E` at the counter), shipping (`E` at the bin), pause (`Esc`) open centred as modal panels over a 40 % ink scrim; the canvas keeps running except in solo pause. One panel at a time; `Esc` or the same key closes and focus returns to the hotbar. Focus moves to the first slot or button on open and is trapped inside. The end-of-day summary opens after sleep, owns the screen and closes with one button ("Start day 4"). Under 900 px panels take the full height minus the top strip; inventory goes from 6 x 4 to 4 x 6 slots.

## 6. Landing page (site.md rule 4)

The frame is a plain library shelf that holds two different books. Frame tokens: page `#e9e8e4`, text `#1d1d1f` (13.7:1), muted `#55534e` (6.3:1), entry gap 24 px, focus ring 3 px `#1d1d1f` with 3 px offset; system sans stack; heading 32 px 700 "Two small games"; footer one muted line. The frame draws no borders, colours or type of either game. Each entry is one link box, equal width, its own world inside its own bounds: tet's entry uses tet's dark tokens and font; Tillwick's uses `--page`, paper, Bitter and a 2x screenshot-like scene baked from the spritesheet (a field corner at 08:00). The entries share only size and position; the 24 px of neutral frame between them keeps them from touching. Under 700 px they stack, tet first.

## 7. Three directions to prototype

**A. Carved grain.** The HUD is made of the farm's own wood.
- Palette emphasis: bark ramp and straw; leaf-dark page shows only in thin margins.
- Type: Bitter at 800 for numbers, labels in 600 on wood with a 1 px ink pixel shadow.
- HUD framing: 9-slice pixel frames baked from the spritesheet (carved plank, nail heads at corners), drawn at the canvas scale so frame pixels match tile pixels.
- Play screen: canvas fills the window; plates hang from the top edge like signs; hotbar is a tool rack.
- Landing: Tillwick's entry is a hanging sign over a field strip, name burnt into the plank.

**B. Seed packet.** The HUD is flat printed paper, no texture at all.
- Palette emphasis: paper and ink with pumpkin as the only loud colour; wood appears only in the art.
- Type: large numerals (24 px at 1440) carry the look; headings set like packet titles, left-aligned, 800.
- HUD framing: flat paper cards, 2 px ink border, square corners, one hard 3 px ink offset shadow; no frame art.
- Play screen: canvas framed by a 24 px leaf-dark margin; a right-hand column at 1440 holds clock, gold, energy as a single printed card; hotbar below the canvas, outside it.
- Landing: the entry is a seed packet: top half the baked scene, bottom half a printed label with the name and modes.

**C. Open field.** No frames: the world is the interface.
- Palette emphasis: the season colours of the canvas lead; paper is used only inside panels.
- Type: HUD text sits straight on the playfield in paper with a 1 px ink pixel outline at 700; panel headings at 800.
- HUD framing: none for the always-on HUD; panels slide in from the right edge as full-height ledger strips (no slide under reduced motion).
- Play screen: canvas edge to edge; clock top-left as a sun dial glyph plus time, hotbar a row of bare item sprites with ink slot ticks.
- Landing: the entry is a full-bleed field scene with the name set on the sky in paper, modes on a strip of soil.

## 8. Copy voice

Plain words, short sentences, numbers stated exactly. Warm but dry: the farm is a place, not a mascot. No exclamation marks except on a first harvest.

| Kind | String |
|---|---|
| Button | "Ship 12 items" |
| Empty state | "The bin is empty. Drop produce here before you sleep." |
| Error | "No farm uses that code. Check the 6 letters and try again." |
| Waking server | "Waking the farm server. This can take up to a minute." |
| End of day | "Day 3 done. You shipped 14 turnips for 420 gold." |
