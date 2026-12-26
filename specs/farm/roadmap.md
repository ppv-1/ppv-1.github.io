# Tillwick roadmap: four updates after the almanac

Status: approved by the user on 2026-12-25. Update 1 is specified in [clearing.md](clearing.md); updates 2 to 4 get their own spec when their turn comes. Tasks: [PLAN.md](PLAN.md) phases 10 to 13.

## Context

Tillwick today: 12 crops, orders, upgrades, weather, channels, rarity, mystery packs, co-op recap. The field is 840 empty soil tiles from day 1, gold has nothing to buy after 10,500 of upgrades, and the only daily loop is water and ship. The user wants more features, inspired by the farming genre at the level of mechanics only.

User decisions (2026-12-25): lift the bans on **fishing, processing (crafting), audio** and add **animals**; include **clearing environment objects, farm growth, progression, quality of life**; **no villagers/NPCs, no town, no foraging, no combat**; shape is a **roadmap** of ordered updates, first one in detail; and **a larger map with minimal performance drops**.

Original-IP rule stays hard: every name, sprite, layout and number is our own; each new name gets a web check before the type freeze (as done for `brindlehusk`). The name grep in the build check stays.

## How every update is built (same as the almanac, [PLAN.md](PLAN.md) phase 9)

1. Spec first: one file `specs/farm/<update>.md` with rules, constants, acceptance criteria, assumptions. It amends game/sync/ui/art.md and wins where they differ.
2. User signs off the spec **and** its change to frozen `src/farm/engine/types.ts`. No code before that.
3. Foundation PR (types, save migration via `SAVE_MIGRATIONS`, protocol schema, all art), then one stacked PR per feature. Each rule change raises `PROTOCOL_VERSION` and `ACCOUNT_PROTOCOL_VERSION` by 2; page and Render server release together.
4. Agents and ownership as in the `specs/farm/PLAN.md` table (engine/protocol/UI/art opus, server/net/render/playtest sonnet, `ponytail` for coding agents, handoffs in `specs/farm/handoffs/`). One playtest script per feature.
5. Reuse, do not rebuild: seeded `stream.ts` for all new randomness, `rarity.ts` for every new product, `tallies.ts` for recap lines, `orders.ts` for new order kinds, `upgrades.ts`/`swath.ts` for tool lines, `settings.ts` for world options, the `checkX` + `actions.ts` + `reject` pattern for intents, `tools/farm-art` bake for sprites.

## Update 1: "Clearing" (specified first)

Gives the empty field a start, an early goal, and materials the later updates spend.

| PR | Feature | Core rules (to be fixed in `specs/farm/clearing.md`) |
|---|---|---|
| 0 | Base | The larger map and its performance work (next section); object storage; save 3 with migration; schema; art |
| 1 | Overgrowth | A new farm has weeds, stones, logs and stumps on soil, worked out from the seed; the old 40×28 home field stays mostly clear so day 1 is playable, and the new land is thick. Objects block walking and tilling. On migrated farms the home field stays clear and only the new land is overgrown. Each night a few weeds return on untilled soil far from plots. World setting `overgrowth`: off / light / wild |
| 2 | Clearing tools | Two new tools in the starter bag (own names, e.g. a brush hook and a maul); `useItem` hits an object, costs energy, drops `wood`, `stone` or `fibre` into the bag. Stumps and boulders need tool level 2. Two new upgrade lines reuse `upgrades.ts` and swath |
| 3 | Storage and bag | A storage chest bought at the counter and placed like a channel (shared, 24 slots); bag sort; "ship all produce" in one press (both listed as risks in almanac.md) |
| 4 | Audio | UI layer only, no engine change: effects synthesised with WebAudio from `GameEvent`s (till, water, harvest, coin, day end, rain loop), volume and mute in settings, starts only after a user gesture. No audio files, no dependency |
| + | Wild seeds | Seed caches generated from the farm's seed in the new land; clearing one gives seeds of a wild crop the shop never sells (four crops, one a season); a harvest can give the seed back. Placed after the tools PR; clearing.md has the final PR numbers |
| 5 | Balance | Price and energy pass from real play; clear the "not verified" items that touch these screens |

Materials are **spent at the counter, never combined by the player** in this update (same idea as channels). Processing arrives in update 3.

Critical files: `src/farm/engine/{types,constants,farm,actions,intents,day-end,save,movement,upgrades,settings}.ts` plus a new `objects.ts`; `src/farm/protocol/` schema and converters; `tools/farm-art/art/`; `src/farm/render/`; `src/farm/ui/{hud,panels,session}/`, new `src/farm/ui/audio/`; `src/farm/engine/map.ts` and `MAP_ROWS`; `src/farm/render/{terrain,field,encode,channels}.ts`; `src/farm/ui/camera.ts`; `farm-server/src/` validators; `playtest/farm/clearing.mjs`, `farm/storage.mjs`.

## Larger map (update 1, PR 0)

**Size: 40×28 → 96×64 tiles** (5.5× the area, 5,086 soil tiles). The present map stays unchanged as the top-left "home" corner, so old saves move by one formula (`index = y * NEW_W + x`, same x and y) and every playtest that walks the home field still works. Gaps open in the home fence to the east and south. The new land holds a second, larger pond (channels and, later, fishing) and is all open: overgrowth is the gate (stumps and boulders need level 2 tools), so there is no land-purchase rule to build.

What the code does today, and what changes so cost follows **what is on screen or in use, not the map area**:

| Layer | Today | Change |
|---|---|---|
| Engine | Already sparse: `plots` keyed by tile, day end loops plots only. Fine | Keep. Overgrowth is **not stored per tile**: `objectAt(state, tile)` is computed from the seed (`stream.ts`), and state holds only the deviations (cleared tiles, regrown weeds, damaged objects). 5,086 tiles of brush cost 0 bytes in a new save |
| Save and sync | Plots are a sparse `MapSchema`, sent as deltas | Same for the object deviations. A join sends only what players changed. `Uint16Array` tile indices still fit (6,144 < 65,536) |
| Terrain (`render/terrain.ts`) | One sprite per tile baked into one `RenderTexture` of the whole map | Bake in 16×16-tile chunks (24 textures of 256×256 px), built on first sight, hidden when off screen. One 1536×1024 texture would also work today; chunks keep season re-bakes and any later growth cheap |
| Field (`render/field.ts`) | 2 sprites made up front for every soil tile (1,680), all in two containers | Make a sprite only when a plot or object exists, inside per-chunk containers; set `visible` per chunk from the camera rectangle each frame (24 checks). Reuse `pool.ts` helpers |
| Encode (`render/encode.ts`, `channels.ts`) | Scans every tile on each update | Walk the sparse records and the last-known non-empty set instead, so an update costs O(plots), not O(map) |
| Objects, weather, night | n/a | Objects drawn by the same chunk containers, generated per chunk on first sight. Weather and night are screen-space already |
| Camera (`ui/camera.ts`) | Clamps to map constants | Works from the new constants; integer zoom unchanged |
| Server | Validators bound `tx`, `ty` by map constants | Same code, new constants. `fedChannels` flood fill stays bounded by sluice reach |

Also in this PR: a map panel (M key) that draws the whole farm at 2 px a tile from the same encoded arrays, since a 96-tile-wide farm no longer fits a screen.

**Performance budget (acceptance criteria, measured, not guessed):**
1. A unit benchmark: one full game day of `advance` on the big map with 500 plots takes no longer than on today's map with 500 plots, within 10%.
2. A playtest (`playtest/farm/perf.mjs`) records frame times through the DEV handle while a farmer runs corner to corner on a DEV seed with 1,500 plots and full overgrowth: median frame ≤ 16.7 ms and 99th percentile ≤ 33 ms in headless Chromium at 1920×1080; the same script is run on today's build first and the new numbers may not be more than 10% worse.
3. Sprites alive ≤ what two screens of tiles need plus the plots in use; checked by a renderer unit test on sprite counts.
4. The first state a co-op client receives for a new world is no larger than today's plus 1 kB.
5. Scene build on load is no slower than today (chunks are lazy).

## Update 2: "Stock" (animals and farm growth)

- **Pens**: bought at the counter for gold plus wood and stone, placed on cleared soil (fixed footprint). Two or three original animals. Daily loop: fill the trough (feed is a crop or bought), tend each animal once; a happy animal gives produce each morning, and happiness shifts the rarity roll (`rarity.ts`). Unfed animals stop producing; they never die.
- **Land**: nothing to buy; the larger map arrives in update 1 and pens go on cleared land.
- **Orchard trees**: bought saplings, grow in a few nights, fruit every few days in their season; not cleared by season change.
- **Fertiliser**: made from fibre at the counter; one use on a plot raises its rarity roll or speed for that crop.
- **Decorations**: fences and paths placed from materials, no rule effect.
- New order kinds and recap lines for animals.

## Update 3: "Pond and pantry" (fishing and processing)

- **Fishing**: a rod tool used on a water tile in reach starts a short timing mini-game in the UI; the engine only sees `cast` and `reel { quality }` intents and draws the catch from a `stream` by season, weather and time of day. About 10 original fish, rarity applies, energy per cast.
- **Processing**: machines bought and placed like the chest (press, drying rack, churn, smoker; own names). Put one input in, take a product out after N game hours; value = input value × factor, rarity carries over. Machines run while players sleep. This is the gold sink for late farms.
- Orders can ask for fish and processed goods.

## Update 4: "Ledger" (progression)

- **Skills**: field, stock, water, workshop. XP from the existing tallies; each level gives a small fixed perk (energy, speed, rarity chance). Shared by the farm, like upgrades, so co-op needs no per-player balance.
- **Collection log**: every item and rarity ever shipped, with a page per category in a new panel; counts come from the day-end ship lines.
- **Year goals**: a five-line board per year (reuse `orders.ts`), with a year-end recap screen and a cosmetic reward (house or farmer colours).
- Final balance pass across all four updates.

## Chosen look and answers (user, 2026-12-25)

Three variants per set were drawn (`playtest/out/farm-design/roadmap/`, git-ignored). The four specs carry the detail.

| Set | Chosen |
|---|---|
| Clearing sprites | Objects, tools, materials, chest: **A Solid Ground**. Map panel: **B Old Thicket** (dark, one mark per kind) |
| Clearing UI | Chest and bag: **A Twin trays, stacked top and bottom** (not side by side), with bolder, clearer "Chest" and "Bag" names. Shop and world settings rows: **C Field ticket, with tabs added** to the shop |
| Stock sprites | Animals, pens, trees: **A Field Guide**. Crates: **B Market Stamp** (redrawn with A's animals) |
| Stock UI | Reading a pen: **C Stock card**. Shop: **B Tied tag** layout with its section index, and **C's point-form descriptions** on each item |
| Pantry sprites | Rod, products, machines: **A Almanac plate**. Fish: **B Painted yard** |
| Pantry UI | Fishing game, board, shop, recap: **C Line Ticket**. Machine status: **B Float Card** (the small card for the machine you face) |
| Ledger sprites | **A Ink Press** throughout (icons, stamp, log frames, house colours) |
| Ledger UI | **C Open Almanac** throughout (two-page book, chapter tabs, log pages) |

| Question | Answer |
|---|---|
| Default overgrowth | `light` (unchanged) |
| Low rail | A fence that **blocks**, with a **gate** |
| Limits | 4 pens, 24 trees |
| Compost | Player chooses: rarity, or one day faster |
| Timing-game switch for fishing | No |
| Machines per farm | 4 of each, plus more per extra player |
| Year-goal reward | House colours **and farmer coats** |
| Farm with orders off | Leave it: it earns no colour |
| New | Seeds found only by exploring the map (wild seeds, below) |

Wild seeds: four crops whose seeds are found only in seed caches in the new land, specified in clearing.md as one more PR of update 1.

## Verification (each PR)

- `npm run typecheck`, `npm run lint`, `npm test` (new rule tests beside each module; replay and hash determinism cover every new intent; `save-compat.test.ts` loads a save 2 fixture).
- `npm run farm:art -- --check`; `npm run build` gives three pages and the name grep finds nothing.
- The new feature's playtest plus `node playtest/farm/solo.mjs` and `farm/coop.mjs` exit 0 with 0 console errors; the four account playtests after any save or protocol change.
- Design critique (opus `design-critic`) on captures of each new panel at both sizes.

## Risks

- `objects` blocking movement touches prediction and co-op collision; it is in the base PR so it lands once.
- The larger map is the widest change after rarity: every tile index moves (save migration, rarity roll keys, channel reach numbers in almanac.md 5.7, playtests). It lands once, in the update 1 base PR, before anything is built on it.
- Frame-time numbers from headless Chromium are a relative check against today's build, not proof for a slow laptop or phone.
- Four more protocol releases, each needing page and server deployed together.
- All numbers are paper numbers until the balance PRs.
