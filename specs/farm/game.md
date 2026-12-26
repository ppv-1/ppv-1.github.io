# Farm engine spec (Tillwick)

Amended by the almanac update: where [almanac.md](almanac.md) differs, it wins.

Status: signed off by the main session on 2026-12-19. Types: [`src/farm/engine/types.ts`](../../src/farm/engine/types.ts) (frozen on 2026-12-19; a change needs the user's approval). Code slug: `farm`. Display name: Tillwick. The roadmap updates [clearing.md](clearing.md), [stock.md](stock.md), [pantry.md](pantry.md) and [ledger.md](ledger.md) amend this spec (where they differ, they win), and all four are released together in one release (user decision, 2026-12-25).

## Purpose

Define the pure, deterministic rules engine of Tillwick, an original top-down co-op farming and life sim, so that the engine, the renderer, the UI, the co-op server and the tests build against one exact contract.

## Scope

`src/farm/engine/` only: clock and calendar, the fixed farm map, movement and collision, reach, tools and tile actions, crops and growth, energy, shared gold, seed shop, shipping bin, inventory, players joining and leaving, sleep and day end, seeded RNG, events, save and load, replay and hashing. The engine imports nothing outside `src/farm/engine/` (not even `src/tet/engine/`). [conventions](../guide/conventions.md) ("Engine invariants" and "Code conventions") apply word for word.

## Definitions

| Term | Meaning |
|---|---|
| tick | One simulation step of `TICK_MS` = 10 ms of game time |
| game time | `state.time`, integer ms since `createFarm`, always a multiple of `TICK_MS` |
| apply time | `applyTime(t) = ceil(t / TICK_MS) * TICK_MS`: the tick boundary at which an intent stamped `t` runs |
| unit | Sub-tile position unit. A tile is `UNITS_PER_TILE` units wide and high |
| tile index | `y * MAP_W + x`. Plot keys are `String(index)` |
| player tile | The claimed tile of rule 6.2: the tile under the feet, or while stepping the tile being stepped to |
| in reach | A tile `(tx, ty)` with `max(|tx - px|, |ty - py|) <= REACH` from the player tile `(px, py)` |
| present | A player in `state.players`. Absent records live in `state.absent` |
| day minute | `DAY_START_MINUTE + floor(clockMs / MS_PER_GAME_MINUTE)`, 360..1559 (1559 = 01:59 next morning) |
| ripe | A crop with `days == growthDays` and `withered == false` |

## Rules

### 1. Time and `advance`

1. `advance(state, intents, untilMs)` validates, then runs ticks while `state.time < untilMs`. Each tick at time `T`:
   - a. **Intent phase**: apply every intent with `applyTime(t) == T`, in log order. Events get `t = T`.
   - b. **Simulation phase**: (1) move every present, awake player in ascending id order (rule 6); (2) `clockMs += TICK_MS`; (3) if `clockMs >= MS_PER_DAY`, end the day forced; else if at least one player is present and every present player is asleep, end the day unforced (rule 4). Events get `t = T + TICK_MS`.
   - c. `state.time = T + TICK_MS`.
2. Validation (throws `RangeError`, state unchanged): `untilMs` not finite or `< state.time`; any intent failing `isIntent` (rule 15.1); intent `t` values decreasing; `applyTime(t) < state.time`; `applyTime(t) >= untilMs`. So `advance` ends at the first multiple of `TICK_MS` that is `>= untilMs`, and every intent passed runs in this call.
3. An intent stamped `t` applies at the first tick boundary at or after `t`: `t = 0` at the tick at 0, `t = 1..10` at the tick at 10.
4. `advance` mutates `state` in place and returns its events in emission order. Nothing outside the engine mutates `FarmState`.
5. An implementation may skip ticks only if every state field and event is identical to running them.

### 2. Constants

All rule numbers live in `src/farm/engine/constants.ts` with these names; `index.ts` re-exports them. The map rows of this table are replaced by [clearing.md](clearing.md) rule 1, and the later specs add and change constants: `constants.ts` has the current values.

| Name | Value | Unit / note |
|---|---|---|
| `TICK_MS` | 10 | ms |
| `MS_PER_GAME_MINUTE` | 400 | ms |
| `DAY_START_MINUTE` | 360 | 06:00 |
| `DAY_LENGTH_MINUTES` | 1200 | 06:00 to 02:00 |
| `MS_PER_DAY` | 480000 | `DAY_LENGTH_MINUTES * MS_PER_GAME_MINUTE` (8 real minutes) |
| `MINUTES_PER_HOUR`, `HOURS_PER_DAY` | 60, 24 | - |
| `DAYS_PER_SEASON` | 7 | days |
| `SEASONS` | `['spring','summer','autumn','winter']` | calendar order |
| `FIRST_YEAR` | 1 | - |
| `MAX_YEAR` | 9999 | year cap (rules 17.2, 17.6); fits the uint16 `year` field |
| `MAP_W`, `MAP_H` | 40, 28 | tiles |
| `MAP_ROWS` | rule 5.1 | 28 strings of 40 chars |
| `UNITS_PER_TILE` | 1000 | units |
| `PLAYER_SPEED` | 40 | units per tick (4 tiles/s); divides `UNITS_PER_TILE` |
| `RUN_SPEED` | 72 | units per tick while running: a tile takes 14 ticks (140 ms, about 7 tiles/s) |
| `REACH` | 1 | tiles (Chebyshev) |
| `MAX_ENERGY` | 100 (the default setting; the energy upgrade raises it, [almanac.md](almanac.md) rule 4.7) | - |
| `PASS_OUT_ENERGY` | 50 | next-morning energy after passing out |
| `ENERGY_HOE`, `ENERGY_WATER`, `ENERGY_PLANT`, `ENERGY_HARVEST` | 4, 2, 1, 1 | energy per action |
| `STARTING_GOLD` | 150 | gold |
| `MAX_GOLD` | 999999999 | gold cap |
| `MAX_BIN_COUNT` | 999999 | items per bin entry (rules 17.2, 17.6); fits the uint32 bin `count` field |
| `STARTER_SEED`, `STARTER_SEED_COUNT` | `'dewbulbSeed'`, 9 | per new player |
| `SHOP_OPEN_MINUTE`, `SHOP_CLOSE_MINUTE` | 420, 1080 | day minutes, 07:00 to 18:00 (close exclusive) |
| `INVENTORY_SLOTS`, `HOTBAR_SLOTS` | 24, 8 | hotbar = slots 0..7 |
| `MAX_STACK`, `TOOL_STACK` | 99, 1 | items per slot |
| `MAX_PLAYERS` | 4 | present at once |
| `MAX_NAME_LENGTH`, `MAX_PLAYER_ID_LENGTH` | 16, 32 | UTF-16 code units, minimum 1 |
| `GROWTH_STAGES` | 4 | seed, sprout, growing, ripe |
| `HARVEST_YIELD` | 1 | produce per harvest |
| `HARVEST_BONUS_PERCENT` | 10 | chance of 1 bonus produce |
| `RNG_INCREMENT` | `0x6D2B79F5` | u32 |
| `FNV_OFFSET`, `FNV_PRIME` | `0x811C9DC5`, `0x01000193` | u32 |
| `SAVE_VERSION` | 6 | - |
| `SAVE_MIGRATIONS` | 5 entries | rule 17.4 |
| `MAX_TIME` | 134386560000 | ms, `MAX_YEAR * SEASONS.length * DAYS_PER_SEASON * MS_PER_DAY`; time cap (rules 17.2, 17.6) |
| `CROPS`, `ITEM_NAMES` | rule 9, rule 12.1 | `Record<CropId, CropDef>`, `Record<ItemId, string>` |

### 3. Clock and calendar

1. `clockOf(state)`: `dayMinute` as defined; `hour = floor(dayMinute / 60) % 24`; `minute = dayMinute % 60`. `clockMs` 0 is 06:00; 400 is 06:01; 479600 is 01:59.
2. A season has `DAYS_PER_SEASON` days (1..7). After day 7 comes day 1 of the next season in `SEASONS` order; after winter comes spring and `year += 1`. `createFarm` starts at year 1, spring, day 1, `clockMs` 0.

### 4. Day end (one procedure, this exact order)

1. **Pay the bin.** `earnings = sum(count * sellPrice)` over `bin`; `breakdown` = one `ShipLine` per bin entry in bin order; `gold = min(MAX_GOLD, gold + earnings)`; `bin = []`.
2. **Grow crops.** For each plot in ascending index whose crop exists, is not withered and `watered` is true: if `days < growthDays`, `days += 1`.
3. **Clear watered flags** on every plot.
4. **Restore energy.** Present and asleep: `MAX_ENERGY`. Present and awake (passed out, forced end only): `PASS_OUT_ENERGY` (not max'd with the current value). Absent records: `MAX_ENERGY`.
5. **Advance the date** (rule 3.2) and set `clockMs = 0`.
6. **Season change.** If the season changed: every crop that is not withered and whose `seasons` lacks the new season gets `withered = true`.
7. **Wake everyone**: `asleep = false`.
8. **Spawn**: every present player moves to the centre of their spawn tile, `facing = 'down'`, `moveX = moveY = 0`.
9. **Emit** `dayEnded` (with `passedOut` = present players awake at a forced end, ascending; `[]` when unforced), then `seasonChanged` if the season changed, then `withered` if any crop withered in step 6.

### 5. Map

The map below is replaced by the 96 x 64 map of [clearing.md](clearing.md) rule 1; its top-left 40 x 28 tiles keep this map, apart from two gaps in the fence.

1. One fixed map, `MAP_ROWS`, row 0 at the top, column 0 at the left:

```
TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT
F.#######...#####.............~~~~~....F
F.#######...#####............~~~~~~~T..F
F.#######...##S##............~~~~~~~...F
F.###D###...=====....B........~~~~~....F
F==31=24===============================F
F...................=..................F
F...................=..................F
F...................=..................F
F...................=.................TF
F...................=..................F
F...................=..................F
FT..................=..................F
FT..................=FFFFFFF...........F
F...................=..................F
F...................=..................F
F..........T........=..................F
F...................=..................F
F...................=..................F
F...................=..........T.......F
F...................=..................F
F...................=..................F
F...................=..................F
F................T..=..................F
F...................=..................F
F...................=..................F
F...................=.....TT...........F
FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF
```

2. Legend (`tileAt` returns the terrain; out of the map returns null):

| Char | Terrain | Walkable | Tillable | Note |
|---|---|---|---|---|
| `.` | soil | yes | yes | 840 tiles |
| `=` | path | yes | no | |
| `1` `2` `3` `4` | path | yes | no | spawn points of `spawnIndex` 0, 1, 2, 3: (4,5), (6,5), (3,5), (7,5) |
| `#` | wall | no | no | house (x 2..8, y 1..4) and shop stall (x 12..16, y 1..3) |
| `D` | door | no | no | (5,4); the bed interaction point |
| `S` | counter | no | no | (14,3); the seed shop |
| `B` | bin | no | no | (21,4); the shipping bin, north of the crossroads and away from the house (moved 2026-12-19 from (10,4), which read as another game's farm layout) |
| `~` | water | no | no | pond |
| `T` | tree | no | no | |
| `F` | fence | no | no | |

3. Every walkable tile is 4-connected to every other; the border is blocked. Static terrain never changes.
4. All dynamic per-tile state is the sparse `plots` record keyed by tile index. An entry exists exactly when the tile is tilled; it is created by the hoe and never removed (soil stays tilled). Only soil tiles have plots.

### 6. Movement on the grid (reworked 2026-12-19, user decision)

1. A player stands at the centre of a tile or is **stepping** to the next one. Positions stay integer units of the feet centre. A step always runs along `facing`, so a player is stepping exactly when its coordinate on the facing axis is not a tile centre, and the tile it is stepping to is the next centre in that direction. No extra state is kept.
2. **Claimed tile** (`claimedTile`): the tile a player stands on, or while stepping the tile it is stepping to. The old tile is free from the first unit of the step. Reach, `targetTile` and blocking all use the claimed tile.
3. **Blocked**: a step cannot start when the next tile is outside the map, not walkable, or claimed by another present, awake player. Asleep players never block; disconnected players do until they leave. Crops and plots never block. Two players who walk into each other both stop; they never swap. When two want one tile, the earlier intent wins, and within a tick the lower player id.
4. Four directions only. A `move` with two non-zero components (hand-made input) counts as one direction: the current facing if it matches either component, else the horizontal one.
5. **`move` (0,0)** clears the vector. A step in progress always finishes. If the cleared vector pointed another way than the step, the turn it asked for is **kept** and made when the step ends, without walking. A kept turn is stored as a two-component vector, which no walk has (along the facing axis: the facing for a side turn, its opposite for a turn around; the other component: the side, or 1 for a turn around). The next `move` in a direction replaces it.
6. **`move` in a direction**, vector zero and not stepping (standing): if `facing` differs, the player only turns and the vector stays zero; if `facing` already matches, the vector is set and the step starts at once (its first tick of movement is made when the intent applies, so a stop in the same tick cannot lose a tap).
7. **`move` in a direction**, otherwise (walking, pushing against something, or finishing a step): the vector is set; `facing` changes at once if the player is not stepping, else at the next tile centre.
8. **Per tick**, each present, awake player in ascending id order: stepping moves `min(speed, distance left)` (speed: rule 6.11) toward the claimed centre; at a centre with a non-zero vector, `facing` becomes that direction and a step starts unless blocked. A tile takes 25 ticks (250 ms); the first tile from standing takes 24, because of the units moved in rule 6.6.
9. Overlap: two players can claim one tile only when one wakes up on a tile in use; either may walk off it.
10. Worked example: spawn 0 is (4500, 5500), facing down. `move` right turns only. A second `move` right, then (0,0): the player ends at (5500, 5500). Holding up there does nothing but face up: (5,4) is the door.
11. **Running** (user decision, 2026-12-19). `move` carries `run: boolean`. A `move` in a direction sets `player.run` to it, also when it only turns the player; `move` (0,0) ignores it, so a step in progress finishes at the pace it has. The speed of a tick is `RUN_SPEED` when `player.run`, else `PLAYER_SPEED`, and it may change in the middle of a step. The last tick of a step is cut short at the centre, so a step always ends exactly on it. Running changes nothing else: it costs no energy, and blocking, turning and claiming are the same. `join`, `sleep` and a day end set `run = false`; it is not saved.
12. **Taking back a step** (co-op only, sync.md rule 9.8). `stepBack` puts a stepping player back on the centre of the tile the step left; facing, vector and `run` stay. Nothing else calls it.

### 7. Reach

Every tile action (`useItem`, `harvest`) names `(tx, ty)`; it is valid only if the tile is in reach. `buy` needs the counter tile in reach, `ship` the bin tile, `sleep` the door tile. `targetTile` = player tile + facing offset (`up` = y - 1); `inReach` is true for the 9 tiles around the player that lie in the map.

### 8. Tools and tile actions (`useItem` with the selected hotbar slot)

| Selected item | Valid target | Effect | Cost | Event |
|---|---|---|---|---|
| `hoe` | soil tile with no plot | new plot `{ watered: false, crop: null }` | `ENERGY_HOE` | `tilled` |
| `hoe` | plot with a withered crop | `crop = null` (soil stays tilled) | `ENERGY_HOE` | `cleared` |
| `wateringCan` | plot with `watered == false` | `watered = true` (no capacity, no refill) | `ENERGY_WATER` | `watered` |
| a seed | plot with `crop == null`, crop grows in the current season | `crop = { kind, days: 0, withered: false }`, seed count - 1 (slot null at 0) | `ENERGY_PLANT` | `planted` |
| produce | never | - | - | `notUsable` |

`harvest` (no tool, cost `ENERGY_HARVEST`): target must hold a ripe crop. Draw `r = rng.nextInt(100)`; `bonus = r < HARVEST_BONUS_PERCENT`. Add `HARVEST_YIELD` produce (all-or-nothing, rule 12.3); then add 1 more if `bonus` and it fits (if it does not fit, `bonus` is reported false). A crop with `regrowDays` gets `days = growthDays - regrowDays`; any other crop is removed (`crop = null`). The `watered` flag is untouched. The RNG is drawn only on a harvest that passed every check.

### 9. Crops

| Id | Name | Seasons | Growth days | Regrow days | Seed price | Sell price |
|---|---|---|---|---|---|---|
| `dewbulb` | Dewbulb | spring | 3 | - | 20 | 50 |
| `sunpod` | Sunpod | spring, summer | 4 | 2 | 40 | 30 |
| `flarecurl` | Flarecurl | summer | 5 | - | 45 | 120 |
| `brindlehusk` | Brindlehusk | summer, autumn | 4 | - | 30 | 70 |
| `duskgourd` | Duskgourd | autumn, winter | 6 | - | 60 | 170 |
| `snowknot` | Snowknot | winter | 2 | - | 15 | 35 |

1. Crops per season: spring 2, summer 3, autumn 2, winter 2. Only `sunpod` regrows.
2. Growth: at day end a crop watered that day gains one day (rule 4.2); unwatered, it waits and never dies. Planted on day `d` and watered daily, a crop is ripe on the morning of day `d + growthDays`; every crop planted on day 1 ripens within its season.
3. Wither: only at a season change (rule 4.6). A withered crop never grows, cannot be harvested and is cleared only by the hoe.
4. `cropStage(crop)`: `days == 0` gives 0; `days >= growthDays` gives `GROWTH_STAGES - 1` (3); otherwise `1 + floor((GROWTH_STAGES - 2) * (days - 1) / (growthDays - 1))`. Results (growth: stages for days 0..g): 2: 0 1 3; 3: 0 1 2 3; 4: 0 1 1 2 3; 5: 0 1 1 2 2 3; 6: 0 1 1 1 2 2 3.

### 10. Energy

Each action in rule 8 costs its named energy. An intent whose cost is greater than the player's energy is rejected `noEnergy`; energy may reach exactly 0. `move`, `selectSlot`, `moveItem`, `buy`, `ship`, `sleep`, `wake`, `join`, `leave` cost nothing, so a player at 0 can still walk, trade and sleep. Day end restores energy (rule 4.4).

### 11. Economy

1. `gold` is one shared wallet in `FarmState`, solo and co-op. `createFarm` sets `STARTING_GOLD`. Gold never goes below 0.
2. **Shop.** `buy { item, count }` is valid when the counter is in reach and `SHOP_OPEN_MINUTE <= dayMinute < SHOP_CLOSE_MINUTE`, the crop of `item` grows in the current season (`shopStock`), `seedPrice * count <= gold`, and the seeds fit (rule 12.3). Then `gold -= seedPrice * count`. `shopStock(state)` lists the seeds of in-season crops in `CROPS` table order with their prices.
3. **Bin.** `ship { slot, count }` is valid when the bin is in reach, the slot holds produce and `count <= stack count`. The items leave the slot (null at 0) and merge into the bin entry of that item (or a new entry at the end). Tools and seeds cannot be shipped. Nothing is ever taken back out. `binValue(state)` = the sum the bin would pay now.
4. Balance: a new solo farm has 150 gold and 9 dewbulb seeds; planting all 9 on day 1 costs 63 energy (till, plant, water) and leaves 150 gold for 7 more seeds. Watered daily they ripen on day 4 and ship for 450 gold.

### 12. Inventory

1. Per player: `INVENTORY_SLOTS` slots, hotbar = slots 0..`HOTBAR_SLOTS - 1`, one `selectedSlot`. `maxStackOf(item)` is `TOOL_STACK` for tools, `MAX_STACK` otherwise. `ITEM_NAMES`: Hoe, Watering can, `<Crop> seeds` (for example "Dewbulb seeds"), and the crop name for produce.
2. Starter kit of a new player: slot 0 `hoe`, slot 1 `wateringCan`, slot 2 `STARTER_SEED` x `STARTER_SEED_COUNT`, `selectedSlot` 0, energy `MAX_ENERGY`.
3. **Adding items** (buy, harvest): first fill existing stacks of the same item in slot order up to `maxStackOf`, then empty slots in slot order. If not all items fit, nothing changes and the intent is rejected `inventoryFull`.
4. **`moveItem { from, to }`**: `to` empty: the stack moves. Same item, stackable: merge up to `maxStackOf`, the rest stays in `from` (null if none). Otherwise: swap. `from == to`: `sameSlot`. `from` empty: `emptySlot`.
5. `selectSlot { slot }` sets `selectedSlot`. `useItem` with an empty selected slot: `noItem`.

### 13. Players

1. `MAX_PLAYERS` present at once, keyed by a stable string id. Solo is a state with one player.
2. **Join** `{ playerId, name, record }`: rejected `alreadyPresent` if the id is present, else `farmFull` if 4 are present. The player's record is `record` if not null, else `absent[playerId]` if any, else a new starter kit (rule 12.2); `name` always replaces the record name. The id is removed from `absent`. `spawnIndex` = lowest index 0..3 not used by a present player; position = centre of that spawn tile, or of the lowest spawn tile no awake player claims if it is claimed (there are four, and at most three other players); `facing 'down'`, move 0, awake. Emits `playerJoined` (`restored` true unless a starter kit was made).
3. **Leave**: the player's `PlayerRecord` fields go to `absent[id]`; the player is removed. Leave works while asleep. Emits `playerLeft`. If everyone left present is asleep, the day ends at the end of that tick (rule 1.1.b).
4. Players joining mid-day keep the clock; a joining player is awake, so the day does not end early until they sleep too.

### 14. RNG

1. mulberry32, state `state.rng` (u32), set to `seed >>> 0` by `createFarm`. `next()`: `s = (s + 0x6D2B79F5) >>> 0; t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return (t ^ (t >>> 14)) >>> 0`.
2. `nextInt(n) = Math.floor(next() * n / 4294967296)`, exact because the product is below 2^53.
3. Used for exactly one thing: the harvest bonus (rule 8). Reference vectors: seed 0 first `next()` = 1144304738, 1416247, 958946056; seed 1 = 2693262067, 11749833, 2265367787. First eight `nextInt(100)`: seed 0 `26,0,22,14,46,54,61,64`; seed 1 `62,0,52,98,96,28,61,72`.

### 15. Intents

1. `isIntent(value)` is the exact runtime shape check: an object with a known `type`, integer `t >= 0` (safe integer), `playerId` string of 1..32 code units, and the fields of its type in range: `join` name 1..16 code units and `record` null or `isPlayerRecord` with `record.id == playerId`; `move` dx, dy in {-1, 0, 1}; `selectSlot` slot 0..7; `moveItem` from, to 0..23; `useItem`/`harvest` tx 0..39, ty 0..27; `buy` item a `SeedId`, count 1..99; `ship` slot 0..23, count 1..99. Extra fields are ignored. Malformed input is a caller error: `advance` throws (rule 1.2), so a server must filter with `isIntent`.
2. Checks run in this order; the first failure rejects:

| Intent | Checks in order |
|---|---|
| `join` | `alreadyPresent`, `farmFull` |
| `leave` | `unknownPlayer` |
| `wake` | `unknownPlayer`, `notAsleep` |
| `move`, `selectSlot` | `unknownPlayer`, `asleep` |
| `moveItem` | `unknownPlayer`, `asleep`, `sameSlot`, `emptySlot` |
| `useItem` | `unknownPlayer`, `asleep`, `outOfReach`, `noItem`, `notUsable`; hoe `notTillable`; can `notTilled`, `alreadyWatered`; seed `notTilled`, `occupied`, `outOfSeason`; then `noEnergy` |
| `harvest` | `unknownPlayer`, `asleep`, `outOfReach`, `nothingToHarvest`, `noEnergy`, `inventoryFull` |
| `buy` | `unknownPlayer`, `asleep`, `notAtShop`, `shopClosed`, `notInStock`, `notEnoughGold`, `inventoryFull` |
| `ship` | `unknownPlayer`, `asleep`, `notAtBin`, `emptySlot`, `cannotShip`, `notEnoughItems` |
| `sleep` | `unknownPlayer`, `asleep`, `notAtBed` |

3. A rejected intent changes nothing (RNG included) and emits exactly one `rejected { playerId, intent, reason }`. `validateIntent(state, intent)` returns the reason `advance` would give at the current state, or null.
4. Effects: `sleep` sets `asleep = true`, clears the move vector, emits `slept`; `wake` sets `asleep = false`, emits `woke`. `selectSlot` and `moveItem` emit nothing (UI reads state). `move` emits nothing.

### 16. Events

| type | Payload | Emitted |
|---|---|---|
| `playerJoined` | `playerId`, `name`, `restored` | rule 13.2 |
| `playerLeft` | `playerId` | rule 13.3 |
| `tilled`, `watered` | `playerId`, `tx`, `ty` | rule 8 |
| `cleared`, `planted` | + `crop` | rule 8 |
| `harvested` | + `crop`, `count`, `bonus`, `regrows` | rule 8 |
| `bought` | `playerId`, `item`, `count`, `cost` | rule 11.2 |
| `shipped` | `playerId`, `item`, `count`, `value` | rule 11.3 |
| `slept`, `woke` | `playerId` | rule 15.4 |
| `dayEnded` | `earnings`, `breakdown`, `passedOut`, `forced`, `year`, `season`, `day` | rule 4.9 |
| `seasonChanged` | `season`, `year` | rule 4.9 |
| `withered` | `tiles` (ascending indices) | rule 4.9 |
| `rejected` | `playerId`, `intent`, `reason` | rule 15.3 |

Every event has `t` (rule 1.1).

### 17. Save

1. `toSave(state)` returns a `FarmSave`: `version: SAVE_VERSION`, `seed`, `time`, `clockMs`, `year`, `season`, `day`, `gold`, `rng`, deep copies of `plots` and `bin`, and `players` = the `PlayerRecord` fields of every present player and every absent record, ascending by id. It is plain JSON.
2. `fromSave(value: unknown)` never throws and returns null when: `value` is not a plain object; `version` is not an integer in 1..`SAVE_VERSION`; a migration throws; or any field fails validation: `seed`, `rng` integers 0..2^32-1; `time` integer 0..`MAX_TIME` and a multiple of `TICK_MS`; `clockMs` multiple of `TICK_MS` in 0..`MS_PER_DAY - TICK_MS`; `year` integer `FIRST_YEAR`..`MAX_YEAR`; `season` in `SEASONS`; `day` 1..7; `gold` 0..`MAX_GOLD`; each plot key the canonical decimal string of a soil tile index, value `{ watered: boolean, crop: null | { kind: CropId, days: 0..growthDays, withered: boolean } }`, a non-withered crop in season; `bin` entries `{ item: ProduceId, count: 1..MAX_BIN_COUNT }` with unique items; `players` an array of `isPlayerRecord` values with unique ids. `isPlayerRecord`: id 1..32 and name 1..16 code units; `inventory` exactly 24 entries, each null or `{ item: ItemId, count: 1..maxStackOf(item) }`; `selectedSlot` 0..7; `energy` 0..100. Unknown extra fields are dropped. All numbers must be integers.
3. Transient fields are not saved: player position, `facing`, `moveX`, `moveY`, `run`, `asleep`, `spawnIndex`, and presence. `fromSave` returns a state with `players = {}` and every record in `absent`; players come back with `join` (rule 13.2).
4. Migration: `SAVE_MIGRATIONS[i]` turns a version `i + 1` save into version `i + 2`. `fromSave` applies entries from the save's version up to `SAVE_VERSION` in order, then validates. `SAVE_MIGRATIONS.length == SAVE_VERSION - 1` (now 5). A later version adds one entry and never removes one.
5. Round trip: for any state, `toSave(fromSave(toSave(s)))` deep-equals `toSave(s)`; for a state with no present player, `hashState(fromSave(toSave(s))) == hashState(s)`.
6. Caps. A save comes from storage or another player, so every number is bounded: each fits the schema field that carries it (sync.md rule 6) and all engine arithmetic stays in safe integers (the largest day-end `earnings` is 6 x `MAX_BIN_COUNT` x 170, below 2^31). Every state the engine reaches from an accepted save is itself accepted, because live play saturates at the caps instead of passing them; below the caps nothing changes:
   - a. **Bin.** `ship` into an entry holding `count` sets it to `min(MAX_BIN_COUNT, count + shipped)` (rule 11.3). The items still leave the slot and `shipped` reports the count and value shipped; the excess is lost. A new entry starts at the shipped count (at most `MAX_STACK`).
   - b. **Year.** At day end (rule 4.5) after winter day 7 of `MAX_YEAR` comes spring day 1 of `MAX_YEAR`: the season changes as usual (crops wither, `seasonChanged` has `year: MAX_YEAR`), the year stays.
   - c. **Time.** `advance` runs no tick at `T >= MAX_TIME`, so `time` never passes `MAX_TIME`; `runTick` at `time >= MAX_TIME` changes nothing and emits nothing. Validation (rule 1.2) is unchanged; intents that would apply at or after `MAX_TIME` are accepted and never applied. The farm stays frozen from then on. Reaching it takes at least 4 real years of simulated time.
   - Gold is already capped by rule 4.1; every other saved number is bounded by its rule (energy, counts per slot, crop days, date, `clockMs`, u32 `seed` and `rng`).

### 18. Determinism and hashing

1. `createFarm(seed)`: `seed` integer 0..2^32-1, else `RangeError`. Time 0, rule 3.2 date, `STARTING_GOLD`, `rng = seed >>> 0`, empty `plots`, `bin`, `players`, `absent`.
2. `replay(seed, log, untilMs)` = `createFarm(seed)` then `advance(state, log, untilMs)`; returns `{ state, events }`.
3. The same seed and intent log give a `JSON.stringify`-equal state and an identical event list. Advancing in chunks gives the same result as one advance. A state cloned through JSON continues identically.
4. `hashState(state)`: canonical JSON (object keys sorted ascending by code unit at every level, arrays in order, no whitespace), then FNV-1a 32-bit over its UTF-16 code units (`h ^= code; h = Math.imul(h, FNV_PRIME) >>> 0`), as 8 lowercase hex digits. Vectors of the internal `fnv1a`: `''` gives `811c9dc5`, `'abc'` gives `1a47e90b`, `'{}'` gives `5465b825`.
5. Iteration over `players`, `absent` and `plots` is always in ascending id / index order, never object key order.

### 19. Public API (`src/farm/engine/index.ts`)

```ts
export function createFarm(seed: number): FarmState
export function advance(state: FarmState, intents: readonly Intent[], untilMs: number): GameEvent[]
export function replay(seed: number, log: readonly Intent[], untilMs: number): ReplayResult
export function hashState(state: FarmState): string
export function isIntent(value: unknown): value is Intent
export function validateIntent(state: FarmState, intent: Intent): RejectReason | null
export function toSave(state: FarmState): FarmSave
export function fromSave(value: unknown): FarmState | null
export function isPlayerRecord(value: unknown): value is PlayerRecord
export function playerIds(state: FarmState): string[]                // present ids, ascending
export function tileAt(x: number, y: number): Terrain | null         // null outside the map
export function tileIndex(x: number, y: number): number
export function plotAt(state: FarmState, x: number, y: number): Plot | null
export function cropDef(id: CropId): CropDef
export function cropStage(crop: CropState): CropStage
export function isRipe(crop: CropState): boolean
export function clockOf(state: FarmState): Clock
export function isShopOpen(state: FarmState): boolean
export function shopStock(state: FarmState): ShopOffer[]
export function binValue(state: FarmState): number
export function sellPrice(item: ItemId): number | null               // null for tools and seeds
export function maxStackOf(item: ItemId): number
export function inReach(state: FarmState, playerId: string, tx: number, ty: number): boolean
export function targetTile(state: FarmState, playerId: string): TileXY | null
export function selectedItem(state: FarmState, playerId: string): ItemStack | null
export function canUseItem(state: FarmState, playerId: string, tx: number, ty: number): RejectReason | null
export const DOOR_TILE: TileXY; export const COUNTER_TILE: TileXY; export const BIN_TILE: TileXY // rule 5.2 positions
export type * from './types.ts'
export * from './constants.ts'
```

Selectors never mutate. `canUseItem` = `validateIntent` of a `useItem` at `(tx, ty)`.

## Acceptance criteria

Tests may build a `FarmState` by hand (it is plain data). "Solo farm" = `createFarm(1)` plus a `join` of `'p1'` at t 0.

Time and calendar
- G-AC-1 [unit] `advance` to 25 leaves `time` 30; a `move` at t 1 in the faced direction does not move the player after `advance` to 10 and has started its step after `advance` to 20.
- G-AC-2 [unit] `advance` throws `RangeError` and leaves the state unchanged for: decreasing `t`, `applyTime(t) < time`, `applyTime(t) >= untilMs`, `untilMs < time`, `NaN` `untilMs`, an intent failing `isIntent`.
- G-AC-3 [unit] `clockOf` gives 06:00 at `clockMs` 0, 06:01 at 400, 12:00 at 144000, 00:00 at 432000, 01:59 at 479600.
- G-AC-4 [unit] With no sleep, `dayEnded` (forced true) is emitted at t 480000; then day 2, `clockMs` 0.
- G-AC-5 [unit] Day 7 of spring ends into summer day 1 with `seasonChanged`; day 7 of winter ends into spring day 1 of year 2.

Day end, sleep, pass-out
- G-AC-6 [unit] Day-end order: on spring day 7 a watered `dewbulb` at days 2 reaches days 3 and is then withered; the bin pays first (`earnings` equals `binValue` before the end); events are `dayEnded`, `seasonChanged`, `withered` in that order.
- G-AC-7 [unit] After a day end every plot has `watered` false and every present player is at its spawn centre, facing down, awake, with move 0.
- G-AC-8 [unit] `sleep` with the door out of reach is `notAtBed`; within reach it emits `slept` and the player is asleep with move 0.
- G-AC-9 [unit] Solo player sleeps at t: `dayEnded` (forced false) at `applyTime(t) + 10`, energy 100.
- G-AC-10 [unit] Two players, one asleep: the day goes on; the sleeper's `move` is rejected `asleep`; `wake` emits `woke`; `wake` while awake is `notAsleep`; when the other leaves, the day ends that tick.
- G-AC-11 [unit] Forced end with one asleep and one awake player: `passedOut` lists the awake id, whose energy becomes 50 (even from 80); the sleeper gets 100.
- G-AC-12 [unit] A farm with no present players ends days only at 480000 ms steps, with `passedOut` [].

Crops and actions
- G-AC-13 [unit] `cropStage` returns the rule-9.4 table for growth 2..6 and every days value.
- G-AC-14 [unit] A watered crop gains exactly one day per day end; an unwatered crop keeps its days and does not wither; a ripe crop stays at `growthDays`.
- G-AC-15 [unit] At a season change, crops lacking the new season wither and crops listing it (`sunpod` into summer) do not; `withered.tiles` is ascending; a withered crop never grows and cannot be harvested.
- G-AC-16 [unit] `CROPS` equals the rule-9 table; every season has at least one crop and every season but winter at least two; growth days are 2..6.
- G-AC-17 [unit] Hoe on soil makes `{ watered: false, crop: null }` and costs 4; hoe on path, water, a tilled empty plot or a live crop is `notTillable`; hoe on a withered crop emits `cleared` and leaves the plot tilled.
- G-AC-18 [unit] Can on an untilled tile is `notTilled`; on a plot sets `watered` and costs 2; again the same day is `alreadyWatered`.
- G-AC-19 [unit] Seed on an empty plot plants it (days 0, seed count - 1, slot null at 0, cost 1); on a planted plot `occupied`; out of season `outOfSeason`; on untilled soil `notTilled`.
- G-AC-20 [unit] Harvest of a ripe `dewbulb` removes the crop and adds produce; an unripe crop is `nothingToHarvest`; a ripe `sunpod` stays with days 2 and `regrows` true, and is ripe again after 2 watered days.
- G-AC-21 [unit] Harvest with a full inventory is `inventoryFull` and leaves `rng`, the plot and energy unchanged.
- G-AC-22 [unit] Seed 1 solo farm: the first harvest gives count 1, the second count 2 with `bonus` true (`nextInt(100)` 62 then 0).

Energy
- G-AC-23 [unit] Each action costs its named constant; with energy one below the cost the intent is `noEnergy` and nothing changes; with energy equal to the cost it succeeds and energy is 0.
- G-AC-24 [unit] At energy 0 a player can still move, buy, ship and sleep.

Reach and movement
- G-AC-25 [unit] A tile action at Chebyshev distance 2 is `outOfReach`; all 9 tiles in reach accept a hoe when they are soil; `targetTile` follows facing.
- G-AC-26 [unit] Walking covers one tile in 25 ticks (24 for the first from standing); letting go mid-step finishes the step; a tap in the faced direction is exactly one tile even when the stop applies in the same tick; a held key keeps walking with no pause at centres.
- G-AC-27 [unit] From standing, a new direction only turns; while walking it turns at the next centre. Walls, the border and stations stop a step before it starts. A turn tapped while a step finishes is made at its end, for every pair of facings. A two-component `move` walks one axis.
- G-AC-55 [unit] Running (rule 6.11): a tile takes 14 ticks and the player stops exactly on its centre; `run` switched on or off mid-step changes the speed at once; letting go finishes the step at the same pace; running costs no energy; a wall, a station or an awake player blocks as when walking; `sleep` and a day end clear `run`.
- G-AC-28 [unit] A tile claimed by another awake player blocks; head-on players both stop; a follower walks in line behind a leader; two players going for one tile never share it; an asleep player does not block; a player walks across a plot with a crop.
- G-AC-29 [unit] While stepping, `targetTile` and `inReach` use the tile being stepped to. A player joining while its spawn tile is claimed arrives on the lowest free spawn tile and keeps its `spawnIndex`.

Economy and inventory
- G-AC-30 [unit] Buying 3 `dewbulbSeed` at 09:00 by the counter costs 60 gold, merges into an existing stack and emits `bought { cost: 60 }`; a cost above gold is `notEnoughGold` with gold unchanged.
- G-AC-31 [unit] Shop hours: `shopClosed` at 06:59 and 18:00, accepted at 07:00 and 17:59; away from the counter `notAtShop` even when closed.
- G-AC-32 [unit] In spring `shopStock` is `dewbulbSeed` 20, `sunpodSeed` 40; buying `flarecurlSeed` in spring is `notInStock`.
- G-AC-33 [unit] `ship` moves items into the bin merged by item; tools and seeds are `cannotShip`; a count above the stack is `notEnoughItems`; away from the bin `notAtBin`; `binValue` is the sum of count x sell price.
- G-AC-34 [unit] Day end pays the bin into the one shared wallet: produce shipped by two players adds to the same `gold`, `breakdown` lists each item, the bin is empty after; a buy by one player lowers the gold every player sees.
- G-AC-35 [unit] Balance: a solo farm planting the 9 starter seeds on day 1 and watering daily harvests 9 `dewbulb` on day 4, which ship for 450 gold, more than `STARTING_GOLD`.
- G-AC-36 [unit] Adding items fills same-item stacks first then empty slots in order, splits at 99, never stacks tools; when not all fit nothing changes (`inventoryFull`, gold unchanged on a buy).
- G-AC-37 [unit] `moveItem`: to empty moves; same item merges to 99 and leaves the rest; different items swap; two hoes swap; `sameSlot`; `emptySlot`.
- G-AC-38 [unit] `selectSlot` sets the slot used by `useItem`; an empty selected slot is `noItem`; selected produce is `notUsable`.

Players
- G-AC-39 [unit] A new player gets the starter kit, the lowest free spawn index and its tile centre; `playerJoined.restored` is false.
- G-AC-40 [unit] A 5th join is `farmFull`; joining a present id is `alreadyPresent`; `leave` of an absent id is `unknownPlayer`; any intent from an unknown id is `unknownPlayer`.
- G-AC-41 [unit] Leave then rejoin with `record` null restores inventory and energy from `absent` (no second starter kit, `restored` true); a given `record` wins over `absent`; the join name replaces the record name.

RNG, intents, determinism
- G-AC-42 [unit] mulberry32 and `nextInt(100)` match the rule-14.3 vectors.
- G-AC-43 [unit] `isIntent` accepts one valid example of each of the 11 types and rejects each out-of-range field of rule 15.1.
- G-AC-44 [unit] Every `RejectReason` is produced by some intent; each rejection emits exactly one `rejected` event and leaves `hashState` unchanged; `validateIntent` and `canUseItem` return the same reason.
- G-AC-45 [unit] A seeded co-op log (2 players, at least 3 days, every intent type) replayed twice gives `JSON.stringify`-equal states, equal event lists and equal `hashState`.
- G-AC-46 [unit] Advancing that log in chunks of 10, 170 and 100000 ms equals one advance; a JSON clone taken mid-log continues identically.
- G-AC-47 [unit] `hashState` ignores object key insertion order and changes when one plot changes; `fnv1a` matches the rule-18.4 vectors.

Map and save
- G-AC-48 [unit] `MAP_ROWS` has 28 rows of 40 legend characters, one each of `D`, `S`, `B`, `1`..`4`, a blocked border, 840 soil tiles, all walkable tiles 4-connected; door, counter and bin each have a walkable tile in reach; `tileAt` outside the map is null.
- G-AC-49 [unit] `toSave` has exactly the rule-17.1 keys, players sorted by id, no transient fields, and survives `JSON.parse(JSON.stringify())`.
- G-AC-50 [unit] Round trip per rule 17.5; `fromSave` yields `players` {} and all records in `absent`; a rejoin then restores each record.
- G-AC-51 [unit] `fromSave` returns null without throwing for: non-objects, null, arrays, version 0, `SAVE_VERSION + 1` and "1", each missing field, each wrong-typed or out-of-range field, a float, a plot key on a path tile or "007", crop days above growth, a live out-of-season crop, 23 inventory slots, count 100, a hoe count 2, duplicate player ids, an unknown item.
- G-AC-52 [unit] `SAVE_MIGRATIONS.length == SAVE_VERSION - 1`; with a test table injected into the internal migrator, a version-1 save is migrated step by step and a throwing migration gives null.
- G-AC-53 [unit] `npx eslint src/farm/engine` passes and no file under `src/farm/engine/` imports from outside it or uses a clock, timer, DOM or `Math.random`.
- G-AC-54 [unit] `fromSave` refuses `time` `MAX_TIME + TICK_MS`, `year` `MAX_YEAR + 1` and a bin count `MAX_BIN_COUNT + 1`, and accepts each at its cap; from a state at each cap the next step that would pass it saturates per rule 17.6 and `fromSave(toSave(state))` still accepts it; a scripted busy farm run from a seed (and from a save at the caps) stays accepted after every day end.

## Task breakdown

All files are under `src/farm/engine/`; tests are co-located (`<name>.test.ts`, `describe`/`it`/`expect` from `vitest`). Each task also runs `npm run typecheck`.

- [x] FE1 Types-compatible stubs: constants, crop table, map rows, every public function typed with bodies that throw | `constants.ts`, `index.ts` | covers: API surface | check: `npx tsc --noEmit` | opus
- [x] FE2 RNG and hash | `rng.ts`, `hash.ts`, `rng.test.ts`, `hash.test.ts` | covers: G-AC-42, 47 | check: `npx vitest run src/farm/engine/rng.test.ts src/farm/engine/hash.test.ts` | opus
- [x] FE3 Map, terrain selectors, reach | `map.ts`, `map.test.ts` | covers: G-AC-48, 25 (selectors) | check: `npx vitest run src/farm/engine/map.test.ts` | opus
- [x] FE4 Crops, stages, clock, calendar | `crops.ts`, `clock.ts`, `crops.test.ts`, `clock.test.ts` | covers: G-AC-3, 13, 16 | check: `npx vitest run src/farm/engine/crops.test.ts src/farm/engine/clock.test.ts` | opus
- [x] FE5 Inventory | `inventory.ts`, `inventory.test.ts` | covers: G-AC-36, 37 | check: `npx vitest run src/farm/engine/inventory.test.ts` | opus
- [x] FE6 Intent shape check, create, tick loop, join and leave | `intents.ts`, `farm.ts`, `players.ts`, `farm.test.ts` | covers: G-AC-1, 2, 39, 40, 41, 43 | check: `npx vitest run src/farm/engine/farm.test.ts` | opus
- [x] FE7 Movement and collision | `movement.ts`, `movement.test.ts` | covers: G-AC-26..29 | check: `npx vitest run src/farm/engine/movement.test.ts` | opus
- [x] FE8 Tile actions, energy, harvest bonus | `actions.ts`, `actions.test.ts` | covers: G-AC-17..25, 38 | check: `npx vitest run src/farm/engine/actions.test.ts` | opus
- [x] FE9 Shop and shipping bin | `economy.ts`, `economy.test.ts` | covers: G-AC-30..33 | check: `npx vitest run src/farm/engine/economy.test.ts` | opus
- [x] FE10 Sleep and day end | `day-end.ts`, `day-end.test.ts` | covers: G-AC-4..12, 14, 15, 34, 35 | check: `npx vitest run src/farm/engine/day-end.test.ts` | opus
- [x] FE11 Save, validation, migration | `save.ts`, `save.test.ts` | covers: G-AC-49..52 | check: `npx vitest run src/farm/engine/save.test.ts` | opus
- [x] FE12 Rejections, replay, determinism, lint | `replay.ts`, `replay.test.ts`, `reject.test.ts` | covers: G-AC-44..46, 53 | check: `npx vitest run src/farm/engine/replay.test.ts src/farm/engine/reject.test.ts && npx eslint src/farm/engine` | opus

## Assumptions

1. Map y grows downwards (screen rows); `up` is y - 1. Positions are the feet centre.
2. Blocked tiles (door, counter, bin) are used from a neighbouring tile through reach; they are never walked on.
3. A plot exists only while a tile is tilled, and tilled soil never reverts, so `Plot` has no separate `tilled` flag (existence is the flag).
4. Hoe on a growing or ripe crop is refused (`notTillable`) rather than destroying it. Watering an already watered plot is refused so it costs no energy.
5. Only produce ships; seeds and tools cannot be shipped. The bin is shared by all players.
6. Only `sunpod` regrows (2 days). The harvest RNG is drawn only on a successful harvest; a bonus that does not fit is dropped and reported as `bonus: false`.
7. Shop: 07:00 to 18:00, stock = seeds of in-season crops, unlimited quantity, one buy is all-or-nothing.
8. Passing out sets energy to exactly `PASS_OUT_ENERGY`, a penalty even when more was left. Absent records recover full energy at each day end.
9. The clock runs with no players present; such a day ends only at 02:00.
10. Day-end checks run once per tick after movement and the clock step, so an unforced end happens at `T + TICK_MS` of the tick where the last player slept or the last awake player left.
11. Malformed intents (failing `isIntent`) throw `RangeError` like a bad log; game-level invalid intents are rejected with a reason. `join.record` is a required key that may be null (decision 13 called it optional), so logs stay exact JSON with no `undefined`.
12. Starter seeds go to each new player id once; a rejoin restores the old record instead.
13. `toSave` may be called at any time. Loading makes every player absent and they rejoin at their spawn points, so the hash round trip holds exactly for a state with no present player (rule 17.5).
14. `MAX_GOLD` caps gold to keep integers small; earnings above it are lost.
15. Names and ids are limited in UTF-16 code units; the engine does not trim or filter names (UI does).
16. The RNG starts at `seed >>> 0`, the same mulberry32 as tet but a separate implementation inside `src/farm/engine/`.

## Out of scope

Fishing, animals, crafting (processing) and audio are no longer out of scope: see [roadmap.md](roadmap.md).

Later candidates, not specified here: NPCs, a town, fishing, foraging, combat, crafting, audio, chat, extra modes, weather, tool upgrades, watering-can capacity and refill, animals, fertiliser, soil reverting, giant crops, crop quality, selling seeds, a gift or mail system, buildings, interiors (the house is a door), festivals, multiple save slots (UI), any rendering, input capture or networking.

## Open questions

None. Resolved at sign-off (2026-12-19):

1. Lint: `eslint.config.js` now applies the purity rules to `src/farm/engine/**` and resolves every import, so the farm engine can import nothing outside itself (G-AC-53).
2. Crop names: a web check found one exact match with an item in another game's mod, so that crop was renamed `brindlehusk` before the freeze. The other five names and "Tillwick" had no game use in the search.
3. Save round trip: accepted as written in rule 17.5. Presence and positions are transient, and the hash round trip holds for a state with no present player.
