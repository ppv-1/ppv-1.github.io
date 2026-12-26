# Farm art spec (Tillwick)

Amended by the almanac update: where [almanac.md](almanac.md) differs, it wins. The roadmap updates [clearing.md](clearing.md), [stock.md](stock.md), [pantry.md](pantry.md) and [ledger.md](ledger.md) amend this spec (where they differ, they win), and all four are released together in one release (user decision, 2026-12-25).

## Purpose

Every picture in Tillwick is original pixel art kept as text data in the repo and baked into one spritesheet by a script. No downloaded art, no image editor, no npm package. This spec fixes the data format, the full sprite manifest, the atlas the renderer loads and the bake command.

## Scope

`tools/farm-art/**` (data, parser, variants, packer, PNG encoder, bake CLI) and its generated output `src/farm/assets/` (`sheet.png`, `atlas.json`, `ids.ts`, and the landing page's still scene `preview.png`). Not the renderer (it only loads the atlas) and not the DOM shell (it only reads the palette from `ids.ts`).

## Definitions

- **Role**: a named palette entry of `specs/farm/design-brief.md` section 2 (30 roles, for example `leaf-mid`). Sprites name roles, never hex values.
- **Key**: the one character that writes a role in sprite rows. `.` is transparent.
- **Template id**: a manifest id that may hold `{season}` or `{player}`; the bake expands it into concrete ids.
- **Frame**: one rectangle in the sheet. A sprite with `n > 1` frames has frame names `<id>.0` .. `<id>.<n-1>` and an animation named `<id>`; a one-frame sprite has one frame named `<id>`.

## Rules

### 1. Sizes

1. Tiles are 16 x 16 px. Characters are 16 x 24 px (brief section 4). Larger sprites are whole multiples of 16: tree 32 x 32, house 112 x 64, shop stall 80 x 48, shipping crate and order board 16 x 32 (the crate's open lid and the board's panel rise one tile above their tile; the renderer anchors and depth-sorts them by that tile's bottom edge).
2. All sprites are drawn at 1x. The renderer scales by an integer (3x or 2x), nearest-neighbour, no mipmaps.

### 2. Palette and keys

1. The palette is the brief's table, in its order, in `tools/farm-art/palette.ts`. Keys:

| Key | Role | Key | Role | Key | Role | Key | Role | Key | Role |
|---|---|---|---|---|---|---|---|---|---|
| `k` | ink | `s` | soil-mid | `g` | leaf-mid | `f` | foam | `E` | skin-light |
| `D` | bark-dark | `w` | soil-wet | `l` | leaf-light | `R` | berry | `e` | skin-mid |
| `d` | bark-mid | `y` | straw | `v` | sprout | `r` | berry-light | `c` | skin-dark |
| `b` | bark-light | `p` | paper | `Q` | water-dark | `o` | pumpkin | `T` | stone-dark |
| `S` | soil-dark | `n` | snow | `q` | water-mid | `u` | sun | `t` | stone-mid |
| `G` | leaf-dark | | | `a` | water-light | `m` | plum | `i` | stone-light |
| `N` | night | | | | | | | | |

2. All pixels are fully opaque or fully transparent. Partial alpha (the 35 % drop shadow, the ghost of a highlight) is applied by the renderer, never baked.

### 3. Sprite data format

1. A drawing is `frames: string[][]`: each frame is an array of rows, each row a string of keys, all rows exactly the declared width, exactly the declared height rows per frame.
2. Data modules (`tools/farm-art/art/*.ts`) may build rows with the compose helpers in `canvas.ts` (fill, stamp, flipX), so large structures are assembled from small hand-drawn parts. What reaches the bake is always plain rows.
3. Every drawing is keyed by its template id. A missing drawing, an extra drawing, an unknown key, a wrong width, height or frame count is a bake error that names the id, frame and row.

### 4. Variants

1. **Season.** A manifest entry with `{season}` bakes once per season. Each season renders with the base palette overridden by the brief's season swap table (spring is the base; summer, autumn and winter replace the hex of `leaf-mid`, `leaf-light`, `sprout`, `water-light`). One drawing gives four variants. Seasonal ids end in the season or hold it as the second part: `ground.winter`, `shore.autumn.n`.
2. **Player.** A manifest entry with `{player}` bakes for players 0..3 (the engine's `spawnIndex`). Player drawings use three swap roles: shirt `water-mid` (`q`), shirt shade `water-dark` (`Q`), hair `bark-mid` (`d`). Those keys appear in player drawings only for shirt and hair. Each player maps them to other roles:

| Player | shirt | shirt shade | hair |
|---|---|---|---|
| 0 (base) | water-mid | water-dark | bark-mid |
| 1 | berry-light | berry | straw |
| 2 | sun | pumpkin | ink |
| 3 | leaf-light | leaf-mid | pumpkin |

Player sprites never take the season swap, so player 3's green is the base hex all year.
3. **Mirror.** `left` facing is the bake-time horizontal mirror of `right`, frame by frame.

### 5. Manifest

Anchor is the sprite point placed at the bottom-centre of the object's footprint (`b` = (0.5, 1)) or at its centre (`c` = (0.5, 0.5)). Purpose column says which map char or state uses it. Map footprints are from game.md rule 5.

| Id pattern | Size | Frames | Anchor | Count | Purpose |
|---|---|---|---|---|---|
| `ground.{season}` | 16x16 | 2 | b | 4 | soil `.` never tilled; frame = variant picked by `tileIndex % 2`, not animated |
| `path` | 16x16 | 1 | b | 1 | path `=` and spawns `1`..`4` |
| `water.{season}` | 16x16 | 3 | b | 4 | water `~`; shimmer 400 ms per frame, frame 0 under reduced motion |
| `shore.{season}.{n,e,s,w}` | 16x16 | 1 | b | 16 | overlay on a water tile whose n/e/s/w neighbour is not water |
| `shore.{season}.{ne,nw,se,sw}` | 16x16 | 1 | b | 16 | overlay on a water tile whose diagonal neighbour only is not water |
| `tree.{season}` | 32x32 | 1 | b | 4 | tree `T`; trunk on its tile, canopy overhangs |
| `fence.post` | 16x16 | 1 | b | 1 | every fence `F` |
| `fence.rail.{n,e,s,w}` | 16x16 | 1 | b | 4 | drawn over the post toward each fence neighbour |
| `house` | 112x64 | 1 | b | 1 | walls `#` x 2..8, y 1..4 (7 x 4 tiles); door `D` (5,4) is drawn at tile column 3, bottom row. A thatched cottage: hipped straw thatch (straw, bark-light strands at hashed heights, never in rows; sun ends on the lit left; a thick rounded eave lip) under a bark-dark ridge roll with a scalloped edge; whitewashed walls (paper, stone-light under the eaves) in a bark-dark timber frame with a brace in each outer bay; small square four-pane windows; a vertical-plank door; a stone footing. No red, no shingle, brick or horizontal-plank pattern (redrawn 2026-12-19: the old red-roofed plank house read as another game's farmhouse) |
| `shop` | 80x48 | 1 | b | 1 | walls `#` x 12..16, y 1..3 (5 x 3 tiles); counter `S` (14,3) is tile column 2, bottom row, marked by a sign |
| `bin` | 16x32 | 1 | b | 1 | bin `B` (21,4), north of the crossroads, away from the house; a crate with its lid propped open, so its top 16 px show above a player who stands in front of it |
| `board` | 16x32 | 1 | b | 1 | order board `Q`: a timber notice board on two posts with five pinned cards; anchored and sorted like the bin |
| `soil.tilled.dry` | 16x16 | 1 | b | 1 | plot, `watered == false` |
| `soil.tilled.wet` | 16x16 | 1 | b | 1 | plot, `watered == true`: darker value plus a 3-pixel sheen |
| `channel.{dry,wet,frozen}.hub` | 16x16 | 1 | b | 3 | every channel tile, drawn first: a closed clay basin; wet = fed, frozen = fed on a frost day (rule 10) |
| `channel.{dry,wet,frozen}.{n,e,s,w}` | 16x16 | 1 | b | 12 | arm over the hub toward each neighbouring channel or pond tile |
| `channel.grate` | 16x16 | 1 | b | 1 | iron grate drawn last, over a channel laid on path |
| `crop.{crop}.{0..3}` | 16x16 | 1 | b | 48 | `cropStage` 0 seed, 1 sprout, 2 growing, 3 ripe (ripe adds fruit or bloom and a sun sparkle pair) |
| `crop.withered` | 16x16 | 1 | b | 1 | any crop with `withered == true` |
| `item.{itemId}` | 16x16 | 1 | c | 27 | hotbar and panel icons: `hoe`, `wateringCan`, 12 `<crop>Seed`, 12 produce `<crop>`, `channel` (a wet bend). Pack seeds share a band that shop seeds lack: a toothed top and a plum stripe with sun studs |
| `item.{hoe,wateringCan}.{2,3}` | 16x16 | 1 | c | 4 | the tool at upgrade level 2 (one pumpkin binding, larger head) and 3 (two sun bindings, largest head); level 1 is the plain id |
| `player.{player}.{facing}.idle` | 16x24 | 1 | b | 16 | standing |
| `player.{player}.{facing}.walk` | 16x24 | 4 | b | 16 | walk, 120 ms per frame |
| `player.{player}.{facing}.use` | 16x24 | 3 | b | 16 | tool use: wind-up, strike, settle (90 / 120 / 150 ms) |
| `shadow.small` | 16x8 | 1 | c | 1 | under characters (ink, renderer alpha 0.35) |
| `shadow.large` | 32x8 | 1 | c | 1 | under trees and the bin |
| `highlight.reach` | 16x16 | 1 | b | 1 | target tile in reach: solid corner brackets |
| `highlight.far` | 16x16 | 1 | b | 1 | target tile out of reach: dotted outline and centre cross |
| `highlight.aura` | 16x16 | 1 | b | 1 | soft broken ring on each tile a mistcup or charmwort helps |
| `icon.{gold,energy,clock,sleep}` | 16x16 | 1 | c | 4 | HUD |
| `icon.basket.{1..3}` | 16x16 | 1 | c | 3 | harvest upgrade: each level is larger and fuller |
| `icon.sluice.{1..3}` | 16x16 | 1 | c | 3 | sluice upgrade: the gate stands higher and more water runs |
| `icon.weather.{clear,rain,storm,bright,frost,snow}` | 16x16 | 1 | c | 6 | disc with loose rays; cloud with upright drops; dark cloud with slanted rain (never lightning); joined star; ice crystal; cloud with flakes (`snow` = rain in winter) |
| `icon.pack` | 16x16 | 1 | c | 1 | closed mystery packet: the pack band and a question mark |
| `icon.pennant` | 16x16 | 1 | c | 1 | top earner, ribbons |
| `rarity.{rare,epic,legendary,mythic}` | 16x16 | 1 | c | 4 | marker in the lower left corner with 1, 2, 3, 4 pips on a square, lozenge, triangle, diamond; drawn at the crop's or item's own position |
| `ping.{look,cheer}` | 16x16 | 1 | c | 2 | an eye on a pointer; a speech bubble with a burst |
| `fx.{rain,snow}` | 16x16 | 1 | c | 2 | falling drops, several per sprite |

`{crop}` is `dewbulb`, `sunpod`, `flarecurl`, `brindlehusk`, `duskgourd`, `snowknot`, then the pack crops `mistcup`, `zestroot`, `hastebloom`, `charmwort`, `echopod`, `gildplum`. `{facing}` is `down`, `up`, `left`, `right`. Totals: 529 ids, 743 frames. The table and `{crop}` list above do not hold the sprites of the roadmap updates: see [clearing.md](clearing.md) rule 14, [stock.md](stock.md) rule 14, [pantry.md](pantry.md) rule 12 and [ledger.md](ledger.md) rule 12 (which adds the `{coat}` template part).

### 6. Crop silhouettes

Told apart by shape before colour: dewbulb = round pale bulb under straight upright blades; sunpod = stake with a climbing vine and hanging long pods; flarecurl = wide low bush with hooked red curls; brindlehusk = tall narrow stalk with a streaked cob and tassel; duskgourd = low sprawl of broad leaves round one large gourd; snowknot = tight small knotted ball.

Pack crops: mistcup = open cup on a short stem with a drop above; zestroot = fat forked root half out of the soil; hastebloom = spiral flower on a stem; charmwort = low four-lobed rosette; echopod = two matching pods side by side (two of everything from the seed on); gildplum = small tree with one large fruit. The produce icon is the ripe part itself with an ink outline (`PACK_PARTS` in `art/crops.ts`).

### 7. Atlas

1. `atlas.json` uses the PixiJS spritesheet JSON shape so `Assets.load` (PixiJS v8) reads it directly:
   `frames: { [name]: { frame: {x,y,w,h}, rotated: false, trimmed: false, spriteSourceSize: {x:0,y:0,w,h}, sourceSize: {w,h}, anchor: {x,y} } }`, `animations: { [id]: frameName[] }` for every sprite with more than one frame, `meta: { app, version, image: "sheet.png", format: "RGBA8888", size: {w,h}, scale: "1" }`.
2. Keys of `frames` and `animations` are written in manifest order, so the JSON text is stable.
3. **Packing.** Frames sorted by height descending, then width descending, then manifest order; placed by shelves left to right on a sheet 512 px wide (1024 if they do not fit in 1024 height), 1 px transparent padding between frames and at the sheet edges. Sheet height is the used height. Power of two not required. Maximum 1024 x 1024; larger is a bake error. The sheet is now 512 x 701.
4. `ids.ts` (generated): `SPRITE_IDS` (`as const`, manifest order), type `SpriteId`, `FRAME_COUNTS: Record<SpriteId, number>`, `PALETTE` (role to hex, base palette, for the DOM shell), `SEASON_SWAPS` (season to role to hex). It imports nothing.

### 8. Bake

1. `node tools/farm-art/bake.ts` writes `src/farm/assets/sheet.png`, `atlas.json`, `ids.ts` and `preview.png` (rule 9), and `overgrowth-{off,light,wild}.png` ([clearing.md](clearing.md) rule 14). `--out <dir>` writes elsewhere (tests).
2. Deterministic: same data, byte-identical files. Each PNG has one IDAT made by `node:zlib` `deflateSync` level 9, no timestamps, no text chunks.
3. `--check` bakes in memory and exits 1 (naming the differing files) if any file on disk differs, 0 if all match. It writes nothing.
4. Any data error prints the error and exits 1 without writing.

### 9. Landing preview (site.md rule 4.8)

1. `preview.png` is a still farm scene of exactly 160 x 96 px (10 x 6 tiles) for the landing page, which shows it with `image-rendering: pixelated` at a whole multiple.
2. It is composed at bake time from the sheet's own frames in the spring palette, never drawn separately: the scene is data (`tools/farm-art/art/preview.ts`: frame name and top-left art-pixel position per step, in draw order) and `composeScene` (`tools/farm-art/scene.ts`) is a pure function of frames and scene.
3. Content: ground, a strip of path, a pond corner with shore overlays, a fence run, one tree, a tilled patch of 6 x 2 tiles with dry and wet soil and crops at several stages (ripe ones of 2 or 3 crops), and one player standing by the patch. The patch and the player are the focal point; no object is cut at a frame edge except the pond, which runs on past it.
4. Every pixel is opaque and a palette colour. Drop shadows are not alpha: a shade step remaps each colour under the shadow frame's mask to the next darker step of its own material (for example `leaf-mid` to `leaf-dark`).

### 10. Channel pieces

1. A channel is 10 px across (px 3..12): dark lip, lit or shaded lip, 6 px bed (px 5..10), lip, dark lip.
2. Draw order: hub, then any arms in any order, then the grate if the tile is path. No two arms write the same pixel. An arm opens its side of the hub and runs to the tile edge, so neighbours meet without a gap.
3. Hub and arms of one tile use the same state. Dry is cracked soil; wet is pond water with light dashes; frozen is pale ice with white flecks.

## Acceptance criteria

- A-AC-1 `[unit]` The PNG starts with the 8-byte signature; the first chunk is IHDR with width, height, bit depth 8, colour type 6, interlace 0.
- A-AC-2 `[unit]` Every chunk's CRC-32 matches a CRC computed over its type and data; the file ends with IEND.
- A-AC-3 `[unit]` Inflating the IDAT data with `node:zlib` gives `height` scanlines of filter byte 0 plus the exact RGBA input.
- A-AC-4 `[unit]` CRC-32 of "123456789" is `0xcbf43926`.
- A-AC-5 `[unit]` The parser rejects an unknown key, a row of the wrong width and a wrong row or frame count, naming the id.
- A-AC-6 `[unit]` Every drawing parses: only keys of existing roles, declared size and frame count.
- A-AC-7 `[unit]` Every manifest id (expanded) is in the atlas with the declared size and frame count; animations exist exactly for multi-frame sprites; the manifest expands to 529 ids and 743 frames.
- A-AC-8 `[unit]` No frame lies outside the sheet; no two frame rectangles overlap; the sheet is at most 1024 x 1024.
- A-AC-9 `[unit]` `ground` and `tree` variants of the four seasons are pairwise different pixel sets; `water.spring` differs from `water.winter`.
- A-AC-10 `[unit]` The four player variants of every player frame are pairwise different; `left` frames are the mirror of `right`.
- A-AC-11 `[unit]` Two bakes give byte-identical `sheet.png`, `atlas.json`, `ids.ts`, `preview.png`, `overgrowth-off.png`, `overgrowth-light.png` and `overgrowth-wild.png`.
- A-AC-12 `[unit]` `bake.ts --check` exits 0 after a bake to the same folder and 1 after one byte of `atlas.json` changes.
- A-AC-13 `[unit]` `soil.tilled.wet` differs from `soil.tilled.dry` in mean luminance by at least 25 % and holds at least 3 `water-light` pixels.
- A-AC-14 `[unit]` The twelve ripe crops have pairwise different alpha masks (silhouette, not only colour), and so do the six pack crops at every stage.
- A-AC-15 `[unit]` `preview.png` is 160 x 96, every pixel has alpha 255 and a base-palette colour, two bakes give byte-identical files, and `--check` exits 1 after one byte of it changes.
- A-AC-16 `[unit]` The six weather icons, the four rarity markers, and the three levels of basket, hoe and watering can have pairwise different alpha masks; the three sluice icons differ.
- A-AC-17 `[unit]` For dry and wet and each of the 16 arm sets, the 6 px bed runs from the hub to each armed edge without a gap, every other side is closed by a lip, and the draw order of the arms does not matter.

## Task breakdown

- FA1 Palette, keys, season and player swap tables (`palette.ts`). Check: A-AC-6 keys part.
- FA2 PNG encoder and CRC-32 (`png.ts`). Check: A-AC-1..4.
- FA3 Parser, compose helpers, variant expansion (`sprite.ts`, `canvas.ts`, `variants.ts`). Check: A-AC-5, 9, 10.
- FA4 Manifest and packer (`manifest.ts`, `pack.ts`). Check: A-AC-7, 8.
- FA5 Atlas and `ids.ts` writer, pipeline, CLI with `--check` and `--out` (`atlas.ts`, `pipeline.ts`, `bake.ts`). Check: A-AC-11, 12.
- FA6 Terrain, structures and UI art. Check: A-AC-6, 13.
- FA7 Crops and items. Check: A-AC-6, 14.
- FA8 Player art. Check: A-AC-6, 10; bake and commit the three outputs.
- [x] FA9 Landing preview: scene data, `composeScene`, bake output (`art/preview.ts`, `scene.ts`, `pipeline.ts`). Check: A-AC-15; `sheet.png`, `atlas.json` and `ids.ts` bytes unchanged.

## Assumptions

- Growth stages follow the engine (`CropStage` 0..3, 4 stages), not the brief's 5; the brief's "ripe" is stage 3.
- Walk 4 frames, tool use 3 frames, water shimmer 3 frames, as the brief says.
- The tool-use pose draws hands and arms only; the renderer draws the held item's icon over it.
- Shore overlays cover inner and outer corners with edge plus diagonal pieces; no 47-tile autotile set.
- Fence is post plus half-rails composed per neighbour, so 5 sprites cover every fence shape on the map.
- `deflateSync` output is stable for one Node and zlib version; a Node upgrade may change PNG bytes, and `--check` then asks for a re-bake.

## Out of scope

Night tint (renderer multiply layer), particles, UI frames and 9-slices, fonts, sound, how the landing page lays out the preview (site.md).

## Open questions

- Hand offsets per `use` frame for drawing the held item; until then the renderer centres the icon on the hands' row.
- Whether winter should add snow caps on the house thatch (a second drawing, not a palette swap).
