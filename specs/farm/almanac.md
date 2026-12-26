# Almanac update spec (Tillwick): orders, upgrades, weather, water channels, co-op recap, world settings, rarity, mystery seeds, luck

Status: **final, 2026-12-19 (user decision).** The user approved the build the same day, with the change to the frozen [`types.ts`](../../src/farm/engine/types.ts) in rule 10. Tasks: [PLAN.md](PLAN.md) phase 9. The roadmap updates [clearing.md](clearing.md), [stock.md](stock.md), [pantry.md](pantry.md) and [ledger.md](ledger.md) amend this spec (where they differ, they win), and all four are released together in one release (user decision, 2026-12-25).

## Purpose

Today gold buys only seeds, energy caps a solo farm at about 40 plots, and nothing sets a goal. This update adds:

1. **Season orders** on a quest board: five goals each season.
2. **Upgrades**: gold changes how you work.
3. **Weather** with a forecast that is always right.
4. **Water channels** that carry the pond to your fields.
5. **Co-op recap**: who earned the most, who earned the least, and what each player did best. Also pings and purchase notices.
6. **World settings**: whoever makes a farm chooses how it plays, down to the walking speed.
7. **Rarity**: a crop can ripen common, rare, epic, legendary or mythic, for a bigger harvest and a better price.
8. **Mystery seeds**: packs of 3, 5 or 10 seeds of six new crops that the shop never sells on their own, each with its own effect.

## Scope

Changes to the engine, protocol, farm server, net client, renderer, UI, art and playtests of Tillwick. It amends [game.md](game.md), [sync.md](sync.md), [ui.md](ui.md) and [art.md](art.md). **Where they differ, this spec wins.** Everything it does not mention stays as it is.

## Definitions

| Term | Meaning |
|---|---|
| day index | `dayIndex = ((year - 1) * 4 + s) * seasonDays + day - 1`, where `seasonDays` is the farm's season length (rule 14), with `s` = the season's position in `SEASONS`. Spring 1 of year 1 is 0 |
| season index | `(year - 1) * 4 + s` |
| board | The five orders of the current season, worked out from the seed (rule 3). Also the map object where they hang |
| level | 1 to 3, for each of the four upgrade lines (rule 4) |
| swath | The tiles one action changes (rule 4.3) |
| channel | A laid water channel on one tile (rule 5) |
| fed | A channel the pond's water reaches (rule 5.4) |
| tally | What one player did today or this season (rule 6) |
| shop crop, pack crop | One of the six crops of game.md rule 9; one of the six new crops of rule 17 |
| crops of a season | The **shop crops** whose `seasons` include it, in `CROPS` order. Pack crops never appear in the seed list of the shop or in a `deliver` order |

| rarity | `common`, `rare`, `epic`, `legendary`, `mythic`, in that order (rule 15) |
| settings | The farm's world settings (rule 14). Every number elsewhere in this spec is for the default settings |

## Rules

### 1. Seeded streams

1. Weather, boards and crop rarity are **pure functions of the farm seed and the date** (rarity also of the tile). Weather and boards are never stored, and none of the three ever draws from `state.rng`, so the harvest bonus sequence of game.md rule 14 does not change. The seed is already synced, so a co-op client works them out itself.
2. `stream(seed, index, salt)` starts a mulberry32 generator (game.md 14.1) at `(seed ^ Math.imul(index + 1, STREAM_STEP) ^ salt) >>> 0`. Draws use `nextInt` of game.md 14.2.
3. Vectors, first raw output: `stream(1, 1, WEATHER_SALT)` gives 3617524416; `stream(1, 0, ORDER_SALT)` gives 2202059842.

### 2. Weather

1. One weather per day: `weatherOn(seed, dayIndex)`. Day index 0 is always `clear`, and settings can limit the kinds (rule 14.2). Otherwise `r = nextInt(100)` from `stream(seed, dayIndex, WEATHER_SALT)`, and the result is the first kind, in table order, whose running total of chances is greater than `r`.

| Kind | Spring | Summer | Autumn | Winter | Effect that day |
|---|---|---|---|---|---|
| `clear` | 45 | 45 | 45 | 40 | None |
| `rain` | 35 | 15 | 30 | 15 | Every plot is watered in the morning. New plots start watered. Drawn and named "Snow" in winter, same effect |
| `storm` | 5 | 10 | 10 | 0 | As rain, and watered crops grow **2** days that night instead of 1 (never past ripe) |
| `bright` | 15 | 30 | 10 | 20 | The harvest bonus chance is `BRIGHT_BONUS_PERCENT` instead of `HARVEST_BONUS_PERCENT` |
| `frost` | 0 | 0 | 5 | 25 | Channels are frozen that morning and water nothing. The watering can still works |

2. No weather ever kills a crop, takes gold or costs energy. Each kind is something to plan around: plant before a storm, hold ripe crops for a bright day, keep the can ready for a frost.
3. The forecast is `weatherOn(seed, dayIndex + 1)`. It is always right, and players can always see it.
4. Vector, seed 1, day index 0 to 13: clear, storm, rain, rain, clear, rain, clear, rain, bright, clear, bright, bright, clear, storm.

### 3. Season orders and the quest board

1. **The board** is a new map object, terrain `board`, map character `Q`, at `BOARD_TILE` = (16,4), the east end of the path in front of the shop. Row 4 becomes `F.###D###...====Q....B........~~~~~....F`. It is not walkable. That tile was path, so no saved plot can be lost.
2. `boardOf(seed, year, season, size, settings)` gives five orders, in this order. Draws from `stream(seed, seasonIndex, ORDER_SALT)`: first crop A, crop B, crop C, then the count of orders 0, 1, 2 and 3.

| # | Kind | Goal | Base amount | Reward in gold |
|---|---|---|---|---|
| 0 | `deliver` | Crop A: any crop of the season | `ORDER_SMALL[A] + nextInt(3)` | 150 % of sell value |
| 1 | `deliver` | Crop B: any crop of the season except A | `ORDER_SMALL[B] + nextInt(3)` | 150 % of sell value |
| 2 | `deliver` | Crop C: any crop of the season that does not regrow | `ORDER_LARGE[C] + nextInt(5)` | 175 % of sell value |
| 3 | `harvest` | Harvest this many produce items, any crop, bonus items included | `15 + nextInt(5)` | 10 per item |
| 4 | `bigDay` | The bin pays at least this much on one night | `ORDER_BIG_DAY[season]` | 40 % of the goal |

   Rewards round down. Sell value is `amount * sellPrice`.
3. **Scaling.** `amount = ceil(base * (size + 1) * (min(year, 5) + 1) / 4)`. `size` is 1 to 4: the players present on the season's first morning. It is stored as `orders.size`, so the board never changes mid-season. A new farm starts at size 1. The order setting and long seasons change the amount further (rule 14.3). So a full four-player farm gets 2.5 times the solo amount, and year 5 gets 3 times year 1.
4. **All five orders are open from the first morning.** There is nothing to accept and no limit. They end with the season.
5. **Deliver.** At the board, `deliver { order, slot, count }` moves produce from a slot into a `deliver` order. It takes `min(count, amount left)`; the rest stays in the slot. Any player can add to any order, in parts.
6. `harvest` counts by itself on each harvest. `bigDay` keeps the season's best night and is checked when the bin pays.
7. **Reward.** When progress reaches the amount, the gold goes to the shared wallet at once (capped at `MAX_GOLD`) and `orderDone` is emitted. No claim step. Progress never passes the amount.
8. **Ribbon.** When all five are done, the farm earns that season's ribbon: `ribbons[season] += 1` (cap `MAX_RIBBONS`). One of each season is the long-term goal.
9. **No loss.** At the season's end, each unfinished `deliver` order pays back `progress * sellPrice`. So the board is never a worse place for produce than the bin, except that the money comes later.
10. Vector, seed 1, year 1, size 1:

| Season | 0 | 1 | 2 | 3 | 4 |
|---|---|---|---|---|---|
| Spring | 5 sunpod | 7 dewbulb | 10 dewbulb | 15 | 250 gold |
| Summer | 7 brindlehusk | 6 flarecurl | 16 brindlehusk | 17 | 600 gold |
| Autumn | 6 brindlehusk | 5 duskgourd | 11 duskgourd | 18 | 800 gold |
| Winter | 4 duskgourd | 9 snowknot | 11 duskgourd | 16 | 800 gold |

11. Worked example, that spring: rewards are 225, 525, 875, 150 and 100 gold.
12. **The first spring must be completable by one careful player, and not by accident.** Its hardest board is 6 sunpod, 7 and 14 dewbulb, 19 harvests and 250 gold. Plan on paper: day 1, plant 10 dewbulb and 3 sunpod (91 energy, 140 gold); day 4, harvest, fill the small order, plant about 17 more; day 5 and 7, sunpod; day 7, the second dewbulb harvest fills the rest. AL-AC-16 proves it with a scripted farm. If that script cannot finish, lower the base amounts, not the rule.

### 4. Upgrades

1. Upgrades belong to **the farm, not to a player**. One purchase improves everyone's tools, also for players who join later. So four players never pay four times or argue over whose can is better.
2. Four lines (eight now: [clearing.md](clearing.md) rule 4 adds two, rules 4.7 and 4.8 one each), each at level 1 on a new farm, bought in order at the shop counter during opening hours with `upgrade { line, level }`. `level` is the one the button offered. If somebody else bought it first, the press is refused (`alreadyUpgraded`), so nobody pays a price they did not see:

| Line | Level 1 | Level 2 | Price | Level 3 | Price |
|---|---|---|---|---|---|
| `hoe` | 1 tile, 4 energy | 3 wide, at most 8 energy | 300 | 5 wide, at most 10 energy | 1500 |
| `wateringCan` | 1 tile, 2 energy | 3 wide, at most 4 energy | 500 | 5 wide, at most 5 energy | 2500 |
| `basket` (harvest) | 1 tile, 1 energy | 3 wide, at most 2 energy | 400 | 5 wide, at most 3 energy | 2000 |
| `sluice` (channels) | Water runs 12 tiles | 28 tiles | 800 | 52 tiles | 2500 |

   All eight cost 10,500 gold. Planting stays one seed at a time.
3. **Swath.** `actionTiles(state, playerId, tx, ty)` lists the tiles an action would change: the target first, then 1 tile to each side, then 2 tiles, as the level allows. Sides run **across** the facing: along x when facing up or down, along y when facing left or right. The lower coordinate comes first at each distance. So walking down a field with the key held works a strip 3 or 5 wide.
   - a. The **target itself must be valid**, as today, and in reach. If it is not, the action is refused with today's reasons.
   - b. A side tile is skipped without a message when it is off the map or the same action would not be valid there. Side tiles need no reach.
   - c. Seeds, and laying or lifting a channel, always act on the target only. A side tile with a channel is never touched by the hoe.
4. **Energy.** `cost(n)` for `n` tiles is the lowest `min(n * base, the level's maximum)` among the levels the farm owns (its own and every lower one) whose width is at least `n`. So 3 tiles cost the same at level 3 as at level 2. If the player cannot pay for the whole swath, tiles are dropped from the end of the list until they can. `noEnergy` only when one tile is too much. So an upgrade never costs more than the old tool for the same tiles.
5. **Wide harvest.** Tiles are taken in swath order, with one bonus draw per tile harvested. A side tile whose produce does not fit in the bag is skipped, makes no draw, and is not paid for. `inventoryFull` only when the target does not fit.
6. One event per tile changed, with today's event types.
7. **Energy limit** (line `energy`, 2026-12-26). Level 2 costs 1000 gold, level 3 costs 4000, no materials. `baseEnergy(state)` = `min(UPGRADE_ENERGY_CAP, settings.energy + UPGRADE_ENERGY * (level - 1))`, with the values 200 and 50: a Standard farm goes 100, 150, 200.
   - a. Skills ([ledger.md](ledger.md) rule 2.2a) add to it, above the cap.
   - b. A farm at the cap has no next level (`maxLevel`): a 150-energy farm buys one level, a 200-energy farm none.
   - c. Buying raises the limit at once but gives no energy: players wake with the new amount the next morning.
   - d. Save version 7 adds the line at level 1 to older saves.
8. **Rod** (line `withyRod`, 2026-12-26). Level 2 costs 800 gold, level 3 costs 3000, no materials. It improves every rod on the farm, and a farm may buy it before anyone owns a rod.
   - a. A fish is **scarce** when its weight in [pantry.md](pantry.md) rule 4.3 is at most `SCARCE_WEIGHT` = 20: Sunflick, Wickfin, Stormlug and Moonladle. `ROD_SCARCE_FACTOR` = 1, 2, 3 by level multiplies the weight of the scarce fish that fit.
   - b. Season, weather, time and pond still decide which fish fit. The rarity roll does not change.
   - c. Save version 7 adds the line at level 1 to older saves.

### 5. Water channels

1. **Item.** `channel`, "Clay channel", `CHANNEL_PRICE` = 30 gold, stacks to 99. Sold at the counter in every season. It cannot be shipped.
2. **Lay it** with Use on the target tile: soil without a crop, or path that is not a spawn tile. Cost `ENERGY_CHANNEL`. If the soil was tilled, its plot entry is removed. The path carries water too: it is drawn with a grate. Without this, row 5 and column 20 of the map would cut the pond off from every field.
3. **Lift it** with the hoe on the target: the item returns to the bag, at cost `ENERGY_CHANNEL`. Soil becomes a tilled plot (watered if it is raining); path becomes path again. `inventoryFull` if the item does not fit. No gold is lost by changing a layout. Only a fresh press lifts: a held hoe never lifts a channel it walks onto (ui.md rule 7.9e).
4. **Flow.** Water starts at each channel that touches a `water` tile on a side (4 ways) and runs from channel to channel, also 4 ways. A channel is **fed** when the shortest such run, counting itself, is at most `SLUICE_REACH[level]` tiles. `fedChannels(state)` returns the fed tiles, ascending.
5. **Watering.** Each morning, unless the weather is `frost`, every plot among the 8 tiles around a fed channel is watered. Laying a channel does not water anything that day; the art shows at once whether it is fed, so a mistake is visible before night.
6. Channels never block walking, never break, and stay through every season.
7. What that means on the map, counted on `MAP_ROWS`: of the 5,086 soil tiles, the ponds can serve at most 1,187 at sluice level 1, 3,155 at level 2 and 4,924 at level 3 ([clearing.md](clearing.md) rule 1). The field south of the crossroads starts 13 tiles away, so the first channel field is a short walk from the pond and the one by the house is a later project.
8. Why they matter: a watered-by-hand dewbulb costs 8 energy from planting to harvest; beside a channel it costs 2.

### 6. Tallies and the recap

1. Every `PlayerRecord` holds two tallies, `today` and `thisSeason`: `{ earned, tilled, planted, watered, harvested }`, integers, capped at `MAX_TALLY`. They live in the record, so a player who leaves and returns keeps them.
2. `earned` is the sell value, rarity included, of the produce that player put in the bin or delivered to an order. Order rewards belong to the farm and count for nobody. `tilled`, `planted` and `watered` count tiles, and `harvested` counts produce items. Rain and channels count for nobody.
3. At the day's end `dayEnded.tallies` gets one row per player who was present or did anything today, ascending id: `{ playerId, name, ...today }`. On a season change `dayEnded.seasonTallies` gets the same from `thisSeason`; otherwise it is null. Then `today`, and on a season change `thisSeason`, go back to zero for every record, absent ones too.
4. **Standings are secret until the morning.** Live tallies are not synced. The reveal is the fun part.
5. `recap(rows)` (UI, pure) turns the rows into what rule 9.5 shows:
   - a. Rows are sorted by `earned`, highest first, then by id.
   - b. **Top earner**: every player with the highest `earned`, if it is above 0.
   - c. **Lightest purse**: every player with the lowest `earned`, among rows whose five numbers are not all 0. Someone who only just joined is never last.
   - d. With fewer than two rows that qualify, or when all of those earned the same, neither title is given. The line is then "Everyone earned the same." or, with one row, nothing.
   - e. **Best at.** Each player with any work also gets one line: the field among `tilled`, `planted`, `watered`, `harvested` where their share of the farm's total is largest (ties: that order), as "Watered 62 % of the crops". So the player with the lightest purse is also the one who kept the field alive.
   - f. A row with five zeros reads "Took the day off", in the season recap "Took the season off". A player who only shipped or delivered has no "Best at" line.

### 7. Pings and notices (co-op)

1. `ping { kind, tx, ty }` with `kind` `look` or `cheer`. It changes nothing in the farm and emits `pinged` to everyone. `look` marks any map tile for `PING_MS`; `cheer` shows above the sender. No text is ever sent, so this is not chat.
2. The client sends at most one ping per `PING_COOLDOWN_MS`. The server's rate limit (sync.md 9.4) is the hard limit. The renderer keeps one ping per player; a new one replaces it.
3. Notices use the toast line, for other players' actions only: "Ada bought 9 Dewbulb seeds for 180 gold.", "Ada upgraded the watering can to level 2 for 500 gold." `orderDone` is announced to everyone: "Order done: 7 Dewbulbs. 525 gold."
4. **Pennant.** The top earner of the day wears a small pennant on their name plate, before the name, until the next day's end (all of them on a tie). Each client takes it from the last `dayEnded` it received; it is not saved, so it is gone after a reload. Co-op only.

5. **Drawing a ping.** The mark stands in the labels layer, above night and weather, at the world's zoom. A `look` stands on its tile with the sender's name over it; a `cheer` follows the sender, over their name plate. A mark outside the view stands at its nearest edge, clear of the HUD, with the name and an arrow (left or right first, else up or down). Marks hop 3 art px; with reduced motion they stand still.

### 8. Day end

Replaces game.md rule 4. New steps are in bold; the others are unchanged.

1. Pay the bin. **If it paid more than the best night so far, update the `bigDay` order (rules 3.6 to 3.8).**
2. Grow watered live crops by 1 day, **or 2 if the ending day was a storm**, never past `growthDays`. **A crop that becomes ripe in this step rolls its rarity (rule 15.2), with charmworts as they stood at the start of the night. Then ripened echopods copy, in ascending tile index (rule 17.6e).**
3. Clear watered flags.
4. Restore energy.
5. Advance the date, `clockMs = 0`.
6. On a season change, wither crops that do not grow in the new season.
7. **On a season change, pay back unfinished deliveries (rule 3.9), then set `orders` to `size` = players present and five zeros.**
8. **Morning water for the new day: `rain` or `storm` waters every plot; otherwise, unless `frost`, fed channels water theirs. Growing mistcups water theirs in any weather. `packBought` becomes false.**
9. Wake everyone; spawn.
10. **Take the tally rows, then reset them (rule 6.3).**
11. Emit `dayEnded`, `seasonChanged`, `withered` as before, **after any `orderDone` of step 1**.

### 9. Interface

1. **Quest board** (overlay `board`, opened with E; context action `orders`, "E: Read the board"; after the bin in the order of ui.md rule 7.6). Title "Season orders", then "N days left" ("Last day" on the season's last day). Five paper cards in order:
   - a. Each shows the goal ("Deliver 7 Dewbulbs", "Harvest 15 crops", "Ship 250 gold in one day"), progress as a bar **and** as text ("3 of 7"), and the reward.
   - b. A `deliver` card has one button, "Deliver N", with N = what your bag holds, at most what is left. It sends one `deliver` per slot used. Without any, it is disabled with the reason "None in your bag".
   - c. A finished card carries a stamp and the word "Done".
   - d. Below: tomorrow's weather in one line, and the farm's ribbons as four counts.
   - e. It does not pause a solo game, like the shop.
2. **Shop** gets three headings under the existing seeds: "Mystery seeds" (rule 17.8 to 17.10), "Channels" (one row like a seed row: "Waters the 8 tiles around it each morning, if the pond reaches it.") and "Upgrades" (four rows: name, level now, what the next level does, price, Upgrade). A line at level 3 says "Best there is". Disabled buttons give the reason as text.
3. **Weather in the HUD strip**: icon and word ("Rain") beside the date; tomorrow as "Tomorrow: storm". The words show from 1100 px, or 1410 px in co-op, where the strip has more to hold; below that only the two icons, with the words as accessible names. The icon shapes differ, so colour is never the only sign.
4. **Field**: every tile in `actionTiles` shows the reach highlight, so a wide tool is never a surprise.
5. **Day summary** gains, in this order:
   - a. Orders finished that night, and the ribbon if earned.
   - b. The recap, only with two or more rows and as the `recap` setting allows: one line per player with gold earned, the title if any, and "Best at". The titles are words with a small icon. "Lightest purse" uses the same style as every other line: no red, no warning mark, no sound of failure.
   - c. After a season's last day, the season recap under its own heading, then what the board paid back. A solo farm has neither recap. The button stays in view when the sheet scrolls.
   - d. The new day's weather and what it does: "Rain today. Every plot is watered."
6. **Keys**: F pings `look` at the hovered tile, or the faced tile without one; C sends `cheer`. Both do nothing in solo. They are listed in Controls.
7. **How to play** gets a section each for orders, weather, upgrades and channels, and "Playing together" (pings, and the recap as far as the `recap` setting shows it) on a co-op farm and on the menu. Numbers come from the constants (ui.md rule 17).
8. **Weather on the canvas**: rain and snow are at most `MAX_DROPS` pooled sprites; bright days get a warm tint, frost a cool one. A storm is heavier, slanted rain and a darker sky. **There is never a flash or lightning.** Reduced motion: no falling drops, only the tint. Labels and highlights stay above all weather.
9. **Channels on the canvas**: every channel is drawn from the hub and one arm toward each neighbouring channel or pond tile (art.md rule 10). Dry (not fed) shows cracked clay, wet (fed) shows pond water, frozen (fed on a frost day) shows pale ice. The hint says "Lay channel" with a channel in hand and "Lift channel" with the hoe on one. The shop sells it under "Channels" and the sluice is the fourth row of "Upgrades". How to play has a "Water channels" section, and the day summary of a frost day says "Channels are frozen and water nothing."

### 10. Type and save changes (approved 2026-12-19)

```ts
// src/farm/engine/types.ts, additions and changes only
export type Weather = 'clear' | 'rain' | 'storm' | 'bright' | 'frost'
export type UpgradeLine = 'hoe' | 'wateringCan' | 'basket' | 'sluice'
export type UpgradeLevel = 1 | 2 | 3
export type ShopItemId = SeedId | 'channel'
export type ItemId = ToolId | SeedId | ProduceId | 'channel'          // was without 'channel'
export type Terrain = /* as before */ | 'board'
export type OrderIndex = 0 | 1 | 2 | 3 | 4
export type Order =                                                    // computed, never in state
  | { kind: 'deliver'; crop: ShopCropId; amount: number; reward: number }
  | { kind: 'harvest' | 'bigDay'; amount: number; reward: number }
export type Rarity = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic'
export type PackCropId = 'mistcup' | 'zestroot' | 'hastebloom' | 'charmwort' | 'echopod' | 'gildplum'
export type ShopCropId = /* the six shop crops */
export type CropId = ShopCropId | PackCropId            // seeds and produce follow from it
export type CropEffect = 'waters' | 'refreshes' | 'hurries' | 'luck' | 'copies'
export type PackSize = 3 | 5 | 10
export interface Tally { earned: number; tilled: number; planted: number; watered: number; harvested: number }
export interface TallyRow extends Tally { playerId: string; name: string }
export interface OrdersState { size: number; progress: number[] }      // size 1..4; exactly 5 entries

// ItemStack, CropState, ShipLine, HarvestedEvent, ShippedEvent and DeliveredEvent gain:  rarity?: Rarity   (absent means common; 'common' is never written)
// PlayerRecord gains:  today: Tally; thisSeason: Tally
// FarmState and FarmSave gain:
//   upgrades: Record<UpgradeLine, UpgradeLevel>
//   channels: number[]                  tile indices, ascending, unique
//   orders: OrdersState
//   ribbons: Record<Season, number>
//   settings: WorldSettings             rule 14
//   packDraws: number                   seeds drawn from mystery bags so far
//   packBought: boolean                 a pack was bought today; cleared at day end
// CropDef: seedPrice becomes number | null (null for pack crops); gains effect: CropEffect | null;
//   seasons may list all four; growthDays may be up to 8
// FarmSave.version becomes 2. BuyIntent.item, BoughtEvent.item and ShopOffer.item become ShopItemId.

// Intents: deliver { order: OrderIndex; slot; count } | upgrade { line; level } | ping { kind: 'look' | 'cheer'; tx; ty }
//          buyPack { size: PackSize }
// Events:  delivered { playerId; order; item; count; value } | orderDone { order; reward; ribbon: boolean }
//          upgraded { playerId; line; level; cost } | channelLaid, channelLifted { playerId; tx; ty }
//          pinged { playerId; kind; tx; ty } | packOpened { playerId; size; seeds: SeedId[]; cost }   seeds in draw order
// DayEndedEvent gains: weather: Weather (new day); paidBack: number; tallies: TallyRow[]; seasonTallies: TallyRow[] | null
// RejectReason gains: 'notAtBoard' | 'orderDone' | 'wrongItem' | 'cannotPlace' | 'maxLevel' | 'alreadyUpgraded' | 'packSoldOut'
```

1. New checks, in order (game.md 15.2):

| Intent | Checks |
|---|---|
| `deliver` | `unknownPlayer`, `asleep`, `notAtBoard`, `orderDone`, `emptySlot`, `wrongItem` (also for an order that is not `deliver`), `notEnoughItems` |
| `upgrade` | `unknownPlayer`, `asleep`, `notAtShop`, `shopClosed`, `maxLevel`, `alreadyUpgraded`, `notEnoughGold` |
| `buyPack` | `unknownPlayer`, `asleep`, `notAtShop`, `shopClosed`, `packSoldOut`, `notEnoughGold`, `inventoryFull` |
| `ping` | `unknownPlayer`, `asleep` |
| `useItem` with `channel` | after `noItem`: `cannotPlace` (wrong terrain, spawn tile, or a channel is there), `occupied` (a crop, also a withered one), `noEnergy` |
| `useItem` with the hoe on a channel | after `noItem`: `noEnergy`, `inventoryFull` |

2. **Migration 1 to 2**: every upgrade level 1; `channels` empty; `orders` size 1 with five zeros; `ribbons` zero; both tallies zero on every record; default settings; stacks, bin entries and crops are left as they are, which means `common`; `packDraws` 0 and `packBought` false. Everything else is kept. Nothing is watered by loading, even on a rainy day. `SAVE_VERSION` is 2 (6 now).
3. **Validation** (game.md 17.2): levels 1..3; `channels` strictly ascending tile indices on soil or non-spawn path, with no plot on the same tile; `orders.size` 1..4; each progress an integer of 0 or more, cut on load to that order's amount, not refused ([ledger.md](ledger.md) rule 9.4); ribbons 0..`MAX_RIBBONS`; tally numbers 0..`MAX_TALLY`; every setting one of its listed values; every rarity absent or a listed one above `common`, and absent on seeds, tools, channels and unripe crops; bin entries unique by item and rarity; `packDraws` 0..`MAX_PACK_DRAWS`. `day`, `clockMs` and `energy` are checked against the farm's own settings.
4. A page from before this update shows a version 2 save as "saved by a newer version" and leaves it alone. That already works today.

### 11. Protocol changes

1. `PROTOCOL_VERSION` 7 and `ACCOUNT_PROTOCOL_VERSION` 8 (running took 5 and 6). Each later PR of this update that changes a rule raises both by 2, so neither number is ever one the other had. **The page and the Render server must be released together**; in between, co-op players see "This page is out of date".
2. `ITEM_CODES` gains 15 `channel`, 16 to 21 the pack seeds and 22 to 27 the pack produce; `CROP_CODES` gains 7 to 12; all in the order of rule 17.2. `LOCAL_ACTION_TYPES` gains `deliver`, `upgrade`, `ping`, `buyPack`, with the ranges of rule 10.
3. `FarmRoomState` gains `upgrades` (array of 4 `uint8`, order hoe, wateringCan, basket, sluice), `orderSize` `uint8`, `orderProgress` (array of 5 `uint32`), `ribbons` (array of 4 `uint16`, `SEASONS` order) and `channels` (map, key = tile index as text, value `uint8` 1) and `settings` (array of 8 `uint8`, rule 14.1 order, value = position in that setting's list). It also gains `packDraws` `uint32` and `packBought` `boolean`. `FarmPlot` and `FarmBinEntry` gain `rarity` `uint8`, and `FarmPlayer` gains `invRarity` (array of `uint8`, as long as `invItem`), by position in the rarity list, 0 for anything without one.
4. Not synced: both tallies, as well as `rng` and `absent`. `buildFarmState` fills tallies with zeros. The round trip of sync.md 7.3 holds with tallies zeroed.
5. Prediction's scratch state (sync.md 13.3) gets the new fields at their new-farm values, **except `settings`, which must be the farm's own**: move speed decides how far a step goes, and prediction with the wrong speed would pull the player back at every patch. The other new fields never affect movement.
6. Tallies are in `PlayerRecord`, so they travel with saved worlds and their id changes ([accounts.md](accounts.md)) with no new rule.

### 12. Constants

| Name | Value |
|---|---|
| `STREAM_STEP`, `WEATHER_SALT`, `ORDER_SALT` | `0x9E3779B1`, `0x57454154`, `0x4F524452` |
| `WEATHER_CHANCES` | rule 2.1 |
| `STORM_GROWTH_DAYS`, `BRIGHT_BONUS_PERCENT` | 2, 30 |
| `ORDERS_PER_SEASON`, `ORDER_YEAR_CAP` | 5, 5 |
| `ORDER_SMALL` | dewbulb 5, sunpod 4, flarecurl 5, brindlehusk 5, duskgourd 4, snowknot 8 |
| `ORDER_LARGE` | dewbulb 10, flarecurl 10, brindlehusk 12, duskgourd 8, snowknot 16 |
| `ORDER_HARVEST`, `ORDER_BIG_DAY` | 15; spring 250, summer 600, autumn 800, winter 800 |
| `ORDER_SMALL_SPREAD`, `ORDER_LARGE_SPREAD`, `ORDER_HARVEST_SPREAD` | 3, 5, 5 |
| `REWARD_SMALL_PERCENT`, `REWARD_LARGE_PERCENT`, `REWARD_PER_HARVEST`, `REWARD_BIG_DAY_PERCENT` | 150, 175, 10, 40 |
| `SWATH_WIDTH` | 1, 3, 5 by level |
| `SWATH_MAX_ENERGY` | hoe 4, 8, 10; wateringCan 2, 4, 5; basket 1, 2, 3 |
| `UPGRADE_PRICES` | rule 4.2 |
| `SLUICE_REACH` | 12, 28, 52 |
| `CHANNEL_PRICE`, `ENERGY_CHANNEL` | 30, 2 |
| `RARITIES`, `RARITY_SALT` | rule 15.1 order, `0x52415245` |
| `RARITY_PER_MILLE` | common 780, rare 160, epic 45, legendary 12, mythic 3 |
| `RARITY_YIELD`, `RARITY_PRICE_PERCENT` | 1, 1, 2, 2, 3; 100, 150, 200, 350, 700 |
| `MOVE_SPEED_UNITS` | slow 25, normal 40, brisk 50, fast 80 |
| `RUN_SPEED_UNITS` | slow 45, normal 72, brisk 80, fast 80 |
| `PACK_PRICES`, `PACK_SALT` | 3: 150, 5: 250, 10: 500; `0x5041434B` |
| `PACK_BAG` | mistcup 4, zestroot 4, hastebloom 4, charmwort 3, echopod 3, gildplum 2 |
| `ZESTROOT_ENERGY`, `CHARM_LUCK`, `MAX_LUCK`, `MAX_PACK_DRAWS` | 20, 2, 4, 999999999 |
| `MAX_RIBBONS`, `MAX_TALLY` | 9999, 999999999 |
| UI: `PING_MS`, `PING_COOLDOWN_MS` | 3000, 1000 |
| Renderer: `MAX_DROPS` | 160 |

### 13. Art

81 new one-frame ids, so the manifest totals become 231 ids and 323 frames. All original, in the existing palette.

| Ids | Size | Count |
|---|---|---|
| `board`: a timber notice board with pinned cards, anchored and sorted by its tile like the bin | 16x32 | 1 |
| `channel.{dry,wet,frozen}.hub`, `channel.{dry,wet,frozen}.{n,e,s,w}` (arms toward each neighbouring channel or pond tile), `channel.grate` (over path) | 16x16 | 16 |
| `item.channel`, `item.hoe.{2,3}`, `item.wateringCan.{2,3}` | 16x16 | 5 |
| `icon.basket.{1..3}`, `icon.sluice.{1..3}` | 16x16 | 6 |
| `icon.weather.{clear,rain,storm,bright,frost}`, `icon.weather.snow` | 16x16 | 6 |
| `fx.rain`, `fx.snow` | 16x16 | 2 |
| `ping.look`, `ping.cheer` | 16x16 | 2 |
| `rarity.{rare,epic,legendary,mythic}`: a marker with 1 to 4 pips, for field and bag | 16x16 | 4 |
| `crop.{pack crop}.{0..3}` | 16x16 | 24 |
| `item.{pack crop}Seed`, `item.{pack crop}` | 16x16 | 12 |
| `icon.pack` (a closed mystery packet), `highlight.aura` (the soft ring) | 16x16 | 2 |
| `icon.pennant` (also marks the top earner and, beside a season name, a ribbon) | 16x16 | 1 |

Pack crop silhouettes, told apart by shape first: mistcup = an open cup on a short stem with a drop above; zestroot = a fat forked root half out of the soil; hastebloom = a spiral flower; charmwort = a low four-lobed rosette; echopod = two matching pods side by side; gildplum = a small tree with one large fruit. Their seed packets share a band that shop seeds do not have.

Check on the canvas that the board's top half does not hide the shop's sign: they share column 16.

### 14. World settings

1. `WorldSettings` is chosen when a farm is made and **never changes after that**. It is part of the farm and its save, so everyone who joins plays by the same settings.

| # | Field | Label | Values (**default**) |
|---|---|---|---|
| 0 | `dayMinutes` | Day length | 6, **8**, 12, 16 real minutes |
| 1 | `seasonDays` | Season length | **7**, 14 days |
| 2 | `weather` | Weather | `off`, `gentle`, **`full`** |
| 3 | `orders` | Season orders | `off`, `easy`, **`normal`**, `hard` |
| 4 | `energy` | Energy | **100**, 150, 200 |
| 5 | `recap` | Co-op recap | `off`, `topOnly`, **`full`** |
| 6 | `moveSpeed` | Move speed | `slow`, **`normal`**, `brisk`, `fast` |
| 7 | `rarity` | Rare crops | `off`, **`normal`**, `lucky` |

   One more choice, **starting gold** (**150**, 500 or 1500), is used once to make the farm. It is not kept, since the gold itself is.
2. **Weather.** `off`: every day is `clear` and the forecast is hidden. `gentle`: a `frost` draw counts as `clear`. The draws themselves never change, so two farms with one seed differ only where the setting says.
3. **Orders.** The formula of rule 3.3 becomes `ceil(base * (size + 1) * (min(year, 5) + 1) * percent * k / 400)`. `percent` is 50, 100 or 150 for `easy`, `normal`, `hard`. `k` is 2 in 14-day seasons, except for `bigDay`, where it is 1. Rewards follow the amount. Rule 3.12's promise holds for `easy` and `normal`; `hard` may ask for more than one player can do in the first spring, and its option says so. `off`: the board stays on the map and reads "No orders on this farm.", `deliver` gives `notAtBoard`, and no ribbon can be earned.
4. **Day length.** One game minute lasts `dayMinutes * 50` ms: 300, 400, 600 or 800. The clock still runs 06:00 to 02:00, and walking speed is a setting of its own. These functions replace the fixed constants: `msPerGameMinute(settings)`, `msPerDay(settings)`.
5. **Season length** replaces `DAYS_PER_SEASON` in the calendar, the day index, save checks and the last-day notice. Crop growth does not change, so long seasons give more harvests for each planting time.
6. **Energy** is the morning maximum. Passing out gives half of it. A record that joins with more than the farm's maximum is cut to it. The HUD, the low-energy mark (at 20 % of the maximum) and How to play show the farm's own numbers.
7. **Recap.** `topOnly` hides "Lightest purse" and keeps everything else. `off` hides the recap and the pennant. Tallies are still counted.
8. **Choosing them.** One sheet, "World settings", used by every way of making a farm: New farm, Host a new farm, New world, and Host a new world.
   - a. It starts on the defaults, and Enter creates the farm at once (focus: clearing.md rule 10.7c), so a player who does not care presses one key.
   - b. Three presets on top fill in the rows: **Standard** (the defaults), **Relaxed** (12-minute days, 14-day seasons, gentle weather, easy orders, 150 energy, brisk speed, lucky rare crops, 500 gold) and **Challenge** (6-minute days, 7-day seasons, full weather, hard orders, 100 energy, normal speed, normal rare crops, 150 gold). Changing a row shows "Custom". Presets leave the recap row alone.
   - c. Each row is a labelled group of radio buttons with one line that says what the choice does. The recap row is shown only when making a co-op farm or a cloud world.
   - d. "These cannot be changed later." stands above the create button.
   - e. Replacing a farm still asks first (`confirmNew`), before this sheet.
9. **Seeing them.** The pause sheet lists the farm's settings as read-only text, also for guests. The world list does not show them.
10. **Engine.** `createFarm(seed, settings = DEFAULT_SETTINGS, startingGold = STARTING_GOLD)`; `replay` takes the same two after `untilMs`. `isWorldSettings(value)` accepts only an object whose eight fields hold listed values, and drops unknown fields.
11. **Making a co-op farm.** `CreateOptions`, and the options of `POST /world/open` when they make a world, gain `settings` and `startingGold`. Both are required when there is no save and ignored when there is one. Bad values are refused with `ERR.badOptions`; the server never trusts the page.
12. **Existing farms** get the default settings when they load, which are today's rules.
13. **Move speed.** `moveSpeedUnits(settings)` replaces `PLAYER_SPEED` in the movement rule, for every player on the farm alike:

| Value | Units per tick | Time per tile | Tiles per second |
|---|---|---|---|
| `slow` | 25 | 400 ms | 2.5 |
| **`normal`** | 40 | 250 ms | 4 |
| `brisk` | 50 | 200 ms | 5 |
| `fast` | 80 | 130 ms | 7.7 |

   **Running** (game.md rule 6.11) is 1.8 times walking, but never above `fast`: 45, 72, 80 and 80 units (`RUN_SPEED_UNITS`). So on a `fast` farm Shift changes nothing.

   A step still ends exactly on the tile centre, because the last tick moves only what is left. `fast` is the limit: one tile must take longer than `ACTION_REPEAT_MIN_MS` (90; it was 125, which left too little room for frame times at `fast`), or holding Space or E while walking would skip tiles. The walk animation's frame time scales with the speed. Speed is a farm setting and not a player's own, so nobody outruns their friends and the server needs no per-player rule.
14. `MAX_TIME` keeps its value. A farm with the longest days and seasons reaches it before `MAX_YEAR`, after more than 2,000 game years, and then stands still as game.md 17.6 says.

```ts
export interface WorldSettings {
  dayMinutes: 6 | 8 | 12 | 16
  seasonDays: 7 | 14
  weather: 'off' | 'gentle' | 'full'
  orders: 'off' | 'easy' | 'normal' | 'hard'
  energy: 100 | 150 | 200
  recap: 'off' | 'topOnly' | 'full'
  moveSpeed: 'slow' | 'normal' | 'brisk' | 'fast'
  rarity: 'off' | 'normal' | 'lucky'
}
```

### 15. Rarity

1. Every ripe crop has a rarity, and its produce keeps it. Both effects apply: the rarer crop gives **more items**, and each item **sells for more**.

| Rarity | Chance | Items per harvest | Sell price | One dewbulb harvest |
|---|---|---|---|---|
| `common` | 78 % | 1 | 100 % | 50 gold |
| `rare` | 16 % | 1 | 150 % | 75 gold |
| `epic` | 4.5 % | 2 | 200 % | 200 gold |
| `legendary` | 1.2 % | 2 | 350 % | 350 gold |
| `mythic` | 0.3 % (1 in 333) | 3 | 700 % | 1,050 gold |

   Prices round down per item. `sellPrice(item, rarity)` replaces `sellPrice(item)`.
2. **The roll happens in the night the crop becomes ripe**, not at harvest. So the farm wakes to a glowing crop in the field, everyone sees it, and it can be kept for a bright day. `r = nextInt(1000)` from `stream(seed, dayIndex * MAP_W * MAP_H + tileIndex, RARITY_SALT)`, with the day index of the day that is ending. Counting from the top: below 3 `mythic`, below 15 `legendary`, below 60 `epic`, below 220 `rare`, else `common`.
3. The roll comes from the seed, the day and the tile, so loading a save again gives the same crop. Reloading for a better one does not work. A modified page could work out the rolls in advance; that is accepted, as for weather, because farms are private and nothing is ranked.
4. A growing crop is always `common`. A regrowing crop goes back to `common` when harvested and rolls again each time it ripens.
5. The harvest bonus (10 %, or 30 % on a bright day) still draws once and adds one item of the same rarity.
6. **Fit.** All items of the rarity's yield must fit in the bag, else `inventoryFull` (a side tile is skipped, rule 4.5). The bonus item is still optional.
7. **Stacks.** Produce stacks only with the same item and rarity. Seeds, tools and channels are always `common`. The bin keeps one entry per item and rarity.
8. **Orders** take any rarity, and one item counts as one. For an item above `common`, the difference to its common price is paid into the wallet at once, so a mythic is never wasted on an order. Rewards and the season-end payback use common prices. The Deliver button uses the lowest rarity first and says what it takes: "Deliver 7, with 1 epic".
9. **Setting** `rarity`: `off` makes every crop `common` and shows no rarity anywhere; `lucky` doubles the four rare chances (32 %, 9 %, 2.4 %, 0.6 %), so `common` is 56 %. The draws stay the same; only the limits move.
10. **Effect on income**: on average a harvest is worth 1.35 times today's with `normal` and 1.69 times with `lucky`. The prices of rule 4.2 were set without this, so expect to raise them after the first playtest.
11. **How it looks.** A ripe crop above `common` carries a marker with 1 to 4 pips and its own shape, in the bag, shop, bin and field alike. Colours: rare water-mid, epic plum, legendary sun, mythic berry. Pips and the word carry the meaning; colour only helps. Text reads "Epic Dewbulb". Markers may twinkle slowly, and stay still with reduced motion. No flashes.
12. **How it is told.** The day summary gets one line for the best crop that ripened: "A legendary Dewbulb is ripe." Harvesting `epic` or better shows a toast to everyone: "Ada harvested a mythic Dewbulb."
13. How to play shows the table with the farm's own chances. Odds are never hidden.
14. Replaced by the vector of [clearing.md](clearing.md) rule 1.9, because the roll key uses the map size. Old vector, seed 1, day index 2, `normal`: tile 280 draws 279 and is `common`; 285 draws 166, `rare`; 287 draws 195, `rare`; 293 draws 264, `common`. With `lucky`, 280 and 293 are `rare`.

### 16. Luck

1. Things that raise the rare chances multiply together, up to `MAX_LUCK` = 4 times, so `common` never drops below 12 %. Today these are the `lucky` setting and the charmwort.
2. The mystery pack of rule 17 is the only place where gold can be lost to luck. Nothing is ever bought with real money, and odds are always shown.
3. Suggested and **not picked** by the user (2026-12-19), so not part of this build: lucky streak, storm luck, falling stars, lucky find, good company, record book.

### 17. Mystery seeds

1. **Packs.** The shop counter sells a mystery seed pack in three sizes: **3 seeds for 150 gold, 5 for 250, 10 for 500**. The farm can buy **one pack a day**, of any size, during opening hours, with `buyPack { size }`.
2. **Six pack crops.** Their seeds come only from packs. They grow in **every season**, so a lucky draw is never the wrong time of year and never withers.

| In the bag | Crop | Grows in | Sells for | Effect |
|---|---|---|---|---|
| 4 | `mistcup` Mistcup | 5 days | 60 | **Waters.** Each morning while it grows, it waters itself and the 8 tiles around it, even in frost |
| 4 | `zestroot` Zestroot | 3 days | 45 | **Refreshes.** Harvesting it gives that player 20 energy, up to the farm's maximum |
| 4 | `hastebloom` Hastebloom | 3 days | 40 | **Hurries.** Harvesting it makes every growing crop on the 8 tiles around it 1 day older at once |
| 3 | `charmwort` Charmwort | 6 days | 70 | **Brings luck.** On each night it is growing and watered, crops that ripen on the 8 tiles around it have twice the rare chances |
| 3 | `echopod` Echopod | 4 days | 40 | **Copies.** When it ripens, it turns into the best shop crop beside it, and is at least `rare` |
| 2 | `gildplum` Gildplum | 8 days | 600 | **Jackpot.** No effect, just a very good price |

3. **The bag.** Draws come from a bag of 20 seeds, filled as in the table, and **nothing goes back in until it is empty**. Then a new bag is filled. So every 20 seeds hold exactly two gildplums: bad luck always ends, and good luck cannot run away.
   - a. Bag number `b` is the table's list, each crop repeated by its count, shuffled with `stream(seed, b, PACK_SALT)`: for `i` from 19 down to 1, swap entry `i` with entry `nextInt(i + 1)`. Seeds are taken from the front.
   - b. The farm stores only `packDraws`, the number of seeds drawn so far. The next seed is entry `packDraws % 20` of bag `floor(packDraws / 20)`. A pack may run on into the next bag.
   - c. The bag belongs to the farm, so in co-op everyone draws from the same one.
   - d. Reloading a save gives the same seeds again. As with rarity, a modified page could look ahead; accepted.
4. **A pack is a gamble** (user decision, 2026-12-19): an unlucky one sells for less than it cost. Every seed costs 50 gold, whatever the size. The figures count common sell prices only, without rarity, bonus items or effects:

| Pack | Price | Unluckiest pack sells for | Average | Packs that lose gold | At least one gildplum, from a full bag |
|---|---|---|---|---|---|
| 3 | 150 | 120 | 317 | 32 % | 28 % |
| 5 | 250 | 200 | 528 | 23 % | 45 % |
| 10 | 500 | 400 | 1,055 | 10 % | 76 % |

   So small packs are the bigger gamble and large ones the safer buy. The average is far above the price because of the gildplums; half of all 3-packs sell for 160 or less. The loss shares come from 60,000 simulated packs opened at every point of the bag. The most a pack can lose is 30, 50 or 100 gold, and one pack a day keeps a bad run small. The shop says it plainly, once above the three rows: "One pack a day for the whole farm. Can sell for less than it costs."
5. **Buying** takes the gold, adds the seeds to the buyer's bag and emits `packOpened`. If the buyer's bag has no room for every possible pack of that size, it is refused with `inventoryFull` and the draws stay as they were. The check does not look at the real draw, so a nearly full bag never gives away what comes next.
6. **Effects, exactly.** "Growing" means planted, not ripe and not withered. The 8 tiles around means Chebyshev distance 1.
   - a. *Mistcup* acts in the morning water step (rule 8, step 8), from the first morning after planting. It stops when ripe, so it is a helper for five days and not a free channel.
   - b. *Zestroot* pays after the harvest's own energy cost. In a wide harvest, all costs come first, then each zestroot.
   - c. *Hastebloom* acts on harvest. A crop it makes ripe rolls its rarity at that moment, with the current day index. Watered or not does not matter. It changes no crop that is already ripe and does not set off other hasteblooms. In a wide harvest it acts after every tile is picked. An echopod it makes ripe copies at once, judged by the next morning's season.
   - d. *Charmwort* is checked with the state at the start of the night. Several do not add up. An unwatered one does nothing, so it cannot be kept small for endless luck. It multiplies with the `lucky` setting, up to `MAX_LUCK` = 4. With `rarity` `off` it has no effect, and its text says so.
   - e. *Echopod* looks after every crop has grown that night. It takes the live shop crop, growing or ripe, with the highest common price on the 8 tiles around it, that also grows in the new morning's season; on a tie, the lowest tile index. It becomes a ripe crop of that kind. Its rarity is its own roll, raised to `rare` if lower (not with `rarity` `off`). With no such neighbour it stays a ripe echopod. A copied sunpod regrows like any other.
7. Rarity, the harvest bonus, storms, channels, upgrades, the recap and the `harvest` and `bigDay` orders treat pack crops like any other.
8. **Opening a pack** (the fun part). The shop sheet shows the seeds as closed packets that turn over one by one, 250 ms apart, each with its name and one line on what it does. Any key or click turns them all at once. A press in the first 250 ms, a key still held from the purchase and Escape (which closes the sheet) do not count, and a key that turns them does nothing else. The packets stand between the texts and the pack rows; the gildplum's card is straw-coloured. The result line, which screen readers hear once, comes after the last packet: "You opened a mystery pack: 2 Mistcup, 1 Gildplum." Opening the shop again shows no packets. With reduced motion they are open from the start. The seeds are already in the bag, so closing the sheet loses nothing. In co-op others see "Ada opened a mystery pack: 2 Mistcup, 1 Gildplum."
9. **Odds are shown.** A line above the pack rows lists what is left in the current bag: "Left in this bag: 4 Mistcup, 3 Zestroot, ...". Players can count on it and time their purchase. While packets are closed it still shows the count from before the purchase, so it gives nothing away.
10. After the day's purchase one line above the rows says "Sold out until tomorrow." and the three buttons are disabled.
11. **On the field**, a growing mistcup and a growing, watered charmwort show a soft ring on the soil tiles they help when the player faces or points at them. The bag's facts line says what a pack crop does. How to play gets a table of the six.
12. Vector, seed 1, bag 0: hastebloom, mistcup, charmwort, gildplum, echopod, charmwort, zestroot, mistcup, zestroot, charmwort, gildplum, echopod, hastebloom, hastebloom, mistcup, hastebloom, echopod, mistcup, zestroot, zestroot. So the first pack of 3 holds a hastebloom, a mistcup and a charmwort.
13. **Code that assumes every crop is a shop crop must change**: `shopStock` and `checkBuy` (else the shop would sell pack seeds, because they grow in every season), `boardOf`, the crop table of How to play, and the crop facts line. `buy` with a pack seed is refused with `notInStock`.

## Acceptance criteria

Engine:

- AL-AC-1 [unit] `stream` and `weatherOn` give the vectors of rules 1.3 and 2.4; day index 0 is clear for 100 seeds; each season's chances add up to 100.
- AL-AC-2 [unit] Adding weather changes no harvest draw: with `clear` days, the bonus sequence of game.md 14.3 is unchanged.
- AL-AC-3 [unit] Rain and storm water every plot in the morning; a tile tilled in rain starts watered. A watered crop gains 2 days in a storm and never passes `growthDays`.
- AL-AC-4 [unit] A harvest draw of 29 gives a bonus on a bright day and none on a clear one; 30 gives none on both.
- AL-AC-5 [unit] On frost, channel plots are dry and the can works; the next clear morning they are watered.
- AL-AC-6 [unit] `boardOf` gives the table of rule 3.10. For 1,000 seeds and all seasons, A and B differ, every crop grows in the season and C never regrows. Size 4 in year 5 is 7.5 times the base, rounded up.
- AL-AC-7 [unit] `deliver` takes only what is left, pays once on completion, and refuses with each reason of rule 10.1 in order. Two players can fill one order.
- AL-AC-8 [unit] `harvest` counts bonus items; `bigDay` keeps the best night and completes on the season's last night; five done orders give one ribbon.
- AL-AC-9 [unit] At season end, 3 of 7 dewbulbs delivered pays back 150; a done order pays nothing more; the new board has `size` = players present.
- AL-AC-10 [unit] Swath order and width for every level and facing; map edges, paths and channels are skipped; an invalid target refuses the whole action.
- AL-AC-11 [unit] Energy: level 2 can on 1, 2 and 3 dry plots costs 2, 4 and 4; with 2 energy left it waters only the target. For every line, level and n, the cost is never above `n` single actions or the cost at any lower level that reaches n tiles.
- AL-AC-12 [unit] A wide harvest with room for one item takes the target only, draws once and costs 1.
- AL-AC-13 [unit] `upgrade`: level and gold change, each refusal in order, level 3 gives `maxLevel`; two players who press at the same moment buy one level.
- AL-AC-14 [unit] Channels: laying on soil, tilled soil and path; refused on a spawn tile, a crop and a channel; lifting returns the item; a run of 13 at sluice level 1 feeds exactly 12; cutting a run dries what is behind it; a loop ends.
- AL-AC-15 [unit] Counted on `MAP_ROWS`, the servable soil tiles are 1,187, 3,155 and 4,924 by sluice level.
- AL-AC-16 [unit] A scripted solo farm finishes all five orders of the first spring on a seed with the hardest board of rule 3.12, using only legal intents and with no rain before day 7.
- AL-AC-17 [unit] Tallies: shipping and delivering add sell value to that player; rewards, rain and channels add to nobody; rows appear for a player who left during the day; both tallies reset on time.
- AL-AC-18 [unit] A version 1 save loads with rule 10.2's values and keeps gold, plots, bin and bags. Every invalid field of rule 10.3 gives null. A version 2 round trip is equal.
- AL-AC-19 [unit] Replay of a log with every new intent gives an equal state and equal events, in one call or in chunks.

- AL-AC-31 [unit] `createFarm(seed)` equals `createFarm(seed, DEFAULT_SETTINGS, 150)`. `isWorldSettings` accepts every listed value and refuses any other value or a missing field.
- AL-AC-32 [unit] For each day length, a day ends after exactly that many real minutes of game time and the clock reads 01:59 just before. With 14-day seasons, day 14 is followed by day 1 of the next season, and crops wither only then.
- AL-AC-33 [unit] Weather `off` gives 100 clear days. `gentle` differs from `full` only on frost days.
- AL-AC-34 [unit] Order amounts for each setting and season length follow rule 14.3; `off` refuses `deliver` and gives no ribbon.
- AL-AC-35 [unit] Energy 200: mornings start at 200 and passing out gives 100. A save with 150 energy on a 100-energy farm gives null.

- AL-AC-39 [unit] `rollRarity` gives the vectors of [clearing.md](clearing.md) rule 1.9; over 100,000 rolls each chance is within 0.5 percentage points of the table; `off` gives only `common`; the same seed, day and tile always give the same rarity.
- AL-AC-40 [unit] A crop rolls only in the night it ripens, once; keeping it ripe for more nights changes nothing; a regrowing crop rolls again after harvest.
- AL-AC-41 [unit] A mythic dewbulb gives 3 items, or 4 with the bonus, and 3 sell for 1,050. With room for 2 it is refused with `inventoryFull` and stays.
- AL-AC-42 [unit] Stacks of different rarity never merge, in the bag or the bin. Delivering one epic dewbulb adds 1 to the order and 50 gold to the wallet at once.
- AL-AC-43 [unit] A version 1 save loads with every stack, bin entry and crop `common`, ripe ones too.
- AL-AC-44 [unit] For each move speed, a step takes 40, 25, 20 or 13 ticks and ends on the tile centre; blocking, turning and stopping pass the existing movement tests at every speed.
- AL-AC-45 [unit] Prediction at every speed equals the engine's own result for the same moves. At `fast`, walking a row with Use held acts on every tile.

- AL-AC-47 [unit] The bag gives rule 17.12's vector. For 1,000 seeds, every bag holds exactly the counts of rule 17.2. A pack bought at draw 18 takes 2 seeds from bag 0 and the rest from bag 1.
- AL-AC-48 [unit] `buyPack`: gold, seeds and `packDraws` change together; each refusal in order changes nothing; a second pack the same day gives `packSoldOut`, the next morning it works.
- AL-AC-49 [unit] The unluckiest draw of every size (all seeds worth 40) sells for less than its price, and the average seed of a bag for more than 50. `shopStock`, `buy` and `deliver` orders never contain a pack crop, in any season.
- AL-AC-50 [unit] Mistcup waters 9 tiles from the first morning, also in frost, and none once ripe. Zestroot never lifts energy above the farm's maximum.
- AL-AC-51 [unit] Hastebloom ages growing neighbours by 1, rolls rarity for one it ripens, and leaves ripe, withered and farther crops alone.
- AL-AC-52 [unit] Beside a growing, watered charmwort a draw of 279 ([clearing.md](clearing.md) rule 1.9 moved which tile draws it) ripens `rare`; unwatered, ripe, or two tiles away it is `common`; two charmworts act as one; with `lucky` the factor is 4.
- AL-AC-53 [unit] Echopod copies the dearest valid neighbour and is at least `rare`; ties take the lowest index; on a season's last night it never copies a crop that would wither; alone, or beside pack crops only, it stays an echopod.
- AL-AC-54 [unit] Pack crops survive all four season changes and pass the save round trip at every growth day.

Protocol and server:

- AL-AC-20 [unit] Parsers accept each new action at its limits and refuse one step past them; unknown fields are dropped.
- AL-AC-21 [unit] The state round trip holds with the new fields, and a second apply changes nothing. Removing a channel removes its map key.
- AL-AC-22 [unit] The biggest legal farm (a growing crop on every soil tile, a channel on every legal path tile, 8 records with full bags and tallies) is under `MAX_SAVE_CHARS`.
- AL-AC-23 [server test] Two clients: one buys an upgrade, both see the level; one pings, both get `pinged`; a version 3 client is refused with `ERR.version`.

- AL-AC-36 [server test] A room made with settings gives a guest the same settings. Missing or unlisted values with no save are refused with `ERR.badOptions`; with a save, the save's settings win.

Interface:

- AL-AC-37 [unit] Each preset fills the rows of rule 14.8b; changing a row gives "Custom"; `topOnly` hides only the lightest purse.
- AL-AC-38 [playtest] New farm, Relaxed, create: the pause sheet lists those settings, gold is 500, energy 150, speed brisk, and a reload keeps them. With the keyboard only, New farm and Enter makes a Standard farm. 0 console errors.
- AL-AC-46 [playtest] On a DEV seed with a known rare crop: the marker is on the field tile, the summary names it, the bag shows "Rare", and the bin pays its price. Screenshots in normal and reduced motion. 0 console errors.
- AL-AC-56 [unit] The energy line gives 100, 150, 200 for 1000 and 4000 gold on a Standard farm, one level on a 150-energy farm and none on a 200-energy farm. A morning after the last level starts at 200, and that survives a save round trip.
- AL-AC-57 [unit] The rod line costs 800 and 3000 gold. Over 50,000 draws each fish comes within 1 percentage point of its share, with the scarce weights x1, x2 and x3 and the others unchanged.
- AL-AC-55 [playtest] Buy a pack of 5 on a DEV seed: five packets turn over and match the bag order, the seeds are in the bag, the row says sold out, and the "left in this bag" counts drop by 5. Plant and harvest a zestroot and see energy rise. Keyboard only, and again with reduced motion. 0 console errors.
- AL-AC-24 [unit] `recap`: top and lowest; ties; all equal; one row; a row of zeros is never the lightest purse; "Best at" ties follow the field order.
- AL-AC-25 [unit] `summarize` puts rule 9.5's parts in order and leaves the recap out in solo.
- AL-AC-26 [unit] Nav: `board` opens only on play with no overlay, closes with E and Escape, and does not pause solo.
- AL-AC-27 [unit] Weather with reduced motion makes no drop sprites; otherwise never more than `MAX_DROPS`.
- AL-AC-28 [playtest, solo] Open the board, deliver an order and see gold rise; buy an upgrade and change 3 tiles with one press; lay a channel from the pond and find the plot beside it watered next morning; reload and find all of it kept. Screenshots at 1440x900 and 800x700. 0 console errors.
- AL-AC-29 [playtest, co-op] Two players ship different amounts; both screens show the same top earner and lightest purse; the pennant is on the right player; a purchase notice and a ping reach the other player. 0 console errors.
- AL-AC-30 [check] Typecheck, lint, all tests, the bake check and the build pass, the name search on `docs/` finds nothing, and all older farm playtests still pass.

## Task breakdown

Each phase is a pull request that can ship alone. The type and save change lands whole in phase 1, so saves migrate only once. Engine and spec work goes to opus; UI and art to opus with the design skills; server, net and renderer to sonnet (CLAUDE.md).

| Phase | Tasks | Covers |
|---|---|---|
| **1. Foundation** | Types, constants, save version 2, streams, world settings in the engine; schema, codes, versions; new fields in prediction. No visible change | AL-AC-1, 18 to 22, 31, 32, 35, 43 |
| **2. Orders and upgrades** | Board tile, orders, upgrades and swaths; board overlay, shop section, highlights; board and tool art | AL-AC-6 to 13, 16, 26 |
| **3. Weather** | Day-end effects; forecast in the strip, board and summary; canvas weather; art | AL-AC-2 to 5, 27 |
| **4. Water channels** | Lay, lift, flow, morning water; shop row; channel art | AL-AC-14, 15 |
| **5. Co-op recap** | Tallies, recap, pennant, pings, notices | AL-AC-17, 23 to 25, 29 |
| **6. Rarity** | Rolls, yield, prices, stacks, orders; markers, texts and art | AL-AC-39 to 42, 46 |
| **7. Mystery seeds** | Pack crops and their effects, the bag, the pack row and opening, art. The largest art task: 38 sprites | AL-AC-47 to 55 |
| **8. World settings** | The sheet, presets, pause list, create options for every path. Every setting works here, because the features behind them exist; move speed too | AL-AC-33, 34, 36 to 38, 44, 45 |
| **9. Finish** | How to play, both playtests, design critique, full run | AL-AC-28, 30 |

Protocol versions rise in phase 1 and again in any later phase that changes a rule. Until phase 4 the sluice line is hidden in the shop, until phase 3 every day is `clear`, until phase 6 every crop is `common`, and until phase 7 the shop has no packs. Split into tasks of about 200 lines in [PLAN.md](PLAN.md) when the build starts. Also then: add pointers to this spec in game.md, sync.md, ui.md and art.md.

## Assumptions

Choices the request left open, accepted with the final spec.

1. "Quest board" is shown to players as "Season orders". Orders need no characters, which keeps the no-NPC rule.
2. "Earned" means gold value shipped or delivered by that player. It rewards the one who carries produce to the bin, so "Best at" credits the watering and planting behind it.
3. The least earner is named in the recap, in a friendly tone, with no penalty. The `recap` setting can hide it for a whole farm.
4. Upgrades are shared by the farm. Orders are shared too; there are no personal quests.
5. Weather has no harmful kinds. Frost only pauses channels.
6. Channels are bought, not crafted, which keeps the no-crafting rule.
7. World settings are fixed once a farm is made. Changing them later would need rules for who may do it in co-op, and would shift a running season's orders and calendar.
8. Rarity gives more items and a better price together. It shows when the crop ripens, not when it is picked.
9. Move speed applies to the whole farm, not to each player.
10. One mystery pack a day for the whole farm. Without a limit, a rich farm could empty a bag in one visit and the surprise would be gone.

## Out of scope

New crops beyond the six of rule 17, crossbreeding, decoration, trading between players, separate wallets, personal quests, text chat, audio, lightning, crop damage, upgrade refunds, changing world settings on an existing farm, custom numbers beyond the listed values.

## Risks

- **Rarity touches every stack in the game**: bag, bin, save, wire format and many existing tests. It is the widest change here. Its fields land in phase 1 so that saves migrate once.
- Five rarities can fill a 24-slot bag faster. If that annoys in play, sort the bag or let the bin take produce in one press.
- The most one night can pay rises from below 2^31 to at most about 10^11 gold (game.md 17.6). That is still a safe integer and is cut to `MAX_GOLD`, but no field may hold it in 32 bits.
- **Numbers are from a rough day-by-day model and paper plans, not play.** It puts a solo player without upgrades at about 1,200 gold after summer and 6,800 after a year. Expect to tune prices and amounts after phase 2.
- Level 3 tools with channels remove most watering. That is the goal, but if late farms feel empty, orders are the place to add work.
- Old playtests assume dry days. They should use a DEV seed with known weather.
