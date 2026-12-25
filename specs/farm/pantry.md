# Pond and pantry update spec (Tillwick): fishing, processing machines

Status: draft, not signed off. No code before the user signs off this file and its change to the frozen [`types.ts`](../../src/farm/engine/types.ts) (rule 9). Roadmap: [roadmap.md](roadmap.md), update 3. Tasks: [PLAN.md](PLAN.md) phase 12.

## Purpose

After "Clearing" and "Stock" a farm has land, materials and animals, but the ponds only feed channels and a rich farm runs out of things to buy. This update adds:

1. **Fishing**: a rod, a short timing game and ten fish.
2. **Processing**: four machines that turn one item into one dearer item while the farm goes on.
3. **Two order kinds** and two recap lines for this work.

## Scope

Engine, protocol, farm server, net client, renderer, UI, art and playtests of Tillwick. It amends [game.md](game.md), [sync.md](sync.md), [ui.md](ui.md), [art.md](art.md), [almanac.md](almanac.md), [clearing.md](clearing.md) and [stock.md](stock.md). **Where they differ, this spec wins.** Everything it does not mention stays as it is.

## Depends on

Checked against the drafts of 2026-12-25. None is signed off. If one changes, check these rows again.

| From | What this spec uses |
|---|---|
| [clearing.md](clearing.md) | The 96 x 64 map with two ponds; `HOME_W`; blocking (its rule 3.8); `MaterialId`, `takeMaterials` and `notEnoughItems` at the counter (5); tools cannot be stored (6.7); `overgrown`; "Ship all produce" and `sortBag` (7); the sound table (8); the map panel (9); prediction fields (12.6); save 3 |
| [stock.md](stock.md) | Fixtures: free soil, placing, lifting, `ENERGY_PLACE`, `limitReached`, prices without materials when `overgrowth` is `off` (its rule 1); `StockProductId`, `TreeId` and the guard `isProduceId` (5); `harvest` as the intent that takes things out, and the context action `collect` (4.3, 15.3); the day end (9); the sixth order and `orders.animals` (10); events `placed`, `lifted` and `collected`; save 4; protocol 45 and 46; item codes up to 50; 331 ids and 434 frames |
| [ledger.md](ledger.md) (comes after this update) | Nothing. It reads the tallies `fished` and `made`, the tables `FISH` and `MACHINES`, `rarityAt` and `readyAt` from here |

## Definitions

| Term | Meaning |
|---|---|
| line | A player's cast that is still in the water (rule 1.4) |
| bite | The moment a fish pulls: the line's `biteAt` |
| hits | 0 to 3: how many ripples of the mini-game the player met (rule 3) |
| home pond, far pond | The water tiles with x < `HOME_W`; all other water tiles |
| raw item | A crop's produce, orchard fruit, an animal product of stock.md, or a fish |
| product | What a machine makes from one raw item. The animal products of stock.md are raw items here |
| load | The raw item in a machine and the minute it is done |
| farm minute | Rule 5.1: game minutes since the farm began, nights included |
| day index | As in almanac.md |

## Rules

### 1. Casting

1. **The rod** is a tool, id `withyRod`, "Withy rod" (withy: a willow shoot). The counter sells it all year for `ROD_PRICE` = 400 gold through `buy`. It is not in the starter bag. A player whose bag holds one, or who asks for more than one, is refused with `alreadyOwned`: a tool cannot be shipped or stored, so a second one would never leave the bag. The check stands before `notEnoughGold`.
2. **`cast { tx, ty }`** throws the line. It is valid on a `water` tile in reach, with the rod in the selected slot. Checks, in order: `unknownPlayer`, `asleep`, `outOfReach`, `noItem`, `notUsable` (the selected item is not the rod), `notWater`, `lineOut` (a line is already out), `noEnergy`, `inventoryFull` (no empty bag slot). The last check does not look at the fish, so it never tells what will bite.
3. **Effect.** Energy falls by `ENERGY_CAST` = 6. The held move vector is cleared, as for `sleep`; a step in progress finishes. The record's `casts` goes up by 1, at most `MAX_CASTS` = 999. The line goes out and `lineCast` is emitted. The energy is spent whether or not a fish is caught.
4. **State.** `Player.line` is `{ tx, ty, biteAt }` or null. `biteAt` is a value of `clockMs`: `clockMs + BITE_MIN_MS + TICK_MS * nextInt(BITE_STEPS)`, the first draw of rule 4.1. So a bite comes 3.00 to 9.00 s after the cast. A `biteAt` at or past the end of the day never comes.
5. **The line comes in**, with no catch, no event and no energy back, when the player's `move` with a direction, `selectSlot`, `moveItem` or `sleep` is applied, when they leave, and at every day end. A `move` (0,0) does not end it. Any other intent leaves it alone.
6. `useItem` with the rod is always `notUsable`; the UI sends `cast` in its place (rule 7.1). Any number of players may fish the same tile.

### 2. Reeling in

1. **`reel { hits }`**, `hits` an integer 0 to 3, ends the line. `isIntent` refuses any other value. Checks, in order: `unknownPlayer`, `asleep`, `noLine`, then `noBite` when `hits` is above 0 and `clockMs < biteAt + REEL_MIN_MS`. A refused `reel` leaves the line out.
2. **Result.** The line becomes null. There is **no fish** when `hits` is 0, when `clockMs > biteAt + REEL_MAX_MS`, or when the fish does not fit in the bag. Else the fish of rule 4 goes into the bag by game.md rule 12.3, and the tally `fished` and the `catch` order go up by 1.
3. `reeled { playerId, tx, ty, fish, rarity? }` is emitted in both cases, with `fish` null for none. It always is one fish: `RARITY_YIELD`, the harvest bonus and bright days do not apply.
4. **What the engine trusts.** The mini-game runs in the page, so `hits` is the player's own word. The bounds are:
   - a. 3 is the most that can be claimed, and an honest player can reach it. So a changed page gains nothing beyond perfect play.
   - b. `REEL_MIN_MS` = 2500 stops a page from skipping the game; a real game ends 2500 ms after the bite at the earliest, when the third ring's turn begins (rule 3.2). Each catch also costs its energy and its wait.
   - c. The page never sends a fish, a rarity or a time. The server stamps the intent, as for every other.
   - d. A changed page could work out the catch from the seed. That is accepted, as for rarity (almanac.md rule 15.3).
5. `REEL_MAX_MS` = 8000 leaves room for a slow connection. The engine does nothing at that moment by itself; the late `reel` just finds no fish.

### 3. The mini-game (UI, `src/farm/ui/session/fishing.ts`, pure)

1. **Three ripples.** At the bite the float dips. Then `RIPPLES` = 3 rings close in on the float, one after the other. Ring `i` (1 to 3) touches it at `i * RIPPLE_MS` after the bite, that is 1.0, 2.0 and 3.0 s.
2. **Press as the ring touches the float.** A press within `RIPPLE_HIT_MS` = 150 of the touch is a hit. The first press in a ring's turn counts and uses the ring up, early or late. A turn runs from halfway between the touch before it (the bite, for ring 1) and its own, to halfway to the next. A press before the first turn does nothing.
3. **Three hits, three outcomes.** After the third ring is used up, or when its window has passed, the page sends one `reel { hits }`:

| Hits | Result | Text |
|---|---|---|
| 0 | It gets away | "It got away." |
| 1 | A common fish | "You caught a Siltwink." |
| 2 | A fish with the farm's normal rare chances | as above, with the rarity |
| 3 | A fish with twice the rare chances | "Clean catch!" before it |

   So one good press lands a fish. Skill adds luck, and never decides which kind bites.
4. **Its clock** is the sum of frame times since the first frame whose synced `clockMs` had reached `biteAt`. It stops while a solo game is paused. The page always starts it at or after the engine's bite, so an honest `reel` is never too early. Opening an overlay in co-op does not stop it; the rings go by unmet.
5. **Keyboard.** Space (`use`) does everything: cast, then the three presses. Only a fresh press counts, never a held or repeated one. A left click on the canvas does the same as Space. A press before the bite does nothing, so nobody loses a cast to impatience; the hint says "Wait for a tug. Walk away to pull in the line."
6. **Reduced motion.** No ring moves and the float does not dip. Three lamps stand over the float. Lamp `i` lights with the word "Now" for `RIPPLE_CALM_MS` = 300 on each side of the same touch, and a press while it is lit is a hit. The rest is the same. The window is twice as wide, because no movement tells when it will come.
7. Never by colour or sound alone: a hit ring shows a tick, a missed one a gap, and the hint line counts "1 of 3".
8. Nothing flashes. A ring is one soft line that shrinks.

### 4. The catch

1. **Draws.** `catchOf` starts `stream(seed, dayIndex * CAST_STRIDE + casts - 1, (FISH_SALT ^ fnv(playerId)) >>> 0)`, with `casts` after rule 1.3 and `fnv` the 32-bit number behind game.md rule 18.4. It draws in this order: the bite step (rule 1.4), the fish, the rarity. `cast` uses the first; `reel` runs the same stream again and uses the other two. So nothing about the catch is stored or sent early.
2. So a catch depends on the seed, the day, the player and which cast of the day it was. It never touches `state.rng`. `casts` is saved, so loading a save again does not give a new draw.
3. **Which fish.** Take the rows of the table that fit the season, the day's weather, the time band of `biteAt` and the pond of the line's tile. `r = nextInt(sum of their weights)`; the first row whose running total is above `r` bites.

| Id | Name | Seasons | Weather | Time | Pond | Weight | Price |
|---|---|---|---|---|---|---|---|
| `siltwink` | Siltwink | all | any | any | both | 40 | 12 |
| `reedmump` | Reedmump | spring, summer | any | any | home | 30 | 18 |
| `dapplegill` | Dapplegill | summer, autumn | any | day | both | 30 | 20 |
| `rainskit` | Rainskit | spring, summer, autumn | rain, storm | any | both | 25 | 35 |
| `sunflick` | Sunflick | all | bright | day | both | 20 | 40 |
| `murkwhisk` | Murkwhisk | autumn, winter | any | night | both | 25 | 30 |
| `frostnib` | Frostnib | winter | any | any | both | 30 | 26 |
| `wickfin` | Wickfin | all | any | night | far | 15 | 45 |
| `stormlug` | Stormlug | spring, summer, autumn | storm | any | far | 10 | 90 |
| `moonladle` | Moonladle | autumn, winter | clear, frost | night | far | 4 | 160 |

4. **Time.** Day is 06:00 to 17:59, night 18:00 to 01:59 (`DUSK_MINUTE` = 1080). A cast at 17:58 can bite at night.
5. The siltwink fits every row, so the list is never empty. With weather `off` the rain, storm and bright fish never bite; `gentle` has no frost, and the moonladle still bites on clear nights.
6. **Rarity.** `r = nextInt(1000)` against the limits of almanac.md rule 15.2, with luck `settingsLuck(settings) * HIT_LUCK[hits]`, at most `MAX_LUCK`. `HIT_LUCK` is 0, 0, 1, 2 for 0 to 3 hits. The threshold part of `rollRarity` becomes one shared function, `rarityAt(r, luck)`. With `rarity` `off` every fish is common.
7. A fish stacks, sells, ships and counts for `bigDay` like any produce, by item and rarity. `sellPrice` uses `RARITY_PRICE_PERCENT`. It does not count for the `harvest` order.
8. Vectors, seed 1, player id `'p1'`, spring day 1 (day index 0, clear), home pond, by day:

| Cast | Bite after | Fish | Rarity draw | 1 hit | 2 hits | 3 hits |
|---|---|---|---|---|---|---|
| 1 | 3980 ms | siltwink | 326 | common | common | rare |
| 2 | 4100 ms | reedmump | 592 | common | common | common |
| 3 | 3840 ms | siltwink | 80 | common | rare | epic |
| 4 | 3270 ms | siltwink | 547 | common | common | common |

### 5. Machine time

1. `farmMinute(state) = dayIndex * MINUTES_PER_HOUR * HOURS_PER_DAY + floor(clockMs / msPerGameMinute(settings))`. It counts from 06:00 of the first day and includes the night: 06:00 of the next day is always 1440 more, however early the farm went to sleep.
2. A load holds `readyAt`, a farm minute. It is **done** when `farmMinute(state) >= readyAt`. Nothing runs per tick and the day end has no step for machines. So machines work on through sleep, through a forced day end and through the hours from 02:00 to 06:00.
3. A day end takes nothing out and ships nothing. A done product waits in its machine for ever.
4. A farm that is closed stands still, as today: no time passes, and no product is made.
5. **Last year.** After winter of `MAX_YEAR` the date goes back one year (game.md rule 17.6b). At that one day end every load's `readyAt` becomes the new farm minute, so all are done.
6. Example, default settings: a load of 720 minutes made on day index 3 at 20:00 (farm minute 5160) is done at 5880. The next morning is 5760, so it is done at 08:00. A load of 360 minutes is done that morning.

### 6. The machines

1. Four kinds. `MACHINES` holds the table:

| Item id | Name | Takes | Gives | Time | Factor | Price each | Materials |
|---|---|---|---|---|---|---|---|
| `pulpPress` | Pulp press | Any crop or orchard fruit | "Dewbulb cordial" | 360 min (6 h) | 140 % | 1200 | 30 wood, 10 stone |
| `sunRack` | Sun rack | Any crop or orchard fruit | "Dried Dewbulb" | 720 min (12 h) | 170 % | 1500 | 40 wood |
| `paddleChurn` | Paddle churn | Any animal product | "Quibbin custard", "Fennock felt", "Lumbrel butter" | 360 min (6 h) | 160 % | 1000 | 30 wood, 5 stone |
| `emberBox` | Ember box | Any fish | "Smoked Siltwink" | 480 min (8 h) | 200 % | 800 | 10 wood, 40 stone |

   The rack makes more of each item, the press makes more items a day.
2. **Buying.** The counter sells them all year through `buy`, with materials by clearing.md rule 5, or for gold alone on a farm without overgrowth (stock.md rule 1.10). They stack in the bag, have no rarity and cannot be shipped. A chest holds them like any item that is no tool.
3. **Placing.** A machine is a one-tile fixture and follows stock.md rule 1: Use on free soil, never on path. Checks after `noItem`: `overgrown`, `cannotPlace`, `occupied` (a crop), `limitReached`, `noEnergy`. Cost `ENERGY_PLACE`. An empty plot is removed. It blocks walking like a tree or pen, stays through every season, and keeps weeds away like every fixture. It emits `placed`.
4. **Limit.** A farm has at most `MAX_MACHINES` = 4 placed of each kind, so 16. Only placed ones count; machines in bags and chests do not. One more is refused with `limitReached`.
5. **Loading.** `useItem` on a machine with a raw item in the selected slot puts **one** in. Checks after `noItem`: `wrongItem` (this machine does not take it, or it is no raw item), `machineBusy` (it holds a load, done or not). Seeds and all other items get `wrongItem`; tools except the hoe get `notUsable`. Any rarity is taken. The item leaves the slot, `readyAt = farmMinute + minutes`, and `machineLoaded` is emitted. It costs no energy.
6. **Taking out** uses the existing `harvest { tx, ty }`, as for pens and trees. Checks on a machine, after `outOfReach`: `nothingToHarvest` (it is empty), `notReady`, `inventoryFull`. With a full bag it is refused and **the product stays in the machine**. Any player may take it. There is no bonus draw, and the basket's swath skips machines. It emits `collected` with count 1, and adds 1 to the player's `made` and to the `make` order. It costs **no energy**, unlike a pen: about 40 loads a day at 1 energy each would cost more than they earn.
7. **Lifting** with the hoe follows stock.md rule 1.6: fresh press only, cost `ENERGY_PLACE`, bare untilled soil below, event `lifted`. Checks after `noItem`: `occupied` (a done product: take it out first), `noEnergy`, `inventoryFull`. A **busy** machine goes back to the bag together with its raw item, rarity kept, all or nothing. Only the time is lost, so a wrong load can always be undone. The UI asks once before it lifts a busy one.
8. **Products.** The id is the raw id plus a word: `dewbulbCordial`, `dewbulbDried`, `siltwinkSmoked`, `lumbrelCreamChurned`. Names are built once in `ITEM_NAMES` from the raw name and the pattern of rule 6.1. Only the three churned ones have a name of their own: custard, felt and butter. That makes 43 products.
9. **Price.** The common price is `floor(raw price * factor / 100)`. The product keeps the rarity, and `RARITY_PRICE_PERCENT` applies to that common price, rounded down again. No new roll is made, and nothing doubles.

| Input | Raw | Product |
|---|---|---|
| Dewbulb, common | 50 | cordial 70, dried 85 |
| Dewbulb, epic | 100 | cordial 140, dried 170 |
| Gildplum, mythic | 4,200 | cordial 5,880, dried 7,140 |
| Siltwink, rare | 18 | smoked 36 |
| Lumbrel cream, common | 70 | butter 112 |

10. A product can be shipped and counts for `bigDay`. It cannot go into a machine again, and it does not fill a `deliver` order: those ask for the crop.

### 7. Interface

1. **Fishing.** With the rod in hand, `use` on the target sends `cast`. Hints: "Space: Cast", then rule 3.5's text, then "Press Space as the ring meets the float: 1 of 3". The reach highlight shows on water tiles while the rod is in hand.
2. **Machines have no panel.** The item in hand picks the load:
   - a. A raw item in hand: "Space: Press 1 Dewbulb, ready at 14:20". When it will not be ready before 02:00: "ready tomorrow at 08:00", or "ready by morning" when it is done at 06:00.
   - b. Busy: "Dewbulb cordial, ready at 14:20". Done: "E: Take Dewbulb cordial".
   - c. Empty, with something else in hand: "Pulp press: takes any crop or fruit".
   - d. `contextAction` gives stock.md's `collect` also when the target is a machine that is done. Holding E while walking takes from each machine passed, and holding Space loads each, by ui.md rule 7.9. A held Space never places a machine, and a held hoe never lifts one.
3. **On the canvas.** A busy machine moves in two slow frames; with reduced motion it stands still. A done one shows the product over it, with its rarity marker. So the three states differ by shape.
4. **Co-op.** Everybody sees another player's float, line and dip, but not the rings: the game belongs to the one who fishes. Everybody sees machine states. A fish of `epic` or better shows "Ada caught an epic Wickfin." to all. Loading and taking out show no notice.
5. **Shop.** The rod stands under "Fishing". "Machines" has four rows: name, what it takes, how long, "+40 % value", price, materials, and "2 of 4 placed". At 4 placed, Buy is disabled with "The farm has all it can use." The engine does not refuse that purchase.
6. **Bag.** A raw item's facts line names what machines make of it and at what price. A fish's line says when and where it bites.
7. **Day summary.** After the ship lines, one line when it is so: "3 machines are done." Smoked, dried and pressed goods are ship lines like all others.
8. **How to play** gains "Fishing" (the ten fish with all their conditions, and what 1, 2 and 3 hits do) and "Machines" (the table of rule 6.1). Numbers come from the constants. Odds are never hidden.
9. **Sound** (clearing.md rule 8): `lineCast` plays `pour`; the bite plays a new `tug` (sine 160 to 120 Hz, 90 ms), asked for by the play screen because it is no event; a catch plays `pick`, or `shine` from `epic` up; `machineLoaded` plays `thud`; `placed`, `lifted` and `collected` have their sounds from stock.md rule 15.11.
10. **Map panel**: machines get their own colour and legend line.
11. **Messages:**

| Reason | Message |
|---|---|
| `alreadyOwned` | You already have one. |
| `notWater` | Cast into a pond. |
| `lineOut` | Your line is already in the water. |
| `noLine` | Your line is not in the water. |
| `noBite` | Nothing is biting yet. |
| `machineBusy` | This machine is already full. |
| `notReady` | Not done yet. |

   On an empty machine, `nothingToHarvest` reads "There is nothing to take out." On a machine, `wrongItem` reads "This machine cannot use that." `cannotPlace` with a machine reads "A machine needs free soil." `occupied` when lifting reads "Take out what is done first."

### 8. Orders and recap

1. **Two order kinds**, `catch` ("Catch 8 fish") and `make` ("Make 6 goods in machines"). They count by themselves, like `harvest`: one for each fish landed, one for each product taken out. They ask for any fish and any product, so no order ever waits for one weather or one machine.
2. **They only appear for farms that do this work.** At a season change, when `orders.animals` is set and before the tallies are reset, `orders.extras` is set:
   - a. `catch` is true when the `thisSeason.fished` of all records, absent ones too, add up to more than 0;
   - b. `make` is true when at least `ORDER_MAKE_MACHINES` = 4 machines stand on the farm.
   Both are false on a new and on a migrated farm. They are stored for the same reason as `orders.size`: the board never changes in mid-season.
3. An order that is on goes to the end of the board, after the animal order of stock.md if there is one: `catch`, then `make`. So a board has 5 to 8 cards, and the ribbon needs all of them. `orders.progress` is as long as the board.
4. **Amounts.** `boardOf` draws `nextInt(ORDER_CATCH_SPREAD)` and `nextInt(ORDER_MAKE_SPREAD)` after all its other draws, always both. The animal order's draw comes before them and must also always be made. So no existing board changes.

| Kind | Base | Scaling | Reward |
|---|---|---|---|
| `catch` | `ORDER_CATCH` 8 + 0 to 3 | almanac.md rules 3.3 and 14.3 | `REWARD_PER_CATCH` 15 a fish |
| `make` | `ORDER_MAKE` 6 + 0 to 2 | the same, but always with size 1: the machine limit belongs to the farm | `REWARD_PER_MADE` 40 a product |

5. The largest `make` order (year 5, `hard`) is 36 in 7 days. Four machines of the slowest kind make 2 loads a day each, so 56.
6. Neither kind pays anything back at a season's end, as for `harvest`.
7. **Tallies.** `Tally` gains `fished` (fish landed) and `made` (products taken out of machines). They come last in the "Best at" order: "Caught 62 % of the fish", "Made 62 % of the goods". Without them, someone who fished all day would read "Took the day off". `earned` includes fish and products with no new rule. The one who takes a product out gets the `made`, not the one who loaded it. `collected` of stock.md does not count machines.

### 9. Type and save changes

1. `src/farm/engine/types.ts` is frozen. This is the whole change that sign-off approves, on top of clearing.md and stock.md:

```ts
// src/farm/engine/types.ts, additions and changes only
export type ToolId = /* as before */ | 'withyRod'
/** The ten fish (pantry.md rule 4.3). */
export type FishId = 'siltwink' | 'reedmump' | 'dapplegill' | 'rainskit' | 'sunflick' | 'murkwhisk'
  | 'frostnib' | 'wickfin' | 'stormlug' | 'moonladle'
/** The four machines, as items and as placed things (pantry.md rule 6). */
export type MachineId = 'pulpPress' | 'sunRack' | 'paddleChurn' | 'emberBox'
/** What a machine can take. */
export type RawId = CropId | TreeId | StockProductId | FishId
/** What a machine makes. */
export type ProductId = `${CropId | TreeId}Cordial` | `${CropId | TreeId}Dried` | `${StockProductId}Churned` | `${FishId}Smoked`
export type ProduceId = RawId | ProductId                       // was CropId | StockProductId | TreeId
export type ShopItemId = /* as before */ | 'withyRod' | MachineId
export type ItemId = /* as before */ | MachineId                // the rod, fish and products come in through ToolId and ProduceId

/** A cast that is still in the water. Transient, never saved. */
export interface FishingLine { tx: number; ty: number; /** clockMs of the bite. */ biteAt: number }
/** One item at work. */
export interface MachineLoad { item: RawId; /** Absent means common. */ rarity?: Rarity; /** Farm minute it is done. */ readyAt: number }
/** A placed machine. */
export interface Machine { kind: MachineId; load: MachineLoad | null }

// PlayerRecord gains:           casts: number                      casts today, 0..MAX_CASTS
// Player gains:                 line: FishingLine | null
// Tally gains:                  fished: number; made: number
// FarmState and FarmSave gain:  machines: Record<string, Machine>  by tile index
// OrdersState gains:            extras: { catch: boolean; make: boolean }; progress has one entry per order of the board
// Order gains:                  { kind: 'catch' | 'make'; amount: number; reward: number }
// OrderIndex gains 6 | 7
// FarmSave.version becomes 5

// New intents, extending IntentBase:
export interface CastIntent extends IntentBase { type: 'cast'; tx: number; ty: number }
export interface ReelIntent extends IntentBase { type: 'reel'; /** Ripples met. */ hits: 0 | 1 | 2 | 3 }

// New events, all extending TileEventBase:
//   lineCast
//   reeled { fish: FishId | null; rarity?: Rarity }
//   machineLoaded { kind: MachineId; item: RawId; rarity?: Rarity }
// placed and lifted: item also a MachineId. collected: item also a ProductId.
// Intent and GameEvent gain these.
// RejectReason gains: 'alreadyOwned' | 'notWater' | 'lineOut' | 'noLine' | 'noBite' | 'machineBusy' | 'notReady'
```

2. **Migration 4 to 5**, one more entry in `SAVE_MIGRATIONS`: `machines` empty; both `extras` false; `casts` 0 on every record; `fished` and `made` 0 in both tallies. Everything else is kept.
3. **Validation**, added to the older rules:
   - a. `machines`: every key the canonical index of a soil tile with no plot, channel, chest or other fixture; a listed kind, at most `MAX_MACHINES` of each; `load` null, or an item that the kind takes, a legal rarity, and an integer `readyAt` from 0 to the save's farm minute plus the kind's minutes.
   - b. `casts` 0 to `MAX_CASTS`; the new tally fields 0 to `MAX_TALLY`; `extras` two booleans; `progress` as long as the board, each within its order.
   - c. Rarity is allowed on fish and products, never on machines or the rod.
4. The day end (stock.md rule 9) gains: every `casts` back to 0 with the energy, absent records too; `extras` where `orders.animals` is set; rule 5.5 after the date step; every line null when players wake.
5. An open line is lost with a reload; the energy stays spent.
6. The largest bin entry pays 7,140 x `MAX_BIN_COUNT`, and all entries together stay far below 2^53. `MAX_SAVE_CHARS` need not change for 16 machines and one more number per record; the bin can hold up to 265 more entries, 5 for each of 53 new items (PP-AC-24 measures it).

### 10. Protocol changes

1. Each PR that changes a rule or the wire raises `PROTOCOL_VERSION` and `ACCOUNT_PROTOCOL_VERSION` by 2 (almanac.md rule 11.1): 47 and 48 for PR 0, then 49/50, 51/52, 53/54, and 55/56 for PR 4, because stock.md ends at 45 and 46. The page and the Render server must be released together.
2. `ITEM_CODES` gains 51 to 108: 51 `withyRod`, 52 to 61 the fish, 62 to 65 the machines, 66 to 80 the cordials, 81 to 95 the dried goods (crops first, then fruit), 96 to 98 the churned goods, 99 to 108 the smoked fish, in the order of their tables. `ITEM_NAMES` lists them last, in that order.
3. `FarmPlayer` gains `lineX` and `lineY` (`uint8`; `lineX` 255 means no line) and `biteAt` (`uint32`). `biteAt` can be up to 9 s past the end of the day.
4. `FarmRoomState` gains `machines`: map, key = tile index as text, value `FarmMachine` with `kind`, `item` (0 = empty) and `rarity` as `uint8`, `readyAt` as `uint32` (at most about 8.1 x 10^8). `orderExtras` is a `uint8` with bit 0 `catch` and bit 1 `make`. `orderProgress` is as long as the board.
5. Not synced: `casts`, like the tallies; `buildFarmState` fills 0. So an honest page cannot show a catch before it is made.
6. `LOCAL_ACTION_TYPES` gains `cast` and `reel`, with the ranges of rule 9.1.
7. **Prediction** also gets the farm's `machines`, by reference and never written, because they block steps.

### 11. Constants

| Name | Value |
|---|---|
| `ROD_PRICE`, `ENERGY_CAST` | 400, 6 |
| `BITE_MIN_MS`, `BITE_STEPS` | 3000, 601 |
| `REEL_MIN_MS`, `REEL_MAX_MS` | 2500, 8000 |
| `FISH_SALT`, `CAST_STRIDE`, `MAX_CASTS` | `0x46495348`, 1000, 999 |
| `DUSK_MINUTE` | 1080 |
| `HIT_LUCK` | 0, 0, 1, 2 |
| `FISH` | rule 4.3 |
| `MACHINES` | rule 6.1: takes, suffix, name pattern, minutes, percent, price, materials |
| `MAX_MACHINES` | 4 of each kind |
| `ORDER_CATCH`, `ORDER_CATCH_SPREAD`, `REWARD_PER_CATCH` | 8, 4, 15 |
| `ORDER_MAKE`, `ORDER_MAKE_SPREAD`, `REWARD_PER_MADE` | 6, 3, 40 |
| `ORDER_MAKE_MACHINES` | 4 |
| UI: `RIPPLES`, `RIPPLE_MS`, `RIPPLE_HIT_MS`, `RIPPLE_CALM_MS` | 3, 1000, 150, 300 |

A unit test keeps `REEL_MIN_MS` at or below the start of the third ring's turn, `2 * RIPPLE_MS + RIPPLE_MS / 2`: the earliest honest end in either form.

### 12. Art

68 new ids with 74 frames, so the manifest totals become 399 ids and 508 frames. All original, in the existing palette.

| Ids | Size | Frames | Count |
|---|---|---|---|
| `item.withyRod`, `item.{machine}` | 16x16 | 1 | 5 |
| `item.{fish}` | 16x16 | 1 | 10 |
| `machine.{kind}` (empty) | 16x16 | 1 | 4 |
| `machine.{kind}.busy` | 16x16 | 2 | 4 |
| `item.{product}`: put together by the bake script from the raw item's picture and one of four wrappers | 16x16 | 1 | 43 |
| `fish.float` (rest, dip), `fish.lamp` (off, lit) | 16x16 | 2 | 2 |

1. The four wrappers are the only product drawings: a stoppered bottle (cordial), a string (dried), a round lidded box (churned), a leaf wrap with a smoke curl (smoked). The raw item shows small on each, so no product needs its own drawing. The bake keeps these compositions as data, like the rest.
2. Fish are told apart by outline first: siltwink = short with one large eye; reedmump = round with puffed cheeks; dapplegill = tall oval with spots; rainskit = thin with long side fins; sunflick = a fan tail as wide as its body; murkwhisk = low with four whiskers; frostnib = a pointed nose and a spiked back; wickfin = one upright fin like a candle flame; stormlug = long and thick, bent in an S; moonladle = a round head on a thin, curved body.
3. Machines, told apart by outline: a screw over a tub; a slanted frame with slats; an upright tub with a side paddle; a low stone box with a short flue. All are one tile high, like the chest.
4. The rings and the line are thin strokes drawn by the renderer in one pooled `Graphics` per player.
5. The rod uses the existing tool pose.

### 13. Names

Checked by web search on 2026-12-25 for use in a farming or fishing game. First page only, several names in one search. It is not a trademark search.

| Name | Result |
|---|---|
| Siltwink, Dapplegill, Rainskit, Murkwhisk | No use found |
| Wickfin, Frostnib, Stormlug, Moonladle | No use found |
| Reedmump, Sunflick | No use found |
| Withy rod | No use found |
| Pulp press, Sun rack, Paddle churn, Ember box | No use found as a game machine. "Press", "rack" and "churn" alone are common words |
| Cordial, dried, custard, felt, butter, smoked | Plain words, not checked |

## Acceptance criteria

Engine, fishing:

- PP-AC-1 [unit] `cast` and `reel` give the vectors of rule 4.8 for 1, 2 and 3 hits. `state.rng` is unchanged after 20 casts.
- PP-AC-2 [unit] Each refusal of `cast` and of `reel`, in the order of rules 1.2 and 2.1, changes nothing. `reel` with hits 4, -1 or 1.5 fails `isIntent`.
- PP-AC-3 [unit] `reel { hits: 3 }` at `biteAt + 2490` gives `noBite` and keeps the line; at + 2500 and + 8000 it lands the fish; at + 8010 it emits `reeled` with `fish` null.
- PP-AC-4 [unit] For all 4 seasons, 5 weathers, 2 time bands and 2 ponds, the fish that can bite are exactly the rows of rule 4.3, and never none. Over 100,000 draws each share is within 1 percentage point of its weight.
- PP-AC-5 [unit] The line ends on a turn, a step, `selectSlot`, `moveItem`, `sleep`, `leave` and a day end, and stays on `move` (0,0). A cast while walking stops the walk on the next tile centre.
- PP-AC-6 [unit] Two players with the same `casts` on the same tile get their own draws. The same player after `toSave` and `fromSave` gets the draw of the next cast, not the same one. `casts` is 0 after a day end, for an absent record too.
- PP-AC-7 [unit] Luck: a draw of 326 is common with 1 and 2 hits and rare with 3; with setting `lucky` and 3 hits the factor is 4; with `off` all are common. A landed fish is always 1 item.
- PP-AC-8 [unit] With no empty slot `cast` is refused. When the bag fills while the line is out, `reel` emits `fish` null and the bag is unchanged.
- PP-AC-9 [unit] `buy` of the rod: once, then `alreadyOwned`; count 2 gives `alreadyOwned`; `store` of the rod gives `cannotStore`.

Engine, machines:

- PP-AC-10 [unit] `farmMinute` is 0 at the start, rises by 1440 from morning to morning for an early sleep and for a forced end, and is right for all four day lengths. Rule 5.6's example holds.
- PP-AC-11 [unit] Each machine takes every item of its own group and refuses each other group, seeds, materials and products with `wrongItem`. One item leaves the slot.
- PP-AC-12 [unit] `harvest` on a machine one minute early gives `notReady`, on time gives the product with the input's rarity. With a full bag it gives `inventoryFull`, and the product is still there three days and a season change later. No energy is spent and `state.rng` does not change.
- PP-AC-13 [unit] Prices equal the table of rule 6.9. For every raw item and rarity, the product sells for more than the raw item.
- PP-AC-14 [unit] Placing follows rule 6.3 on every kind of tile; the fifth of a kind gives `limitReached`, one of another kind is placed; steps are blocked; no object is generated or regrows there; the ring lanes stay open.
- PP-AC-15 [unit] Lifting an empty machine gives the item, a busy one the item and its raw item with rarity, and a done one is refused with `occupied`. With one free slot and two items to fit, nothing changes.
- PP-AC-16 [unit] Two players who `harvest` one machine in one tick get one product; the second gets `nothingToHarvest`. Two who load in one tick use up one item; the second gets `machineBusy`.
- PP-AC-17 [unit] After the last winter of `MAX_YEAR` every load is done.

Orders, recap, save, protocol:

- PP-AC-18 [unit] With both `extras` false, 1,000 seeds give the same boards as before this update, with and without animals. Turning them on adds only the last cards. Amounts follow rule 8.4, and `make` does not change with size.
- PP-AC-19 [unit] `extras` are set at a season change from the ended season's catches, those of an absent player too, and from 3 or 4 placed machines; they never change in mid-season. The ribbon waits for the extra orders.
- PP-AC-20 [unit] A fish raises `fished` and `catch` by 1, a product `made` and `make`; both reset on time; "Best at" names them. Neither changes the `harvest` or `collect` order, or the tally `collected`.
- PP-AC-21 [unit] A save of every older version loads with rule 9.2's values and keeps everything else. Each invalid field of rule 9.3 gives null. A round trip is equal, with busy machines.
- PP-AC-22 [unit] Replay of a log with every new intent gives an equal state and equal events, in one call or in chunks.
- PP-AC-23 [unit] Parsers accept each new action at its limits and refuse one step past them. The state round trip holds with lines, machines and extras, with `casts` as 0; a second apply changes nothing.
- PP-AC-24 [unit] The biggest legal farm with 16 busy machines and a bin of every item and rarity is under `MAX_SAVE_CHARS`.
- PP-AC-25 [server test] Two clients: one casts, both see the line; one loads, the other takes the product out after the time; the older protocol version is refused with `ERR.version`.

Interface:

- PP-AC-26 [unit] Mini-game: presses at the three touches give 3; at 149 ms off a hit and at 151 ms off a miss; one press uses one ring; a held key gives 0 or 1; a press before the bite does nothing; it stops while paused; it sends exactly one `reel`, never before `REEL_MIN_MS`.
- PP-AC-27 [unit] With reduced motion the window is 300 ms each side, no ring is drawn, the lamps show "Now", and the same presses give the same `reel`.
- PP-AC-28 [unit] `hintFor` gives each text of rules 7.1 and 7.2. `contextAction` on a machine gives `collect` only when it is done. A held Space loads each machine passed once, and never lifts or places one.
- PP-AC-29 [playtest `farm-pantry-base`] A save from the version before opens in the browser with all it held, a day is played, and a reload keeps it. 0 console errors.
- PP-AC-30 [playtest `farm-fishing`] Keyboard only, DEV seed: buy the rod, cast at the home pond, meet three rings and find the fish in the bag; let one get away; walk away from one. The same with reduced motion. Two players: each sees the other's float. Screenshots at 1440x900 and 800x700. 0 console errors.
- PP-AC-31 [playtest `farm-machines`] Buy, place and load a press; sleep; the summary says it is done; take the cordial with E, ship it, and see its price paid. Fill the bag and be refused, with the product kept. Lift a busy rack, confirm, and get the crop back. Reload with a load running. 0 console errors.
- PP-AC-32 [playtest `farm-pantry-orders`] On a DEV save one day before a season's end with a caught fish and four machines, the new board shows both extra cards; a catch and a product raise them; the co-op recap names a "Best at" for fishing. 0 console errors.
- PP-AC-33 [playtest `farm-pantry`] A scripted late farm plays seven days with crops, fish and all 16 machines, and prints gold a day from raw goods and from products. Raw goods earn more. 0 console errors.
- PP-AC-34 [check] Typecheck, lint, all tests, the bake check and the build pass, the name search on `docs/` finds nothing, and all older farm playtests still pass. The four account playtests pass after PR 0.

## Task breakdown

Stacked pull requests, each cut from the one before, on top of the last PR of stock.md. Models and ownership: [PLAN.md](PLAN.md).

| PR | Tasks | Covers | Playtest |
|---|---|---|---|
| **0 Base** | Types, constants, save and migration, schema and codes, prediction field, item names and prices, all art and the wrapper step of the bake. No visible change | PP-AC-13, 21, 23, 24, 29, 34 | `farm-pantry-base.mjs` |
| **1 Fishing** | `fishing.ts` in the engine, `rarityAt`, the rod in the shop; the mini-game in both forms; float, line and rings; hints, sound, How to play | PP-AC-1 to 9, 22, 25 to 28, 30, 34 | `farm-fishing.mjs` |
| **2 Machines** | `machines.ts` in the engine, place, load, take out, lift; shop rows; sprites; hints, summary line, map panel, How to play | PP-AC-10 to 12, 14 to 17, 22, 25, 28, 31, 34 | `farm-machines.mjs` |
| **3 Orders and recap** | `extras`, two order kinds, two tallies in the recap, board cards | PP-AC-18 to 20, 32, 34 | `farm-pantry-orders.mjs` |
| **4 Balance** | The played week, the price pass, design critique at both sizes | PP-AC-33, 34 | `farm-pantry.mjs` |

Until PR 1 the shop has no rod, until PR 2 no machines, and until PR 3 both `extras` stay false. The tallies count from PR 1 and 2 on; their recap lines come in PR 3.

## Balance model

Paper numbers, with the default settings. Averages come from the tables and the exact chances, not from play.

**Fishing.** Averaged evenly over the four seasons, both time bands and both ponds, with the weather chances of almanac.md rule 2.1, a common catch is worth 20.2 gold: 15.9 (home pond, summer night) to 28.7 (far pond, autumn night). 100 energy is 16 casts, about 3 real minutes of an 8-minute day.

| 100 energy spent on | Gold a day |
|---|---|
| Fishing, 1 hit each time | 323 |
| Fishing, 2 hits (rarity x 1.17) | 379 |
| Fishing, 3 hits (rarity x 1.35) | 435 |
| Dewbulbs watered by hand on tilled soil: 8 energy, 47 gold profit each | about 590 |
| Flarecurls watered by hand on tilled soil: 12 energy, 117 gold profit each | about 975 |

So fishing never beats a field. It needs no seed, no land and no wait, so it is for rainy days, for energy that is left over, and for a player who joins late. The rod pays for itself after about one full day of it.

**Machines.** Inputs: the mean of flarecurl and duskgourd (145 gold) for the press and the rack, a common lumbrel cream (70) for the churn, and an average fish with 2 hits (24) for the ember box. Materials are not counted.

| Machine | Loads a day | Gain a load | Gain a day | Paid back after |
|---|---|---|---|---|
| Pulp press | 3 | 58 | 174 | 7 days |
| Sun rack | 2 | 101 | 203 | 8 days |
| Ember box | 3 | 24 | 71 | 12 days |
| Paddle churn | 3 | 42 | 126 | 8 days |

- **A gold sink.** All 16 cost 18,000 gold, 440 wood and 220 stone. That is more than all twelve upgrades (13,400 gold), and it comes after them. A `light` map holds about 1,330 wood and 1,160 stone, so the materials are there after tools, chests and pens.
- **Raw shipping stays the main income.** A late field with channels, level 3 tools and 100 energy plants about 62 flarecurls a day, for about 7,250 gold profit. Four full lumbrel pens add near 1,280. All 16 machines add about 2,300 with these inputs, and need 44 loads a day for it. They use 20 crops a day; the rest is best shipped raw.
- **What goes in is the choice.** One item a load means the dearest items gain most: a mythic gildplum gains 2,940 in a rack, a snowknot 24. So a rare harvest is worth a walk to the machines, and a cheap one is not.

## Assumptions

1. The rod is bought, not in the starter bag. Day 1 stays about the field, and four tools fill half of the hotbar already.
2. The mini-game is scored in the page, and only its score is sent. If the engine timed the key presses, a slow connection would lose fish.
3. Orders ask for any fish and any product. An order for one named fish could be impossible, if its weather never comes that season.
4. A machine takes one item a load. Batches would make every harvest go through machines and raw shipping pointless.
5. Machines have no panel, no fuel and no queue.
6. The limit counts placed machines only. Counting bags and chests, those of absent players too, would need a rule for each.
7. A busy machine can be lifted, unlike a full chest: it holds one item, so nothing can spill.
8. All machines take pack crops too. Their effects happen in the field or at harvest, so nothing is lost.
9. There is no bait, no rod upgrade and no fishing with a channel.
10. Taking out is `harvest`, as in stock.md, so no second intent does the same thing.

## Out of scope

Bait, tackle, rod levels, fish size records, nets and traps, ponds of one's own, eating fish or products, recipes with two inputs, batches, fuel, machine upgrades, machines that load or empty themselves, ageing goods, quality changes in a machine, orders for one named fish or product, a fish collection page ("Ledger" brings the log), changing the update's rules by a world setting.

## Open questions for the user

1. Should a player who cannot do timing games get an option that lands every fish as if with 2 hits, without presses? It would be one switch per browser. This draft has only the wider window of reduced motion.
2. Is 4 of each machine right, or should a farm with four players be allowed more?

## Risks

- **All numbers are paper numbers.** The first ones to watch are `ENERGY_CAST`, the factors and the prices of machines. PR 4 plays a week.
- Every list, table and text that names each produce item grows by 53. `isProduceId` of stock.md must cover fish and products, or they cannot be shipped; a test that lists every item covers it.
- Five tools leave three hotbar slots, and fish and products add many stacks. A chest by the pond and by the machines helps, but watch it in play.
- 43 products look alike at 16 px. The wrapper must read first, and the name in the hint has to do the rest.
- Three specs below this one are drafts. The save version, protocol numbers, item codes, order positions and art totals here move with them.
- Orders can now have 8 cards. Whether the board sheet still reads well at 800x700 needs a design check in PR 3.
- The far pond is in the new land, so its best fish need cleared ground first. A path to it exists only as far as the ring lanes.
- The ripple timing was not tried by anyone. 150 ms may be too hard with a wireless keyboard or a slow screen; it is one constant.
