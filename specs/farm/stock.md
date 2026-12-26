# Stock update spec (Tillwick): pens, animals, orchard trees, compost, fences and paving

Status: **approved by the user on 2026-12-25, with its change to the frozen [`types.ts`](../../src/farm/engine/types.ts); being built.** Design choices of 2026-12-25 applied. Built like Clearing: a contract first, then lanes by path behind one switch per PR ([PLAN.md](PLAN.md)); the PR table is the release order. **Released together with the other three updates in one release (user, 2026-12-25): every switch goes on at once, at the protocol numbers the code has then; the per-PR version numbers below are void (see PLAN.md).**

Design choices of 2026-12-25 applied.

## Purpose

Update 1 clears land and gives materials. This update gives both a use:

1. **Pens and animals**: a short daily loop that pays every morning.
2. **Orchard trees**: bought once, they fruit for years.
3. **Compost**: turns fibre into better crops or faster ones, as the player chooses.
4. **Fences, gates and paving**: shape the farm, from wood and stone.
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
| decor | A rail fence, a field gate or a paving slab on one tile |
| open tile | As in clearing.md, where from this update on a pen, an orchard tree and a rail fence block too, like a chest. Gates and slabs are open |
| fixture | A pen, a tree or decor: everything this update places |
| lift | Take a fixture back into the bag with the hoe |
| day index, luck | As in almanac.md: the definitions and rule 16 |

## Depends on clearing.md

Checked against the clearing.md **draft** of 2026-12-25, with its shop tabs and wild seeds. It is not signed off. If it changes, check these rows, the rule numbers and every total again.

| # | Taken from clearing.md | Used here for |
|---|---|---|
| D1 | `wood`, `stone`, `fibre` (rule 5): in the bag, never shipped | Prices |
| D2 | `takeMaterials(bag, cost)`, from the buyer's own bag; `notEnoughItems` after `notEnoughGold` (rules 5.3, 5.4) | Every price with materials |
| D3 | 96 x 64 map, `MAP_W` 96, lanes of `path` (rule 1) | Tile keys, rolls, rule 1.5 |
| D4 | `objectAt`, marks, `overgrown` (rule 3) | Free soil |
| D5 | Objects and chests block a step; prediction gets them by reference (rules 3.8, 12.6) | Pens, trees and rail fences join both |
| D6 | The chest is placed with Use and lifted with the hoe, refused where a present player stands (rule 6) | The same pattern for fixtures |
| D7 | `REGROW_GAP` (rule 3.10) | Fixtures keep weeds away like a chest |
| D8 | `SAVE_VERSION` 3, `MAX_SAVE_CHARS` 917,504 (rule 11) | Save 4, SK-AC-29 |
| D9 | Protocol 35 and 36 after its last PR; `ITEM_CODES` up to 41, `CROP_CODES` up to 16 (rule 12) | Rule 12 |
| D10 | `Tally.cleared` as the fifth "Best at" field (rule 4.10) | Rule 10.6 |
| D11 | 275 ids and 376 frames; live chunks (rules 2.3, 14) | Rule 14 |
| D12 | `soundsFor` (rule 8.2); `mapPixels` (rule 9.3) | Rules 15.11, 15.12 |
| D13 | The shop's two cards, its tab bar `SHOP_TABS` and their keyboard rules (rule 10.6) | Rule 15.1 |
| D14 | No material cost at all with `overgrowth` `off` (rule 5.4) | Rule 1.10 |
| D15 | The connection rule and its reject reason `cutsOff` (rule 6.8) | Rule 1.12 |
| D16 | The four wild crops, which follow every rule of a crop (rule 16.6) | Rule 7.2 |

## Rules

### 1. Fixtures: placing and lifting

1. Every fixture is an item bought at the counter, with gold and for some also materials, in every season and in the shop's opening hours. No new way to buy is added: `buy { item, count }`.

| Item | Name | Gold | Materials |
|---|---|---|---|
| `pen` | Pen | 400 | 40 wood, 20 stone |
| `veilpearSapling`, `rustquinceSapling`, `frostmedlarSapling` | Veilpear sapling, and so on | rule 6.1 | none |
| `railFence` | Rail fence | 5 | 2 wood |
| `fieldGate` | Field gate | 20 | 4 wood |
| `paver` | Paving slab | 5 | 2 stone |

2. **Placing** uses `useItem` with the item in hand, on a target in reach. It costs `ENERGY_PLACE` and takes one item. The hoe's swath never applies.
3. **Free soil.** Every tile the fixture will cover must be terrain `soil` without a channel, chest or other fixture. Otherwise: `cannotPlace`. A tile with an object gives `overgrown`. A tile with a crop, also a withered one, gives `occupied`. Bare tilled soil is fine: its plot entry is removed, and any compost in it is lost.
4. A pen, a tree or a rail fence also needs that no present player, awake or asleep, claims a covered tile. Otherwise: `cannotPlace`.
5. Fixtures never stand on `path`. So the door, the counter, the bin, the board and every spawn tile are never covered, and rule 1.12 keeps the way to them open.
6. **Lifting** uses the hoe on any tile of the fixture, costs `ENERGY_PLACE`, and puts the item back in the bag (`inventoryFull` if it does not fit). The soil below is left bare and **untilled**, unlike under a channel or a chest: nine free plots from one pen would be a cheap hoe. Only a fresh press lifts, as for channels (ui.md rule 7.9e).
7. Pens, trees and rail fences **block walking** for everybody. Gates and slabs do not.
8. **Limits**: `MAX_PENS` = 4 pens and `MAX_TREES` = 24 trees stand on a farm. One more is refused with `limitReached`. Items in bags do not count. The limits keep income, the save and the screen in bounds. Decor has no limit but the soil.
9. **No one can be shut in.** Rule 1.12 refuses the placement that would do it. At worst overgrowth stands in the way, and it can be cleared; the day end takes every player to a spawn tile as today.
10. **Farms with `overgrowth` `off`** have no materials. There, every price of this update is its gold alone, by clearing.md rule 5.4.
11. `objectAt` is null on a fixture's tiles, as on a chest's. The nightly regrowth treats fixtures like chests: no weed on them or within `REGROW_GAP` tiles.
12. **Nothing may cut the farm in two.** clearing.md rule 6.8 (`cutsOff`) holds for every fixture that blocks:
   - a. It is checked for pens, trees and rail fences, as for the chest. They all make a tile not open. Gates and slabs are open and are never refused for this reason.
   - b. So a field can be fenced all round only with a gate in the ring, and the last gate of a ring cannot be swapped for a fence.
   - c. Vectors on a farm with nothing placed: a rail fence gives the same answers as the chest in clearing.md rule 6.8e, and with rail fences on (25,19), (24,20) and (26,20) a gate on (25,21) is accepted.

### 2. Pens

1. **Footprint**: 3x3 tiles. The target tile is the middle of the side nearest to the player, and the pen extends away along the facing: facing up it covers `tx - 1..tx + 1` and `ty - 2..ty`; down `ty..ty + 2`; left `tx - 2..tx` with `ty - 1..ty + 1`; right `tx..tx + 2` with the same rows.
2. A pen is worked from outside. Any of its 9 tiles in reach will do, for every action below. Animals never leave it and have no position in state; their steps inside are drawn by the renderer only.
3. A pen holds up to `PEN_ANIMALS` = 3 animals, all of one species. The first animal decides which.
4. The trough holds 0 to `TROUGH_MAX` = 15 servings. A new pen's trough is empty.
5. **Lifting a pen with animals** takes out one animal at a time: the hoe puts the **last** animal back in its crate. Its happiness is lost: it starts again at `HAPPY_START`. An animal below 22 gains by this, at most 22 points; accepted (a crate carries no state) (user decision, 2026-12-26). An animal with a waiting product cannot be taken out (`occupied`): collect first. Nor can an animal that was tended today (`occupied`): it can be crated the next morning, so that crating it and moving it in again never gives a second `tend` on one day. When no animal is left, the next lift takes the pen; servings left in the trough are lost.

### 3. Animals

1. Three species. They are livestock: no dialogue, no names of their own, no sickness, no age, no breeding. They never die and never run away.

| Id | Name | Look | Crate price | Eats each night | Likes to eat | Product | Sells for |
|---|---|---|---|---|---|---|---|
| `quibbin` | Quibbin | Knee-high two-legged ball of speckled down with one curled head plume | 150 | 1 serving | snowknot, brindlehusk | `quibbinEgg` Quibbin egg | 20 |
| `fennock` | Fennock | Long low four-legged grazer with a ringed mane that sheds in tufts | 400 | 2 servings | dewbulb, snowknot | `fennockFloss` Fennock floss | 40 |
| `lumbrel` | Lumbrel | Broad, slow, flat-horned beast with moss on its back | 900 | 3 servings | sunpod, brindlehusk | `lumbrelCream` Lumbrel cream | 70 |

2. The counter sells each animal in a **crate**: `quibbinCrate`, `fennockCrate`, `lumbrelCrate`. A crate is an ordinary item. The animal in it needs nothing and gives nothing.
3. `useItem` with a crate on a pen moves the animal in, for `ENERGY_PLACE`: `cannotPlace` without a pen there, `wrongItem` for another species, `penFull` at 3. It starts with happiness `HAPPY_START` = 22, not tended today, no product. That is the lowest start from which one night of full care (+8) reaches `HAPPY_PRODUCES`: a new animal, or one that was crated and moved in again, gives nothing until it has been fed and tended for a night. "Not tended today" is always true for a moved-in animal, because an animal tended today cannot be crated (rule 2.5).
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
| Fed, not tended | `HAPPY_LEFT_ALONE` = -2 (user decision, 2026-12-26) |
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
7. Vector, seed 1, pen tile (8,8) on the 96-wide map, tiles 776, 777, 778. Draws at day index 2: 171, 287, 331. So animal 0 gives `rare` when Content or Happy and `epic` when Thriving (at factor 3 the `epic` limit is 180, above its draw of 171), and animals 1 and 2 give `common` when Content and `rare` when Happy or Thriving.
8. An animal that moves in at 22, fed and tended daily, gives a product after its first night, is Happy after 6 nights and Thriving after 10. One that fell to 0 produces again after 4 good nights. So a missed day costs about two and a half good ones, never the animal.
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
3. **Growing up**: each night, in every season, `days += 1` up to `TREE_GROWTH_DAYS` = 4 (user decision, 2026-12-26). It is then grown.
4. **Fruit**: a grown tree gains one more day on each night of a season it fruits in, up to `TREE_GROWTH_DAYS + TREE_FRUIT_DAYS` = 7 (user decision, 2026-12-26). There it is **ripe** and rolls its rarity once, with `rollRarity` on its own tile, the ending day's index and `settingsLuck(settings)`. The season is that of the ending day.
5. **Pick** with `harvest`, for `ENERGY_HARVEST`: `RARITY_YIELD` fruits, all or nothing (`inventoryFull`), no bonus draw. `days` goes back to 4 (user decision, 2026-12-26) and the rarity is dropped. So a tree fruits every 3 nights.
6. **A season change never harms a tree.** Out of season it waits with the days it has. Ripe fruit hangs until it is picked, in any season.
7. **Lifting** gives the sapling back and loses its growth. A ripe tree is refused (`occupied`): pick first.
8. Storms, compost, charmworts, hasteblooms and echopods act on crops only.
9. `treeStage(tree)`: 0 sapling (`days` 0 to 2), 1 young (3), 2 grown (4 to 6), 3 ripe (7) (user decision, 2026-12-26).

### 7. Compost

1. There are **two composts, and the player chooses by which one is in hand**. Each costs 10 gold and 4 fibre at the counter.

| Item | Name | Effect on the plot's next crop |
|---|---|---|
| `richCompost` | Rich compost | Better rarity (7.3) |
| `quickCompost` | Quick compost | Ripe one day sooner (7.4) |

   Two items need no new field in an intent, no question box and no remembered choice, and a held Space works as it does for seeds. On a farm with `rarity` `off` rich compost would do nothing, so it is not in stock there (`notInStock`); quick compost is.
2. `useItem` with either one on a plot sets the plot's `compost` to `rich` or `quick`, for `ENERGY_COMPOST`. `notTilled` without a plot, `alreadyComposted` if the plot has either kind. The plot may be empty or hold any crop, a pack crop or a wild crop (clearing.md rule 16.6) too. The seed that a wild crop may give back does not depend on compost. A plot holds one compost at a time.
3. **Rich**: the next crop that becomes ripe on that plot rolls with its luck times `COMPOST_LUCK` = 2. It multiplies with the settings and a charmwort, up to `MAX_LUCK`. That roll uses it up, whatever comes out.
4. **Quick**: the next time a crop on that plot grows and would **not** ripen by that growth alone, it gains `COMPOST_DAYS` = 1 day more, never past ripe, and the compost is used up. If the growth ripens the crop anyway, the compost stays for the next crop, so nothing is lost. One use saves one watered night. Only a storm or a hastebloom that comes after it can make up the same day anyway. If the added day ripens the crop, it rolls its rarity then, as any crop does.
5. Both happen in `growCrop`, the one place where crops grow and ripen, so storms, hasteblooms and echopods need no extra rule. Compost waits in the soil through dry nights, withering and clearing.
6. **One use, one crop**: a regrowing crop needs new compost for each fruit.
7. Worth it: on average rich compost adds 17 gold to a dewbulb, 59 to a duskgourd and 208 to a gildplum. A saved day is worth about 16 gold on a dewbulb plot, 28 on a duskgourd plot and 100 on a gildplum plot, plus the energy of one watering. So the two are about equal on cheap crops, and rich pays more on dear ones; quick also gets a late crop in before the season ends.

### 8. Fences, gates and paving

1. **`railFence`**: a post with two split rails. It **blocks** every player, as a pen does. It joins the rail fences and gates beside it in its drawing.
2. **`fieldGate`**: a gate in a fence. It is **always walkable for every player**, needs no key press, and has no open or closed state in the engine, the save or the protocol. The renderer draws it open while a present player claims it or stands on any part of its tile, else closed.
3. **`paver`**: a flat slab, only for looks. It changes no rule.
4. All three are placed and lifted by rule 1. They have no limit but the soil. A gate may stand alone or in a fence.
5. **Animals do not walk**, so fences never hold them or keep them out. They are there for the layout: to mark fields and guide the way. Fences also do not stop overgrowth more than any fixture does (rule 1.11).

### 9. Day end

Replaces almanac.md rule 8, with the weeds of clearing.md rule 3.10 kept in their place. New steps are in bold.

1. Pay the bin; `bigDay`.
2. Grow watered crops, roll the ripe ones (**compost acts on its plot by rules 7.3 and 7.4**), echopods copy.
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
export type DecorId = 'railFence' | 'fieldGate' | 'paver'
export type CompostKind = 'rich' | 'quick'
export type StockItemId = 'pen' | CrateId | SaplingId | 'feedMix' | `${CompostKind}Compost` | DecorId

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

// Plot gains:                  compost?: CompostKind     absent means no compost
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
//          composted { playerId; tx; ty; kind: CompostKind }
// DayEndedEvent gains: unfed: number                      animals that did not eat
// RejectReason gains: 'limitReached' | 'penFull' | 'troughFull' | 'nothingToTend' | 'alreadyComposted'
```

`HarvestedEvent` stays for crops only, so nothing that reads its `crop` changes.

1. New checks, in order. All start with `unknownPlayer`, `asleep`, `outOfReach`, and for `useItem` then `noItem`:

| Action | Checks |
|---|---|
| `useItem` with `pen` or a sapling | `overgrown`, `cannotPlace`, `occupied`, `limitReached`, `cutsOff`, `noEnergy` |
| `useItem` with `railFence` | `overgrown`, `cannotPlace`, `occupied`, `cutsOff`, `noEnergy` |
| `useItem` with `fieldGate` or `paver` | `overgrown`, `cannotPlace`, `occupied`, `noEnergy` |
| `useItem` with a crate | `cannotPlace`, `wrongItem`, `penFull`, `noEnergy` |
| `useItem` with `feedMix` or produce on a pen | `wrongItem`, `troughFull`, `noEnergy` |
| `useItem` with `feedMix` or produce elsewhere | `notUsable`, as today |
| `useItem` with `richCompost` or `quickCompost` | `notTilled`, `alreadyComposted`, `noEnergy` |
| `useItem` with the hoe on a fixture | `occupied` (a waiting product on the last animal, or the last animal was tended today; a ripe tree), `noEnergy`, `inventoryFull` |
| `tend` | `nothingToTend`, `noEnergy` |
| `harvest` on a pen or tree | `nothingToHarvest`, `noEnergy`, `inventoryFull` |
| `buy` | as clearing.md rule 5.4; `richCompost` with `rarity` `off` gives `notInStock` |

   For a pen, each of the first three reasons looks at all 9 tiles before the next: any object gives `overgrown`, else any other bad tile `cannotPlace`, else any crop `occupied`.
2. The hoe, a channel and the chest treat a fixture tile as taken: `notTillable` for a side tile of a wide hoe (skipped), `cannotPlace` for the others.
3. **Migration 3 to 4**: `pens`, `trees` and `decor` empty; `orders.animals` 0; `tended` and `collected` 0 in both tallies of every record. Everything else is kept. `SAVE_VERSION` is 4.
4. **Validation**: keys are canonical tile indices. At most `MAX_PENS` pens and `MAX_TREES` trees. All 9 tiles of a pen lie on the map. Every fixture tile is soil with no plot, channel, chest or other fixture; a mark below it is allowed and has no effect. `species` null exactly with 0 animals, else 1 to 3 animals. `trough` 0 to 15. `happiness` 0 to 100. `product` null or a listed rarity. Tree `days` 0 to 7 (user decision, 2026-12-26); its rarity absent unless ripe, and never `common`. `compost` absent, `rich` or `quick`. Connection (rule 1.12) is **not** checked: a load must never lose a farm for it. `orders.animals` 0 to 12 and `progress` as long as the board, each within its amount. Stacks of the new items above `common` only for products and fruit.

### 12. Protocol changes

1. The base PR raises `PROTOCOL_VERSION` and `ACCOUNT_PROTOCOL_VERSION` by 2 and so does each later PR: 37 and 38 for PR 0, then 39/40, 41/42, 43/44, 45/46, and 47/48 for PR 5. (They are 23 and 24 today; clearing.md ends at 35 and 36.) **The page and the Render server must be released together.**
2. `ITEM_CODES` gains 19 codes on top of the previous update, 42 to 60, and `ITEM_NAMES` lists them last, in this order: `pen`, the three crates, the three saplings, `feedMix`, `richCompost`, `quickCompost`, `railFence`, `fieldGate`, `paver`, the three products, the three fruits. Species, trees and decor each get codes 1 to 3, in table order. No existing code moves.
3. `FarmRoomState` gains `pens` (map; `species` `uint8` with 0 for empty, `trough` `uint8`, and arrays of `uint8` `happiness`, `tended`, `product`, where `product` is 0 for none, else 1 + position in `RARITIES`), `trees` (map; `kind`, `days`, `rarity`, `uint8`), `decor` (map of `uint8`) and `orderAnimals` `uint8`. `FarmPlot` gains `compost` `uint8`: 0 none, 1 rich, 2 quick. `orderProgress` may hold 6 entries.
4. `LOCAL_ACTION_TYPES` gains `tend`, with the tile ranges of `harvest`.
5. **Prediction** needs `pens`, `trees` and `decor` in its scratch state, by reference like `chests`, because pens, trees and rail fences block steps. No other new field moves a player.
6. Tallies stay unsynced. Saved worlds and their id changes need no new rule.

### 13. Constants

| Name | Value |
|---|---|
| `SPECIES`, `TREES` | tables of rules 3.1 and 6.1 |
| `PEN_SIZE`, `PEN_ANIMALS`, `MAX_PENS`, `TROUGH_MAX` | 3, 3, 4, 15 |
| `PEN_PRICE`, `PEN_WOOD`, `PEN_STONE` | 400, 40, 20 |
| `FEED_PRICE`, `FEED_PER_CROP` | 12, 5 |
| `HAPPY_START`, `HAPPY_MAX`, `HAPPY_PRODUCES` | 22, 100, 30 |
| `HAPPY_TENDED`, `HAPPY_LEFT_ALONE`, `HAPPY_HUNGRY` | 8, -2, -20 (user decision, 2026-12-26) |
| `HAPPY_LUCK` | from 30: 1; from 70: 2; from 100: 3 |
| `TREE_GROWTH_DAYS`, `TREE_FRUIT_DAYS`, `MAX_TREES` | 4, 3, 24 (user decision, 2026-12-26) |
| `COMPOST_PRICE`, `COMPOST_FIBRE`, `COMPOST_LUCK`, `COMPOST_DAYS` | 10, 4, 2, 1 |
| `FENCE_PRICE`, `FENCE_WOOD` | 5, 2 |
| `GATE_PRICE`, `GATE_WOOD` | 20, 4 |
| `PAVER_PRICE`, `PAVER_STONE` | 5, 2 |
| `ENERGY_PLACE`, `ENERGY_FEED`, `ENERGY_TEND`, `ENERGY_COMPOST` | 1, 1, 1, 1 |
| `STOCK_ORDER_PERCENT` | easy 50, normal 70, hard 90 |
| Renderer: `ANIMAL_FLOOR_ROW`, `TROUGH_OFFSET` | 34; (16, 24) (rule 14.6) |
| `REWARD_PER_TEND`, `REWARD_PER_COLLECT` | 5, 10 |

### 14. Art

**+89 ids and +92 frames** on top of the previous update, in the existing palette, all original. The manifest totals become 364 ids and 468 frames. The sprites of a chunk are made and freed with it, like those of a chest.

**Reference**: animals, pens, trees, paving, compost, marks and icons are as drawn in `playtest/out/farm-design/roadmap/stock-sprites/A.png`, **variant A "Field Guide"**. The crates are as in `B.png` there, **variant B "Market Stamp"**, with A's animals on them. The drawings as text rows are in the `.mjs` files beside them.

| Ids | Size | Count | Drawn? |
|---|---|---|---|
| `pen.back`, `pen.front`: straight split rails on pegged posts, straw on the ground; animals are drawn between the two | 48x48 | 2 | A |
| `trough.empty`, `trough.full` | 16x16 | 2 | A |
| `animal.{species}`: 2 idle frames each, side view, facing left; the renderer may mirror them | 16x16 | 3 | A; Fennock needs work (14.3) |
| `orchard.{tree}.0.{season}` | 16x16 | 12 | A |
| `orchard.{tree}.1.{season}` | 16x32 | 12 | A |
| `orchard.{tree}.{2,3}.{season}` | 32x32 | 24 | A |
| `railFence.post`, `railFence.{n,e,s,w}` | 16x16 | 5 | **No** (14.5) |
| `fieldGate.{h,v}.{closed,open}` | 16x16 | 4 | **No** (14.5) |
| `paver`: one worn slab | 16x16 | 1 | A |
| `soil.compost.rich`, `soil.compost.quick`: overlays for dry and wet soil | 16x16 | 2 | Rich: A. Quick: **no** (14.7) |
| `item.*` for the 19 new items | 16x16 | 19 | A, but the 3 crates, `quickCompost`, `railFence` and `fieldGate`: **no** |
| `mark.hungry` (an empty bowl), `mark.tend` (a brush) | 16x16 | 2 | A |
| `icon.tick`: an ink tick for the stock card | 16x16 | 1 | As in the UI set, variant C |

1. The 48 orchard ids come from 12 drawings through the season swap of art.md rule 4.1. There is **no leafless tree**: out of season, and in winter, a grown tree is stage 2 in that season's colours, without fruit. A ripe tree keeps its fruit in every season (rule 6.6), so stage 3 exists in all four.
2. **Shapes first, then colour.**
   - a. Quibbin: a round ball in straw with bark-light speckles and paper on the front, one plum plume curled forward over the head, pumpkin feet.
   - b. Fennock: a long low bar in stone-light and stone-mid, with a ringed mane in pumpkin and paper.
   - c. Lumbrel: a wide block in bark-mid, a flat paper and straw horn slab at the brow, a saddle of moss in the leaf roles.
   - d. Veilpear: narrow and upright. Rustquince: round and low. Frostmedlar: flat-topped on open branches. Fruit sits on the edge of the canopy, so ripe reads from the outline and not only from colour.
3. **Drawing task: the Fennock's mane.** In A it can read as a scarf, because the rings are a straight-sided block with an even hem. Redraw it so that it grows from the head: it starts behind the ears, stands at least 1 px above the back and below the chest, ends in an uneven edge of tufts, and its rings follow the neck in place of running straight down. Keep the colours. Judge it at 2x and 3x beside the other two species.
4. **Crates**: B's crate, a light plank frame round a paper label. The label is 10 x 7 px (columns 3 to 12, rows 5 to 11) and shows A's animal from the side, cut down to what tells it apart: ball and plume; bar and ringed mane; block, horn slab and moss. No text on the label.
5. **Fence and gate** speak the language of A's pen: 4 px posts, 14 px high, with straw pegs, and two split rails in bark-light and bark-mid. A's low log rail is dropped: it looked like something to step over.
   - a. A `railFence` tile is the post, then one arm toward each neighbour that is a rail fence or gate. It does not join the map's fence, pens or trees.
   - b. A gate is `v` when it has a rail fence or gate to the north or south and none to the east or west, else `h`. Closed: two posts and a leaf with one diagonal brace, so it differs from a fence by shape. Open: the leaf stands along its post and the middle 10 px of the way are free, so the player in it is not hidden.
   - c. All are one tile high, lie in the crops layer and need no depth sort. The change from closed to open is a change of picture, without motion between.
6. **Inside the pen.** Pen pixels count from the top-left of its 48 x 48, row 0 at the top.
   - a. The front rail fills rows 34 to 47. A farmer who stands below the pen and faces up covers rows 40 to 47 of the middle tile, the lowest 8 px.
   - b. **The trough hangs high on the front rail**: its sprite is drawn at (16, 24), in front of the rail, so what is visible of it lies in rows 28 to 39 and the farmer never hides it. In A's sheet it hangs on the back rail; that place is not used.
   - c. **Animals stay above the front rail**: no pixel of an animal goes below row 34 (`ANIMAL_FLOOR_ROW`), so the lower 13 px of the rail are always free in front of them, and none is half hidden.
   - d. Home places, by order of moving in: left, middle, right, with sprite corners (4, 17), (16, 6) and (28, 16). The middle one stands further back, clear of the trough. Small steps go at most 2 px from there and never break (c).
   - e. Draw order: `pen.back`, shadows, animals by their bottom row, `pen.front`, trough, then the marks above all players.
   - f. `trough.full` shows from 1 serving up, `trough.empty` at 0. How much is in it stands on the stock card.
7. **Compost.** Rich is loose dark flecks between short, level straw bits, because ink alone vanishes on wet soil. Quick is told apart by shape: five short slanted strokes in straw with an ink edge, in the same direction. Both must be visible at 2x on dry and wet soil and round a ripe crop. The icons are A's tied sack; the quick one carries one upright leaf-light stroke.
8. No heart, no speech bubble and no face over an animal. The marks are a bowl and a brush. The brush has a 1 px paper outline, so it stands apart from the back rail.

### 15. Interface

1. **Shop.** This update adds **one tab, "Stock"**, to the shop "Farm supplies" of clearing.md rule 10.6. Inside the tab stand three **sections**, Animals, Orchard and Yard, behind a section index. The index is as in `playtest/out/farm-design/roadmap/stock-ui/`, **variant B "Tied tag"**; the text of each item in the point form of **variant C "Stock card"**. The two cards, their sizes, the tab bar and the ticket are clearing.md's and do not change; where the drawings differ, clearing.md wins.
   - a. **Tab bar.** `SHOP_TABS` gains "Stock" right before Upgrades: Seeds, Packs, Storage, Stock, Upgrades. pantry.md later adds "Pond and pantry" between Stock and Upgrades. The sections are not tabs.
   - b. **Section index.** It stands on the shelf, under the tabs, down the left side: one 42 px button for each section, 148 px wide with a 20 px gap at 900 px of width and more, 128 px with a 16 px gap below that. The open one has the straw fill, weight 800 and the filled square of `tw-selected`. Beside it stands one section at a time, with its name as heading.
   - c. The title, the tabs, the line with opening hours and the index stay in place. A section that is longer than the shelf scrolls by itself, and a newly opened one starts at its top.
   - d. **Keyboard**: as clearing.md rule 10.6g, with the index as one more Tab stop between the tabs and the goods. In it Up, Down, Home and End move and open the section at once. The rows of the open section are the goods: one Tab stop, Up and Down pick as they move. The Stock tab opens on its first section with the first row picked.
   - e. **A row** stands in place of a tile, one row under the other. From left to right: 32 px icon; name, "3 of 4 placed" where there is a limit, "400 gold each"; one line for each material, "40 wood (you have 31)", in the warning colour when short. The **ticket** shows the picked row by clearing.md rule 10.6e: the points of 15.1f are its facts, then the price and materials, the quantity, the reason the button is disabled, and "Buy for 400". On the Orchard section "24 of 24 placed" stands once in the heading, and at the limit the reason stands once under it.
   - f. **Points**, one to three for each item, each a bold word and a short fact. No sentences. Numbers and names come from the engine:

| Section | Row | Points |
|---|---|---|
| Stock | Pen | **Holds** 3 animals of one kind. **Needs** 3 by 3 tiles of free soil |
| Stock | Quibbin | **Eats** 1 a night. **Likes** snowknot, brindlehusk. **Gives** egg, 20 gold |
| Stock | Fennock | **Eats** 2 a night. **Likes** dewbulb, snowknot. **Gives** floss, 40 gold |
| Stock | Lumbrel | **Eats** 3 a night. **Likes** sunpod, brindlehusk. **Gives** cream, 70 gold |
| Stock | Feed mix | **Feeds** any animal, 1 serving each |
| Orchard | Veilpear sapling (the others alike) | **Grows** 4 nights. **Fruits** spring, summer, every 3 nights. **Sells for** 60 gold |
| Yard | Rich compost | **Next crop** double luck for rarity. **Lasts** one crop |
| Yard | Quick compost | **Next crop** ripe one day sooner. **Lasts** one crop |
| Yard | Rail fence | **Blocks** the way for farmers. **Joins** other fences and gates |
| Yard | Field gate | **Opens** for every farmer by itself |
| Yard | Paving slab | **Only** for looks |

   - g. At the limit a pen or sapling can still be picked and read, but its button is disabled, with the text of `limitReached`.
2. **Use** (Space) places, moves in, feeds and composts. With a pen in hand all 9 tiles are highlighted; with one that is not free, or when the pen would cut the farm in two, all show the out-of-reach outline.
3. **Interact** (E) on a pen or tree: context action `collect` when something waits, else `tend` when an animal is untended, else `none`. They look at the target only and come after `harvest`.
   - a. **Hints**: "E: Collect", "E: Tend the Quibbin (2 of 3)". The first number is the animal's place in the pen, which is also its row on the stock card, and the second is how many live there. So "2 of 3" means that this press tends the second animal, not that two are done. With one animal the brackets are left out.
   - b. **Two keys at once.** On a pen or tree the action line shows both keys when both would work now: E first, then Space for the item in hand, side by side from 900 px of width and one under the other below that. Neither wins, because they are different keys. A key that would be refused is not shown; pressing it still gives its message. When neither works, there is no action line on a pen, and the card says the rest.
   - c. Texts for Space on a pen: "Add 8 feed mix", "Add 2 snowknots" (how many a press would use), "Move in the Quibbin", and those of 15.5.
   - d. A tree says how far it is, because its picture does not: "Veilpear: grown in 4 nights", "Veilpear: fruit in 2 nights", "Veilpear: no fruit until spring".
   - e. The hint for a plot with compost gets a second line, "Rich compost" or "Quick compost". With another compost in hand, Use gives the message of `alreadyComposted`.
   - f. Holding E keeps the existing rule of one send per tile. A held Space lays slabs, fences and compost on each new target tile, but never places a pen, sapling or gate and never moves an animal in.
4. **Stock card.** As in `stock-ui/`, **variant C "Stock card"** (`screens/C-1280-field.png`, `C-800-field.png`, `C-1280-states.png`).
   - a. **When**: while the target (ui.md rule 7.5: the tile the player faces, or the tile in reach under the pointer) is one of a pen's 9 tiles, on play with no overlay open and the local player awake. It appears and goes at once, with no motion. It never takes focus or pointer presses and never pauses the game.
   - b. **What it lists**, from the top: the name, "Quibbin pen"; one row for each animal in the order they moved in; the trough; what the species likes.
   - c. **A row**: the animal at 32 px; its happiness word in bold and the number, "Happy 78"; a bar from 0 to 100 with notches at 30 and 70, where the word changes; then what is next for it. That is the waiting product at 32 px with its rarity marker and the word "Ready", or the name of its rarity above `common`; else a tick and "Tended"; else the brush and "To tend".
   - d. **Trough**: 15 cells in groups of three, then "Trough 6 of 15, 2 nights". The nights are how often it can feed all animals in the pen, rounded down. At 0 nights the line is a `tw-warn`: "Trough 5 of 15, feeds 2 of 3 tonight". Under it: "Likes snowknot, brindlehusk".
   - e. **Empty pen**: the name "Empty pen" and "Move in an animal from the shop." Nothing else.
   - f. **Place, from 900 px of width**: 308 px wide, in the bottom right corner, 16 px from both edges, text 15 px, the last part of a row at its right end.
   - g. **Place, under 900 px**: 206 px wide, 8 px from both edges, text 13 px, the last part of a row under its bar with 16 px pictures, and the action line at most 352 px wide.
   - h. **When there is no room beside the hotbar**: if the card would come closer than 8 px to the in-hand card or hotbar (by the drawn sizes that is from 900 to about 1,250 px, and under about 796 px), it keeps its width and right edge and stands with its lower edge 8 px above the action line's place. It never covers the hotbar, the action line or the status strip.
   - i. The drawn extras "Today: 5 of 9 animals tended" and "Waiting in pens now: 2" are **left out**. They stood on the board, not on this card, and the brushes and products on the canvas already say which pen needs a visit.
   - j. The slates over the animals and the six trough levels of variant A are not used.
5. **Hoe on a fixture**: "Lift pen", "Dig up Veilpear (starts again as a sapling)", "Crate the Quibbin (happiness is lost)". A pen with servings, a pen with animals and a tree past day 0 ask once before the intent is sent, with the existing confirm dialog. The engine does not ask.
6. **On the canvas**: each animal has at most **one mark**: its waiting product with its rarity marker, else the brush while it is untended. The bowl shows once for each pen while the trough cannot feed all its animals tonight, also on the pen the player faces.
   - a. **Marks never overlap.** The marks of a pen stand in three fixed columns, 16 px each, in the order the animals moved in, left to right, on rows -7 to 8 of the pen. The bowl stands alone in the middle above them, on rows -23 to -8. So the marks read in the same order as the rows of the stock card.
   - b. Marks hop slowly, by 1 px, and stand still with reduced motion. Animals take small steps in the pen (rule 14.6), never in step with each other; with reduced motion they stand.
7. **Day summary** gains one line when `unfed` is above 0, as the **first** line: "2 animals went hungry. Fill the trough." It is the one line that asks for something. Products and fruit appear in the shipping lines like crops. Collecting `epic` or better shows the toast of almanac.md rule 15.12.
8. **Quest board**: a sixth card, same style, in the right half of the last row. The fifth, which fills that row today, takes the left half. The others keep their places.
9. **Co-op notices** use the purchase line that exists. Tending and feeding are not announced.
10. **How to play** gets sections "Animals", "Orchard", "Compost" and "Fences and gates", with numbers from the constants and the happiness table. On a farm with `rarity` `off` rich compost and the luck column are left out.
11. **Sounds** come from the ones that exist: `soil` for `placed`, `lifted` and `composted`, `thud` for `fed`, `seed` for `tended`, `pick` or `shine` for `collected`. No animal voices.
12. **Map panel**: one mark for each kind, in the style of clearing.md's map: pens, trees (ripe ones brighter), fences, gates and slabs. Pens in bark-light. A rail fence is drawn and named as the map's own Fence. A field gate is a full tile: `straw` with its top right pixel in `bark-light` (pattern `0100`). Trees in leaf-light, ripe ones in sun, slabs in stone-light, each with its own shape and named in the legend.
13. **Messages**: `limitReached` "The farm has all of these it can hold." `penFull` "This pen is full." `troughFull` "The trough is full." `nothingToTend` "Nothing to tend here now." `alreadyComposted` "This soil has compost already." `cutsOff` (clearing.md) now reads "That would close off part of the farm. Leave a gap or gate." In a pen, `wrongItem` reads "That does not belong in this pen." `occupied` with the hoe on a pen reads "Tended today. It can be crated tomorrow." when the last animal was tended today, also when its product waits, else "Collect what is waiting first."
14. "Ship all produce" (clearing.md rule 7.2) also ships products and fruit, and it ships crops kept as feed. Its button text does not change; feed is kept in a chest.
15. Every state above has words. No meaning rests on colour or motion alone.

## Balance model

Paper numbers, worked out with the engine's rarity table (`normal`) and bought feed. No play behind them.

| | Average product, Content / Happy / Thriving | Net per day after feed | Crate paid back | Net in the first 28 days |
|---|---|---|---|---|
| Quibbin | 27 / 34 / 41 | 15 / 22 / 29 | 9 days | 714 |
| Fennock | 54 / 68 / 82 | 30 / 44 / 58 | 11 days | 1,428 |
| Lumbrel | 94 / 119 / 143 | 58 / 83 / 107 | 12 days | 2,666 |

- "Net in the first 28 days" starts at 22 happiness, counts daily care, and leaves out the crate and the pen.
- A full pen costs 4 energy a day, plus 1 for each filling: a trough lasts 5, 2 or 1 nights for three quibbins, fennocks or lumbrels.
- Four full lumbrel pens cost 12,400 gold, 160 wood and 80 stone, and end near 1,280 gold a day for 20 energy. That is the ceiling of this update for animals. It is meant for a farm that already has every upgrade.
- A tree brings about 377, 503 or 629 gold a year for its 14 fruiting days, for 1 energy a pick. It pays back in a bit under a year. 24 trees, 8 of each, cost 9,600 and bring about 12,000 a year.
- Compost costs 10 gold, 4 fibre and 1 energy. Rich returns 17 to 208 gold, quick about 16 to 100 (rule 7.7).
- Materials: a `light` map holds about 1,420 wood, 1,240 stone and 980 fibre, and update 1 spends about 180, 70 and 80 of them. Four pens take 160 wood and 80 stone. The rest is enough for some 540 fences, 550 slabs and 225 uses of compost, plus about 1.6 weeds a night. So compost is for good crops, not for every plot.
- Compare the almanac's model: about 6,800 gold in the first year for a solo player without upgrades. A first quibbin pen (850 gold with three crates) fits late in that first summer.

## Acceptance criteria

Engine:

- SK-AC-1 [unit] A version 3 save loads with rule 11.3's values and keeps the rest. Every invalid field of rule 11.4 gives null. A version 4 round trip with every fixture is equal.
- SK-AC-2 [unit] The pen covers the 9 tiles of rule 2.1 for each facing. It is refused with `cannotPlace` when one tile is path, water, a channel, a chest, another fixture, off the map or claimed by an awake or sleeping player, with `overgrown` when one holds an object, and with `occupied` when one holds a live or withered crop. No weed comes back within `REGROW_GAP` of a fixture. A refusal changes nothing.
- SK-AC-3 [unit] Pens, trees and rail fences stop a step at every speed, also when running; gates and slabs do not. Prediction gives the engine's result beside each.
- SK-AC-4 [unit] A 5th pen and a 25th tree give `limitReached`; after lifting one, the next is accepted.
- SK-AC-5 [unit] Lifting returns the item, costs 1 energy and leaves no plot. With a full bag: `inventoryFull`. A pen with 2 animals needs three lifts. An animal with a product, an animal tended today and a ripe tree give `occupied`.
- SK-AC-6 [unit] A crate moves in at 22 happiness. Another species gives `wrongItem`, a 4th animal `penFull`, bare soil `cannotPlace`. An emptied pen takes any species.
- SK-AC-7 [unit] With 9 servings, a stack of 5 liked crops puts in 1 and keeps 4; with 11 it gives `troughFull`; feed mix then puts in 4. A rare crop, a crop the species does not like, and an empty pen give `wrongItem`. Produce on soil is still `notUsable`.
- SK-AC-8 [unit] `tend` takes the animals in order, costs 1 energy each, and the 4th press on a pen of 3 gives `nothingToTend`. The next morning all can be tended again.
- SK-AC-9 [unit] Happiness changes by 8, -2 and -20 (user decision, 2026-12-26) as in rule 4.4 and never leaves 0 to 100. From 22 with daily care it is 30 after 1 night, 70 after 6 and 100 after 10.
- SK-AC-10 [unit] With 5 servings and 3 fennocks, the first two eat, the third does not, 1 serving is left, and `unfed` is 1.
- SK-AC-11 [unit] An unfed animal makes no product, and after 100 unfed nights it is still there with happiness 0. Four good nights later it produces.
- SK-AC-12 [unit] An animal ending the night at 29 makes nothing, at 30 one product. A product that waits is not replaced or rolled again.
- SK-AC-13 [unit] Rule 4.7's vector at happiness 30, 70 and 100. With `rarity` `off` every product is `common`. With `lucky` and Thriving, the luck is `MAX_LUCK`.
- SK-AC-14 [unit] Collecting three products costs 1 energy and emits three events. A mythic gives 3 items. With room for one of two, one stays. `state.rng` is unchanged by collecting and picking.
- SK-AC-15 [unit] A sapling set on spring 1 is grown after 4 nights (user decision, 2026-12-26). A veilpear is then ripe after 7, and a rustquince after 10, because it waits for summer. A veilpear set on summer 5 gains no fruit day in autumn or winter, and goes on from the same number in spring.
- SK-AC-16 [unit] No season change withers a tree or drops its fruit. Picking sets `days` to 4 (user decision, 2026-12-26) and the tree is ripe again after 3 nights in season.
- SK-AC-17 [unit] On a plot with rich compost a draw of 279 ripens `rare`, and without compost `common`; the compost is gone after either roll. It is still there after an unwatered night, a withering and a hoe. With a charmwort the factor is 4.
- SK-AC-18 [unit] A hastebloom that ripens a neighbour with rich compost, and an echopod on rich compost, use it up once.
- SK-AC-19 [unit] Rich compost is `notInStock` with `rarity` `off`, and quick compost can be bought there. Each is `notTilled` on soil and `alreadyComposted` on a plot that has either kind. Both work on a wild crop as on a shop crop.
- SK-AC-20 [unit] Gates and slabs change nothing but their tile: the same log with and without them gives equal gold, crops, energy and positions, also when players walk over both.
- SK-AC-21 [unit] For 1,000 seeds, orders 0 to 4 are the same with 0 and with 12 animals. Rule 10.5's vector holds. For every setting, season length and animal count, `amount` is at most `animals * seasonDays`.
- SK-AC-22 [unit] `tend` and `collect` orders count and pay once. Fruit does not count. With six orders, five done give no ribbon and the sixth gives one. Animals bought in mid-season change the board only at the next season.
- SK-AC-23 [unit] `tended` and `collected` count for the right player and reset on time. Fruit and products leave `harvested` and the `harvest` order alone. Both sell from the bin, with rarity.
- SK-AC-24 [unit] Day-end order: a tree that ripens on a season's last night uses that night's day index, and the season's last `tend` still counts for the old board.
- SK-AC-25 [unit] Replay of a log with every new action gives equal states and events, in one call or in chunks. `hashState` changes when one animal's happiness changes.
- SK-AC-26 [unit] Every fixture item is bought for its gold and materials together; short of gold is `notEnoughGold`, short of materials `notEnoughItems`, and nothing changes. With `overgrowth` `off` gold alone is enough.
- SK-AC-27 [unit] The model of the balance table: a scripted quibbin, fennock and lumbrel, averaged over 1,000 seeds, stay within 5 % of the table's net for 28 days.

Protocol and server:

- SK-AC-28 [unit] `tend` parses at its limits and is refused one step past them. The state round trip holds with every new field, a second apply changes nothing, and a lifted fixture's key is gone.
- SK-AC-29 [unit] The biggest legal farm of clearing.md, with 4 full pens, 24 ripe trees, compost on every plot and a fence or gate on every other free soil tile, is under `MAX_SAVE_CHARS`.
- SK-AC-30 [server test] Two clients: one places a pen, the other cannot walk through it; both tend the last untended animal at once, and one is refused; a client of the version before is refused with `ERR.version`.

Interface:

- SK-AC-31 [unit] Context action on a pen is `collect`, then `tend`, then `none`. A held hoe never lifts a fixture. The confirm of rule 15.5 is asked exactly in its three cases.
- SK-AC-32 [unit] The bowl shows exactly when tonight's trough leaves an animal unfed. Reduced motion gives no moving animal or mark.
- SK-AC-33 [playtest, `farm/stock-save.mjs`] A version 3 save opens, plays a day and reloads as version 4 with the same gold, plots and bag.
- SK-AC-34 [playtest, `farm/pens.mjs`] Keyboard only: buy and place a pen, move in a quibbin, feed, tend, sleep, collect, ship, and see the gold. Skip a feed and see the hungry line. Reload and find it kept.
- SK-AC-35 [playtest, `farm/orchard.mjs`] Plant a sapling, reach ripe on a DEV seed, pick, reload; the fruit is back after 3 nights.
- SK-AC-36 [playtest, `farm/compost.mjs`] Buy compost with fibre, use it, and see its overlay go when the crop ripens. Use quick compost on a second plot planted the same day: it is ripe one morning sooner. On a `rarity` `off` farm only the row of rich compost is missing.
- SK-AC-37 [playtest, `farm/decor.mjs`] Fence a small field: the last fence is refused with its message, a gate there is accepted. Push against the fence and stay; walk through the gate and see it open and close; walk over slabs; lift all three.
- SK-AC-38 [playtest, `farm/stock-orders.mjs`] A co-op farm with animals shows six cards on both screens; two players finish the sixth together; the recap credits the one who tended.
- SK-AC-39 [check] Typecheck, lint, all tests, the bake check and the build pass, the name search on `docs/` finds nothing, and all older farm playtests and the four account playtests still pass.

Added with the design choices of 2026-12-25:

- SK-AC-40 [unit] `cutsOff` gives the vectors of rule 1.12c. A pen, a tree, a rail fence and a chest are each refused when they would close the last gap, and change nothing. With a gate in the ring the last fence is accepted. CL-AC-58 holds with every kind of fixture in its random sequences.
- SK-AC-41 [unit] With quick compost a dewbulb watered daily is ripe after 2 nights in place of 3, and the compost is gone after the first. A crop one day from ripe ripens as usual and leaves it in the soil. After a storm, the crop gains 2 days and 1 more, never past ripe. A dry night, a withering and a hoe leave it. A crop it ripens rolls its rarity with that night's index. A hastebloom beside it uses it up once.
- SK-AC-42 [unit] A fence draws an arm exactly toward each fence or gate beside it. A gate is `v` or `h` by rule 14.5b, open exactly while a present player claims its tile or stands on part of it, and closed again after.
- SK-AC-43 [unit] The model of the stock card gives the rows, words, numbers, next step, nights and warning of rule 15.4 for: a mixed pen, a waiting rare product, a trough for two of three, an empty trough, one animal, and an empty pen. It is null when the target is no pen or an overlay is open.
- SK-AC-44 [unit] On a pen with an untended animal and feed in hand the hint holds E and then Space; with a full trough only E; with all tended and feed that fits only Space; with neither, none. The number in "(2 of 3)" is the row that `tend` changes.
- SK-AC-45 [unit] The shop lists each of the 13 rows of rule 15.1f once, in its section, and the ticket shows those points, built from the constants. The tabs are Seeds, Packs, Storage, Stock, Upgrades; Animals, Orchard and Yard stand once each in the index of the Stock tab. The keys of 15.1d move and open; Tab leaves the index for the rows of the open section.
- SK-AC-46 [unit] In the pen, for every species, frame and step, no animal pixel is below row 34 and no visible trough pixel is in rows 40 to 47. The boxes of all marks of a pen are apart from each other. The three crate icons, the two compost overlays, and fence, open gate and closed gate have different alpha masks.
- SK-AC-47 [playtest, `farm/pens.mjs`] At 1280x720, 1000x720, 800x700 and 700x700 the stock card covers neither the hotbar, the action line nor the status strip, and goes when the player turns away.

SK-AC-33 to 38 also need screenshots at 1440x900 and 800x700, and 0 console errors.

## Task breakdown

One stacked PR per row, each able to ship alone. Agents and models as in the ownership table of [PLAN.md](PLAN.md).

| PR | Content | Covers | Playtest script |
|---|---|---|---|
| **0. Base** | Types, constants, save 4, `isProduceId`, fixtures in the blocking test and prediction, schema, codes, versions, all art. Nothing new in the shop | SK-AC-1, 3, 28, 29, 33, 46 | `farm/stock-save.mjs` |
| **1. Pens** | New engine file `stock.ts`: pens, crates, feed, tend, collect, night step; clearing.md's `cutsOff` for fixtures; the shop's Stock tab with its index and first section, canvas, stock card, two-key hints, summary line | SK-AC-2, 4 to 14, 26, 27, 30 to 32, 34, 40, 43 to 45, 47 | `farm/pens.mjs` |
| **2. Orchard** | New engine file `orchard.ts`: saplings, growth, fruit, picking; Orchard section, canvas, tree hints | SK-AC-15, 16, 35, the tree parts of 4, 5, 24 | `farm/orchard.mjs` |
| **3. Compost** | Both composts: `growCrop`, Yard section, soil overlays, hints | SK-AC-17 to 19, 36, 41 | `farm/compost.mjs` |
| **4. Fences and paving** | Fences, gates and slabs, shop rows, joined drawing, gate frames | SK-AC-20, 37, 42, the fence parts of 3 and 40 | `farm/decor.mjs` |
| **5. Orders and recap** | Sixth order, two tallies, board card, recap lines, price pass, design critique, full run | SK-AC-21 to 25, 38, 39 | `farm/stock-orders.mjs` |

SK-AC-25 grows with each PR: a PR that adds an action adds it to the replay log. SK-AC-45 grows with each section in the same way. Until PR 5, `orders.animals` stays 0. Add pointers to this spec in the specs it amends when the build starts.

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

Quibbin egg, Fennock floss, Lumbrel cream, feed mix, rich compost, quick compost, rail fence, field gate and paving slab are plain words after these names: not checked.

## Assumptions

1. A pen blocks all of its 9 tiles and is worked from outside. So animals need no position, collision or path finding in the engine.
2. One pen, one species. It keeps feeding to one number.
3. All species produce daily. They differ in price, appetite and value, not in timing.
4. Feeding from the bag of the player who feeds. No silo and no automatic feeding.
5. The choice of compost is two items, not one item with a question (rule 7.1). Both cost the same, and a plot takes one of them.
6. A gate is always walkable and only looks open or closed. A state that players switch would need a new intent, a sync field and a rule for who may close it.
7. Trees grow for 4 nights (user decision, 2026-12-26) in 14-day seasons too, as crops do not slow down there either.
8. Happiness is lost when an animal is crated. Otherwise crates would need a value per item.
9. No new world setting. `rarity` and `orders` already cover what this update adds.
10. The hoe lifts every fixture, as it lifts channels. No new tool.
11. The low rail is renamed "Rail fence" and redrawn at full height, because a knee-high rail that blocks would look wrong.
12. The gate costs 20 gold and 4 wood, four fences' gold and two fences' wood.
13. The connection rule covers trees, pens and chests too, not only fences: any of them could close the last gap. The chest ships first, so the rule itself stands in clearing.md rule 6.8.
14. Overgrowth counts as open there. Otherwise a fence could be refused because of a weed that is gone tomorrow.
15. The action line shows two keys at once for pens and trees only.
16. The user chose no design for the sixth order card, the hungry line and the guide page. They follow the recommendation of the UI set: the card of its variant A, the line of its variant B, and guide sections in today's style.

## Out of scope

Breeding, young animals, animal names, petting scenes, sickness, death, selling animals back, animals that roam or follow, riding, buildings and interiors, automatic feeders and collectors, gates that can be locked or shut, fences that hold animals, fences on paths, joining the map's own fence, more decor kinds, both composts on one plot, leafless trees, a list of all pens in one place, felling orchard trees for wood, processing of products (update 3), skills and perks (update 4), new sounds.

## Risks

- **clearing.md is itself a draft.** D2, D4, D5 and D6 touch the base PR most if it changes.
- `ProduceId` no longer equals `CropId`. Every place that reads one as the other must be found; the compiler finds most, but not a guard used on a string.
- Blocking pens and trees in co-op: a player can build where another wants to walk. Any player can lift any fixture, which is also how a careless guest can crate a friend's animal. The confirm is the only guard.
- Four lumbrel pens may outrun every other income until update 3 brings something to spend it on. `MAX_PENS` and the product prices are the two numbers to turn.
- The shop gains one tab with 13 rows; the section index keeps each section short. The bag gains 19 kinds of item.
- Lots of plots with compost add up in the save. SK-AC-29 is the guard; by estimate this update adds 92,000 characters to clearing.md's 610,000, so about 702,000 against 917,504 allowed. If it fails, the limit also stands in `firestore.rules`, so raising it is the main session's decision.
- 32x32 canopies in a tight orchard hide what stands behind them. Check on the canvas that a player between two rows can be seen.
- **Not yet drawn**, so no one has seen it: the rail fence and gate; the crates with A's animals; the Fennock's new mane; quick compost, soil and icon; the trough on A's front rail and the animals' places round it; B's section index and rows inside the Stock tab of clearing.md's shelf, with C's points on the ticket, at both sizes (at 800x700 the rows have only about 340 px); a Yard section of five rows; the stock card raised above the hotbar (15.4h) and with A's animals; the marks in three columns. Check each on the canvas in its PR.
- A section of five rows under the tabs may scroll, most likely at 800x700. clearing.md's own four tabs do not.
- **Laying fences is one press a tile on foot.** A fence blocks the way in front, so a held Space cannot lay a row while walking; with the pointer it can. If that is tiring in play, look at it again.
- The connection rule also refuses harmless places, such as the narrow strip beside the house. The message must say why.
- The stock card shows only the pen the player faces. Which pen needs a visit must be read from the marks, so they have to be clear at 2x.

## Open questions for the user

None. Answered by the user on 2026-12-25:

1. **Materials on `off` farms**: gold alone, as clearing.md rule 5.4 now says for its chest and tools too.
2. **Rails**: a fence that blocks, with a gate (rules 1.12 and 8).
3. **Limits**: 4 pens and 24 trees stay.
4. **Compost**: the player chooses between rarity and one day faster (rule 7).
5. **Sprites**: animals, pens and trees from variant A "Field Guide"; crates from B "Market Stamp" with A's animals.
6. **Interface**: reading a pen from variant C "Stock card"; the shop from B "Tied tag" with its section index and C's point form. How that joins the shop's tabs (rule 15.1) was settled here, not by the user.
