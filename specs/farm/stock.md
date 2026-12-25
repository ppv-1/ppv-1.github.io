# Stock update spec (Tillwick): pens, animals, orchard trees, compost, decorations

Status: draft, not signed off. No code before the user signs off this spec **and** its change to the frozen [`types.ts`](../../src/farm/engine/types.ts) (rule 11). Roadmap: [roadmap.md](roadmap.md), update 2.

## Purpose

Update 1 clears land and gives materials. This update gives both a use:

1. **Pens and animals**: a short daily loop that pays every morning.
2. **Orchard trees**: bought once, they fruit for years.
3. **Compost**: turns fibre into better crops.
4. **Decorations**: low rails and paving, from wood and stone.
5. One more **order** and two more **recap** counts for all of it.

## Scope

Changes to the engine, protocol, farm server, net client, renderer, UI, art and playtests of Tillwick. It amends [game.md](game.md), [sync.md](sync.md), [ui.md](ui.md), [art.md](art.md), [almanac.md](almanac.md) and [clearing.md](clearing.md). **Where they differ, this spec wins.** Everything it does not mention stays as it is.

## Definitions

| Term | Meaning |
|---|---|
| material | `wood`, `stone` or `fibre` of update 1, items in a player's bag |
| pen | A placed 3x3 block that holds up to 3 animals of one species, and one trough |
| pen tile | The top-left tile of a pen; its key in state. The pen covers 9 tiles |
| serving | One unit of feed in a trough |
| product | What an animal gives: an item, sold and rolled like produce |
| tree | A placed orchard tree on one tile. Not the fixed map terrain `tree` |
| decor | A low rail or a paving slab on one tile |
| fixture | A pen, a tree or decor: everything this update places |
| lift | Take a fixture back into the bag with the hoe |
| day index, luck | As in almanac.md: the definitions and rule 16 |

## Depends on clearing.md

Checked against the clearing.md **draft** of 2026-12-25 (600 lines, not signed off). If that draft changes, check these rows again.

| # | Taken from clearing.md | Used here for |
|---|---|---|
| D1 | `wood`, `stone`, `fibre` (rule 5): in the bag, never shipped | Prices |
| D2 | `takeMaterials(bag, cost)`, from the buyer's own bag; `notEnoughItems` after `notEnoughGold` (rules 5.3, 5.4) | Every price with materials |
| D3 | 96 x 64 map, `MAP_W` 96, lanes of `path` (rule 1) | Tile keys, rolls, rule 1.5 |
| D4 | `objectAt`, marks, `overgrown` (rule 3) | Free soil |
| D5 | Objects and chests block a step; prediction gets them by reference (rules 3.8, 12.6) | Pens and trees join both |
| D6 | The chest is placed with Use and lifted with the hoe, refused where a present player stands (rule 6) | The same pattern for fixtures |
| D7 | `REGROW_GAP` (rule 3.10) | Fixtures keep weeds away like a chest |
| D8 | `SAVE_VERSION` 3, `MAX_SAVE_CHARS` 786,432 (rule 11) | Save 4, ST-AC-29 |
| D9 | Protocol 33 and 34 after its last PR; `ITEM_CODES` up to 33 (rule 12) | Rule 12 |
| D10 | `Tally.cleared` as the fifth "Best at" field (rule 4.10) | Rule 10.6 |
| D11 | 250 ids and 350 frames; live chunks (rules 2.3, 14) | Rule 14 |
| D12 | `soundsFor` (rule 8.2); `mapPixels` (rule 9.3) | Rules 15.11, 15.12 |

**One gap in that draft**: with `overgrowth` `off` there are no objects, so no materials, and a chest can never be bought. Rule 1.10 here solves it for this update. clearing.md should take the same rule for its chest.

## Rules

### 1. Fixtures: placing and lifting

1. Every fixture is an item bought at the counter, with gold and for some also materials, in every season and in the shop's opening hours. No new way to buy is added: `buy { item, count }`.

| Item | Name | Gold | Materials |
|---|---|---|---|
| `pen` | Pen | 400 | 40 wood, 20 stone |
| `veilpearSapling`, `rustquinceSapling`, `frostmedlarSapling` | Veilpear sapling, and so on | rule 6.1 | none |
| `lowRail` | Low rail | 5 | 2 wood |
| `paver` | Paving slab | 5 | 2 stone |

2. **Placing** uses `useItem` with the item in hand, on a target in reach. It costs `ENERGY_PLACE` and takes one item. The hoe's swath never applies.
3. **Free soil.** Every tile the fixture will cover must be terrain `soil` without a channel, chest or other fixture. Otherwise: `cannotPlace`. A tile with an object gives `overgrown`. A tile with a crop, also a withered one, gives `occupied`. Bare tilled soil is fine: its plot entry is removed, with any compost in it.
4. A pen or a tree also needs that no present player, awake or asleep, claims a covered tile. Otherwise: `cannotPlace`.
5. Fixtures never stand on `path`. So the door, the counter, the bin, the board and every spawn tile can always be reached, whatever players build.
6. **Lifting** uses the hoe on any tile of the fixture, costs `ENERGY_PLACE`, and puts the item back in the bag (`inventoryFull` if it does not fit). The soil below is left bare and **untilled**, unlike under a channel or a chest: nine free plots from one pen would be a cheap hoe. Only a fresh press lifts, as for channels (ui.md rule 7.9e).
7. Pens and trees **block walking** for everybody. Decor does not.
8. **Limits**: `MAX_PENS` = 4 pens and `MAX_TREES` = 24 trees stand on a farm. One more is refused with `limitReached`. Items in bags do not count. The limits keep income, the save and the screen in bounds. Decor has no limit but the soil.
9. No one can be shut in for good. A player walled in by fixtures can lift one; without energy, the day end takes them to their spawn tile.
10. **Farms with `overgrowth` `off`** have no materials. There, every price of this update is its gold alone.
11. `objectAt` is null on a fixture's tiles, as on a chest's. The nightly regrowth treats fixtures like chests: no weed on them or within `REGROW_GAP` tiles.

### 2. Pens

1. **Footprint**: 3x3 tiles. The target tile is the middle of the side nearest to the player, and the pen extends away along the facing: facing up it covers `tx - 1..tx + 1` and `ty - 2..ty`; down `ty..ty + 2`; left `tx - 2..tx` with `ty - 1..ty + 1`; right `tx..tx + 2` with the same rows.
2. A pen is worked from outside. Any of its 9 tiles in reach will do, for every action below. Animals never leave it and have no position in state; their steps inside are drawn by the renderer only.
3. A pen holds up to `PEN_ANIMALS` = 3 animals, all of one species. The first animal decides which.
4. The trough holds 0 to `TROUGH_MAX` = 15 servings. A new pen's trough is empty.
5. **Lifting a pen with animals** takes out one animal at a time: the hoe puts the **last** animal back in its crate. Its happiness is lost. An animal with a waiting product cannot be taken out (`occupied`): collect first. When no animal is left, the next lift takes the pen; servings left in the trough are lost.

### 3. Animals

1. Three species. They are livestock: no dialogue, no names of their own, no sickness, no age, no breeding. They never die and never run away.

| Id | Name | Look | Crate price | Eats each night | Likes to eat | Product | Sells for |
|---|---|---|---|---|---|---|---|
| `quibbin` | Quibbin | Knee-high two-legged ball of speckled down with one curled head plume | 150 | 1 serving | snowknot, brindlehusk | `quibbinEgg` Quibbin egg | 20 |
| `fennock` | Fennock | Long low four-legged grazer with a ringed mane that sheds in tufts | 400 | 2 servings | dewbulb, snowknot | `fennockFloss` Fennock floss | 40 |
| `lumbrel` | Lumbrel | Broad, slow, flat-horned beast with moss on its back | 900 | 3 servings | sunpod, brindlehusk | `lumbrelCream` Lumbrel cream | 70 |

2. The counter sells each animal in a **crate**: `quibbinCrate`, `fennockCrate`, `lumbrelCrate`. A crate is an ordinary item. The animal in it needs nothing and gives nothing.
3. `useItem` with a crate on a pen moves the animal in, for `ENERGY_PLACE`: `cannotPlace` without a pen there, `wrongItem` for another species, `penFull` at 3. It starts with happiness `HAPPY_START` = 50, not tended today, no product.
4. State of one animal: `happiness` 0 to 100, `tended` today, and `product`, the rarity of a waiting product or null.

### 4. The daily loop

1. **Fill the trough.** `useItem` with feed in hand on the pen, for `ENERGY_FEED` whatever the amount.
   - a. **Feed mix** (`feedMix`, 12 gold, bought): 1 serving each, any species.
   - b. **A crop the species likes**: `FEED_PER_CROP` = 5 servings each. So a 30-gold sunpod does the work of 60 gold of mix: growing your own feed pays.
   - c. One press uses as many items of the stack as fit whole, so nothing is wasted. If not even one fits: `troughFull`.
   - d. A crop above `common` is refused (`wrongItem`), so a rare find is never fed away by mistake. So is a crop the species does not like, and any feed while the pen is empty.
2. **Tend.** The new intent `tend { tx, ty }` tends the first animal of the pen that is not yet tended today, in the order they moved in, for `ENERGY_TEND`. If the target is no pen, or none is left to tend: `nothingToTend`. Three animals take three presses.
3. **Collect.** The existing intent `harvest { tx, ty }` on a pen takes every waiting product, in the same order, for one `ENERGY_HARVEST`. A product gives `RARITY_YIELD` items of its rarity. One that does not fit stays; when none fits: `inventoryFull`; when none waits: `nothingToHarvest`. There is **no bonus draw**, so the bonus sequence of game.md rule 14 does not change. The basket's swath starts only from a crop and skips pens and trees.
4. **At night** (rule 9), pens in ascending tile order, animals in order:
   - a. The animal eats if the trough holds its full servings. A short trough feeds the first animals and not the last.
   - b. Happiness changes, then stays within 0 to `HAPPY_MAX` = 100:

| That day | Change |
|---|---|
| Fed and tended | `HAPPY_TENDED` = +8 |
| Fed, not tended | `HAPPY_LEFT_ALONE` = -4 |
| Not fed, tended or not | `HAPPY_HUNGRY` = -20 |

   - c. If it ate, has no waiting product, and its new happiness is at least `HAPPY_PRODUCES` = 30, it makes one product. Its rarity is rolled now (4.5).
   - d. `tended` becomes false.
5. **Happiness and rarity.** The roll is `rollRarity(seed, dayIndex, penTile + i, settingsLuck(settings) * h)`, where `i` is the animal's place, 0 to 2, and `dayIndex` is that of the ending day. `h` comes from `HAPPY_LUCK`:

| Happiness | Word shown | `h` |
|---|---|---|
| 0 to 29 | Restless | No product |
| 30 to 69 | Content | 1 |
| 70 to 99 | Happy | 2 |
| 100 | Thriving | 3 |

   `rollRarity` caps the product at `MAX_LUCK`, as today. Tiles under a pen hold no crop, so no roll is ever used twice and no new salt is needed. With `rarity` `off` every product is `common`; happiness then only decides whether there is one.
6. An animal never holds two products. One that is not collected still eats, and simply makes no more until it is.
7. Vector, seed 1, pen tile (8,8) on the 96-wide map, tiles 776, 777, 778. Draws at day index 2: 171, 287, 331. So animal 0 gives `rare` at every happiness that produces, and animals 1 and 2 give `common` when Content and `rare` when Happy or Thriving.
8. An animal that starts at 50, fed and tended daily, is Happy after 3 nights and Thriving after 7. One that fell to 0 produces again after 4 good nights. So a missed day costs about two and a half good ones, never the animal.
9. Weather does nothing to animals or trees.

### 5. Products

1. Products and fruit are **produce** in every existing rule: they stack by item and rarity, ship in the bin, count for `earned` and `bigDay`, and sell at `sellPrice(item, rarity)`, rounded down per item. They are not crops: no seed, no plot, and no `deliver` order asks for them.
2. Code that uses "is a crop" to mean "can be sold" must change to a new guard `isProduceId`: `sellPrice`, `checkShip`, the bin checks of `fromSave`, and the bag and shipping panels.

### 6. Orchard trees

1. Three trees. One tile each.

| Id, also the fruit | Name | Fruits in | Sapling | Fruit sells for |
|---|---|---|---|---|
| `veilpear` | Veilpear | spring, summer | 300 | 60 |
| `rustquince` | Rustquince | summer, autumn | 400 | 80 |
| `frostmedlar` | Frostmedlar | autumn, winter | 500 | 100 |

2. A tree needs no water and no care. State: `{ kind, days, rarity? }`.
3. **Growing up**: each night, in every season, `days += 1` up to `TREE_GROWTH_DAYS` = 7, one default season. It is then grown.
4. **Fruit**: a grown tree gains one more day on each night of a season it fruits in, up to `TREE_GROWTH_DAYS + TREE_FRUIT_DAYS` = 10. There it is **ripe** and rolls its rarity once, with `rollRarity` on its own tile, the ending day's index and `settingsLuck(settings)`. The season is that of the ending day.
5. **Pick** with `harvest`, for `ENERGY_HARVEST`: `RARITY_YIELD` fruits, all or nothing (`inventoryFull`), no bonus draw. `days` goes back to 7 and the rarity is dropped. So a tree fruits every 3 nights.
6. **A season change never harms a tree.** Out of season it waits with the days it has. Ripe fruit hangs until it is picked, in any season.
7. **Lifting** gives the sapling back and loses its growth. A ripe tree is refused (`occupied`): pick first.
8. Storms, compost, charmworts, hasteblooms and echopods act on crops only.
9. `treeStage(tree)`: 0 sapling (`days` 0 to 3), 1 young (4 to 6), 2 grown (7 to 9), 3 ripe (10).

### 7. Compost

1. `compost`, "Fibre compost", costs 10 gold and 4 fibre at the counter. On a farm with `rarity` `off` it would do nothing, so it is not in stock there (`notInStock`).
2. `useItem` with it on a plot sets `composted`, for `ENERGY_COMPOST`. `notTilled` without a plot, `alreadyComposted` if the plot has some. The plot may be empty or hold any crop.
3. **Effect**: the next crop that becomes ripe on that plot rolls with its luck times `COMPOST_LUCK` = 2. It multiplies with the settings and a charmwort, up to `MAX_LUCK`.
4. **One use**: that roll uses it up, whatever comes out. It happens in `growCrop`, the one place where crops ripen, so storms, hasteblooms and echopods need no extra rule. Compost waits in the soil through nights, withering and clearing until a crop ripens.
5. A regrowing crop needs new compost for each fruit.
6. Worth it: on average a doubled roll adds 17 gold to a dewbulb, 59 to a duskgourd and 208 to a gildplum. So cheap crops barely repay it and dear ones do.

### 8. Decorations

1. `lowRail`: knee-high, and farmers step over it. It joins neighbouring rails in its drawing. `paver`: a flat slab.
2. They change **no rule**: no blocking, no speed, no luck, no order. They only take up their soil tile, like any placed thing.

### 9. Day end

Replaces almanac.md rule 8, with the weeds of clearing.md rule 3.10 kept in their place. New steps are in bold.

1. Pay the bin; `bigDay`.
2. Grow watered crops, roll the ripe ones (**compost doubles the luck of its plot and is used up**), echopods copy.
3. **Trees gain their day; those that ripen roll (rule 6.3, 6.4). Ascending tile.**
4. **Animals eat, change happiness, make products, and are untended again (rule 4.4). Ascending pen tile.**
5. Clear watered flags. Restore energy.
6. Advance the date. On a season change: wither crops, pay back deliveries, start the new board. **`orders.animals` becomes the number of animals in pens, and `orders.progress` gets one zero per order of the new board.**
7. Morning water, `packBought`, weeds come back, `grantTools`. Wake, spawn, take and reset tallies.
8. Emit `dayEnded`, now with `unfed`, then the others as before.

Steps 3 and 4 use the ending day's date and draw nothing from `state.rng`. The board of a season's last day is still open during steps 1 to 4.

### 10. Orders and recap

1. **A sixth order**, only when `orders.animals` is above 0. So a farm without animals keeps its five, and its ribbon never needs any.
2. Its kind comes from one more draw, `nextInt(2)`, at the **end** of the board's stream: 0 `tend`, 1 `collect`. The first five orders of every farm stay the same. The draw is **always made**, also on a farm without animals, so that later draws on the same stream (pantry.md) are the same for every farm.

| Kind | Goal | Counts | Reward |
|---|---|---|---|
| `tend` | "Tend animals N times" | Each `tend` that worked | `REWARD_PER_TEND` = 5 gold each |
| `collect` | "Collect N animal products" | Items taken from pens, not fruit | `REWARD_PER_COLLECT` = 10 gold each |

3. `amount = ceil(animals * seasonDays * percent / 100)`. `STOCK_ORDER_PERCENT` is 50, 70 or 90 for `easy`, `normal`, `hard`. It does not grow with players or years, because an animal can be tended only once a day. Animals bought during the season do not change the board.
4. Progress and reward follow almanac.md rule 3.7. The ribbon needs every order on the board, six of six here.
5. Vector, seed 1, year 1: spring, summer and autumn draw `tend`, winter draws `collect`. With 3 animals, 7-day seasons and `normal`: amount 15, reward 75 or 150.
6. **Tallies** gain `tended` (animals) and `collected` (items from pens and trees). `harvested` and the `harvest` order still count crops only. "Best at" uses the field order `tilled`, `planted`, `watered`, `harvested`, `cleared`, `tended`, `collected`: "Tended 80 % of the animals", "Collected 55 % of the stock and fruit".

### 11. Type and save changes (need the user's approval)

```ts
// src/farm/engine/types.ts, additions and changes only, on top of clearing.md
export type SpeciesId = 'quibbin' | 'fennock' | 'lumbrel'
export type StockProductId = 'quibbinEgg' | 'fennockFloss' | 'lumbrelCream'
export type TreeId = 'veilpear' | 'rustquince' | 'frostmedlar'          // also the fruit item
export type CrateId = `${SpeciesId}Crate`
export type SaplingId = `${TreeId}Sapling`
export type DecorId = 'lowRail' | 'paver'
export type StockItemId = 'pen' | CrateId | SaplingId | 'feedMix' | 'compost' | DecorId

export type ProduceId = CropId | StockProductId | TreeId                // was CropId
export type ShopItemId = /* as before */ | StockItemId
export type ItemId = /* as before */ | StockItemId                      // ProduceId already in it

export interface SpeciesDef {                                           // constant SPECIES, never in state
  id: SpeciesId; name: string; price: number; servings: number
  eats: readonly ShopCropId[]; product: StockProductId; sellPrice: number
}
export interface TreeDef {                                              // constant TREES, never in state
  id: TreeId; name: string; seasons: readonly Season[]; saplingPrice: number; sellPrice: number
}
export interface Animal { happiness: number; tended: boolean; product: Rarity | null }
export interface Pen { species: SpeciesId | null; trough: number; animals: Animal[] }   // species null exactly when empty
export interface OrchardTree { kind: TreeId; days: number; rarity?: Rarity }            // rarity: ripe only, never 'common'

// Plot gains:                  composted?: true          absent means no compost
// FarmState and FarmSave gain: pens: Record<string, Pen>             key = top-left tile index
//                              trees: Record<string, OrchardTree>    key = tile index
//                              decor: Record<string, DecorId>        key = tile index
// OrdersState gains:           animals: number           0..12; progress has 6 entries when above 0 (and orders are on), else 5
// Tally gains:                 tended: number; collected: number
// OrderIndex gains 5.  Order gains: { kind: 'tend' | 'collect'; amount: number; reward: number }
// FarmSave.version becomes 4.

// Intents: tend { tx; ty }
// Events:  placed, lifted { playerId; tx; ty; item: StockItemId }      a crate too: an animal moved in or out
//          fed { playerId; tx; ty; item: ItemId; count; servings }
//          tended { playerId; tx; ty; species; happiness }
//          collected { playerId; tx; ty; item: StockProductId | TreeId; count; rarity? }   one per product or tree
//          composted { playerId; tx; ty }
// DayEndedEvent gains: unfed: number                      animals that did not eat
// RejectReason gains: 'limitReached' | 'penFull' | 'troughFull' | 'nothingToTend' | 'alreadyComposted'
```

`HarvestedEvent` stays for crops only, so nothing that reads its `crop` changes.

1. New checks, in order. All start with `unknownPlayer`, `asleep`, `outOfReach`, and for `useItem` then `noItem`:

| Action | Checks |
|---|---|
| `useItem` with `pen` or a sapling | `overgrown`, `cannotPlace`, `occupied`, `limitReached`, `noEnergy` |
| `useItem` with `lowRail` or `paver` | `overgrown`, `cannotPlace`, `occupied`, `noEnergy` |
| `useItem` with a crate | `cannotPlace`, `wrongItem`, `penFull`, `noEnergy` |
| `useItem` with `feedMix` or produce on a pen | `wrongItem`, `troughFull`, `noEnergy` |
| `useItem` with `feedMix` or produce elsewhere | `notUsable`, as today |
| `useItem` with `compost` | `notTilled`, `alreadyComposted`, `noEnergy` |
| `useItem` with the hoe on a fixture | `occupied` (a waiting product on the last animal, a ripe tree), `noEnergy`, `inventoryFull` |
| `tend` | `nothingToTend`, `noEnergy` |
| `harvest` on a pen or tree | `nothingToHarvest`, `noEnergy`, `inventoryFull` |
| `buy` | as clearing.md rule 5.4; `compost` with `rarity` `off` gives `notInStock` |

   For a pen, each of the first three reasons looks at all 9 tiles before the next: any object gives `overgrown`, else any other bad tile `cannotPlace`, else any crop `occupied`.
2. The hoe, a channel and the chest treat a fixture tile as taken: `notTillable` for a side tile of a wide hoe (skipped), `cannotPlace` for the others.
3. **Migration 3 to 4**: `pens`, `trees` and `decor` empty; `orders.animals` 0; `tended` and `collected` 0 in both tallies of every record. Everything else is kept. `SAVE_VERSION` is 4.
4. **Validation**: keys are canonical tile indices. At most `MAX_PENS` pens and `MAX_TREES` trees. All 9 tiles of a pen lie on the map. Every fixture tile is soil with no plot, channel, chest or other fixture; a mark below it is allowed and has no effect. `species` null exactly with 0 animals, else 1 to 3 animals. `trough` 0 to 15. `happiness` 0 to 100. `product` null or a listed rarity. Tree `days` 0 to 10; its rarity absent unless ripe, and never `common`. `composted` absent or true. `orders.animals` 0 to 12 and `progress` as long as the board, each within its amount. Stacks of the new items above `common` only for products and fruit.

### 12. Protocol changes

1. The base PR raises `PROTOCOL_VERSION` and `ACCOUNT_PROTOCOL_VERSION` by 2 and so does each later PR: 35 and 36 for PR 0, then 37/38, 39/40, 41/42, 43/44, and 45/46 for PR 5. (They are 23 and 24 today; clearing.md ends at 33 and 34.) **The page and the Render server must be released together.**
2. `ITEM_CODES` gains 34 to 50, and `ITEM_NAMES` lists them last, in this order: `pen`, the three crates, the three saplings, `feedMix`, `compost`, `lowRail`, `paver`, the three products, the three fruits. Species, trees and decor get codes 1 to 3, 1 to 3 and 1 to 2, in table order. No existing code moves.
3. `FarmRoomState` gains `pens` (map; `species` `uint8` with 0 for empty, `trough` `uint8`, and arrays of `uint8` `happiness`, `tended`, `product`, where `product` is 0 for none, else 1 + position in `RARITIES`), `trees` (map; `kind`, `days`, `rarity`, `uint8`), `decor` (map of `uint8`) and `orderAnimals` `uint8`. `FarmPlot` gains `composted` `boolean`. `orderProgress` may hold 6 entries.
4. `LOCAL_ACTION_TYPES` gains `tend`, with the tile ranges of `harvest`.
5. **Prediction** needs `pens` and `trees` in its scratch state, by reference like `chests`, because they block steps. No other new field moves a player.
6. Tallies stay unsynced. Saved worlds and their id changes need no new rule.

### 13. Constants

| Name | Value |
|---|---|
| `SPECIES`, `TREES` | tables of rules 3.1 and 6.1 |
| `PEN_SIZE`, `PEN_ANIMALS`, `MAX_PENS`, `TROUGH_MAX` | 3, 3, 4, 15 |
| `PEN_PRICE`, `PEN_WOOD`, `PEN_STONE` | 400, 40, 20 |
| `FEED_PRICE`, `FEED_PER_CROP` | 12, 5 |
| `HAPPY_START`, `HAPPY_MAX`, `HAPPY_PRODUCES` | 50, 100, 30 |
| `HAPPY_TENDED`, `HAPPY_LEFT_ALONE`, `HAPPY_HUNGRY` | 8, -4, -20 |
| `HAPPY_LUCK` | from 30: 1; from 70: 2; from 100: 3 |
| `TREE_GROWTH_DAYS`, `TREE_FRUIT_DAYS`, `MAX_TREES` | 7, 3, 24 |
| `COMPOST_PRICE`, `COMPOST_FIBRE`, `COMPOST_LUCK` | 10, 4, 2 |
| `DECOR_PRICE`, `RAIL_WOOD`, `PAVER_STONE` | 5, 2, 2 |
| `ENERGY_PLACE`, `ENERGY_FEED`, `ENERGY_TEND`, `ENERGY_COMPOST` | 1, 1, 1, 1 |
| `STOCK_ORDER_PERCENT` | easy 50, normal 70, hard 90 |
| `REWARD_PER_TEND`, `REWARD_PER_COLLECT` | 5, 10 |

### 14. Art

81 new ids and 84 frames, in the existing palette, all original. The manifest totals become 331 ids and 434 frames. The sprites of a chunk are made and freed with it, like those of a chest.

| Ids | Size | Count |
|---|---|---|
| `pen.back`, `pen.front`: split rails on pegged posts; animals are drawn between the two | 48x48 | 2 |
| `trough.empty`, `trough.full` | 16x16 | 2 |
| `animal.{species}`: 2 idle frames each | 16x16 | 3 |
| `orchard.{tree}.0.{season}` | 16x16 | 12 |
| `orchard.{tree}.1.{season}` | 16x32 | 12 |
| `orchard.{tree}.{2,3}.{season}` | 32x32 | 24 |
| `lowRail.post`, `lowRail.{n,e,s,w}`, `paver` | 16x16 | 6 |
| `soil.compost`: overlay of dark flecks, on dry and wet soil | 16x16 | 1 |
| `item.*` for the 17 new items | 16x16 | 17 |
| `mark.hungry` (an empty bowl), `mark.tend` (a brush) | 16x16 | 2 |

1. The 48 orchard ids come from 12 drawings through the season swap of art.md rule 4.1.
2. Shapes first, then colour. Quibbin: a ball with one plume. Fennock: a long bar with a ringed mane. Lumbrel: a wide block with flat horns. Veilpear: narrow and upright. Rustquince: round and low. Frostmedlar: flat-topped, open branches. Fruit must read from the shape of the canopy, not only from colour.
3. No heart, no speech bubble and no face over an animal. The marks are a bowl and a brush.
4. The low rail must not be taken for the map's fence, which blocks: it is half as high.

### 15. Interface

1. **Shop** gains three headings: "Stock" (pen, three crates, feed mix), "Orchard" (three saplings), "Yard" (compost, low rail, paving slab). A row shows gold and materials, and what the thing does: "Quibbin. Eats 1 serving a night. Gives an egg each morning when content." A disabled button gives its reason as text. The pen and sapling rows show "2 of 4 placed" and are disabled at the limit.
2. **Use** (Space) places, moves in, feeds and composts. With a pen in hand all 9 tiles are highlighted; with one that is not free, all show the out-of-reach outline.
3. **Interact** (E) on a pen or tree: context action `collect` when something waits, else `tend` when an animal is untended, else `none`. Hints: "E: Collect", "E: Tend the Quibbin (1 of 3)". They look at the target only and come after `harvest`. Holding E keeps the existing rule of one send per tile. A held Space lays rails and slabs along a row, but never places a pen or sapling and never moves an animal in.
4. **Pen card.** Facing or pointing at a pen shows one line in the hint area: "Quibbin pen: Happy 78, Content 58, Content 50. Trough 6 of 15, 2 nights." An empty pen reads "Empty pen. Move in an animal from the shop." There is no pen overlay.
5. **Hoe on a fixture**: "Lift pen", "Dig up Veilpear (starts again as a sapling)", "Crate the Quibbin (happiness is lost)". A pen with servings, a pen with animals and a tree past day 0 ask once before the intent is sent, with the existing confirm dialog. The engine does not ask.
6. **On the canvas**: a waiting product shows its item with its rarity marker; the brush shows while an animal is untended; the bowl shows while the trough cannot feed all animals tonight. Marks hop slowly and stand still with reduced motion. Animals take small steps in the pen, never in step with each other; with reduced motion they stand.
7. **Day summary** gains one line when `unfed` is above 0: "2 animals went hungry. Fill the trough." Products and fruit appear in the shipping lines like crops. Collecting `epic` or better shows the toast of almanac.md rule 15.12.
8. **Quest board**: a sixth card, same style. The five others keep their places.
9. **Co-op notices** use the purchase line that exists. Tending and feeding are not announced.
10. **How to play** gets sections "Animals", "Orchard" and "Compost", with numbers from the constants and the happiness table. On a farm with `rarity` `off` the compost section and the luck column are left out.
11. **Sounds** come from the ones that exist: `soil` for `placed`, `lifted` and `composted`, `thud` for `fed`, `seed` for `tended`, `pick` or `shine` for `collected`. No animal voices.
12. **Map panel**: pens in bark-light, trees in leaf-dark (ripe ones brighter), decor in stone-light, each named in the legend.
13. **Messages**: `limitReached` "The farm has all of these it can hold." `penFull` "This pen is full." `troughFull` "The trough is full." `nothingToTend` "Nothing to tend here now." `alreadyComposted` "This soil has compost already." In a pen, `wrongItem` reads "That does not belong in this pen."
14. "Ship all produce" (clearing.md rule 7.2) also ships products and fruit, and it ships crops kept as feed. Its button text does not change; feed is kept in a chest.
15. Every state above has words. No meaning rests on colour or motion alone.

## Balance model

Paper numbers, worked out with the engine's rarity table (`normal`) and bought feed. No play behind them.

| | Average product, Content / Happy / Thriving | Net per day after feed | Crate paid back | Net in the first 28 days |
|---|---|---|---|---|
| Quibbin | 27 / 34 / 41 | 15 / 22 / 29 | 8 days | 751 |
| Fennock | 54 / 68 / 82 | 30 / 44 / 58 | 9 days | 1,503 |
| Lumbrel | 94 / 119 / 143 | 58 / 83 / 107 | 11 days | 2,798 |

- "Net in the first 28 days" starts at 50 happiness, counts daily care, and leaves out the crate and the pen.
- A full pen costs 4 energy a day, plus 1 for each filling: a trough lasts 5, 2 or 1 nights for three quibbins, fennocks or lumbrels.
- Four full lumbrel pens cost 12,400 gold, 160 wood and 80 stone, and end near 1,280 gold a day for 20 energy. That is the ceiling of this update for animals. It is meant for a farm that already has every upgrade.
- A tree brings about 377, 503 or 629 gold a year for its 14 fruiting days, for 1 energy a pick. It pays back in a bit under a year. 24 trees, 8 of each, cost 9,600 and bring about 12,000 a year.
- Compost costs 10 gold, 4 fibre and 1 energy, and returns 17 to 208 gold (rule 7.6).
- Materials: a `light` map holds about 1,330 wood, 1,160 stone and 1,080 fibre, and update 1 spends about 180, 70 and 80 of them. Four pens take 160 wood and 80 stone. The rest is enough for some 490 rails, 500 slabs and 250 uses of compost, plus about 1.6 weeds a night. So compost is for good crops, not for every plot.
- Compare the almanac's model: about 6,800 gold in the first year for a solo player without upgrades. A first quibbin pen (850 gold with three crates) fits late in that first summer.

## Acceptance criteria

Engine:

- ST-AC-1 [unit] A version 3 save loads with rule 11.3's values and keeps the rest. Every invalid field of rule 11.4 gives null. A version 4 round trip with every fixture is equal.
- ST-AC-2 [unit] The pen covers the 9 tiles of rule 2.1 for each facing. It is refused with `cannotPlace` when one tile is path, water, a channel, a chest, another fixture, off the map or claimed by an awake or sleeping player, with `overgrown` when one holds an object, and with `occupied` when one holds a live or withered crop. No weed comes back within `REGROW_GAP` of a fixture. A refusal changes nothing.
- ST-AC-3 [unit] Pens and trees stop a step at every speed, also when running; decor does not. Prediction gives the engine's result beside each.
- ST-AC-4 [unit] A 5th pen and a 25th tree give `limitReached`; after lifting one, the next is accepted.
- ST-AC-5 [unit] Lifting returns the item, costs 1 energy and leaves no plot. With a full bag: `inventoryFull`. A pen with 2 animals needs three lifts. An animal with a product and a ripe tree give `occupied`.
- ST-AC-6 [unit] A crate moves in at 50 happiness. Another species gives `wrongItem`, a 4th animal `penFull`, bare soil `cannotPlace`. An emptied pen takes any species.
- ST-AC-7 [unit] With 9 servings, a stack of 5 liked crops puts in 1 and keeps 4; with 11 it gives `troughFull`; feed mix then puts in 4. A rare crop, a crop the species does not like, and an empty pen give `wrongItem`. Produce on soil is still `notUsable`.
- ST-AC-8 [unit] `tend` takes the animals in order, costs 1 energy each, and the 4th press on a pen of 3 gives `nothingToTend`. The next morning all can be tended again.
- ST-AC-9 [unit] Happiness changes by 8, -4 and -20 as in rule 4.4 and never leaves 0 to 100. From 50 with daily care it is 74 after 3 nights and 100 after 7.
- ST-AC-10 [unit] With 5 servings and 3 fennocks, the first two eat, the third does not, 1 serving is left, and `unfed` is 1.
- ST-AC-11 [unit] An unfed animal makes no product, and after 100 unfed nights it is still there with happiness 0. Four good nights later it produces.
- ST-AC-12 [unit] An animal ending the night at 29 makes nothing, at 30 one product. A product that waits is not replaced or rolled again.
- ST-AC-13 [unit] Rule 4.7's vector at happiness 30, 70 and 100. With `rarity` `off` every product is `common`. With `lucky` and Thriving, the luck is `MAX_LUCK`.
- ST-AC-14 [unit] Collecting three products costs 1 energy and emits three events. A mythic gives 3 items. With room for one of two, one stays. `state.rng` is unchanged by collecting and picking.
- ST-AC-15 [unit] A sapling set on spring 1 is grown after 7 nights and, for a rustquince, ripe after 10. A veilpear set on summer 5 gains no fruit day in autumn or winter, and goes on from the same number in spring.
- ST-AC-16 [unit] No season change withers a tree or drops its fruit. Picking sets `days` to 7 and the tree is ripe again after 3 nights in season.
- ST-AC-17 [unit] On a composted plot a draw of 279 ripens `rare`, and without compost `common`; the compost is gone after either roll. It is still there after an unwatered night, a withering and a hoe. With a charmwort the factor is 4.
- ST-AC-18 [unit] A hastebloom that ripens a composted neighbour, and a composted echopod, use the compost up once.
- ST-AC-19 [unit] Compost is `notInStock` with `rarity` `off`, `notTilled` on soil and `alreadyComposted` the second time.
- ST-AC-20 [unit] Decor changes nothing but its tile: the same log with and without it gives equal gold, crops, energy and positions.
- ST-AC-21 [unit] For 1,000 seeds, orders 0 to 4 are the same with 0 and with 12 animals. Rule 10.5's vector holds. For every setting, season length and animal count, `amount` is at most `animals * seasonDays`.
- ST-AC-22 [unit] `tend` and `collect` orders count and pay once. Fruit does not count. With six orders, five done give no ribbon and the sixth gives one. Animals bought in mid-season change the board only at the next season.
- ST-AC-23 [unit] `tended` and `collected` count for the right player and reset on time. Fruit and products leave `harvested` and the `harvest` order alone. Both sell from the bin, with rarity.
- ST-AC-24 [unit] Day-end order: a tree that ripens on a season's last night uses that night's day index, and the season's last `tend` still counts for the old board.
- ST-AC-25 [unit] Replay of a log with every new action gives equal states and events, in one call or in chunks. `hashState` changes when one animal's happiness changes.
- ST-AC-26 [unit] Every fixture item is bought for its gold and materials together; short of gold is `notEnoughGold`, short of materials `notEnoughItems`, and nothing changes. With `overgrowth` `off` gold alone is enough.
- ST-AC-27 [unit] The model of the balance table: a scripted quibbin, fennock and lumbrel, averaged over 1,000 seeds, stay within 5 % of the table's net for 28 days.

Protocol and server:

- ST-AC-28 [unit] `tend` parses at its limits and is refused one step past them. The state round trip holds with every new field, a second apply changes nothing, and a lifted fixture's key is gone.
- ST-AC-29 [unit] The biggest legal farm of clearing.md, with 4 full pens, 24 ripe trees, compost on every plot and decor on every other free soil tile, is under `MAX_SAVE_CHARS`.
- ST-AC-30 [server test] Two clients: one places a pen, the other cannot walk through it; both tend the last untended animal at once, and one is refused; a client of the version before is refused with `ERR.version`.

Interface:

- ST-AC-31 [unit] Context action on a pen is `collect`, then `tend`, then `none`. A held hoe never lifts a fixture. The confirm of rule 15.5 is asked exactly in its three cases.
- ST-AC-32 [unit] The bowl shows exactly when tonight's trough leaves an animal unfed. Reduced motion gives no moving animal or mark.
- ST-AC-33 [playtest, `farm-stock-save.mjs`] A version 3 save opens, plays a day and reloads as version 4 with the same gold, plots and bag.
- ST-AC-34 [playtest, `farm-pens.mjs`] Keyboard only: buy and place a pen, move in a quibbin, feed, tend, sleep, collect, ship, and see the gold. Skip a feed and see the hungry line. Reload and find it kept.
- ST-AC-35 [playtest, `farm-orchard.mjs`] Plant a sapling, reach ripe on a DEV seed, pick, reload; the fruit is back after 3 nights.
- ST-AC-36 [playtest, `farm-compost.mjs`] Buy compost with fibre, use it, and see the flecks go when the crop ripens. On a `rarity` `off` farm the row is missing.
- ST-AC-37 [playtest, `farm-decor.mjs`] Place and lift rails and slabs, and walk across both.
- ST-AC-38 [playtest, `farm-stock-orders.mjs`] A co-op farm with animals shows six cards on both screens; two players finish the sixth together; the recap credits the one who tended.
- ST-AC-39 [check] Typecheck, lint, all tests, the bake check and the build pass, the name search on `docs/` finds nothing, and all older farm playtests and the four account playtests still pass.

ST-AC-33 to 38 also need screenshots at 1440x900 and 800x700, and 0 console errors.

## Task breakdown

One stacked PR per row, each able to ship alone. Agents and models as in the ownership table of [PLAN.md](PLAN.md).

| PR | Content | Covers | Playtest script |
|---|---|---|---|
| **0. Base** | Types, constants, save 4, `isProduceId`, fixtures in the blocking test and prediction, schema, codes, versions, all art. Nothing new in the shop | ST-AC-1, 3, 28, 29, 33 | `farm-stock-save.mjs` |
| **1. Pens** | New engine file `stock.ts`: pens, crates, feed, tend, collect, night step; shop heading, canvas, hints, summary line | ST-AC-2, 4 to 14, 26, 27, 30 to 32, 34 | `farm-pens.mjs` |
| **2. Orchard** | New engine file `orchard.ts`: saplings, growth, fruit, picking; shop heading, canvas | ST-AC-15, 16, 35, the tree parts of 4, 5, 24 | `farm-orchard.mjs` |
| **3. Compost** | `growCrop`, shop row, soil overlay | ST-AC-17 to 19, 36 | `farm-compost.mjs` |
| **4. Decorations** | Rails and slabs, shop rows, joined drawing | ST-AC-20, 37 | `farm-decor.mjs` |
| **5. Orders and recap** | Sixth order, two tallies, board card, recap lines, price pass, design critique, full run | ST-AC-21 to 25, 38, 39 | `farm-stock-orders.mjs` |

ST-AC-25 grows with each PR: a PR that adds an action adds it to the replay log. Until PR 5, `orders.animals` stays 0. Add pointers to this spec in the specs it amends when the build starts.

## Name check

Searched on the web on 2026-12-25, one query a name, before any type freeze. The search tool matches loosely, so this is a first check and not proof.

| Name | Result |
|---|---|
| Quibbin | No use found. Nearest: "Squibbon", a creature on a role-playing rules wiki |
| Fennock | No use found |
| Lumbrel | No use found |
| Veilpear | No use found |
| Rustquince | No use found |
| Frostmedlar | No use found. Other games have different "frost" plants |

Quibbin egg, Fennock floss, Lumbrel cream, feed mix, fibre compost, low rail and paving slab are plain words after these names: not checked.

## Assumptions

1. A pen blocks all of its 9 tiles and is worked from outside. So animals need no position, collision or path finding in the engine.
2. One pen, one species. It keeps feeding to one number.
3. All species produce daily. They differ in price, appetite and value, not in timing.
4. Feeding from the bag of the player who feeds. No silo and no automatic feeding.
5. Compost raises rarity, not speed: hastebloom already gives speed.
6. Low rails do not block, so "no rule effect" is true to the letter.
7. Trees grow for 7 nights in 14-day seasons too, as crops do not slow down there either.
8. Happiness is lost when an animal is crated. Otherwise crates would need a value per item.
9. No new world setting. `rarity` and `orders` already cover what this update adds.
10. The hoe lifts every fixture, as it lifts channels. No new tool.

## Out of scope

Breeding, young animals, animal names, petting scenes, sickness, death, selling animals back, animals that roam or follow, riding, buildings and interiors, automatic feeders and collectors, gates and blocking fences, decor on paths, more decor kinds, compost that adds speed, felling orchard trees for wood, processing of products (update 3), skills and perks (update 4), new sounds.

## Risks

- **clearing.md is itself a draft.** D2, D4, D5 and D6 touch the base PR most if it changes.
- `ProduceId` no longer equals `CropId`. Every place that reads one as the other must be found; the compiler finds most, but not a guard used on a string.
- Blocking pens and trees in co-op: a player can build where another wants to walk. Any player can lift any fixture, which is also how a careless guest can crate a friend's animal. The confirm is the only guard.
- Four lumbrel pens may outrun every other income until update 3 brings something to spend it on. `MAX_PENS` and the product prices are the two numbers to turn.
- The shop sheet is long already and gains 11 rows. The bag gains 17 kinds of item.
- Lots of `composted` plots add up in the save. ST-AC-29 is the guard; by estimate it adds 87,000 characters to clearing.md's 610,000, against 786,432 allowed. If it fails, the limit also stands in `firestore.rules`, so raising it is the main session's decision.
- 32x32 canopies in a tight orchard hide what stands behind them. Check on the canvas that a player between two rows can be seen.

## Open questions for the user

1. **Materials on `off` farms**: is gold alone right there (rule 1.10), and should clearing.md's chest follow?

2. **Rails**: may the low rail stay walk-through (as drafted), or do you want a fence that blocks? Blocking would be a rule effect and needs a gate.
3. **Limits**: are 4 pens and 24 trees right for a farm of four players, or should the pen limit grow with something?
4. **Compost**: rarity only, as drafted, or a choice between rarity and one day faster?
