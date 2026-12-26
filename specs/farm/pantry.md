# Pond and pantry update spec (Tillwick): fishing, processing machines

Status: **approved by the user on 2026-12-25, with its change to the frozen [`types.ts`](../../src/farm/engine/types.ts); being built.** Design choices of 2026-12-25 applied. Built like Clearing: a contract first, then lanes by path behind one switch per PR ([PLAN.md](PLAN.md)); the PR table is the release order. **Released together with the other three updates in one release (user, 2026-12-25): every switch goes on at once, at the protocol numbers the code has then; the per-PR version numbers below are void (see PLAN.md).**
Design choices of 2026-12-25 applied.

## Purpose

After "Clearing" and "Stock" a farm has land, materials and animals, but the ponds only feed channels and a rich farm runs out of things to buy. This update adds:

1. **Fishing**: a rod, a short timing game and ten fish.
2. **Processing**: four machines that turn one item into one dearer item while the farm goes on.
3. **Two order kinds** and two recap lines for this work.

**The look** is the user's choice of 2026-12-25, from drawings in `playtest/out/farm-design/roadmap/` (git-ignored): `pantry-sprites/A.png` "Almanac plate" for the rod, machines and products; `pantry-sprites/B.png` "Painted yard" for the fish; `pantry-ui/C.html` "Line Ticket" for the fishing game, board, shop and recap; `pantry-ui/B.html` "Float Card" for the machine you face. The drawing sources beside them hold every pixel and size. Where a picture and a rule differ, the rule wins.

## Scope

Engine, protocol, farm server, net client, renderer, UI, art and playtests of Tillwick. It amends [game.md](game.md), [sync.md](sync.md), [ui.md](ui.md), [art.md](art.md), [almanac.md](almanac.md), [clearing.md](clearing.md) and [stock.md](stock.md). **Where they differ, this spec wins.** Everything it does not mention stays as it is.

## Depends on

Checked against the drafts of 2026-12-25. None is signed off. If one changes, check these rows again, with every save version, protocol number, item code and total that this spec takes from them.

| From | What this spec uses |
|---|---|
| [clearing.md](clearing.md) | The 96 x 64 map with two ponds; `HOME_W`; blocking (its rule 3.8); `MaterialId`, `takeMaterials` and `notEnoughItems` at the counter (5); tools cannot be stored (6.7); `cutsOff` (6.8); `overgrown`; "Ship all produce" and `sortBag` (7); the sound table (8); the map panel (9); the shop's two cards and tab bar (10.6); the four wild crops and their produce (16), which are crops here like any other; prediction fields (12.6); save 3 |
| [stock.md](stock.md) | Fixtures: free soil, placing, lifting, `ENERGY_PLACE`, `limitReached`, prices without materials when `overgrowth` is `off` (its rule 1); `StockProductId`, `TreeId` and the guard `isProduceId` (5); `harvest` as the intent that takes things out, and the context action `collect` (4.3, 15.3); the tab "Stock" (15.1); the day end (9); the sixth order and `orders.animals` (10); events `placed`, `lifted` and `collected`; save 4; protocol 47 and 48; item codes up to 60; 364 ids and 468 frames |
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
| most players | The largest number of players this farm ever had present at once (rule 6.4) |
| ticket | The card above the hotbar that shows the fishing game and its result (rule 7.12) |
| machine card | The small card beside the machine you face (rule 7.2) |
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

1. **Three ripples.** At the bite the float dips. Then `RIPPLES` = 3 rings close in, one after the other, each on its own float in the ticket (rule 7.12). Ring `i` (1 to 3) touches it at `i * RIPPLE_MS` after the bite, that is 1.0, 2.0 and 3.0 s.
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
6. **Reduced motion.** No ring moves and no float dips, on the ticket or on the pond. In each field of the ticket a lamp stands in place of the float. Lamp `i` lights, with the word "Now" in its field, for `RIPPLE_CALM_MS` = 300 on each side of the same touch, and a press while it is lit is a hit. The rest is the same. The window is twice as wide, because no movement tells when it will come. The word is always there with the light, so it does not depend on colour or brightness.
7. Never by colour or sound alone: a hit ring shows a tick, a missed one an empty dashed box, and the ticket counts "1 of 3".
8. Nothing flashes. A ring is one soft line that shrinks.
9. **No rings on the pond.** Reach is one tile, so a ring round the real float would cross the bank and the farmer. The pond shows only the rod, the line and the float, which dips at the bite.
10. There is no setting that plays or skips the game (user, 2026-12-25). The wider window of rule 3.6 is the only other form.

### 4. The catch

1. **Draws.** `catchOf` starts `stream(seed, dayIndex * CAST_STRIDE + casts - 1, (FISH_SALT ^ fnv(playerId)) >>> 0)`, with `casts` after rule 1.3 and `fnv` the 32-bit number behind game.md rule 18.4. It draws in this order: the bite step (rule 1.4), the fish, the rarity. `cast` uses the first; `reel` runs the same stream again and uses the other two. So nothing about the catch is stored or sent early.
2. So a catch depends on the seed, the day, the player and which cast of the day it was. It never touches `state.rng`. `casts` is saved, so loading a save again does not give a new draw.
3. **Which fish.** Take the rows of the table that fit the season, the day's weather, the time band of `biteAt` and the pond of the line's tile. `r = nextInt(sum of their weights)`; the first row whose running total is above `r` bites. The rod upgrade ([almanac.md](almanac.md) rule 4.8) multiplies the weights of 20 and less.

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
| `pulpPress` | Pulp press | Any crop or orchard fruit | "Dewbulb cordial" | 360 min (6 h) | 150 % | 1200 | 15 wood, 5 stone |
| `sunRack` | Sun rack | Any crop or orchard fruit | "Dried Dewbulb" | 720 min (12 h) | 170 % | 1500 | 20 wood |
| `paddleChurn` | Paddle churn | Any animal product | "Quibbin custard", "Fennock felt", "Lumbrel butter" | 360 min (6 h) | 160 % | 1000 | 15 wood, 2 stone |
| `emberBox` | Ember box | Any fish | "Smoked Siltwink" | 480 min (8 h) | 200 % | 800 | 5 wood, 20 stone |

   The rack makes more of each item, the press makes more items a day. The materials are half of the first draft, rounded down, and the factor of the press is 150 % in place of 140 % (user decision, 2026-12-26).
2. **Buying.** The counter sells them all year through `buy`, with materials by clearing.md rule 5, or for gold alone on a farm without overgrowth (stock.md rule 1.10). They stack in the bag, have no rarity and cannot be shipped. A chest holds them like any item that is no tool.
3. **Placing.** A machine is a one-tile fixture and follows stock.md rule 1: Use on free soil, never on path. Checks after `noItem`: `overgrown`, `cannotPlace`, `occupied` (a crop), `limitReached`, `cutsOff` (clearing.md rule 6.8: it would close off part of the farm), `noEnergy`. Cost `ENERGY_PLACE`. An empty plot is removed. It blocks walking like a tree or pen, stays through every season, and keeps weeds away like every fixture. It emits `placed`.
4. **Limit.** A farm may have `machineLimit(state) = MAX_MACHINES + mostPlayers - 1` placed of **each** kind, with `MAX_MACHINES` = 4. So 4, 5, 6 or 7 of each for a farm that has had 1, 2, 3 or 4 players: 16 to 28 machines.
   - a. `mostPlayers` is a stored integer, 1 to `MAX_PLAYERS`. A new farm has 1. Each accepted `join` sets it to the larger of itself and the number of players now present, the new one included. Nothing else changes it.
   - b. So the limit never shrinks: not when a player leaves, not at a day end, not when a shared farm is played alone. No placed machine is ever over the limit.
   - c. Only placed machines count; those in bags and chests do not. One more is refused with `limitReached`.
5. **Loading.** `useItem` on a machine with a raw item in the selected slot puts **one** in. Checks after `noItem`: `wrongItem` (this machine does not take it, or it is no raw item; **an item that is itself placed, such as a chest, pen, crate, sapling, fence, gate, slab or another machine, keeps its own placing row and gets `cannotPlace`**, as stock.md rules 11.1 and 11.2 say), `machineBusy` (it holds a load, done or not). Seeds and all other items get `wrongItem`; tools except the hoe get `notUsable`. Any rarity is taken. The item leaves the slot, `readyAt = farmMinute + minutes`, and `machineLoaded` is emitted. It costs no energy.
6. **Taking out** uses the existing `harvest { tx, ty }`, as for pens and trees. Checks on a machine, after `outOfReach`: `nothingToHarvest` (it is empty), `notReady`, `inventoryFull`. With a full bag it is refused and **the product stays in the machine**. Any player may take it. There is no bonus draw, and the basket's swath skips machines. It emits `collected` with count 1, and adds 1 to the player's `made` and to the `make` order. It costs **no energy**, unlike a pen: about 40 loads a day at 1 energy each would cost more than they earn.
7. **Lifting** with the hoe follows stock.md rule 1.6: fresh press only, cost `ENERGY_PLACE`, bare untilled soil below, event `lifted`. Checks after `noItem`: `occupied` (a done product: take it out first), `noEnergy`, `inventoryFull`. A **busy** machine goes back to the bag together with its raw item, rarity kept, all or nothing. Only the time is lost, so a wrong load can always be undone. The page asks once before it lifts a busy one (rule 7.2e). The engine does not ask.
8. **Products.** The id is the raw id plus a word: `dewbulbCordial`, `dewbulbDried`, `siltwinkSmoked`, `lumbrelCreamChurned`. Names are built once in `ITEM_NAMES` from the raw name and the pattern of rule 6.1. Only the three churned ones have a name of their own: custard, felt and butter. That makes 51 products: 19 cordials and 19 dried goods from the 16 crops (six shop, six pack and four wild) and the three fruits, 3 churned and 10 smoked.
9. **Price** (user decision, 2026-12-26). The common price is `floor(raw price * factor / 100)`. The product keeps the rarity, and `RARITY_PRICE_PERCENT` applies to that common price, rounded down again. No new roll is made, and nothing doubles.

| Input | Raw | Product |
|---|---|---|
| Dewbulb, common | 50 | cordial 75, dried 85 |
| Dewbulb, epic | 100 | cordial 150, dried 170 |
| Gildplum, mythic | 4,200 | cordial 6,300, dried 7,140 |
| Siltwink, rare | 18 | smoked 36 |
| Lumbrel cream, common | 70 | butter 112 |

10. A product can be shipped and counts for `bigDay`. It cannot go into a machine again, and it does not fill a `deliver` order: those ask for the crop.

### 7. Interface

Sizes are CSS px, at 1280x720 (zoom 3) and 800x700 (zoom 2). No new token, font or icon set.

1. **Fishing.** With the rod in hand, `use` on the target sends `cast`. The hint line reads "Space: Cast", and from the cast to the bite the text of rule 3.5. At the bite the ticket (rule 7.12) takes the place of the hint line. The reach highlight shows on water tiles while the rod is in hand.
2. **Machine card.** Machines have no panel. While the target tile holds a machine in reach, and the player is not stepping, a small card stands beside that machine, as drawn in `pantry-ui/B.html`, "One machine, six moments". It takes the place of the hint line; only one card is ever open. The item in hand picks the load.
   - a. **Contents**, top to bottom: a name (16 px, weight 800); a run line, when there is a load to show (raw item, bar, product, both icons 32 px); one line with the key and the text.

| Machine | Name | Run line | Text |
|---|---|---|---|
| Empty, an item it takes in hand | "Pulp press" | Bar empty | "Space: Press 1, ready at 14:20" |
| Empty, the hoe in hand | "Pulp press" | none | "Space: Lift" |
| Empty, anything else in hand | "Pulp press" | none | "Takes any crop or fruit" / "Takes any animal product" / "Takes any fish" |
| Busy | "Pulp press" | Bar as full as the time that has passed | "Ready at 14:20"; with the hoe in hand "Space: Lift" |
| Done | "Rare Dewbulb cordial" | none | "E: Take" |
| Done, and it does not fit in the bag | the same | none | Warning mark and "Your bag is full. The cordial stays here." |

   The verb is "Press", "Dry", "Churn" or "Smoke". The last word is "cordial", "dried food", "custard", "felt", "butter" or "smoked fish". Keys are drawn as key caps. A time that will not come before 02:00 reads "ready tomorrow at 08:00", or "ready by morning" when it is done at 06:00. The bar is a whole per cent of the kind's minutes; its text says the same, so the bar is hidden from screen readers.
   - b. **Size.** As wide as its text: 184 to 244 px at 1280x720, 168 to 212 px under 900 px of width; longer texts wrap. As drawn, 184 x 110 busy and 244 x 141 with the question of e; at 800x700, 168 x 102 and 212 x 133. A 12 px square turned by 45 degrees is its tail and points at the machine.
   - c. **Place and flipping.** `placeCard` (pure) takes the first of four places that fits: **above** the machine, **below**, **right**, **left**. "Fits" means that the card lies inside the window with `CARD_MARGIN_PX` = 12 to spare, does not touch the status strip or the hotbar, and does not cover the farmer's sprite. Above, its lower edge is 8 art px and 8 CSS px over the tile, so a farmer who stands beside the machine keeps their head clear; at the other places the gap to the tile is 8 CSS px. Above and below it is centred on the machine, then moved sideways into the window; right and left it is centred and moved up or down. The tail stays on the machine's middle. So the card opens below when the machine is near the top of the screen or when the farmer stands above it, and beside it when that leaves no room below. If no place fits, it opens to the right, moved into the window.
   - d. The card has no controls, takes no focus and lets clicks through to the canvas. Its name and text go to the hint line's live region as one sentence: "Pulp press: Ready at 14:20".
   - e. **Lifting a busy machine asks once, on the same card** (overlay `liftMachine`). Name: "Lift the busy press?" ("rack", "churn", "ember box"). Text: "The Dewbulb comes too. Only time is lost." Buttons: "Leave it", with the focus, then "Lift it". Tab stays between the two; Escape is "Leave it"; play keys do nothing while it is open. The key press that opened it can never answer it: only a fresh press counts. "Lift it" sends the `useItem`. The question does not pause a solo game, and it closes by itself when the load is done, or when the machine is gone or no longer in reach.
   - f. `contextAction` gives stock.md's `collect` also when the target is a machine that is done. Holding E while walking takes from each machine passed, and holding Space loads each, by ui.md rule 7.9. A held Space never places a machine, and a held hoe never lifts one.
3. **On the canvas.** A busy machine moves in two slow frames; with reduced motion the first one stands still. The two frames are the same whatever is loaded; the card shows the raw item. A done machine shows its empty picture with the **done tag** (`machine.done`, 8 x 8 art px, paper with an ink tick) in its upper right corner, and the rarity marker of its product. Both lie **inside the machine's own tile**, so machines may stand in rows with no gap and none hides another. The three states differ by shape.
4. **Co-op.** Everybody sees another player's rod, line, float and dip, but not the game: it belongs to the one who fishes. Everybody sees machine states. A fish of `epic` or better shows "Ada caught an epic Wickfin." to all others. Loading and taking out show no notice.
5. **Shop.** This update adds **one tab, "Pond and pantry"**, to the shop "Farm supplies" of clearing.md rule 10.6, right after "Stock": the tab bar is then Seeds, Packs, Storage, Stock, Pond and pantry, Upgrades. The tab bar, the two cards, their sizes and their keys are clearing.md's; this update changes no other tab. An index stands on the shelf and the open item on the ticket, as drawn in `pantry-ui/C.html`, "Shop with an index", without the drawing's "Stock" group: the tabs do that work.
   - a. **Index**, on the shelf in place of the tiles: the heading "Fishing" with the row "Withy rod", then "Machines" with four rows in the order of rule 6.1. A row is the row of the Stock tab: icon, name, "2 of 4 placed" for a machine (with the farm's own limit), "1200 gold each", then the material lines; what the farm cannot pay is in the warning colour with the mark. At the limit, or for a second rod, the reason stands in place of the material lines. Rows are 44 to 48 px high, more when a reason wraps. The open row is straw with an ink edge and a small ink square.
   - b. **Open item**, on the ticket under "You have 412 gold" and Close: icon (48 px) and name, then facts, then an example, then one button at the foot. Under the name stands "1200 gold each". Below the facts and the example stands the price block of the Stock tab. A machine's facts: "Takes", "Time" ("6 h a load, nights too"), "Value" ("+50 %") (user decision, 2026-12-26), "Placed" (one box for each of the limit, 4 to 7, filled for each placed, and "2 of 4"). The example: "Dewbulb 50 gold becomes Cordial 75 gold" with both icons; the rack uses the dewbulb too, the churn lumbrel cream, the ember box the siltwink. The example takes two lines: the raw item, then "becomes" with the product. The rod's facts: "Catches" ("Fish in any pond"), "Energy" ("6 a cast"); it has no example.
   - c. **Button:** "Buy for 1200", the accent button. One press buys one; there is no quantity field. When disabled, the reason stands in the ticket's line above it: at the limit "The farm has all it can use."; else the reasons the shop has, or "You already have one." for the rod. The engine does not refuse a purchase at the limit.
   - d. **Keyboard:** the index is the goods of clearing.md rule 10.6g: one Tab stop, Up and Down move and open the row at once, Home and End go to the ends; Tab goes on to the ticket. A click, Enter or Space on a row opens it and puts the focus on the button. The first row is open when the tab opens. After a purchase the focus stays where it is.
   - e. **Size:** shelf and ticket keep the sizes of clearing.md rule 10.6a, so the open item is narrower than drawn (330 px, and 258 px at 800x700). Texts wrap, nothing is cut off and nothing scrolls sideways. If the open item is taller than the ticket, its facts scroll and the button stays in view.
6. **Bag.** A raw item's facts line names what machines make of it and at what price. A fish's line says when and where it bites.
7. **Day summary**, as drawn in `pantry-ui/C.html`, "Day summary in co-op"; 560 px wide at both sizes. Smoked, dried and pressed goods are ship lines like all others.
   - a. Under "Earned" stands one line when any machine is done that morning: "In the machines" on the left, "3 machines are done." ("1 machine is done.") on the right.
   - b. The recap is a table with one row a player and three columns: name with the title and its icon; "Best at"; "Earned", right-aligned. The first column's head is "Today's recap", and in the season recap that section's own heading. "Took the day off" stands in the "Best at" column. Who is shown, the order and the texts follow almanac.md rules 6.5 and 9.5.
   - c. The start button stays in view when the sheet scrolls.
8. **How to play** gains "Fishing" (the ten fish with all their conditions, and what 1, 2 and 3 hits do) and "Machines" (the table of rule 6.1, and "4 of each kind, and 1 more of each for every extra player the farm has had at the same time"). Numbers come from the constants. Odds are never hidden.
9. **Sound** (clearing.md rule 8): `lineCast` plays `pour`; the bite plays a new `tug` (sine 160 to 120 Hz, 90 ms), asked for by the play screen because it is no event; a catch plays `pick`, or `shine` from `epic` up; `machineLoaded` plays `thud`; `placed`, `lifted` and `collected` have their sounds from stock.md rule 15.11.
10. **Map panel**: machines get their own mark and legend line, in the style of clearing.md rule 9.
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
12. **The ticket**, as drawn in `pantry-ui/C.html`, "Fishing, frame by frame" and "Fishing with reduced motion". It stands centred above the hotbar, where the hint line is, from the bite until the result closes. It is 556 x 132 px at 1280x720 and 548 x 124 px under 900 px of width; only the card's padding differs.
   - a. **Left part**, 116 px: "1 of 3" (22 px, weight 800); "Press" and the key cap "Space"; "as the ring meets the float". With reduced motion the last line is "when a lamp says Now". For screen readers the bite puts one sentence in the hint line's live region: "Press Space as the ring meets the float: 1 of 3" or "Press Space when a lamp says Now: 1 of 3"; the count is not read again.
   - b. **Right part:** three fields of 132 x 100 px in a row on `water-dark`, with one thin line through all three. Each holds a float (32 px) and, round it, a still band in `water-mid`, 10 px wide at a radius of 17 px: the hit window. A 1 px `water-light` line stands at both edges of the band. In its upper right corner stands a box of 26 px with the number 1, 2 or 3.
   - c. **Rings.** Ring `i` lives in field `i` only and starts at the touch before it (the bite, for ring 1). Its radius is `17 + 34 * s` px, `s` being the seconds until its touch, at most 48. It is a 3 px `foam` line with an ink edge.
   - d. **After a press:** a hit leaves the ring at 17 px, in `sun` and 5 px wide, its float dips and the box shows a tick. A miss, early, late or not pressed, takes ring and band away and the box is an empty dashed one. A miss without a press shows when the window has passed.
   - e. The count and the straw-coloured number box both name the ring whose turn it is (rule 3.2).
   - f. **Reduced motion:** lamps (48 px) stand in the fields in place of floats, bands and rings. The lit one has rays. "Now" (22 px, weight 800, paper) stands in the upper left corner, and a 3 px `sun` line inside the edge of the lit field.
   - g. **Result.** On `reeled` the ticket turns into a stub, about 440 x 82 px (410 x 73 under 900 px): the fish (48 px) with its rarity marker, a name line, a text line, a dashed line, then three boxes for the hits and "Sells for 18 gold".

| Result | Name line | Text line |
|---|---|---|
| 1 or 2 hits | "Rare Siltwink" | "You caught a rare Siltwink." |
| 3 hits | "Clean catch!" | "You caught an epic Dapplegill." |
| No fish | "It got away." | "Cast again, or walk on."; no picture, and "No fish" in place of the price |

   The stub closes after `CATCH_CARD_MS` = 4000 or at the next cast. Its name and text line go to the live region.
   - h. The ticket has no controls, takes no focus and lets clicks through, so a left click on it still counts as a press on the canvas. It closes when the line comes in by rule 1.5. An overlay hides it, as it hides the hint line.
13. **Season board**, for all orders, not only the new ones, as drawn in `pantry-ui/C.html`, "Season board with 8 orders". This replaces the cards of almanac.md rule 9.1 and stock.md rule 15.8; the texts, the ribbons and everything the board says stay.
   - a. **Index** on the left: one row an order, in board order, 46 px high: icon (32 px), goal, and "2/6" or "Done". A big day row shows its best day.
   - b. **Open order** on the right: icon (48 px) and goal; "2 of 6" with a bar; then facts. All show "Pays". A `deliver` order also "In your bag" and "If unfinished" ("The bin price is paid back."). The others show "Counts": "each crop harvested", "the best day", "each animal tended", "each product collected", "each fish landed" or "each product taken out of a machine". A `deliver` order has the accent button "Deliver 4", or it disabled with "None in your bag". A finished order has the stamp "Done" in place of a button.
   - c. **At opening** the first unfinished `deliver` order with something in the bag is open, else the first unfinished one, else the first. The focus is on its row. The index is one Tab stop: Up and Down move and open the row at once, Home and End go to the ends; Tab goes on to the button. A click opens a row. After a delivery the focus stays on the button, or goes to the row when the order is done.
   - d. **Size.** The sheet is 800 px wide, or the window less 32 px; index and open order take half each, with 20 px between them, 14 px under 900 px of width. With 8 orders it is 800 x 558 px at 1280x720 and 768 x 539 px at 800x700, so 5 to 8 orders fit without scrolling.

### 8. Orders and recap

1. **Two order kinds**, `catch` ("Catch 8 fish") and `make` ("Make 6 goods in machines"). They count by themselves, like `harvest`: one for each fish landed, one for each product taken out. They ask for any fish and any product, so no order ever waits for one weather or one machine.
2. **They only appear for farms that do this work.** At a season change, when `orders.animals` is set and before the tallies are reset, `orders.extras` is set:
   - a. `catch` is true when the `thisSeason.fished` of all records, absent ones too, add up to more than 0;
   - b. `make` is true when at least `ORDER_MAKE_MACHINES` = 4 machines stand on the farm.
   Both are false on a new and on a migrated farm. They are stored for the same reason as `orders.size`: the board never changes in mid-season.
3. An order that is on goes to the end of the board, after the animal order of stock.md if there is one: `catch`, then `make`. So a board has 5 to 8 orders, and the ribbon needs all of them. `orders.progress` is as long as the board.
4. **Amounts.** `boardOf` draws `nextInt(ORDER_CATCH_SPREAD)` and `nextInt(ORDER_MAKE_SPREAD)` after all its other draws, always both. The animal order's draw comes before them and must also always be made. So no existing board changes.

| Kind | Base | Scaling | Reward |
|---|---|---|---|
| `catch` | `ORDER_CATCH` 8 + 0 to 3 | almanac.md rules 3.3 and 14.3 | `REWARD_PER_CATCH` 15 a fish |
| `make` | `ORDER_MAKE` 6 + 0 to 2 | the same, but always with size 1: extra players bring at most three more machines of a kind, not four times as many | `REWARD_PER_MADE` 40 a product |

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
// FarmState and FarmSave gain:  mostPlayers: number               most players ever present at once, 1..MAX_PLAYERS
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

2. **Migration 4 to 5**, one more entry in `SAVE_MIGRATIONS`: `machines` empty; `mostPlayers` = the save's `orders.size`, the players of that season's first morning and so a number the farm surely had; both `extras` false; `casts` 0 on every record; `fished` and `made` 0 in both tallies. Everything else is kept.
3. **Validation**, added to the older rules:
   - a. `machines`: every key the canonical index of a soil tile with no plot, channel, chest or other fixture; a listed kind, at most `MAX_MACHINES + mostPlayers - 1` of each; `load` null, or an item that the kind takes, a legal rarity, and an integer `readyAt` from 0 to the save's farm minute plus the kind's minutes.
   - b. `mostPlayers` an integer 1 to `MAX_PLAYERS`; `casts` 0 to `MAX_CASTS`; the new tally fields 0 to `MAX_TALLY`; `extras` two booleans; `progress` as long as the board, each within its order.
   - c. Rarity is allowed on fish and products, never on machines or the rod.
4. The day end (stock.md rule 9) gains: every `casts` back to 0 with the energy, absent records too; `extras` where `orders.animals` is set; rule 5.5 after the date step; every line null when players wake.
5. An open line is lost with a reload; the energy stays spent.
6. The largest bin entry pays 7,140 x `MAX_BIN_COUNT`, and all entries together stay far below 2^53. `MAX_SAVE_CHARS` need not change: 28 machines, three more numbers per record and tally, and up to 305 more bin entries, 5 for each of 61 new items, add about 23,000 characters by estimate. With clearing.md and stock.md that is about 725,000 of the 917,504 allowed (PP-AC-24 measures it).

### 10. Protocol changes

1. Each PR that changes a rule or the wire raises `PROTOCOL_VERSION` and `ACCOUNT_PROTOCOL_VERSION` by 2 (almanac.md rule 11.1): 49 and 50 for PR 0, then 51/52, 53/54, 55/56, and 57/58 for PR 4, because stock.md ends at 47 and 48. That is +10 on top of the previous update. The page and the Render server must be released together.
2. `ITEM_CODES` gains 61 to 126: 61 `withyRod`, 62 to 71 the fish, 72 to 75 the machines, 76 to 94 the cordials, 95 to 113 the dried goods (the 16 crops first, wild ones last, then fruit), 114 to 116 the churned goods, 117 to 126 the smoked fish, in the order of their tables. `ITEM_NAMES` lists them last, in that order. That is +66 on top of the previous update.
3. `FarmPlayer` gains `lineX` and `lineY` (`uint8`; `lineX` 255 means no line) and `biteAt` (`uint32`). `biteAt` can be up to 9 s past the end of the day.
4. `FarmRoomState` gains `machines`: map, key = tile index as text, value `FarmMachine` with `kind`, `item` (0 = empty) and `rarity` as `uint8`, `readyAt` as `uint32` (at most about 8.1 x 10^8). `orderExtras` is a `uint8` with bit 0 `catch` and bit 1 `make`. `mostPlayers` is a `uint8`, because the page shows the limit. `orderProgress` is as long as the board.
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
| `MAX_MACHINES` | 4 of each kind for one player; 1 more of each for every further one of `mostPlayers` |
| `ORDER_CATCH`, `ORDER_CATCH_SPREAD`, `REWARD_PER_CATCH` | 8, 4, 15 |
| `ORDER_MAKE`, `ORDER_MAKE_SPREAD`, `REWARD_PER_MADE` | 6, 3, 40 |
| `ORDER_MAKE_MACHINES` | 4 |
| UI: `RIPPLES`, `RIPPLE_MS`, `RIPPLE_HIT_MS`, `RIPPLE_CALM_MS` | 3, 1000, 150, 300 |
| UI: `CATCH_CARD_MS`, `CARD_MARGIN_PX` | 4000, 12 |
| Renderer: `ROD_POINTS` | rule 12.6 |

A unit test keeps `REEL_MIN_MS` at or below the start of the third ring's turn, `2 * RIPPLE_MS + RIPPLE_MS / 2`: the earliest honest end in either form.

### 12. Art

**+77 ids and +83 frames** on top of the previous update, so the manifest totals become 441 ids and 551 frames. All original, in the existing palette.

| Ids | Size | Frames | Count |
|---|---|---|---|
| `item.withyRod`, `item.{machine}` (the same drawing as `machine.{kind}`) | 16x16 | 1 | 5 |
| `item.{fish}` | 16x16 | 1 | 10 |
| `machine.{kind}` (empty) | 16x16 | 1 | 4 |
| `machine.{kind}.busy` | 16x16 | 2 | 4 |
| `machine.done` | 8x8 | 1 | 1 |
| `item.{product}`: put together by the bake script from the raw item and one of four wrappers | 16x16 | 1 | 51 |
| `fish.float` (rest, dip), `fish.lamp` (off, lit) | 16x16 | 2 | 2 |

To draw by hand: 28 frames (rod 1, fish 10, machines 12, done tag 1, float 2, lamp 2).

1. **Products**, as drawn in `pantry-sprites/A.png`, variant A (`products.ts`, `A` and `smoked`). The wrapper is the picture and fills the tile; the raw item is printed on it as a 6 x 6 mark. Crops use the marks of their seed packets, and the six items of stock.md get one mark each, which is not a manifest entry.
   - a. **Cordial:** a stoppered glass bottle with a wide paper label, the mark on the label.
   - b. **Dried:** a string along the top edge with two marks hanging from it, the right one 3 px lower, each with an ink outline.
   - c. **Churned:** a lidded wooden box with a paper band, the mark on the band.
   - d. **Smoked:** the fish itself, wrapped in a band of green leaf 5 px wide, with a curl of smoke. See rule 12.3 for its place.
   The bake keeps these compositions as data, like the rest.
2. **Fish**, as drawn in `pantry-sprites/B.png`, variant B (`art-b.ts`, `fish`). Each leaps diagonally, head at the upper right, tail at the lower left; the wickfin and the murkwhisk lie flatter, and the stormlug stands in its S. Told apart by outline first: siltwink = a plain slim body with one very large pale eye; reedmump = a fat rounded body; dapplegill = a tall oval with spots; rainskit = thin with long side fins; sunflick = a tail as wide as its body; murkwhisk = low with four whiskers; frostnib = a long pointed nose; wickfin = one upright fin like a candle flame; stormlug = a thick banded body bent in an S; moonladle = a round head on a thin, curved body. The patterns are stored as rows, not made by a generator.
3. **Fish of B beside the items of A.** All are 16 x 16 px in the same box, in the same palette, with the same rule: a 1 px ink outline round the whole shape, and whiskers may pass it. The products of A stand upright and the fish lean. That is meant: in the bag and in the log a fish reads as a fish before its kind is read. Two rules keep the mix in order:
   - a. On a smoked fish the leaf band covers columns 4 to 8 (counted from 0) and the smoke stands at columns 0 to 2, both at the tail end, so the eye and the head stay free. Variant A has them at columns 6 to 10 and at the right, which would cover the eyes of B's siltwink and moonladle. The band follows the body, not the whiskers, and on the wickfin it starts at row 7, below the flame.
   - b. The log and the bag draw all items at the same whole multiple, never turned or mirrored.
4. **Machines**, as drawn in `pantry-sprites/A.png`, variant A (`art-a.ts`, `machines`): side view, plain timber (`bark-light`, `bark-mid`, `bark-dark`) with `stone-mid` bands and an ink outline. Told apart by outline: a screw in a frame over a tub; a slanted frame with slats; an upright tub with a side paddle; a low stone box with a short flue. The two working frames: the plate comes down and `berry` pulp shows; `pumpkin` slices lie on the slats and glint; the paddle turns from a plus to a cross under white foam; embers glow and the smoke bends. All are one tile high, like the chest.
5. **Done tag** `machine.done`: 8 x 8 px, `paper` with an ink edge and an ink tick. It stands in the upper right corner of the machine's tile, in the layer of the rarity markers, which is drawn over crops and machines; the rarity marker keeps its own lower left place.
6. **The held rod.** Today's renderer draws no tool in a hand. This update adds the rod only, and only from `lineCast` until the line comes in; a rod that is just selected is not shown. While the line is out the player holds frame 2 of the `use` pose. The renderer draws the rod as a straight stroke from the hand point to the tip point: 1 art px of `bark-light` with 1 art px of ink on its right and lower side. `ROD_POINTS`, in art px from the upper left corner of the 16 x 24 player frame:

| Facing | Hand | Tip | Order |
|---|---|---|---|
| right | (10,14) | (25,-3) | over the farmer |
| left | (5,14) | (-10,-3) | over the farmer |
| up | (14,14) | (20,-8) | under the farmer |
| down | (14,15) | (21,29) | over the farmer |

   Facing right, the cast shows (7,10) to (2,-8) with `use` frame 0 and (12,13) to (29,2) with frame 1; facing left mirrors them with `x` = 15 - `x`. Facing up and down, and with reduced motion, the rod stands at the points of the table at once.
7. **Line and float.** The float stands on the middle of the line's tile, for a diagonal target too. The line is one 1 art px stroke of `paper` from the tip to the top of the float, sagging a little. Rod and line share one pooled `Graphics` per player. The rings are drawn by the ticket, not by the renderer.
8. The rod's icon, the float and the lamp are those of `pantry-sprites/A.png`: a straight shoot with a short line, a round bobber in `berry` and `paper`, a small lantern whose light is `sun` with rays at its sides.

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

The design choices of 2026-12-25 add no new item name.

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
- PP-AC-14 [unit] Placing follows rule 6.3 on every kind of tile; on a farm with `mostPlayers` 1 the fifth of a kind gives `limitReached`, one of another kind is placed; one that would close off part of the farm gives `cutsOff`; steps are blocked; no object is generated or regrows there; the ring lanes stay open.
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
- PP-AC-24 [unit] The biggest legal farm with 28 busy machines and a bin of every item and rarity is under `MAX_SAVE_CHARS`.
- PP-AC-25 [server test] Two clients: one casts, both see the line; one loads, the other takes the product out after the time; the older protocol version is refused with `ERR.version`.

Interface:

- PP-AC-26 [unit] Mini-game: presses at the three touches give 3; at 149 ms off a hit and at 151 ms off a miss; one press uses one ring; a held key gives 0 or 1; a press before the bite does nothing; it stops while paused; it sends exactly one `reel`, never before `REEL_MIN_MS`.
- PP-AC-27 [unit] With reduced motion the window is 300 ms each side, no ring is drawn and no float dips, the lit lamp's field alone shows "Now", and the same presses give the same `reel`.
- PP-AC-28 [unit] `hintFor` gives each text of rule 7.1, and the machine card's view each row of rule 7.2a for all four machines, with "tomorrow" and "by morning" at the right times. `contextAction` on a machine gives `collect` only when it is done. A held Space loads each machine passed once, and never lifts or places one.
- PP-AC-29 [playtest `farm-pantry-base`] A save from the version before opens in the browser with all it held, a day is played, and a reload keeps it. 0 console errors.
- PP-AC-30 [playtest `farm-fishing`] Keyboard only, DEV seed: buy the rod, cast at the home pond, meet three rings and find the fish in the bag; let one get away; walk away from one. The same with reduced motion. Two players: each sees the other's rod and float, and no ticket for it. Screenshots at 1280x720 and 800x700 of the ticket in both forms and of the result. 0 console errors.
- PP-AC-31 [playtest `farm-machines`] Buy, place and load a press; sleep; the summary says it is done; take the cordial with E, ship it, and see its price paid. Fill the bag and be refused, with the product kept. Lift a busy rack: the question opens with the focus on "Leave it", the held press does not answer it, Escape keeps the rack, and "Lift it" gives rack and crop back. Reload with a load running. 0 console errors.
- PP-AC-32 [playtest `farm-pantry-orders`] On a DEV save one day before a season's end with a caught fish and four machines, the new board shows both extra cards; a catch and a product raise them; the board is read and an order delivered by keyboard only; the co-op recap names a "Best at" for fishing. 0 console errors.
- PP-AC-33 [playtest `farm-pantry`] A scripted late farm plays seven days with crops, fish and all 16 machines, and prints gold a day from raw goods and from products. Raw goods earn more. 0 console errors.
- PP-AC-34 [check] Typecheck, lint, all tests, the bake check and the build pass, the name search on `docs/` finds nothing, and all older farm playtests still pass. The four account playtests pass after PR 0.

Design choices of 2026-12-25:

- PP-AC-35 [unit] `mostPlayers` is 1 on a new farm, rises with each `join` to the number present, and does not change when a player leaves, comes back, or a day ends. The limit is 4, 5, 6 and 7 for 1 to 4. A farm that had four players and is loaded alone still takes a seventh press and refuses the eighth. The migration takes it from `orders.size`. A save with 5 presses and `mostPlayers` 1, or with `mostPlayers` 0 or 5, gives null.
- PP-AC-36 [unit] The ticket's view: ring radius 48 at a ring's start, 34 half a second before its touch and 17 at the touch; ring 2 is in field 2 only; count and straw box name the ring whose turn it is; a hit gives a tick, each kind of miss an empty box; each result gives the texts of rule 7.12g. The renderer gets no ring.
- PP-AC-37 [unit] `placeCard` at both sizes: above in the open field; below at the top edge and with the farmer above the machine; right when neither has room; left at the right edge as well. The card never covers the farmer, the strip or the hotbar, and always lies in the window.
- PP-AC-38 [unit] The rod shows from the cast until the line is null, for other players too, with the points of rule 12.6 for each facing; left is the mirror of right.
- PP-AC-39 [unit] Art: the ten fish have ten different outlines, all products differ in pixels, no fish has a coloured pixel at its edge without ink, a smoked fish keeps every pixel of its fish right of column 8, and the done tag lies inside its tile.
- PP-AC-40 [playtest `farm-machines`] At 1280x720 and 800x700, on a farm with 7 presses in two rows without a gap: every machine and every done tag can be seen; the card opens above and below; the shop's tab has no sideways scroll and no cut text, and one machine is bought by keyboard only.
- PP-AC-41 [playtest `farm-pantry-orders`] A board of 8 orders and a co-op summary of four players: the board does not scroll at 1280x720 or 800x700, the summary keeps its button in view, and Up, Down and Tab reach every order and its button.

## Task breakdown

Stacked pull requests, each cut from the one before, on top of the last PR of stock.md. Models and ownership: [PLAN.md](PLAN.md).

| PR | Tasks | Covers | Playtest |
|---|---|---|---|
| **0 Base** | Types, constants, save and migration, schema and codes, `mostPlayers`, prediction field, item names and prices, all art and the wrapper step of the bake. No visible change | PP-AC-13, 21, 23, 24, 29, 34, 35 (count and save), 39 | `farm/pantry-base.mjs` |
| **1 Fishing** | `fishing.ts` in the engine, `rarityAt`, the shop tab with the rod; the mini-game and the ticket in both forms; held rod, line and float; hints, sound, How to play | PP-AC-1 to 9, 22, 25 to 28, 30, 34, 36, 38 | `farm/fishing.mjs` |
| **2 Machines** | `machines.ts` in the engine, place, load, take out, lift, the limit; shop rows; sprites and done tag; the machine card with its question; summary line, map panel, How to play | PP-AC-10 to 12, 14 to 17, 22, 25, 28, 31, 34, 35 (limit), 37, 40 | `farm/machines.mjs` |
| **3 Orders and recap** | `extras`, two order kinds, two tallies, the recap table, the board as index and open order | PP-AC-18 to 20, 32, 34, 41 | `farm/pantry-orders.mjs` |
| **4 Balance** | The played week, the price pass, design critique at both sizes | PP-AC-33, 34 | `farm/pantry.mjs` |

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
| Pulp press | 3 | 73 | 218 | 6 days |
| Sun rack | 2 | 101 | 203 | 8 days |
| Ember box | 3 | 24 | 71 | 12 days |
| Paddle churn | 3 | 42 | 126 | 8 days |

- **A gold sink.** All 16 cost 18,000 gold, 220 wood and 108 stone (user decision, 2026-12-26). That is more than all twelve upgrades (13,400 gold), and it comes after them. A `light` map holds about 1,430 wood and 1,250 stone, so the materials are there after tools, chests and pens.
- **With four players** a farm can place 28 machines. All cost 31,500 gold, 385 wood and 189 stone, still within a `light` map's materials. They take 77 loads a day and add about 4,300 gold; four players also bring four times the energy to the field.
- **Raw shipping stays the main income.** A late field with channels, level 3 tools and 100 energy plants about 62 flarecurls a day, for about 7,250 gold profit. Four full lumbrel pens add near 1,280. All 16 machines add about 2,500 with these inputs, and need 44 loads a day for it. They use 20 crops a day; the rest is best shipped raw.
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
11. **The exact limit rule** (the user chose "4 of each, plus more per extra player"): one more of each kind per extra player, counted from the most players ever present at once, so at most 7 of each. The count is stored, because the players present now would make the limit shrink. A friend's short visit raises it for good; that is accepted.
12. An older save takes the count from `orders.size`. More players may have been there once, but no save says so; the next join puts it right.
13. The `make` order still does not grow with the players, and still appears from 4 placed machines on.
14. The done tag stands on the machine in place of the drawn product above it. This is smaller than a rule that keeps the row behind a machine free, and what the product is stands on the card.
15. The rod is shown only while it is used. Showing every tool in the hand would be a change of its own.
16. The rod and the machines share one shop tab, and the open item is the shop's ticket. A tab for a single rod would be nearly empty.
17. The board index and the recap table hold for all farms, also those with none of the new orders.
18. Machines take the produce of wild crops, as "any crop" says.
19. The texts of rules 7.2 and 7.12 come from the design; "Dry 1", "Churn 1", "Smoke 1", the last words of the full-bag line, "Space: Lift", the rod's facts and the "Counts" texts were added here.

## Out of scope

Bait, tackle, rod levels, fish size records, nets and traps, ponds of one's own, eating fish or products, recipes with two inputs, batches, fuel, machine upgrades, machines that load or empty themselves, ageing goods, quality changes in a machine, orders for one named fish or product, a fish collection page ("Ledger" brings the log), changing the update's rules by a world setting.

## Answered by the user (2026-12-25)

1. A switch that lands fish without the timing game: **no**. The wider window of reduced motion stays.
2. Machines per farm: **4 of each, plus more per extra player**. Rule 6.4 has the exact form, assumption 11 the reason.
3. The look: variant A for the rod, machines and products, variant B for the fish; variant C for the fishing game, board, shop and recap, variant B for the machine card.

No open questions are left.

## Risks

- **A cast straight up hides the float.** The rod, line and float are drawn under the farmer (rule 12.6), so a farmer facing up covers the float and its dip. Left as it is (user, 2026-12-25): the ticket above the hotbar shows the bite. To be looked at in the design critique of the first build.

- **All numbers are paper numbers.** The first ones to watch are `ENERGY_CAST`, the factors and the prices of machines. PR 4 plays a week.
- Every list, table and text that names each produce item grows by 61. `isProduceId` of stock.md must cover fish and products, or they cannot be shipped; a test that lists every item covers it.
- Five tools leave three hotbar slots, and fish and products add many stacks. A chest by the pond and by the machines helps, but watch it in play.
- 51 products look alike at 16 px. The wrapper must read first, and the name in the hint has to do the rest.
- Three specs below this one are drafts. The save version, protocol numbers, item codes, order positions and art totals here move with them.
- The board shows one order at a time, so reading a second one costs a press. The index has its goal and count, which is most of it.
- In the ticket the eyes leave the float, and the target is only 34 px wide. PR 1 tries it by hand before the numbers are fixed.
- A machine card covers a part of the field while you face a machine: about 4 by 2 tiles at 1280x720 and 5 by 3 at 800x700 when busy. It is gone as soon as you walk.
- **Not yet drawn**, only ruled here: B's fish beside A's items in the bag and the log; A's leaf band on B's fish (a trial with the design's own script gave ten different pictures with free eyes); the done tag; the card below, right and left of a machine; the shop's index on clearing.md's shelf and the open item on its ticket, both narrower than drawn; the boxes for limits 5 to 7; the open order of a kind that counts by itself; the rod facing left, and its wind-up facing up or down. PR 0 to 3 each show theirs before they are merged.
- In A, brown machines stand on brown soil. If they are hard to see in play, their outline and the done tag have to carry it.
- The far pond is in the new land, so its best fish need cleared ground first. A path to it exists only as far as the ring lanes.
- The ripple timing was not tried by anyone. 150 ms may be too hard with a wireless keyboard or a slow screen; it is one constant.
