# Clearing update spec (Tillwick): larger map, overgrowth, clearing tools, wild seeds, storage, sound

Status: **the change to the frozen [`types.ts`](../../src/farm/engine/types.ts) in rule 11 is approved by the user (2026-12-25), with `cutsOff`; the build may start.** The rules are final as written; the looks that nobody has drawn yet (Risks) are confirmed in a design critique of the first build. Built by the parallel plan in [PLAN.md](PLAN.md) ("Phase 10 parallel plan"): the PR table below is the release order, not the work order. Roadmap: [roadmap.md](roadmap.md). Tasks: [PLAN.md](PLAN.md) phase 10. **Released together with the other three updates in one release (user, 2026-12-25): every switch goes on at once, at the protocol numbers the code has then; the per-PR version numbers below are void (see PLAN.md).**

Design choices of 2026-12-25 applied.

## Purpose

Today the field is empty from the first morning, and the only daily loop is water and ship. This update adds:

1. **A larger map**: 96 x 64 tiles instead of 40 x 28, without slower frames.
2. **Overgrowth**: weeds, logs, rocks, stumps and boulders that stand on the soil and block it.
3. **Clearing tools**: the Tanglehook and the Rubblemaul, two upgrade lines, and the materials wood, stone and fibre.
4. **Storage**: a shared chest, a bag sort, and one button that ships all produce.
5. **Sound**: short effects made in the browser, with volume and mute.
6. **A map panel** on M, because the farm no longer fits one screen.
7. **Wild seeds**: four crops whose seeds lie in caches in the new land, a reason to explore it (rule 16).

## Scope

Engine, protocol, farm server, net client, renderer, UI, art and playtests of Tillwick. It amends [game.md](game.md), [sync.md](sync.md), [ui.md](ui.md), [art.md](art.md), [accounts.md](accounts.md) and [almanac.md](almanac.md). **Where they differ, this spec wins.** Everything it does not mention stays as it is.

## Definitions

| Term | Meaning |
|---|---|
| home field | The tiles with x < `HOME_W` and y < `HOME_H`: today's 40 x 28 map |
| new land | Every other tile |
| clear rows | The home tiles with y <= `CLEAR_ROWS`: the yard, the shop front and the pond bank. Nothing grows there by itself |
| object | One weed, log, rock, stump, boulder or seed cache on one soil tile (rule 3) |
| seed cache | An object that holds seeds of a wild crop (rule 16). The game shows it as "Seed mound" |
| found | A seed cache that has been cleared |
| wild crop | One of the four crops of rule 16.6 |
| plain draw | What rule 3.4c alone would put on a tile, without caches and their rings |
| mark | The stored change to one tile's object (rule 3.3) |
| bare | A soil tile without a plot, channel, chest or object |
| hit | One use of a clearing tool on one object. It takes 1 hit point |
| material | `wood`, `stone` or `fibre` |
| chunk | A square of `CHUNK_TILES` x `CHUNK_TILES` tiles. The map has 6 x 4 = 24 |
| live chunk | A chunk whose field sprites exist now (rule 2.3) |
| open tile | A tile of soil or path that nothing placed blocks. In this update only a chest blocks. Objects, crops and channels do not count: an object can be cleared |

Tile coordinates are (x, y). "Around" means Chebyshev distance, as in game.md rule 7.

## Rules

### 1. The map

1. `MAP_W` = 96, `MAP_H` = 64. Row 0 is at the top. `MAP_ROWS` is exactly:

```
TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT
F.#######...#####.............~~~~~....F.......................................................F
F.#######...#####............~~~~~~~T..F..TTT..................................................F
F.#######...##S##............~~~~~~~...F..........................T............................F
F.###D###...====Q....B........~~~~~....F.........................TT............................F
F==31=24=======================================================..T.............................F
F...................=..................F......................=..T.............................F
F...................=..................F......................=..TT............................F
F...................=..................F......................=...T............................F
F...................=.................TF......................=................................F
F...................=..................F......................=................................F
F...................=..................F.T....TTTT............=.........................T..T...F
FT..................=..................F.T.....T.T............=.........................TTTT...F
FT..................=FFFFFFF...........F.......T.T............=................................F
F...................=..................F......................=................................F
F...................=..................F......................=................................F
F..........T........=..................F......................=......TTT.......................F
F...................=..................F......................=........T.......................F
F...................=..................F.T....................=........T.......................F
F...................=..........T.......F......................=................................F
F...................=..................F......................=..............T.................F
F...................=..................F.......TT.............=..T..........TT.................F
F...................=..................F........T.............=.TT.........TTT.................F
F................T..=..................F........T.............=.T............T.................F
F...................=..................F........T.............=................................F
F...................=..................F........TT............=.........TTT......TTT...........F
F...................=.....TT...........F.........T............=...........T......TTT...........F
FFFFFFFFFFFFFFFFFFFF=FFFFFFFFFFFFFFFFFFF......................=...........T......TT............F
F...................=.........................................=................................F
F.T.................=..........T..T.......~~~~~~~~............=................................F
F...................=..........T........~~~~~~~~~~~~~~........=................................F
F.........TTT.......=..........T.....~~~~~~~~~~~~~~~~~~~......=................................F
F.........TT........=..........TT..~~~~~~~~~~~~~~~~~~~~~......=................................F
F..........T........=................~~~~~~~~~~~~~~~~~~~~~....=................................F
F...................=..............~~~~~~~~~~~~~~~~~~~~~~~....=................................F
F.......TT..........=..............~~~~~~~~~~~~~~~~~~~~~~.....=................................F
F........T..........=...............~~~~~~~~~~~~~~~~~~~~~~....=.TT.............................F
F...................=..............~~~~~~~~~~~~~~~~~~~~~~~....=.TT.............................F
F...................=...............~~~~~~~~~~~~~~~~~~~~~.....=.TT.............................F
F...................=.................~~~~~~~~~~~~~~~~~.......=.TT........T....................F
F...................=..................~~~~~~~~~~~~~~~........=...........TTT..................F
F...................=....................~~~~~~~~~~~..........=...........T....................F
F...................=.........................................=...........T....................F
F...................=.........................................=................................F
F...................===========================================...........................TT...F
F..........................................................................................TTT.F
F.........................................................................................TTTT.F
F........................................T..................................................T..F
F..............................................................................................F
F..................................TT.TT.......................................................F
F................................TTT...........................................................F
F...............................TTT.....................T.........TT...........................F
F................................T..................TT..T..........TTTTT.......................F
F................................T...............TTTTT..TTTTT..................................F
F.................................................TTTTT..T.....................................F
F....................................................T.........................................F
F...TTT..............................................T.........................................F
F....TT.......................T......................T.........................................F
F.....T.......................TT.....................T.........................................F
F.............................TTT..............................................................F
F..............................T.....................TT............T..T........................F
F....................................................TT............TTTT........................F
F..............................................................................................F
FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF
```

2. **The top-left 40 x 28 tiles are today's map**, character for character, except two gaps in its fence: (39,5) and (20,27) change from `F` to `=`. No saved plot or channel can stand on either.
3. The legend, the stations and the spawn tiles of game.md rule 5.2 do not change. The outer border is blocked: `T` in row 0, `F` on the other three sides.
4. **Lanes.** The two home paths go on through the gaps and make a ring: row 5 to x = 62, column 62 down to row 44, row 44 back to x = 20, column 20 up to the home. Lanes are path, so objects never stand on them. A player can always walk the ring, whatever has grown.
5. **The second pond** lies inside the ring, x 35 to 57 and y 29 to 41. The home pond has 24 water tiles and the new one 237.
6. Counts: **5,086 soil tiles** (840 in the home field, 4,246 in the new land), 181 `=` tiles, 261 water, 277 trees, 290 fence. Every walkable tile is 4-connected to every other, objects left out of account.
7. **Tile indices.** `tileIndex = y * MAP_W + x` with the new width. The largest is 6,143, which still fits every `Uint16Array`. The save migration is rule 11.3.
8. **Positions.** A player's `x` now reaches 95,500 units. That does not fit the `uint16` field of today's schema, so `x` and `y` of `FarmPlayer` become `uint32` (rule 12.3).
9. **Rarity.** almanac.md rule 15.2 keeps its formula, `dayIndex * MAP_W * MAP_H + tileIndex`, with the new constants. So the rolls of future nights on an existing farm differ from what the old version would have drawn. Crops that are already ripe keep the rarity in the save. Nothing else reads these keys. The vector of almanac.md rule 15.14 is replaced. Seed 1, day index 2, `normal`:

| Tile | Index | Draw | `normal` | `lucky` |
|---|---|---|---|---|
| (1,7) | 673 | 460 | common | common |
| (2,7) | 674 | 194 | rare | rare |
| (8,7) | 680 | 6 | legendary | legendary |
| (9,7) | 681 | 326 | common | rare |
| (17,7) | 689 | 45 | epic | epic |

10. **Channels.** almanac.md rule 5.7 is counted again, on the new `MAP_ROWS` with no objects, in the same way (a channel may lie on soil or on a path that is not a spawn tile):

| Sluice level | Soil tiles the ponds can serve | Of those, in the home field |
|---|---|---|
| 1 | 1,187 | 234 |
| 2 | 3,155 | 642 |
| 3 | 4,924 | 840 |

   So 162 soil tiles in the far corners always need a can or rain.
11. The camera keeps ui.md rule 4 word for word; only its map size changes. New examples for its table: at 1440 x 900 the player at (38500, 26500) now stands at (720, 450) with offset (1128, 822). At 1000 x 1000 with the player at spawn 0 the offset is (0, -64), because the map is now taller than the view.

### 2. Performance

**Cost follows what is on screen or in use, never the map area.** No code that runs each frame, tick or patch may loop over all tiles.

1. **Terrain** (`render/terrain.ts`). The ground is baked per chunk into a 256 x 256 px texture.
   - a. A chunk is baked the first time it touches the camera rectangle, and drawn only while it does.
   - b. One bake pool, large enough for one chunk, is reused for all of them.
   - c. On a season change every texture becomes stale. A stale chunk is baked again when it is next in view. A chunk is also stale when an object on it, or on a tile beside it, appears or goes, because the tall grass under an object is baked into the ground (rule 14.7).
   - d. Fence rails at a chunk's edge look at the real neighbour on the map, so no seam shows.
2. **Water, shores, trees.** Water and shore sprites are grouped by chunk; a group out of view is hidden and its frames are not swapped. Trees out of view are hidden and take no part in the depth sort. The two decorative tree rows follow the same rule.
3. **Field** (`render/field.ts`). No sprite is made for a tile that shows nothing.
   - a. A chunk becomes live when it touches the camera rectangle. It then gets sprites for its plots, crops, rarity markers, objects and chests from a free list, or new ones when the list is empty.
   - b. It stops being live when it no longer touches the camera rectangle grown by `CHUNK_KEEP_TILES` on each side. Its sprites go back to the free list. The margin stops a player at an edge from building the same chunk again and again.
   - c. The generated objects of a chunk are worked out when it becomes live, not at load.
4. **Encode** (`render/encode.ts`, `render/channels.ts`). An update walks `state.plots`, `state.objects`, `state.chests` or `state.channels`, and the set of tiles that were not empty last time. Changes on a chunk that is not live only update the codes. The output (codes and changed tiles) is the same as a full scan would give.
5. Overgrown tiles, rain, night and labels need no more than this. ui.md rule 5.8 ("After init no `new Sprite`") is replaced by rule 2.3 and CL-AC-10.
6. **Engine.** `advance` works out an object only when a step is about to start, when a tool is used and in the nightly regrowth. The day end loops over plots, never over tiles.
7. **Converters.** `applyToSchema` and `buildFarmState` loop over the stored entries, as today.
8. The budget is CL-AC-8 to 12. The numbers are taken on one machine in one sitting: first on the last commit before this update (the **baseline**), then on the new build. `playtest/farm-perf.mjs` does both runs. With `--write-baseline` it writes `playtest/farm-perf-baseline.json`; without, it compares with that file and exits 1 on a miss or when the file is absent. A baseline from another machine or browser means nothing. **"Within 10 %"** below means at most 1.10 times the baseline, or 2 ms more for a frame time or 1 ms more for the engine day if that is larger, because timer noise alone moves small numbers that far.

### 3. Overgrowth

1. **Six kinds**, in this order everywhere:

| Kind | Hit points | Tool | Tool level | Drops |
|---|---|---|---|---|
| `weed` Weed | 1 | Tanglehook | 1 | 1 fibre |
| `log` Log | 3 | Tanglehook | 1 | 2 wood |
| `rock` Rock | 2 | Rubblemaul | 1 | 1 stone |
| `stump` Stump | 5 | Tanglehook | 2 | 4 wood |
| `boulder` Boulder | 6 | Rubblemaul | 2 | 4 stone |
| `cache` Seed mound | 3 | Tanglehook | 1 | Wild seeds, rule 16.4 |

   So the hook works what grew and the maul works what is stone.
2. **What stands on a tile is worked out, not stored.** `objectAt(state, tile)` in a new `engine/objects.ts` returns `{ kind, hp }` or null:
   - a. null when the tile is not soil, or holds a plot, a channel or a chest;
   - b. else the tile's mark, if it has one (a mark can be null: cleared);
   - c. else `generatedObject(state, tile)`, with full hit points.
3. **Marks.** `state.objects: Record<string, FieldObject | null>` is keyed like `plots`. It holds only what differs from the seed:

| Mark | Meaning |
|---|---|
| none | As the seed says |
| `null` | Cleared |
| `{ kind, hp }` | Damaged, or a weed that came back |

   A mark is never removed. A new farm has none, so its overgrowth costs 0 bytes in the save and on the wire.
4. **The draw.** `generatedObject` takes the first of these that applies:
   - a. the tile is a seed cache of rule 16.2: `cache`, whatever the settings are;
   - b. `overgrowth` is not `off` and the tile is in the ring of a far cache (rule 16.3): that ring's stump or boulder;
   - c. the plain draw. With `overgrowth` `off`, in the clear rows, or in the home field of a farm with `clearHome`, it is null. Otherwise one stream `stream(seed, tile, OBJECT_SALT)` gives `r = nextInt(1000)`. If `r` is not below the tile's fill (e), it is null. Else `nextInt(100)` picks the kind from the tile's patch (f): the first kind, in table order, whose running total is greater than the draw. `cache` is in no patch.
   - d. Two fields make the patches. With `u = 2x + y` and `v = 2y - x + 96` the tile lies in the cell (`floor(u / 10)`, `floor(v / 10)`) of a slanted grid (`PATCH_CELL` = 10, about 4.5 tiles). A corner (cu, cv) draws one u32 from `stream(seed, (floor(cv / 2) * PATCH_ROW + floor(cu / 2)) * 2 + (cu + cv) % 2, PATCH_SALT)`; when cu is odd all its bits are flipped. Its high 16 bits belong to the first field, its low 16 to the second. Each field at a tile is the mean of the 4 corners, weighted by `(10 - fu or fu) * (10 - fv or fv)` with fu, fv the rests of u and v, and scaled down to 0 to 999.
   - e. Fill, per mille, from the first field: `PATCH_SLOPE * field - less`, kept within `least` and `most`. The home field gets `homePercent` of it, rounded down.

| Setting | less | least | most | homePercent |
|---|---|---|---|---|
| `light` | 1490 | 40 | 940 | 16 |
| `wild` | 1060 | 140 | 960 | 23 |

   - f. Patch, from the second field, in percent. In the home field a stump becomes a log and a boulder a rock, so a new player can clear all of it with the first tools.

| Patch | Field under | Weed | Log | Rock | Stump | Boulder |
|---|---|---|---|---|---|---|
| Thicket | 325 | 34 | 36 | 0 | 30 | 0 |
| Fallen logs | 410 | 28 | 62 | 0 | 10 | 0 |
| Weed meadow | 605 | 92 | 4 | 4 | 0 | 0 |
| Rock field | 1000 | 12 | 0 | 65 | 0 | 23 |

   - g. Over many seeds that gives, in percent of the tiles (one farm is within about 3 points of the total). Every object of `light` also stands on `wild`.

| Setting | Region | Weed | Log | Rock | Stump | Boulder | Together |
|---|---|---|---|---|---|---|---|
| `light` | home field | 4 | 2 | 2 | 0 | 0 | 8 |
| `light` | new land | 24 | 8.5 | 10.5 | 3.5 | 3.5 | 50 |
| `wild` | home field | 8 | 3.5 | 4.5 | 0 | 0 | 16 |
| `wild` | new land | 34 | 11.5 | 14.5 | 5 | 5 | 70 |

   (user decision, 2026-12-26) Objects stand in patches with glades between, not as an even scatter, and stand on tall grass (rule 14.7).
5. **These numbers are part of the save format.** After release, a change to `MAP_ROWS`, `OBJECT_SALT`, `PATCH_SALT`, `PATCH_CELL`, `PATCH_ROW`, `PATCH_SLOPE`, `PATCH_FILL`, `PATCHES`, `HOME_W`, `HOME_H`, `CLEAR_ROWS` or a `CACHE_*` constant moves objects on every farm. It then needs a save migration.
6. **Clear on day 1.** 262 soil tiles lie in the clear rows. The nine starter seeds need nine of them.
7. **Migrated farms** have `clearHome` true and `overgrowth` `light`: the home field is as the player left it, and the new land is overgrown. New farms have `clearHome` false.
8. **Blocking.** An object or a chest blocks a step exactly as a wall does (game.md rule 6.3). Nothing can grow or be placed on a tile while a player stands there: objects only appear at the day end, when everyone goes to a spawn tile, and a chest is refused there (rule 6.2).
9. **Tilling and placing.** On a tile with an object, the hoe, a channel and a chest are refused with `overgrown`. As a side tile of a wide hoe it is skipped (almanac.md rule 4.3b). A cleared tile is bare soil, not a plot.
10. **Weeds come back.** A new step of the day end, after the morning water (almanac.md rule 8, step 8) and before the spawn. It uses the new day's index:
    - a. Take `REGROW_TRIES[overgrowth]` draws from `stream(seed, dayIndex, REGROW_SALT)`. Each is `nextInt(5086)`, a position in the ascending list of soil tiles.
    - b. A draw makes a weed when its tile is bare, lies outside the clear rows, and has no plot, channel or chest within `REGROW_GAP` tiles. Then the tile's mark becomes `{ kind: 'weed', hp: 1 }`. Otherwise nothing happens; there is no second try.
    - c. Draws run in order, all of them each night. Nothing else ever grows back. The season does not matter, and the harvest bonus sequence does not change.
11. So a farm of 1,000 cleared and unused tiles gets about 1.6 weeds a night on `light` and 4 on `wild`. Land that is used stays clean.
12. **World setting** `overgrowth`: `off`, **`light`**, `wild`. It is the ninth row of almanac.md rule 14.1, label "Overgrowth". Standard and Relaxed use `light`, Challenge uses `wild`. `off` gives an open map and no regrowth: only the 14 seed caches stand on it, each alone.
13. Vectors, seed 1, `clearHome` false:
    - a. `light`, tiles (40,7) to (52,7): weed, weed, stump, weed, weed, weed, weed, rock, rock, none, none, weed, none.
    - b. Tiles (40,20) to (52,20). `light`: log, log, stump, log, weed, weed, none, weed, none, weed, none, none, none. `wild`: log, log, stump, log, weed, weed, weed, weed, weed, weed, stump, log, weed.
    - c. `light`, the first four objects of the home field by tile index: weed (12,11), rock (28,11), rock (8,12), rock (9,12).
    - d. `light`, whole map: 983 weeds, 363 logs, 460 rocks, 174 stumps, 195 boulders, 14 caches. The plain draw alone: 1,000, 372, 463, 152, 169.
    - e. Regrowth draws of day index 1: (10,24), (77,45), (31,47), (58,31), (76,13), (23,46), (71,24), (91,32).

### 4. Clearing tools

1. Two new tools: `tanglehook` "Tanglehook" and `rubblemaul` "Rubblemaul". Like all tools they do not stack, do not ship and are never used up.
2. **Starter bag.** Slot 3 holds the hook and slot 4 the maul. Slots 0 to 2 stay as they are, so the seeds are still on key 3.
3. **Existing players.** `grantTools(record)` puts each missing clearing tool, hook first, into the first empty slot. It runs on every `join`, after the record is chosen, and for every present and absent record at the day end. The migration itself does not touch a bag.
   - a. With a full bag nothing is lost and nothing is refused. The tool comes on the first join or morning with an empty slot.
   - b. While the local player misses one, the play screen shows one notice per session: "Your bag is full. Free a slot and your new tools come in the morning."
4. **Use.** `useItem` with a clearing tool hits the target. Checks for the target, in order after `noItem`: `nothingToClear` (no object), `wrongTool`, `toolTooWeak` (the farm's level of that line is too low), `noEnergy`, `inventoryFull` (this hit would remove it, and the drop does not fit).
5. **A hit** lowers the hit points by 1 and writes the mark. At 0 the mark becomes null and the drop goes into the bag, all or nothing. Drops are fixed; nothing is random. Damage stays until the object is gone.
6. **Swath.** Levels 2 and 3 are 3 and 5 wide by almanac.md rules 4.3 and 4.4, with today's code. Each tile in the swath takes one hit. A side tile is skipped when the same tool could not hit it, or when its drop does not fit. Tiles are taken in swath order.
7. **Cost.** `ENERGY_TANGLEHOOK` = `ENERGY_RUBBLEMAUL` = 2 a hit, at most 4 for three tiles and 5 for five.
8. One `objectHit { playerId, tx, ty, kind, left }` per tile. `left` 0 means removed. The drop follows from the kind, and for a cache from `cacheAt(seed, tile)` (rule 16.4).
9. **Upgrade lines** `tanglehook` and `rubblemaul`, after the four of almanac.md rule 4.2, with the same intent, checks and farm-wide levels. They also cost materials:

| Line | Level 2 | Level 3 |
|---|---|---|
| `tanglehook` | 250 gold, 10 wood, 10 fibre. 3 wide, and stumps | 1200 gold, 40 wood, 30 fibre. 5 wide |
| `rubblemaul` | 250 gold, 10 wood, 10 stone. 3 wide, and boulders | 1200 gold, 40 wood, 60 stone. 5 wide |

   All twelve upgrades now cost 13,400 gold.
10. **Tally.** `Tally` gains `cleared`: objects a player removed. It is the fifth and last field for "Best at": "Cleared 62 % of the overgrowth". Without it, a player who cleared land all day would read "Took the day off".

### 5. Materials

1. `wood`, `stone`, `fibre` ("Wood", "Stone", "Fibre") stack to `MAX_STACK` and have no rarity.
2. **They cannot be shipped or delivered** (`cannotShip`, `wrongItem`). Clearing is there to win land, not gold. The bin and the orders keep holding produce only, and later updates spend what is left.
3. They are spent only at the shop counter: on the upgrades of rule 4.9 and the chest of rule 6. They come **out of the bag of the player who buys**, from the lowest slot first. A chest's contents do not count.
4. The check comes after `notEnoughGold`. Too few materials give `notEnoughItems`. For `buy`, materials are taken out before the check that the new item fits. One function, `takeMaterials(bag, cost)`, does this for both, on a copy when checking. **On a farm with `overgrowth` `off` every material cost is zero** (gold only): such a farm has only seed caches, which hold no materials, so it could never pay, and the chest and the two tool lines would be out of reach. The shop shows no material line there.

### 6. The storage chest

1. **Item** `chest`, "Storage chest". The counter sells it all year for `CHEST_PRICE` = 100 gold, 10 wood and 5 fibre each.
2. **Place it** with Use on the target tile. It must be bare soil or an empty plot; an empty plot is removed, as for a channel. Checks after `noItem`: `overgrown`, `cannotPlace` (not soil, a channel or chest is there, or a present player, asleep or not, claims the tile), `occupied` (any crop), `chestLimit` (the farm has `MAX_CHESTS`), `cutsOff` (rule 6.8), `noEnergy`. Cost `ENERGY_CHEST`. Emits `chestPlaced`.
3. Not on path: a chest blocks walking, and a lane must never be closed.
4. **Lift it** with the hoe, on a fresh press only (ui.md rule 7.9e). Checks after `noItem`: `chestNotEmpty`, `noEnergy`, `inventoryFull`. The item returns to the bag at cost `ENERGY_CHEST` and the tile becomes a tilled plot, watered on a wet day, as for a channel. Emits `chestLifted`. **A chest that is not empty stays where it is**, so nothing can be lost or spilled.
5. **State.** `state.chests: Record<string, InventorySlot[]>`, keyed by tile, each with `CHEST_SLOTS` = 24 slots. Everyone on the farm shares all of them.
6. **Moving items.** `store { to, tx, ty, slot, item, count }`, with `to` `chest` or `bag`. It takes `count` of the stack in `slot` of the other side and adds it by game.md rule 12.3: all or nothing.
   - a. `item` is what the player saw in that slot. If somebody changed it first, the answer is `wrongItem`.
   - b. Checks: `unknownPlayer`, `asleep`, `outOfReach`, `notAtChest` (no chest there), `emptySlot`, `wrongItem`, `notEnoughItems`, `cannotStore` (a tool), then `chestFull` or `inventoryFull`.
   - c. Emits `stored { playerId, tx, ty, to, item, count }`. It costs no energy.
7. **Tools cannot be stored.** So no player can be left without the tool that opens the way, and `grantTools` never makes a second one.
8. **Nothing placed may cut the farm in two.** Every walkable tile of the map is 4-connected to every other (game.md rule 5.3), and a placement must not break that:
   - a. Take all open tiles that are 4-connected to the first spawn tile (4,5) before the placement. If one of them that the placed thing does not cover would no longer be connected to (4,5), the placement is refused with `cutsOff`. One cut-off tile is enough.
   - b. Here it is checked for the chest. Later updates check it for everything they place that blocks (stock.md rule 1.12, pantry.md rule 6.3).
   - c. Because the check compares before with after, a farm that already has a closed corner can still be built on. Lifting is never refused for this reason, and a load does not check it: a farm must never be lost for it.
   - d. `cutsOff(state, tiles)` is pure. It may answer false at once when the open tiles that touch the placed thing are already joined through the tiles right around it; only otherwise does it walk the map. It runs once for each placement that is tried. The hint and the highlight keep its answer until the target, the item in hand or something placed changes, so nothing walks the map on every frame (rule 2).
   - e. Vectors on a farm with nothing placed: a chest on (1,2) or (1,3) gives `cutsOff`, because (1,1) lies behind it; on (1,1) it is accepted. With chests on (25,19), (24,20) and (26,20), one on (25,21) gives `cutsOff`.

### 7. Bag

1. **Sort.** `sortBag` tidies slots `HOTBAR_SLOTS` to 23 of the sender's bag. The hotbar never moves. Equal stacks are merged up to the stack limit, then ordered by the item's place in `ITEM_NAMES`, then by rarity, highest first. Empty slots come last. Checks: `unknownPlayer`, `asleep`. No event, like `moveItem`.
2. **Ship all produce** is a UI button, not an intent. It sends one `ship` for each slot that holds produce, lowest slot first. That is at most 24 messages, under the limit of 30 a second (sync.md rule 9.4). If one is refused, the rest still go, and the produce stays in the bag.

### 8. Sound

UI layer only (`src/farm/ui/audio/`). No engine change, no file, no package.

1. **Start.** The `AudioContext` is made on the first key or pointer press on the page, never before. Without `AudioContext`, or when making it throws, every call does nothing and the game goes on.
2. **What plays.** `soundsFor(events, me)` is pure and returns sound ids. Events of other players make no sound; those marked "farm" play for everyone.

| Sound | Trigger | Made from |
|---|---|---|
| `soil` | `objectHit` on a cache, `tilled`, `cleared`, `channelLaid`, `channelLifted`, `chestPlaced`, `chestLifted` | Noise, low-pass 500 Hz, 90 ms |
| `pour` | `watered` | Noise, band-pass 1800 to 900 Hz, 180 ms |
| `seed` | `planted` | Sine 520 to 390 Hz, 60 ms |
| `pick` | `harvested` | Triangle 440 to 660 Hz, 90 ms |
| `shine` | `harvested` with `epic` or better, in place of `pick`; `objectHit` on a cache with `left` 0 | Sine 660, 830, 990 Hz, 80 ms each |
| `cut` | `objectHit` on a weed | Noise, high-pass 2500 Hz, 70 ms |
| `chop` | `objectHit` on a log or stump | Triangle 180 to 110 Hz with a noise click, 90 ms |
| `knock` | `objectHit` on a rock or boulder | Square 300 to 210 Hz, low gain, 60 ms |
| `break` | `objectHit` with `left` 0, except a weed or a cache, after its hit sound | Noise, low-pass 900 to 200 Hz, 220 ms |
| `coin` | `bought`, `packOpened`, `shipped`, `delivered`; `upgraded` (farm) | Sine 880 then 1175 Hz, 50 ms each |
| `thud` | `stored` | Sine 140 to 90 Hz, 80 ms |
| `done` | `orderDone` (farm) | Triangle 523, 659, 784 Hz, 110 ms each |
| `refuse` | `rejected` | Sine 200 to 170 Hz, 70 ms |
| `night` | `dayEnded` (farm) | Sine 392, 330, 262 Hz, 220 ms each |
| `rain` | Loop while today is `rain` or `storm`, not in winter, on the play screen, with no pause and the tab visible | Noise loop, low-pass 1200 Hz, faded over 500 ms |

3. A frame plays each id at most once, and at most `MAX_VOICES` sounds run at a time; more are dropped.
4. There is no music. These are single effects of at most three notes, written for this game.
5. **Volume and mute** stand in the pause sheet under "Sound": a slider 0 to `MAX_VOLUME` and a "Mute" switch. They apply at once. They are kept per browser as `farm.audio`, `{ volume, muted }`, read and written like `farm.tips` (ui.md rule 2.8). Default 5, not muted. A wrong value reads as the default.
6. No information is given by sound alone. Every sound goes with something visible.
7. **Tests.** Unit tests pass no context, so nothing is made. The DEV handle gains `sounds`, the last 50 ids asked for, also while muted, so a playtest can check triggers without hearing them.

### 9. The map panel

1. Key M (`map`, listed in Controls) opens the overlay `map`, title "Farm map". M or Escape closes it. It opens only on play with no overlay, and does not pause a solo game, like the bag.
2. One canvas of 192 x 128 px, 2 px a tile, shown at the largest whole multiple that fits: 4 at 1280x720, 3 at 800x700. The look is the dark map with one pattern for each kind, as drawn in `playtest/out/farm-design/roadmap/clearing-sprites/B.png` (variant B "Old Thicket"), with the changes of rule 9.2b. From the bottom up: terrain, objects, plots and crops, channels, chests, found caches, players (the local one last).
   - a. A tile is 2 x 2 px. A **pattern** says which of them are painted, in the order top left, top right, bottom left, bottom right; the rest stay ground. Colours are palette roles of art.md rule 2, the same in every season. The ratio is the WCAG contrast against the ground.

| Element | Role | Pattern | Ratio | Note |
|---|---|---|---|---|
| Bare ground | `ink` | `1111` | 1 | |
| Path (`=`, spawns) | `straw` | `1111` | 7.9 | |
| Water | `water-mid` | `1111` | 3.6 | |
| Tree | `leaf-mid` | `1111` | 3.3 | |
| Fence | `bark-light` | `1111` | 3.3 | always a line one tile wide |
| Building (`#`, `D`, `S`, `B`, `Q`) | `paper` | `1111` | 12.5 | |
| Weed | `leaf-mid` | `0110` | 3.3 | a slant |
| Log | `bark-light` | `0011` | 3.3 | a bar |
| Rock | `stone-mid` | `0010` | 4.6 | a dot |
| Stump | `bark-light` | `1110` | 3.3 | |
| Boulder | `stone-mid` | `0111` | 4.6 | |
| Dry plot, no crop or a withered one | `straw` | `1000` | 7.9 | dots |
| Wet plot, no crop or a withered one | `water-mid` | `1010` | 3.6 | upright stripes |
| Growing crop | `sprout` | `1001` | 10.0 | a check |
| Ripe crop | `sun` | `1011` | 8.5 | nearly solid: the fuller the tile, the further the crop |
| Channel | `water-light` | `1100` | 7.7 | level stripes, so it also shows on a path |
| Chest | `berry-light` | `1111` | 4.5 | |
| Found seed cache | `foam` | `1111` | 12.7 | rule 16.8 |
| You | 4 x 4 px: edge `paper`, centre 2 x 2 `ink` | | 12.5 | on a path the centre has 7.9 |
| Another farmer | 4 x 4 px: edge `ink`, centre 2 x 2 `berry-light` | | 4.5 | on a path the edge has 7.9 |

   - b. Everything has at least 3:1 against the ground. The changes from the picture serve that: the ground is `ink`, not `soil-wet`; water, trees, logs, stumps and both kinds of plot have other roles; stump, boulder, plots, crops and channels have patterns where the picture has full tiles.
   - c. The pairs the design found too close: log against dry plot was 1.2, now 2.4 **and** a bar against a dot; rock against ground was 1.4, now 4.6; log against ground was 1.6 to 1.8, now 3.3.
   - d. No two patterns other than `1111` are the same. The full tiles that are under 3:1 to each other (for example tree, fence and water; path and chest) differ in hue and shape, and the legend names them.
3. `mapPixels(state, me)` is pure and reads the engine (`tileAt`, `objectAt`, `state`). It runs when the panel opens and then at most once per `MAP_REFRESH_MS`. This is the one place that loops over the map, and only while the panel is open.
4. The panel is one sheet, as in `playtest/out/farm-design/roadmap/clearing-ui/A.html` (below only `clearing-ui/`): at 1280x720 the canvas on the left and the legend in one column on its right, at 800x700 the legend under the canvas in four columns. A legend entry is a swatch with the element's own pattern and its name: "Open ground", "Path", "Water", "Tree", "Fence", "Building", "Weed", "Log", "Rock", "Stump", "Boulder", "Dry plot", "Wet plot", "Growing crop", "Ripe crop", "Channel", "Chest", "Found seeds", "You", "Another farmer". Under it: "You are in the home field." or "You are in the new land.", then "25 crops are ripe." and "4 of 14 seed mounds found." Focus opens on Close, the only control. Swatches are 16 px with 2 px of paper between them.

### 10. Interface

1. **Hint and highlight.** `actionTiles` covers the new tools, so the reach highlight shows every tile a hit would change. Hints: "Space: Clear weed", "Space: Hit rock (2 left)", "Space: Hit seed mound (3 left)", "Space: Place chest", "E: Open chest". With another item in hand at an object, the hint names the tool: "Rock: needs the Rubblemaul" or "Stump: needs the Tanglehook at level 2".
2. **Hold to clear.** ui.md rule 7.9c: the pair of a clearing tool also holds the target's hit points. So a held Space hits the same object again as soon as the state shows the last hit, but not sooner than `HIT_REPEAT_MS` after it. A held Space never lifts or places a chest.
3. **Effects.** A hit shakes the object by 1 art px for `EFFECT_MS`; with reduced motion it does not move. A removed object shows its drop rising from the tile, like a harvest. Damaged objects look the same as whole ones; the hint tells what is left.
4. **Chest.** `contextAction` gains `chest`: when the target is a chest (after `harvest`), else the chest in reach with the lowest tile index, after the board. Overlay `chest`, title "Storage chest". The look is `clearing-ui/A.html` (variant A "Twin trays"), but the trays are **stacked**: If no answer to a move comes within 3 s (`ANSWER_MS`), or the session stops running, the sheet frees its controls and says "That did not go through. Try again." (or "That stack has changed." when it did).
   - a. **Order, top to bottom:** title and Close; heading "Chest" with "9 of 24 slots used" at its right end; the chest tray; the **move bar** between two ink rules; heading "Bag" with "Tools stay with you." at its right end; the bag tray, hotbar row first; the key line. There is one move bar, always in this place and of a fixed height, so nothing jumps.
   - b. The two headings are `h3`, 22 px, weight 800, ink. In the drawing they were 14 px labels in bark, which the user found too weak. The counts beside them stay labels.
   - c. **Sizes.** Each tray is 8 x 3 slots. At 1280x720: slots of 52 px, 8 px apart, sheet 520 px wide and about 640 px high. At 800x700: slots of 46 px, 8 px apart, sheet 460 px wide and about 600 px high. Neither scrolls.
   - d. **Move bar.** Nothing picked: the name and count of the stack in focus ("Fibre, 33"), then "Pick a stack to move it." Picked: the item's picture at 48 px, its name with rarity, "40 in your bag" or "40 in the chest", the quantity field (set to the whole stack) and one primary button, "Store 40" or "Take 40". Under 900 px the picture is 32 px.
   - e. **Picking.** Enter, Space or a click on a stack picks it: `tw-selected` with straw fill. **Focus goes to the button**, so Enter twice moves a whole stack; a held Enter does not count as the second press (`stopHeldEnter`). A click on another stack moves the pick. An empty slot does nothing. A tool is `aria-disabled`, keeps focus, and the bar says "Tools stay with you."
   - f. **After a move** nothing is picked and focus returns to the slot the stack came from, also when that slot is now empty. A refusal keeps the pick and the focus and shows its reason above the button.
   - g. **Arrow keys** move inside a tray as in the bag (`stepFocus`), and cross between the trays: Down from the last row of the chest goes to the first row of the bag in the same column, Up from there goes back. They skip the bar. Left and Right stop at the tray's edge.
   - h. **Tab order:** Close, chest tray, quantity, button, bag tray, and round again. Each tray is one tab stop, at the slot that last had focus.
   - i. **Escape** with a pick puts it back and returns focus to its slot. Without one it closes the sheet.
   - j. The sheet opens with focus on the chest's first stack, or on the bag's first stack that can be stored if the chest is empty, or on the first chest slot.
   - k. If somebody else changes the picked stack, the pick is dropped, focus returns to its slot, and the bar says "That stack has changed." The sheet closes by itself when the chest is gone.
5. **Bag** gains a "Sort" button. **Shipping** gains "Ship all produce" above the rows, disabled with a reason when there is none. Both sheets keep their layout, as in `clearing-ui/A.html`. A picked slot is straw: today `.pnl-slot` in `panels.css` sets its paper background after `.tw-selected`, so the fill never shows; fix that rule once for the bag, the chest and the shop tiles.
6. **Shop.** Its title is **"Farm supplies"**, no longer "Seed shop". The look is `clearing-ui/C.html` (variant C "Field ticket"), with tabs added. It replaces the single sheet of ui.md rule 15.8 for this overlay and for world settings only.
   - a. **Two cards, one dialog.** The **shelf** on the left holds the title, the tabs and the goods. The **ticket** on the right, with the crimped top edge, holds the gold, Close, what is picked and the one button. At 1280x720: 16 px from the edges, shelf 902 px, ticket 330 px, 16 px between them. At 800x700: 8 px from the edges, shelf 510 px, ticket 258 px. A card is as high as its content, at most the window less its insets.
   - b. **Tabs** stand under the title in one row: **Seeds** (this season's seeds, then the clay channel), **Packs** (three sizes), **Storage** (the chest), **Upgrades** (six lines). Only the chosen tab's goods show, so no tab scrolls at either size. This is the answer to "the shop is too long".
   - c. **Later updates add tabs, not layout.** The tabs are one ordered list, `SHOP_TABS`, of `{ id, label, rows }`. An update adds an entry before Upgrades, which stays last: "Stock" (stock.md rule 15.1), then "Pond and pantry" (pantry.md rule 7.5). So the order in the end is Seeds, Packs, Storage, Stock, Pond and pantry, Upgrades. Inside its own tab an update may put an index and rows on the shelf in place of the tiles; the tab bar, the two cards and the ticket stay as they are here. A label is at most 16 characters. When the row is full it wraps to a second line; it never scrolls sideways and no tab is hidden behind a menu. A tab without goods today is left out. Under 900 px a tab has 8 px of side padding, so all six stand in one row.
   - d. **Goods** are tiles, three in a row: picture 32 px, name, price or "Level 1, 250 gold", and one line for each material, "10 wood (you have 4)". What the farm cannot pay is `tw-warn`; on a picked tile it is ink with the "!" mark, because the warning colour on straw is only 3.2:1. A line at its last level says "Level 3, the last".
   - e. **Ticket**, top to bottom: "You have 412 gold" and Close; the picture at 48 px, the name and one line ("Level 1, going to 2"); for a tool line two strips of five squares, "now" and "level 2", which show how wide it works; the facts in one or two sentences; a rule; the price, then every material with what the bag holds; the quantity field for seeds, channels and chests; the reason or the last result in one fixed line; the button, "Buy 3 for 60" or "Upgrade for 250".
   - f. On **Packs** the shelf also keeps, above the tiles, the odds and "sold out" lines of almanac.md rule 17, and the bought packets turn over there, under the tiles. On a closed shop the opening hours stand once above the tiles of every tab.
   - g. **Keyboard.** The tabs are a `tablist`: one tab stop, Left and Right change the tab at once and wrap, Home and End go to the first and last, focus stays on the tab. The goods are one tab stop: arrow keys move over the tiles by row and column and **pick as they move**, so the ticket always shows the tile with focus. Enter, Space or a click on a tile puts focus on the ticket's first control that works: the quantity field, else the button. Tab order: tabs, goods, Close, quantity, button. Escape closes.
   - h. The shop opens on the first tab with its first tile picked and focus on that tile. A change of tab picks that tab's first tile. After a purchase the tab, the pick and the focus stay, and `usePressGuard` still guards the next press.
7. **World settings** take the same two cards, as drawn in `clearing-ui/C.html`: The page behind the two cards is solid `--tw-field`, so the menu does not show between them.
   - a. **Shelf:** the title, Preset over the full width, then today's rows in today's order as joined buttons, each with its help line: two columns at 1280x720, one at 800x700. The shelf may scroll inside; the ticket does not, so Create farm is always in view.
   - b. **Ticket:** the row "Overgrowth" as three pictures, one above the other, each with its name and text; then "These cannot be changed later.", "Create farm" and "Cancel". Texts: Off "Open land. Only seed mounds to find." / Light "A few weeds at home, and new land to clear." / Wild "Thick growth, and weeds return faster." Light is picked in Standard and Relaxed.
   - c. Each picture is a baked scene (rule 14.5). The three are one radio group: arrow keys change the choice, as in the other rows. Tab order: the shelf's rows, Overgrowth, Create farm, Cancel. The sheet opens with focus on Preset, and it is one form whose submit button is the create button: Enter on any choice or in the name field makes the farm with the settings shown (so New farm, Enter still makes a Standard farm, almanac.md rule 14.8a), Enter on Cancel cancels, and an Enter still held from the screen before does nothing.
   - d. The pause list shows "Overgrowth: Light".
8. **Item pictures** of the two tools follow their level, as for the hoe.
9. **New messages:**

| Reason | Message |
|---|---|
| `overgrown` | Clear this tile first. |
| `nothingToClear` | There is nothing to clear here. |
| `wrongTool` | That needs the other clearing tool. |
| `toolTooWeak` | That needs a better tool. Upgrade it at the shop. |
| `chestLimit` | The farm has all the chests it can hold. |
| `cutsOff` | That would close off part of the farm. Leave a gap. |
| `chestNotEmpty` | Empty the chest before you lift it. |
| `notAtChest` | There is no chest here. |
| `chestFull` | The chest is full. |
| `cannotStore` | Tools stay with you. |

   `notEnoughItems` in the shop reads "You need more materials." `cannotPlace` with a chest reads "A chest needs free soil."
10. **How to play** gets the sections "Clearing land" (the table of rule 3.1, built from the constants), "Wild seeds" (rule 16.9), "Storage" and "The map". Its numbers come from the engine (ui.md rule 17).
11. In co-op, `upgraded` and `bought` keep their notices. Clearing and storing show none, except a found cache (rule 16.9).

### 11. Type and save changes

1. `src/farm/engine/types.ts` is frozen. This is the whole change that sign-off approves:

```ts
// src/farm/engine/types.ts, additions and changes only
export type UpgradeLine = 'hoe' | 'wateringCan' | 'basket' | 'sluice' | 'tanglehook' | 'rubblemaul'   // + 2
export type ToolId = 'hoe' | 'wateringCan' | 'tanglehook' | 'rubblemaul'                               // + 2
/** Cleared from the field, spent at the counter (clearing.md rule 5). */
export type MaterialId = 'wood' | 'stone' | 'fibre'
export type ShopItemId = SeedId | 'channel' | 'chest'
export type ItemId = ToolId | SeedId | ProduceId | 'channel' | 'chest' | MaterialId
/** What can stand on soil (clearing.md rule 3). */
export type ObjectKind = 'weed' | 'log' | 'rock' | 'stump' | 'boulder' | 'cache'
export interface FieldObject { kind: ObjectKind; /** Hits left, 1..the kind's hit points. */ hp: number }

/** The four crops whose seeds come only from seed caches (clearing.md rule 16). */
export type WildCropId = 'larkspindle' | 'emberquill' | 'tawnyburr' | 'hushcap'
export type CropId = ShopCropId | PackCropId | WildCropId   // seeds and produce follow from it
// CropDef does not change: a wild crop has seedPrice null and effect null, like the gildplum.
// HarvestedEvent gains:      seedBack: boolean     a wild crop gave one seed back

// WorldSettings gains:       overgrowth: 'off' | 'light' | 'wild'
// Tally gains:               cleared: number        objects removed
// FarmState and FarmSave gain:
//   objects: Record<string, FieldObject | null>    marks by tile index; null = cleared; no key = as the seed says
//   chests: Record<string, InventorySlot[]>        by tile index, CHEST_SLOTS slots each
//   clearHome: boolean                             the home field has no generated objects (farms from save 2)
// FarmSave.version becomes 3

// New intents, both extending IntentBase:
export interface StoreIntent extends IntentBase {
  type: 'store'
  to: 'chest' | 'bag'
  tx: number
  ty: number
  /** Slot of the side the items leave: 0..INVENTORY_SLOTS-1 or 0..CHEST_SLOTS-1. */ slot: number
  /** What the player saw there: refused if somebody changed it first. */ item: ItemId
  /** 1..MAX_STACK, at most the stack's count. */ count: number
}
export interface SortBagIntent extends IntentBase { type: 'sortBag' }

// New events, all extending TileEventBase:
//   objectHit { kind: ObjectKind; left: number }   left 0 = removed
//   chestPlaced | chestLifted
//   stored { to: 'chest' | 'bag'; item: ItemId; count: number }
// Intent and GameEvent gain these.
// RejectReason gains: 'overgrown' | 'nothingToClear' | 'wrongTool' | 'toolTooWeak' | 'chestLimit' | 'cutsOff' | 'chestNotEmpty'
//   | 'notAtChest' | 'chestFull' | 'cannotStore'
```

2. `SAVE_VERSION` is 3.
3. **Migration 2 to 3** (one more entry in `SAVE_MIGRATIONS`):
   - a. Every plot key and channel index `i` becomes `floor(i / 40) * 96 + i % 40`: the same x and y. The 40 is a local constant of the migration. Order is kept, so `channels` stays ascending. A key that is not the canonical text of an integer 0 to 1,119 makes the migration throw, so the save is refused. Without that, a bad key could land on the new land.
   - b. `objects` and `chests` are empty; `clearHome` is true; `settings.overgrowth` is `light`; the two new levels are 1; `cleared` is 0 in both tallies of every record.
   - c. Bags are left alone (rule 4.3). Everything else is kept.
   - d. A version 1 save runs both steps.
4. **Validation** (added to almanac.md rule 10.3):
   - a. `objects`: every key the canonical index of a soil tile; every value null, or a listed kind with an integer `hp` from 1 to its hit points. The kind `cache` only on one of the farm's own cache tiles (rule 16.2), else a changed save could make seeds.
   - b. `chests`: at most `MAX_CHESTS`; every key a canonical soil index with no plot and no channel; exactly 24 valid slots; no tools. Connection (rule 6.8) is not checked.
   - c. `clearHome` a boolean; the wild crops, their seeds and their produce are legal wherever a crop's are; `overgrowth` a listed value; levels 1 to 3 on six lines; materials, chests and the new tools never have a rarity.
   - d. Under a plot, channel or chest only a `null` mark is kept, which is all that play can leave there (rule 3.2a). The loader **drops** any other mark under one, and the save loads. Without this, an edited save could carry a full mark under every crop and pass `MAX_SAVE_CHARS` in a later update.
5. **Size.** The largest legal save grows with the soil: about 610,000 characters by estimate, against 262,144 allowed today. **`MAX_SAVE_CHARS` becomes 917,504.** The same number stands in `firestore.rules`, which the main session changes in the same PR. It stays under the provider's 1 MiB for one document. A real farm with 1,500 crops takes about 150,000. The estimate holds with a `null` mark under each crop, which is all that play can leave there. Rule 11.4d also accepts `{ kind, hp }` marks under crops; one under every crop would make about 710,000. By the estimates of the four specs the later updates add about 92,000, 23,000 and 31,000, so about 756,000 in the end. **Raised to 917,504 on 2026-12-25 (user decision), seven eighths of the provider's 1 MiB document cap:** the largest legal farm measured 620,731 characters after this update and 715,638 after Stock, above the estimates, and the two later updates add more. One limit for all four updates means `firestore.rules` is deployed once.
6. An older page shows a version 3 save as "saved by a newer version" and leaves it alone. The firestore rules must be deployed before the page and the server.
7. New checks are in rules 4.4, 6.2, 6.4, 6.6 and 7.1. The hoe gains `overgrown` before `notTillable`, a channel gains `overgrown` before `cannotPlace`, and a chest on the tile gives a channel `cannotPlace`.

### 12. Protocol changes

1. **Versions.** Each PR that changes a rule or the wire raises both numbers by 2, as in almanac.md rule 11.1:

| PR | `PROTOCOL_VERSION` | `ACCOUNT_PROTOCOL_VERSION` |
|---|---|---|
| now | 23 | 24 |
| 0 Base | 25 | 26 |
| 1 Overgrowth | 27 | 28 |
| 2 Clearing tools | 29 | 30 |
| 3 Wild seeds | 31 | 32 |
| 4 Storage and bag | 33 | 34 |
| 5 Sound | 33 | 34 |
| 6 Balance | 35 | 36 |

   The page and the Render server must be released together. That is +12 on top of the almanac: six steps of 2.
2. `ITEM_CODES` gains 28 `tanglehook`, 29 `rubblemaul`, 30 `wood`, 31 `stone`, 32 `fibre`, 33 `chest`, 34 to 37 `larkspindleSeed`, `emberquillSeed`, `tawnyburrSeed`, `hushcapSeed`, 38 to 41 the four products in the same order: +14 codes on top of the almanac. `ITEM_NAMES` lists them last, in that order. `CROP_CODES` gains 13 to 16, the four wild crops.
3. `FarmPlayer.x` and `.y` become `uint32` (rule 1.8).
4. `FarmRoomState` gains:
   - a. `objects`: map, key = tile index as text, value `uint8`: 0 for cleared, else `kind * 16 + hp`, with `kind` 1 to 6 in the order of rule 3.1. An unknown code reads as cleared.
   - b. `chests`: map, same key, value `FarmChest` with `item`, `count` and `rarity`, arrays of 24 `uint8`, coded like a bag.
   - c. `clearHome`: boolean.
   - d. `upgrades` has 6 entries and `settings` 9.
5. `LOCAL_ACTION_TYPES` gains `store` and `sortBag`, with the ranges of rule 11.1. `tx` and `ty` are bounded by the new map constants.
6. **Prediction.** The scratch state of sync.md rule 13.3 also gets the farm's own `seed`, `objects`, `chests`, `plots`, `channels` and `clearHome`, by reference and never written, beside `settings`. Without them a predicted step would walk into a rock and be pulled back. An object that another player just removed blocks the prediction until the next patch.
7. The round trip of sync.md rule 7.3 holds with the new fields.

### 13. Constants

| Name | Value |
|---|---|
| `MAP_W`, `MAP_H` | 96, 64 |
| `HOME_W`, `HOME_H`, `CLEAR_ROWS` | 40, 28, 10 |
| `OBJECT_SALT`, `REGROW_SALT` | `0x4F424A53`, `0x52475257` |
| `OBJECTS` | rule 3.1: hit points, tool, level, drop, amount by kind |
| `PATCH_SALT` | `0x50415443` |
| `PATCH_CELL`, `PATCH_ROW`, `PATCH_SLOPE` | 10, 32, 4 |
| `PATCH_FILL` | rule 3.4e, by setting |
| `PATCHES` | rule 3.4f, the four patches |
| `REGROW_TRIES` | off 0, light 8, wild 20 |
| `REGROW_GAP` | 3 tiles |
| `CACHE_SALT`, `SEED_BACK_SALT` | `0x43414348`, `0x53454544` |
| `CACHE_DEPTHS` | 60, 100: where the middle and the far band begin |
| `CACHES_PER_BAND`, `CACHE_MIN_SEEDS` | near 2, middle 5, far 7; near 1, middle 1, far 2 |
| `CACHE_COUNT`, `CACHE_GAP` | 14, 6 tiles |
| `WILD_CROPS` | the four of rule 16.6, in that order; their rows go last in `CROPS` |
| `SEED_BACK_PERCENT` | 75 |
| `ENERGY_TANGLEHOOK`, `ENERGY_RUBBLEMAUL` | 2, 2 |
| `SWATH_MAX_ENERGY` | + tanglehook 2, 4, 5; rubblemaul 2, 4, 5 |
| `UPGRADE_PRICES` | + tanglehook 250, 1200; rubblemaul 250, 1200 |
| `UPGRADE_MATERIALS` | rule 4.9; the four old lines need none |
| `CHEST_PRICE`, `CHEST_MATERIALS` | 100; 10 wood, 5 fibre |
| `CHEST_SLOTS`, `MAX_CHESTS`, `ENERGY_CHEST` | 24, 8, 2 |
| `SETTING_VALUES.overgrowth`, default | `off`, `light`, `wild`; `light` |
| `SAVE_VERSION` | 3 |
| Protocol: `MAX_SAVE_CHARS` | 917504 |
| Renderer: `CHUNK_TILES`, `CHUNK_KEEP_TILES` | 16, 4 |
| UI: `HIT_REPEAT_MS`, `MAP_REFRESH_MS` | 250, 1000 |
| Audio: `MAX_VOICES`, `MAX_VOLUME` | 8, 10 |

### 14. Art

44 new ids with 53 frames on top of the almanac, so the manifest totals become 275 ids and 376 frames (without the tall grass of rule 14.7, which adds 4 ids and 8 frames). All original, in the existing palette. Objects, tools, materials and chest are **as drawn in `playtest/out/farm-design/roadmap/clearing-sprites/A.png`, variant A "Solid Ground"**; the finished rows are in `a.ts` beside it and move into `tools/farm-art/art/`. The wild seed rows are new and not drawn yet.

| Ids | Size | Frames | Count |
|---|---|---|---|
| `object.weed.{season}` | 16x16 | 2 | 4 |
| `object.log`, `object.rock`, `object.stump`, `object.boulder` | 16x16 | 2 | 4 |
| `ground.tall.{season}` | 24x24 | 2 | 4 |
| `chest` (in the field) | 16x16 | 1 | 1 |
| `item.tanglehook`, `item.tanglehook.{2,3}`, `item.rubblemaul`, `item.rubblemaul.{2,3}` | 16x16 | 1 | 6 |
| `item.wood`, `item.stone`, `item.fibre`, `item.chest` | 16x16 | 1 | 4 |
| `object.cache` | 16x16 | 2 | 1 |
| `crop.{wild crop}.{0..3}` | 16x16 | 1 | 16 |
| `item.{wild crop}Seed`, `item.{wild crop}` | 16x16 | 1 | 8 |

1. The two frames are variants, chosen by `(x + y) % 2` (on a map 96 wide, `tileIndex % 2` is `x % 2`, which would give every column one variant). They are not an animation.
2. Told apart by shape first: weed = an uneven tuft with one dry, bent stem; log = a round lying trunk with one pale cut end; rock = two small stones; stump = a pale ring cut on a bark base with roots; boulder = one round stone that fills the tile; cache = a low, round heap of dark soil, grass at its foot, with three pale husks and one dry stalk on top. Quiet edges in the darker tone of the object itself; rock and boulder have ink on the right edge and the foot, because `stone-dark` is the colour of the winter ground. The chest is a plank box tied with rope. The weed follows the season's palette; the rest look the same all year. No drawing looks like a crop at any stage.
3. The hook has a long shaft and an inward curved iron blade; the maul has a blunt iron block head. Levels differ by the band on the shaft: none, one of `pumpkin`, two of `sun`. Wood is two stacked logs, stone one rounded stone, fibre a tied sheaf.
4. All are one tile high, so they stay in the crops layer and need no depth sort.
5. **Three scenes** for the Overgrowth choice (rule 10.7): `src/farm/assets/overgrowth-{off,light,wild}.png`, 160 x 64 px, baked by the same script and check as `preview.png`, so they are not ids. Each is the same 10 x 4 patch of new land in spring, with the objects seed 1 puts there at that setting, the tall grass under them and the sprites of this rule. The pictures are drawn from a fixed list of the seed 1 objects of one patch (`tools/farm-art/art/scenes.ts`), because the art tools may not import the engine: when the draw of rule 3.4 changes, refresh that list. The builder picks a patch without water, trees or caches. They are shown at 2x and cropped to the frame, about 76 px high.
6. **Wild crops**, told apart by shape first: larkspindle = one tall, thin spire with blooms that wind round it (`plum`, `water-light`); emberquill = a fan of stiff, upright quills with `pumpkin` tips; tawnyburr = a low, round bush with three spiky balls (`bark-light`, `straw`); hushcap = two broad, pale caps on short stems (`foam`, `stone-light`). Their seed packets have a third band beside those of shop and pack seeds: a knotted `leaf-dark` cord and no toothed top.
7. **Tall grass** (`ground.tall.{season}`). A tile that holds an overgrowth object stands on tall grass: upright `leaf-dark` blades with a few in `leaf-mid` and `leaf-light`, 4 px past the tile on every side, so neighbours close into one mass with a ragged edge. It is ground only: baked into the chunk above the ground and below paths and fences, in the home field too, and gone as soon as the tile is cleared.

### 15. Names

Checked by web search on 2026-12-25 for use as a game item:

| Name | Result |
|---|---|
| Tanglehook | No game item found |
| Rubblemaul, "rubble maul" | No game item found. "Maul" alone is a common word for a heavy hammer |
| Weed, log, rock, stump, boulder, wood, stone, fibre, storage chest | Plain words, not checked |

| Larkspindle, Emberquill, Tawnyburr | No game item, crop or creature found |
| Hushcap | Not found. The nearest is a "Blushcap" mushroom in a role-playing game |
| Seed cache | A role-playing game used "Seed Cache" for an object. So the game shows "Seed mound", and `cache` stays a word of the code and this spec |

One search each, first page only. It is not a trademark search.

### 16. Wild seeds

Seeds that nobody sells and that only exploring finds. This is **not foraging**, which stays banned: nothing new appears from day to day, and each cache is found once.

1. **14 caches** (`CACHE_COUNT`) lie on every farm, at places that follow from the seed alone. So they are the same with every setting, also on `off` and on migrated farms, and cost nothing in the save until one is hit.
2. **Where.** `cachesOf(seed)` in `engine/objects.ts` returns them in order. `depth` is |x - 5| + |y - 4|, the steps from the house door.
   - a. A tile can hold one when it lies in the new land and it and the 8 tiles around it are all soil of the new land.

| Band | Depth | Tiles that can hold one | Caches | Per 1,000 soil tiles | Seeds in each |
|---|---|---|---|---|---|
| near | under 60 | 782 | 2 | 1.8 | 1 or 2 |
| middle | 60 to 99 | 1,481 | 5 | 2.5 | 1 or 2 |
| far | 100 and more | 933 | 7 | 6.2 | 2 or 3 |

   - b. Cache `i` (0 to 13, near band first) starts `stream(seed, i, CACHE_SALT)`. The first draw, `nextInt(n)`, is a place in the ascending list of its band's n tiles. If an earlier cache is within `CACHE_GAP` tiles, the next tile of the list is tried, from the end back to the start.
   - c. So the deeper the land, the more there is to find, and the home field never has one.
   - d. The answer depends on nothing but the seed, so the code may keep the last seed's list. That is no state.
3. **Rings.** Unless `overgrowth` is `off`, the 8 tiles around each **far** cache hold objects from the start: boulders on the 4 sides and stumps on the 4 corners. Reach is 1 tile, so a far cache needs a level 2 tool; either of the two makes a way in. The 7 other caches need only the two starter tools.
4. **Clearing one** takes 3 hits of the Tanglehook at any level. The last hit drops the seeds, all or nothing, by rules 4.4 to 4.6.
   - a. The count is the cache's fewest seeds from the table plus `nextInt(2)`, the second draw of its stream.
   - b. The crop is `WILD_CROPS[(i + o) % 4]` with `o = nextInt(4)` from `stream(seed, CACHE_COUNT, CACHE_SALT)`. So every farm has 3 or 4 caches of each crop, and nobody misses one.
   - c. `cacheAt(seed, tile)` returns `{ crop, count }` or null. The marks of rule 3.3 do the rest: a cleared cache is `null` and never comes back; if a weed grows on it later, it stays found.
5. Vector, seed 1 (place, crop, seeds): near (43,19) emberquill 1, (41,26) tawnyburr 1; middle (74,13) hushcap 1, (42,49) larkspindle 2, (33,55) emberquill 1, (67,15) tawnyburr 2, (40,60) hushcap 1; far (91,18) larkspindle 2, (83,47) emberquill 2, (89,54) tawnyburr 2, (62,53) hushcap 3, (69,49) larkspindle 3, (72,38) emberquill 3, (76,50) tawnyburr 3.
6. **Four wild crops**, one for each season:

| Crop | Season | Grows in | Regrows | Sells for |
|---|---|---|---|---|
| `larkspindle` Larkspindle | spring | 4 days | no | 130 |
| `emberquill` Emberquill | summer | 5 days | no | 160 |
| `tawnyburr` Tawnyburr | autumn | 6 days | no | 200 |
| `hushcap` Hushcap | winter | 3 days | no | 100 |

   They follow every rule of a crop: water, storms, rarity, the harvest bonus, pack-crop effects, withering at the end of the season, and `harvest` and `bigDay` orders. The shop never sells their seeds (`notInStock`), packs never hold them, `deliver` orders never ask for them, and an echopod never copies them.
7. **A seed back.** After the produce and the bonus of a harvested wild crop, `nextInt(100)` from `stream(seed, dayIndex * MAP_W * MAP_H + tileIndex, SEED_BACK_SALT)` is drawn. Under `SEED_BACK_PERCENT` = 75, one seed of that crop goes into the harvester's bag and the event's `seedBack` is true. If it does not fit, there is none, as for the bonus. `state.rng` is not used. Rarity does not change the chance.
   - a. Vector, seed 1, day index 2: (1,7) 55, (2,7) 98, (8,7) 45, (9,7) 43, (17,7) 36. So all but (2,7) give a seed.
8. **Map panel.** A found cache is drawn over what stands there now. For a cache that is not found, the panel draws the **plain draw** on its tile and its ring, as long as those tiles have no mark, and it does so for the cache's tile also when the cache is damaged. So neither a gap nor a ring of stumps gives one away. Nothing else in the game points to an unfound cache: a player must see the mound on the canvas. The count "4 of 14 seed mounds found." is always there.
9. **Texts.** The finder gets the notice "You found 2 Larkspindle seeds." and in co-op the others get "Wren found 2 Larkspindle seeds." With another item in hand the hint says "Seed mound: needs the Tanglehook". The facts line of a wild crop says "Ripe in 4 days. Spring. Sells for 130 gold. Often gives its seed back." How to play, "Wild seeds": where they lie ("Look for low mounds outside the home field. The best are far from the house, behind stumps and boulders."), the four crops from the constants, and "The shop never sells these seeds."
10. **Balance, on paper.** A farm holds about 28 seeds (300 seeds counted). At 75 % one seed gives 4 harvests on average, so all caches together pay about 16,500 gold at common rarity, spread over several years, against 13,400 for all upgrades. A tile earns about 33 gold a day, against 18 for the best shop crop after its seed price. A stock of seeds shrinks slowly on its own: a small standing field, not a second economy.

## Acceptance criteria

Map:

- CL-AC-1 [unit] `MAP_ROWS` has 64 rows of 96 legend characters, the counts of rule 1.6, one each of `D`, `S`, `B`, `Q`, `1` to `4`, a blocked border, and all walkable tiles 4-connected.
- CL-AC-2 [unit] The top-left 40 x 28 characters equal the old `MAP_ROWS`, kept as test data, except the two gaps of rule 1.2.
- CL-AC-3 [unit] The servable soil tiles by sluice level are the six numbers of rule 1.10. Replaces AL-AC-15.
- CL-AC-4 [unit] `rollRarity` gives the table of rule 1.9. Replaces the vector in AL-AC-39.
- CL-AC-5 [unit] A player at the centre of tile (94,62) keeps its exact position through `applyToSchema`, an encode, a decode and `buildFarmState`.
- CL-AC-6 [unit] `computeCamera` gives the examples of rule 1.11 and never shows past the map's edge at any corner.
- CL-AC-7 [unit] `encodeField` and `encodeChannels` give the same codes and changed tiles as a full scan, over 200 random edits.

Performance (rule 2.8):

- CL-AC-8 [playtest `farm-perf`] **Engine day.** One full day of `advance` with 500 plots in the home field and one player who walks up and down row 5 all day: the median of 20 runs is within 10 % of the baseline. The script imports the engine through the dev server and times it in the page.
- CL-AC-9 [playtest `farm-perf`] **Frames**, 1920 x 1080, times between animation frames measured by the script's own loop in the page. Two runs:
  - a. **Same scene as the baseline**: the same lap round the home field, the same 750 plots, `overgrowth` `off`. Median and 99th percentile are within 10 % of the baseline.
  - b. **Full farm**: 1,500 plots and `wild`; the farmer runs the whole ring of lanes at `fast`. Median at most 16.7 ms (rounded to 0.1), 99th percentile at most 33 ms, and both within 10 % of the baseline.
- CL-AC-10 [unit] **Sprites.** With 1,500 plots, `wild`, and a 1920 x 1080 view at zoom 4 moved over the whole map, field sprites, the free list included, are never more than 256 for each of at most 12 live chunks plus 2 for each plot in use. A tile out of view for good holds no sprite. Going round twice makes no more sprites than once.
- CL-AC-11 [unit] **First state.** The full encoded room state of a new world with one player is at most 1,024 bytes larger than the baseline, whose size is written in the test. It is the same size for `off`, `light` and `wild`.
- CL-AC-12 [playtest `farm-perf`] **Load.** From pressing Continue to the first drawn frame, median of 5 loads: at most 1.10 times the baseline. Same 750 plots.
- CL-AC-13 [unit] A chunk is baked only after it was in view, and again only when the season changes or an object on it, or on a tile beside it, appears or goes. A chunk's rails match a bake of the whole map.

Overgrowth:

- CL-AC-14 [unit] `generatedObject` gives the vectors of rule 3.13. Over 100 seeds, each share of the plain draw is within 0.5 percentage points of rule 3.4g. The home field has no stump, boulder or cache, the clear rows and paths have nothing, and `off` farms have only their caches. On five seeds at least 30 % (`light`) and 35 % (`wild`) of an object's 8 neighbours are of its own kind (an even scatter: at most 17 % and 23 %), and every object of `light` stands on `wild`.
- CL-AC-15 [unit] `objectAt` follows rule 3.2: a mark wins over the seed; a plot, a channel or a chest gives null, also when the seed puts an object there.
- CL-AC-16 [unit] A step into an object or a chest does not start, at every speed and in every direction; `advance` in one call and in chunks agree.
- CL-AC-17 [unit] The hoe, a channel and a chest on an object give `overgrown` and change nothing; a wide hoe skips it.
- CL-AC-18 [unit] Regrowth draws the tiles of rule 3.13e. A draw within 3 tiles of a plot, channel or chest, in the clear rows, or on an object does nothing; at 4 tiles it makes a weed. `off` never does. `state.rng` is unchanged.
- CL-AC-19 [unit] Prediction with the farm's own marks gives the engine's position for 1,000 random moves through `wild` land.
- CL-AC-20 [playtest `farm-overgrowth`] A new `light` farm on a DEV seed: walk the ring, push against a known rock and stay, open the map panel and see the farmer's square move. Screenshots at 1440x900 and 800x700. A new `off` farm shows open land. 0 console errors.
- CL-AC-21 [unit] Nav: `map` opens only on play with no overlay, closes with M and Escape, and does not pause solo. `mapPixels` puts a ripe crop, a rock, a channel, a chest and a player at the right pixels.

Tools:

- CL-AC-22 [unit] Each kind takes its hit points in hits, each for 2 energy, and gives its drop once, with the last hit. `left` counts down to 0.
- CL-AC-23 [unit] Every refusal of rule 4.4, in order, changes nothing. With a full bag, all hits but the last work.
- CL-AC-24 [unit] Levels 2 and 3 hit 3 and 5 tiles in swath order at the cost of rule 4.7; side tiles the tool cannot hit are skipped; too little energy drops tiles from the end.
- CL-AC-25 [unit] A new player has the five starter slots. A record without the tools gets them on join; with a full bag it gets none, and gets them the morning after a slot is freed. Nobody ever has two.
- CL-AC-26 [unit] `upgrade` on the new lines takes gold and materials together, from the lowest slots first; one item short is `notEnoughItems` and changes nothing. The four old lines need no materials.
- CL-AC-27 [unit] Held Use on a boulder sends one hit per change of its hit points and never two within `HIT_REPEAT_MS`; on a row of weeds it clears one tile after another.
- CL-AC-28 [unit] `cleared` counts removed objects, resets with the other tallies, and can be "Best at". A day of clearing only is not "Took the day off".
- CL-AC-29 [playtest `farm-clearing`] By keyboard: clear a weed, a log and a rock, till the tile, see the materials in the bag, upgrade the hook, remove a stump, reload, and find it all kept. In co-op, both players see a removed rock and the second one walks over its tile. 0 console errors.

Storage and bag:

- CL-AC-30 [unit] Placing works on bare soil and an empty plot; every refusal of rule 6.2 in order, also on another player's tile, with 8 chests, and where it would close off part of the farm (CL-AC-58). `buy` takes gold and materials together.
- CL-AC-31 [unit] Lifting an empty chest returns the item and leaves a plot; one with a single item in it gives `chestNotEmpty`.
- CL-AC-32 [unit] `store` both ways merges stacks, keeps rarity, and refuses each reason of rule 6.6 in order. Two players who take the same stack at once: the second gets `emptySlot` or `wrongItem`, and no item is lost or doubled.
- CL-AC-33 [unit] `sortBag` keeps the total of every item and rarity, never touches slots 0 to 7, and a second sort changes nothing.
- CL-AC-34 [playtest `farm-storage`] Buy, place and fill a chest, take part of a stack, sort the bag, ship all produce in one press and see the bin's value. In co-op, the other player sees the contents. By keyboard only, and again at 800x700. 0 console errors.

Sound:

- CL-AC-35 [unit] `soundsFor` gives the table of rule 8.2 for every event type, each id once per call, and nothing for other players' events except the farm ones.
- CL-AC-36 [unit] With no context, or a constructor that throws, every call returns and nothing is made. `farm.audio` with a wrong value reads as the default.
- CL-AC-37 [playtest `farm-audio`] No `AudioContext` exists before the first press and one exists after it. The DEV list shows the right ids for till, water, a hit and a refused action. The rain loop runs on a rain day and stops in the pause. Mute and volume survive a reload. 0 console errors.

Save, protocol, all:

- CL-AC-38 [unit] The version 2 fixture loads: every plot and channel keeps its x and y, `clearHome` is true, no object stands in the home field, and gold, bags and rarities are kept. A version 1 save loads too. A plot key of 1,120 or "007" in a version 2 save gives null.
- CL-AC-39 [unit] Every invalid field of rule 11.4 gives null. A version 3 round trip is equal, with marks, chests and a mark under a plot.
- CL-AC-40 [unit] The largest legal farm (a crop on every soil tile but the 8 with chests, a mark on every soil tile, a channel on every legal path tile, 8 full chests, the records of AL-AC-22) is under `MAX_SAVE_CHARS`, and `firestore.rules` holds the same number. Replaces AL-AC-22.
- CL-AC-41 [unit] The parsers take each new action at its limits and refuse one step past them. The state round trip holds, and a second apply changes nothing.
- CL-AC-42 [unit] Replay of a log with every new intent and four day ends gives an equal state, events and hash, in one call or in chunks.
- CL-AC-43 [server test] A client of protocol 23 is refused with `ERR.version`. Two clients see the same marks and chest contents after 20 mixed actions.
- CL-AC-44 [playtest `farm-balance`] A scripted solo player plays the first spring by keys on a DEV seed, clears with the energy left each day, and prints gold, energy and materials per day. It owns a level 2 clearing tool before summer. 0 console errors.
- CL-AC-45 [check] Typecheck, lint, all tests, the bake check and the build pass, the name search on `docs/` finds nothing, and all older farm playtests still pass. The four account playtests pass after PR 0 and PR 4.

Wild seeds:

- CL-AC-46 [unit] `cachesOf` gives the vector of rule 16.5. Over 100 seeds: 14 caches, 2, 5 and 7 in the bands, all more than 6 tiles apart, each with 9 soil tiles of the new land, 3 or 4 of each crop. The list is the same for every `overgrowth` and for both values of `clearHome`.
- CL-AC-47 [unit] **Every cache of seed 1 can be reached by clearing.** From the spawn tiles, on `light` and `wild`: walking only where terrain or a clearable object allows, a farm with level 1 tools gets into reach of exactly the 7 near and middle caches; with either tool at level 2, of all 14. With both at level 2, all 14 on each of 100 seeds. On `off`, all 14 with no clearing at all.
- CL-AC-48 [unit] A cache takes 3 hits of the hook and gives its seeds once; the maul gives `wrongTool`; a bag without room gives `inventoryFull` on the last hit only and the cache stays. A cleared cache under a new weed gives 1 fibre and no seeds.
- CL-AC-49 [unit] In every season `shopStock`, `buy`, packs and `deliver` orders never hold a wild crop, and an echopod beside one does not copy it. Each grows only in its season, rolls rarity and counts for `harvest` orders.
- CL-AC-50 [unit] `seedBack` follows the vector of rule 16.7 and leaves `state.rng` as it was; without room there is no seed; other crops never give one. Over 1,000 tiles the share is within 4 percentage points of 75.
- CL-AC-51 [unit] `mapPixels` with caches not found equals the picture of the plain draw, also with a damaged cache; a found one paints its tile in `foam`, also under a crop.
- CL-AC-52 [unit] Computed from the palette, every element of rule 9.2 has at least 3:1 against the ground, and all patterns but `1111` differ.
- CL-AC-53 [unit] A save with a `cache` mark on another tile, or with `hp` 4, gives null. Item codes 34 to 41 and crop codes 13 to 16 map both ways, and no older code moves.
- CL-AC-54 [playtest `farm-wild`] On a DEV seed: walk to a near cache, clear it, see the notice and its tile on the map panel, plant the seed in its season, harvest it. In co-op the other player gets the notice. A new `off` farm and a migrated farm both show a mound at the known place. 0 console errors.

Chosen interface:

- CL-AC-55 [playtest `farm-storage`] The chest by keyboard, at 1280x720 and 800x700: the trays are stacked and nothing scrolls; Down and Up cross between them in the same column; a pick puts focus on the button; Enter twice moves the stack and focus returns to its slot; Escape puts a pick back, then closes; a held Enter moves nothing.
- CL-AC-56 [unit and playtest `farm-storage`] The shop's title is "Farm supplies"; its tabs are Seeds, Packs, Storage, Upgrades, a `tablist` with the keys of rule 10.6g; no tab scrolls at either size; a sample fifth and sixth tab in a test keep the cards' places and sizes. A chest and an upgrade can be bought by keyboard alone.
- CL-AC-57 [playtest `farm-overgrowth`] World settings show the two cards at both sizes, Create farm is in view without scrolling, and Overgrowth can be set by arrow keys. The picked slot and the picked tile are straw.

Connection:

- CL-AC-58 [unit] `cutsOff` gives the vectors of rule 6.8e, and a refused chest changes nothing. An object in the gap counts as open. Over 200 random sequences of placing and lifting, the quick answer of rule 6.8d equals the full walk, and from every tile a player can stand on, (4,5) can be reached over open tiles. A farm loaded with a closed corner loads, and can be built on elsewhere.

## Task breakdown

Stacked pull requests, each cut from the one before. Types, save, schema and art land whole in PR 0, so saves migrate only once. Models and ownership: [PLAN.md](PLAN.md).

| PR | Tasks | Covers | Playtest |
|---|---|---|---|
| **0 Base** | Record the baseline first. Map, types, constants, save 3, schema and codes, `MAX_SAVE_CHARS`, prediction fields; chunked terrain, live field chunks, sparse encode; map panel; all art; old vectors and playtests moved to the new map | CL-AC-1 to 13, 21, 38 to 41, 43, 45, 52 | `farm-perf.mjs` |
| **1 Overgrowth** | `objects.ts`, blocking, regrowth, the setting, the two cards of world settings with the three scenes, object sprites, hints | CL-AC-14 to 20, 45, 57 | `farm-overgrowth.mjs` |
| **2 Clearing tools** | Hits, drops, `grantTools`, two upgrade lines, materials at the counter, hold to clear, tally, How to play | CL-AC-22 to 29, 45 | `farm-clearing.mjs` |
| **3 Wild seeds** | `cachesOf`, rings, drops, the four crops in play, seed back, found caches on the map panel, notices, How to play | CL-AC-46 to 51, 53, 54, 45 | `farm-wild.mjs` |
| **4 Storage and bag** | Chest item, `store`, chest sheet, `sortBag`, Ship all produce, the shop's two cards and tabs | CL-AC-30 to 34, 42, 45, 55, 56, 58 | `farm-storage.mjs` |
| **5 Sound** | `ui/audio/`, the pause sheet's Sound part, the DEV list | CL-AC-35 to 37, 45 | `farm-audio.mjs` |
| **6 Balance** | A played spring, the price and energy pass, design critique of each new panel, open "not verified" items. **Order amounts:** `fromSave` already cuts an order's progress to its amount instead of refusing the save (built; ledger.md rule 9.4). This replaces "from 0 to that order's amount" in almanac.md rule 10.3, so lowering an amount cannot lose a farm. But the save has no "paid" flag, and a cut order counts as done. So a PR that **lowers** an order amount, here or in a later update, must carry a migration that compares the progress with the old amounts and pays the orders that were still open. Without it, a farm between the new and the old amount loses its reward without a word. Such a migration takes a save version of its own, so the later specs' versions then move up by one | CL-AC-44, 45 | `farm-balance.mjs` |

Until PR 1, `generatedObject` returns null and the setting's row is hidden. Until PR 2, the new lines and tools are hidden and not granted. Until PR 3, there are no caches and rings, and the four wild crops exist only as types, table rows and art. Until PR 4, the shop has no chest and keeps its present sheet, where PR 2 adds the two new lines. **PRs 1, 2 and 3 must be released together**: with PR 1 alone the new land could not be cleared, and caches added later would move objects on farms in play (rule 3.5).

Wild seeds is a new PR, so Storage, Sound and Balance moved from 3, 4 and 5 to 4, 5 and 6.

PR 0 is far above 200 lines. It is split into tasks in PLAN.md: map and migration; protocol; terrain; field and encode; map panel; art.

## Assumptions

Choices the plan left open.

1. The map has 5,086 soil tiles, not the "about 4,500" of the plan. The plan's size, the pond and the lanes give that number; filling 600 tiles with trees only to lower it seemed wrong.
2. The new land gets a ring of lanes. It keeps the walk short, and nobody can be shut in by growth.
3. "Mostly clear" for the home field means: nothing in rows 1 to 10, and 8 % below them.
4. `light` is the default. `wild` is for players who want clearing to be the main work.
5. Rock in place of "stone" as the object, so object and material have different names.
6. The hook works stumps and the maul works boulders, so both upgrades open something new.
7. Drops are fixed, and tools only get wider, not stronger. That needs no new kind of number.
8. Materials cannot be shipped (rule 5.2) and come from the buyer's own bag. Taking them from chests at a distance would need a new rule for who owns what.
9. A chest cannot be lifted while it holds anything. Spilling items on the ground would need ground items.
10. A chest blocks walking and stands only on soil. At most 8 on a farm, so that saves stay bounded.
11. Tools reach old players through `join` and the morning, not through the migration, because a full bag needs that path anyway.
12. "Ship all produce" is a UI loop over an intent that exists.
13. Other players' actions make no sound. Four farmers at work would otherwise be constant noise.
14. The map panel reads the engine, not the renderer's arrays: the renderer holds codes only for what it has drawn.
15. The plan's sprite budget ("two screens of tiles plus the plots") is counted in live chunks (CL-AC-10), because a chunk is the smallest thing that is built or freed.
16. The baseline scene has 750 plots, because the old map has only 840 soil tiles. The run with 1,500 plots has fixed limits and is held to the same baseline.

Choices about the design and the wild seeds that the user did not make:

17. 14 caches, in three bands by steps from the house door, 2, 5 and 7. Only the far ones have a ring, which is half of them.
18. Every farm gets 3 or 4 caches of each crop. A free draw could leave a farm without one crop for good.
19. A cache drops 1 or 2 seeds, a far one 2 or 3. It takes 3 hits of the hook, 6 energy.
20. The seed-back chance is 75 %, the same at every rarity. Prices and growth days are paper numbers (rule 16.10).
21. The names, and "Seed mound" as the name players see.
22. The panel tells how many caches are found, never where the others are.
23. The map's exact roles and patterns (rule 9.2). The user chose the dark picture; it had pairs under 3:1, so some roles changed.
24. The map's layout comes from interface variant A, since no variant was chosen for it.
25. The shop's title is "Farm supplies". "The shop" stays the word in hints and messages.
26. The clay channel stands under Seeds, as drawn. Tiles pick as focus moves over them.
27. The bag, shipping and pause sheets keep one sheet each: "Field ticket" was chosen for the shop and world settings only. The sound controls stay in the pause sheet without a new picture.

## Out of scope

Buying land, regrowing logs or rocks, trees that can be felled, random or rare drops, selling or dropping items, larger or named chests, chests for one player, sorting a chest, taking materials from chests at the counter, a mini map in the HUD, music, sound files, sounds that depend on distance, volume per sound, crafting, changing `overgrowth` on an existing farm, caches that come back, buying or trading wild seeds, and a hint that leads to a cache.

## Open questions for the user

None.

## Answered by the user

On 2026-12-25:

1. The default overgrowth is `light`.
2. The user deploys `firestore.rules`. The base PR changes the file and its description says so; the deploy comes before the page and the server are released.
3. Sprites: variant A "Solid Ground" for objects, tools, materials and chest; variant B "Old Thicket" for the map panel.
4. Chest and bag: variant A "Twin trays", stacked, with bolder names. Shop and world settings: variant C "Field ticket", and the shop gets tabs.
5. New: wild seeds, found only by exploring (rule 16).

## Risks

- **Numbers are from paper, not play.** The model below uses `light`, no upgrades, and seed 1:

| When | Energy and gold | Result |
|---|---|---|
| Day 1 | 63 energy for the 9 starter seeds, 37 left | About 18 hits, for example 5 weeds, 2 logs and 3 rocks |
| Days 2 and 3 | 18 energy a day for water, 82 left | About 80 hits. Both level 2 tools together need 20 wood (60 energy), 10 fibre (20) and 10 stone (40), so the materials are there by day 3 |
| Day 4 | 9 dewbulbs ship for 450 gold, paid that night | From day 5, 250 gold buys one level 2 tool, or seeds |
| Spring | Level 2 competes with seeds and the orders | One tool in spring, the second in early summer |
| Later | All the overgrowth of the map is about 10,100 energy at level 1 prices, 2.3 a soil tile in the new land | About 43 tiles of land for a full day of energy; near 100 full days for one player, fewer with wide tools and friends |

- So nobody clears the whole map soon, and nobody needs to. The home field alone gives only about 16 fibre, 30 wood and 11 stone (seed 1), so the first upgrade sends the player through a gap into the new land. That is meant. If the work feels endless in play, raise `less` in `PATCH_FILL` **before** the release (rule 3.5).
- All the materials of a `light` map are about 1,420 wood, 1,240 stone and 980 fibre, and this update spends at most 100 wood, 70 stone and 40 fibre on tools and 80 wood and 40 fibre on chests. The rest waits in chests for the next updates.
- A bag that is full stops clearing. Three materials take three slots and stack to 99, and a chest helps, but watch it in play.
- Four tools take half of the hotbar.
- The save limit triples. A co-op host with a very full farm then gets a snapshot of several hundred kB every 30 s. Sizes up to 100 kB were tested between server and client; larger ones were not.
- `buildFarmState` rebuilds every plot and mark 20 times a second in co-op. That is today's design with up to six times as many entries. If CL-AC-9's scene is slow in co-op, rebuild a record only when its map changed.
- Frame times from headless Chromium compare two builds. They do not prove anything for a slow laptop or a phone.
- Old playtests and unit tests hold tile indices, rarity seeds and `40`. They change in PR 0, and a test that only had its number replaced can hide a real break. CL-AC-2 and CL-AC-38 guard against that.
- **Not yet drawn:** the stacked trays, the shop's tabs and its Packs tab, the map with the roles and patterns of rule 9.2 inside the sheet, the cache, the four wild crops, and the Overgrowth scenes with the sprites of variant A (the mock-up used placeholders). A design critique of each comes with its PR.
- The mock-up of world settings left out the row "Co-op recap". With it the shelf is one row higher than drawn, so it probably scrolls at 1280x720 too.
- Two cards in one dialog are new: the Tab trap and focus return of `Sheet.tsx` must span both. The shop has more tab stops than today.
- The rule for later tabs is made for two more at 800x700. Those two, Stock and Pond and pantry, each have an index inside their tab. No drawing shows that on these two cards.
- A wild crop withers at the end of its season like any other, and its seed is then lost. With 7-day seasons only hushcap can be harvested twice in one season.
- A modified page could work out where the caches are, as it can look ahead in packs. Accepted.
- In winter the ground has nearly the colour of the stones' outline (design note); the lit side carries the shape. Watch it in play.
