# Ledger update spec (Tillwick): skills, collection log, year goals, final balance

Status: draft, not signed off. No code before the user signs off this file **and** the change to the frozen [`types.ts`](../../src/farm/engine/types.ts) in rule 9. Roadmap: [roadmap.md](roadmap.md), update 4. Tasks: [PLAN.md](PLAN.md) phase 13.

## Purpose

After the first three updates a farm has a lot to do and nothing that remembers it. This update adds:

1. **Skills**: four lines that grow from the work itself. Each level gives one small, fixed help.
2. **The log**: every product and rarity the farm ever sold, with blanks for what is missing.
3. **Year goals**: five goals a year, a recap when the year ends, and new colours for the house.
4. **A final balance pass** over all four updates.

## Scope

Engine, protocol, farm server, net client, renderer (house colour, walk speed), UI, art and playtests of Tillwick. It amends [game.md](game.md), [sync.md](sync.md), [ui.md](ui.md), [art.md](art.md), [almanac.md](almanac.md), [clearing.md](clearing.md), [stock.md](stock.md) and [pantry.md](pantry.md). **Where they differ, this spec wins.** Everything it does not mention stays as it is.

## Definitions

| Term | Meaning |
|---|---|
| product | An item the bin takes: `sellPrice(item) !== null` |
| booked | A product is booked when the bin pays for it at night, or when it is handed to a season order |
| category | One page of the log. Which products it holds comes from the item tables (rule 3.2) |
| entry | One product at one rarity in the log |
| skill line | `field`, `stock`, `water` or `workshop`, in that order everywhere |
| XP | Skill points of one line, for the whole farm |
| stamp | One finished year goal. The farm keeps the count for ever |

"Mark" is taken by clearing.md, so this spec does not use it.

## Depends on

Checked against the **drafts** of [clearing.md](clearing.md), [stock.md](stock.md) and [pantry.md](pantry.md) of 2026-12-25. None is signed off. If one changes, check its rows again.

| # | From | What this spec uses |
|---|---|---|
| D1 | clearing.md 4.10, 5.2 | `Tally.cleared`. Materials are never shipped, so the log has no page for them |
| D2 | stock.md 10.6 | `Tally.tended` (animals) and `Tally.collected` (items from pens and trees) |
| D3 | pantry.md 8.7 | `Tally.caught` (fish landed) and `Tally.processed` (goods taken out of a machine) |
| D4 | stock.md 11, pantry.md 9.1 | The tables `SPECIES`, `TREES`, `FISH` and `MACHINES`; `ProduceId` as the union of everything the bin takes; `isProduceId` |
| D5 | stock.md 4.5, 7.3; pantry.md 4.6 | Happiness, compost and the mini-game are **luck factors** inside `MAX_LUCK`. All rolls end in one shared function, `rarityAt(r, luck)` |
| D6 | pantry.md 5.2, 6.5 | A load stores `readyAt`, worked out when it is loaded |
| D7 | pantry.md 6.9 | Goods keep the rarity of their input, so the workshop line has no rarity perk |
| D8 | stock.md 9, pantry.md 9.4 | The order of the day end |
| D9 | All | Save 5, protocol 55 and 56, 399 ids and 508 frames after update 3 |

## Rules

### 1. Skills

1. Skills belong to **the farm, not to a player**, like upgrades (almanac.md rule 4.1). `state.skills` holds the XP of each line. The level is worked out from it and never stored: `skillLevel(xp)` = how many entries of `SKILL_LEVELS` are at most `xp`.

| Level | 0 | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|---|
| XP needed | 0 | 100 | 300 | 700 | 1500 | 3000 |

   Level 5 is the cap. XP stops at 3000.
2. **XP comes from the tallies**, once, at the day's end (rule 5). For each player record, present or absent, each field of `today` gives `count * xp` to its line:

| Tally field | Line | XP each | Repeats |
|---|---|---|---|
| `tilled` | field | 2 | no |
| `planted` | field | 1 | yes |
| `harvested` | field | 2 | yes |
| `tended` | stock | 5 | yes |
| `collected` | stock | 3 | yes |
| `watered` | water | 1 | yes |
| `caught` | water | 6 | yes |
| `cleared` | workshop | 2 | no |
| `processed` | workshop | 3 | yes |
| `earned` | none | 0 | no |

   The table is the constant `WORK`, typed by `keyof Tally`, so a tally field without a row does not compile. "Repeats" is for rule 4: land is tilled and cleared only so often.
3. So rain and channels give no XP, as they count for nobody. Gold gives none either, so a rich farm cannot buy levels. Work that cost energy always counts, also when the player left before night.
4. **More players level a farm faster.** That is meant, as for gold. Nothing scales with the player count.
5. A farm from before this update **starts at 0 XP in every line**. Its past work was never kept, and a guess would be unfair to somebody.
6. XP is synced, but it only changes at the day's end. So the day's standings stay secret until the morning (almanac.md rule 6.4).
7. `dayEnded.skillUps` lists every level gained that night: line order, then rising level. It is empty on most days.

### 2. Perks

1. Each level gives one perk. It is fixed; there is nothing to choose.

| Level | `field` | `stock` | `water` | `workshop` |
|---|---|---|---|---|
| 1 | energy | energy | energy | energy |
| 2 | rare crops | rare animal products and fruit | rare fish | quick machines |
| 3 | speed | speed | speed | quick machines |
| 4 | energy | energy | energy | energy |
| 5 | rare crops | rare animal products and fruit | rare fish | quick machines |

   The constant `SKILL_PERKS` holds the kind of perk (`energy`, `rare`, `speed`, `machines`). `perkCount(state, perk)` counts the owned perks of one kind over all lines; with a line as third argument, only that line's.
2. **Energy: +4 each**, 8 perks, so at most +32.
   - a. `maxEnergy(state)` = `settings.energy + SKILL_ENERGY * perkCount(state, 'energy')`. It replaces `settings.energy` as the morning maximum everywhere: day end, passing out, a join, everything that gives energy back, the HUD and How to play.
   - b. It is added, not multiplied, so 100 becomes at most 132 and 200 at most 232. That fits the `uint8` on the wire.
   - c. Passing out still gives half. 4 is even, so half is always a whole number. The low-energy sign stays at 20 % of the maximum.
   - d. No action gets cheaper. The upgrade costs of almanac.md rule 4.4 do not change.
3. **Rare: +10 per 1,000 each**, two per line.
   - a. It lifts only the chance of `rare`; `epic` and above stay as they are. `rollRarity` and `rarityAt` get one more argument, `extra` (default 0), which is `SKILL_RARE_PER_MILLE` times the line's `rare` perks.
   - b. The limits of almanac.md rule 15.2 for `epic`, `legendary` and `mythic` do not change. The last limit becomes `min(220 * factor + extra, 220 * MAX_LUCK)`, where 220 is the sum of the four rare chances and `factor` is the luck after its own cap.
   - c. So skills never multiply with luck, and `common` still never drops below 12 %. At full luck (4 times) the perk does nothing. At luck 0, such as a fish with one hit, everything stays `common`.
   - d. On a farm with `rarity` `off` it has no effect, and its text says so.
   - e. The draws do not change. On `normal` with no other luck, a draw of 220 is `common` without the perk and `rare` with one. A draw of 230 needs two. A draw of 59 is `epic` in all three cases.
   - f. An existing product keeps its rarity when a level is gained.
4. **Speed: +3 units a tick each**, for walking and running, for everyone on the farm. Three perks, so at most +9.
   - a. `moveSpeedUnits(settings, run, skills)` = `min(base + SKILL_SPEED * count, MOVE_SPEED_UNITS.fast)`. The speed of `fast` stays the limit, so holding a key never skips tiles (almanac.md rule 14.13).
   - b. Ticks for one tile with 0, 1, 2 and 3 perks:

| Setting | Walking | Running |
|---|---|---|
| `slow` | 40, 36, 33, 30 | 23, 21, 20, 19 |
| `normal` | 25, 24, 22, 21 | 14, 14, 13, 13 |
| `brisk` | 20, 19, 18, 17 | 13, 13, 13, 13 |
| `fast` | 13, 13, 13, 13 | 13, 13, 13, 13 |

   - c. On a `fast` farm the perk does nothing, and its text says so.
   - d. The speed can only change at the day's end, when every player is put back at a spawn tile. No step ever changes speed half way.
5. **Quick machines: -5 % each**, three perks, so at most -15 %. A machine loaded with this perk needs `ceil(minutes * (100 - 5 * count) / 100)` game minutes. It is worked out once, when the machine is loaded (D6). The shop and the hints show the farm's own times.
6. A perk for a feature the farm does not use, such as a farm without animals, simply waits.

### 3. The log

1. **What is counted.** `state.log` counts every product ever booked, by item and rarity.
   - a. The bin: at the day's end, each line of `breakdown` adds its `count`.
   - b. An order: `deliver` adds the items it took, at once.
   - c. Nothing else. A product in a bag, a chest or a machine is not in the log. An input that a machine used up is not either; what came out is, once it is booked.
   - d. Any other property a stack may have is left out. Only item and rarity count.
2. **Categories come from the item tables**, never from a list of products. `LOG_CATEGORIES` holds, in this order, an id, a title, a skill line and the item table it reads:

| Id | Title | Items | Line of its rare perk |
|---|---|---|---|
| `crops` | Crops | `CROPS`, shop crops and pack crops | field |
| `animals` | Animals | the `product` of each row of `SPECIES` | stock |
| `orchard` | Orchard | `TREES` | stock |
| `fish` | Fish | `FISH` | water |
| `pantry` | Pantry | every product of `MACHINES`, machine by machine | none |

   `logItems(category)` gives its products in table order. A test proves that every product is in exactly one category (LG-AC-11). So a new item needs no change here, and a new kind of item cannot be forgotten.
3. **Shape.** `log: ItemStack[]`, built like `bin`: one stack for each item and rarity, in the order they were first booked. Nothing is stored for what was never booked, so a new farm has `[]`. The most it can hold is five entries for each product: 355 for the 71 products of the drafts. A count stops at `MAX_LOG_COUNT`.
4. **Entries that can exist.** `logRarities(state)` is all five rarities, or only `common` on a farm with `rarity` `off`.
5. **Completion** (pure, `logProgress(state, category?)`), per page and for the whole log. A product counts as found when it was booked at any rarity.
   - a. `found` of `products`.
   - b. `entries` of `products * logRarities(state).length`.
6. An existing farm starts with an empty log, because its past sales were never kept.
7. The log gives no reward. It is a record.

### 4. Year goals

1. **Five goals for each year**, worked out from the seed like the season board: `yearGoalsOf(seed, year, size, settings)`. They are never stored; only progress is.
2. **When.** They are drawn on the first morning of spring and close at the end of the last day of winter. All five are open from the start. There is nothing to accept.
3. Draws come from `stream(seed, year - 1, YEAR_SALT)`, in this order: crop A, its value, the count of goal 2, the category C, its value, the field of goal 3.

| # | Kind | Goal | Base amount |
|---|---|---|---|
| 0 | `ship` | Book crop A: any of the six shop crops | `ceil(value / sellPrice(A))`, value = `YEAR_SHIP_VALUE + 100 * nextInt(5)` |
| 1 | `category` | Book products of category C, any of them: any category with products, except `crops` | `ceil(value / mean)`, value = `YEAR_SECOND_VALUE + 100 * nextInt(5)`, `mean` = the mean sell price of the category, rounded down |
| 2 | `fine` | Book items of rarity `rare` or better | `YEAR_FINE + nextInt(10)` |
| 3 | `work` | Do one kind of work: a tally field that repeats (rule 1.2), all players together | `ceil(YEAR_WORK_XP / xp)` of that field |
| 4 | `earn` | Earn this much: the sum of `earned` over all players | `YEAR_EARN` |

   - a. Prices are common prices. A dearer item asks for fewer, so any item table works.
   - b. **Goal 1** never names one product. A single fish may need a weather that is switched off, and a single kind of goods may need a pack crop. A whole category always has something to offer.
   - c. **Goal 2** on a farm with `rarity` `off` counts every booked item and asks for `YEAR_FINE_OFF_FACTOR` times as many.
4. **Scaling** uses the season orders' own formula (almanac.md rule 14.3), as one shared function: the player count on the first morning (`goals.size`, 1 to 4), the year up to 5, the `orders` setting, and `k` = 2 in 14-day seasons. Goal 1, and goal 3 for `tended`, `collected` and `processed`, always use size 1: the limits on pens, trees and machines belong to the farm, not to a player (as pantry.md rule 8.4).
5. **Orders `off`** means no year goals: the board is empty, no stamp can be earned, and the Year page reads "No goals on this farm."
6. **Progress** is `goals: { size, progress }`, like `orders`. Goals 0 to 2 count when items are booked, so a delivery shows at once. Goals 3 and 4 count at the day's end from `today`. Progress never passes the amount and never goes down.
7. **Done.** When progress reaches the amount, the farm gets one stamp at once (`stamps`, cap `MAX_STAMPS`) and `goalDone { goal, stamps }` is emitted. There is no gold and no claim step. Unfinished goals cost nothing and leave nothing behind.
8. **Migrated farms** get the goals of their running year with size 1 and no progress. Late in a year most cannot be finished. That costs nothing, and the next spring starts fresh.
9. In year `MAX_YEAR` the year repeats, so its goals do too.
10. Vector, seed 1, size 1, default settings, with the prices of the drafts (mean price: animals 43, orchard 80, fish 47, pantry 140). Amounts are after scaling:

| Year | Goal 0 | Goal 1 | Goal 2 | Goal 3 | Goal 4 |
|---|---|---|---|---|---|
| 1 | 16 flarecurl | 28 animal products | 19 | tend 40 | 4000 gold |
| 2 | 78 snowknot | 45 fish | 36 | make 101 | 6000 gold |
| 3 | 30 flarecurl | 56 animal products | 46 | tend 80 | 8000 gold |

   The fields of goal 3 are drawn in `Tally` order: `planted`, `watered`, `harvested`, `tended`, `collected`, `caught`, `processed`.

### 5. Day end

One new step, `endDayLedger`, in step 5 of stock.md rule 9: after the watered flags are cleared and before energy is restored. By then crops, trees and animals have rolled. In this order:

1. For each line of `breakdown`, in bin order: add it to the log, then raise goals 0, 1 and 2.
2. Raise goal 3, then goal 4, from the `today` tallies of all records.
3. Add the XP of rule 1.2 and note the levels gained.

What follows from that place:

- Tonight's rarity rolls used the old level; energy, speed and the next day use the new one.
- Winter's last night still counts for the old year.
- Event order: `orderDone`, `goalDone`, `dayEnded`, `seasonChanged`, `withered`.

**When winter becomes spring**, the season change also does this, after the season orders:

1. Put `{ year, size, progress }` of the ended year aside for `dayEnded.yearEnd`.
2. Set `goals` to `size` = players present (at least 1) and five zeros.

`takeTallies` then also returns `thisYear` rows for `yearEnd.tallies` and sets `thisYear` of every record to zero, as it does for `thisSeason` (almanac.md rule 6.3). On every other night `yearEnd` is null.

`thisYear` is a third tally of each record, next to `today` and `thisSeason`. `addTally`, `copyRecord` and `sealTallies` treat it the same way. Every item handed to an order goes through the same `bookItem(state, item, rarity, count, t, events)` as the bin lines, after the order's own events.

### 6. House colours

1. The house has six colours. The first is today's and always there. The others open with stamps, which are **never spent**:

| Colour | `plain` | `meadow` | `pond` | `honey` | `slate` | `peach` |
|---|---|---|---|---|---|---|
| Stamps | 0 | 2 | 5 | 9 | 14 | 20 |

   At five stamps a year, the last one needs at least four years.
2. `paintHouse { colour }` changes `state.house`. Any awake player can do it, anywhere, at any time, for free. Checks: `unknownPlayer`, `asleep`, `colourLocked` (too few stamps). It emits `housePainted { playerId, colour }`. The current colour is accepted and changes nothing that can be seen; the panel does not offer it.
3. The colour is part of the farm and its save. It has no effect on any rule.

### 7. Co-op

1. XP, log, goals, stamps and house colour belong to the farm. A guest sees all of them, adds to all of them and takes nothing home.
2. `goals.size` is fixed on the first morning of the year. Players who join or leave later do not change the amounts.
3. Everyone present at the year's end sees the year recap. Players who left during the year are in its rows if they did anything, as for the season recap.
4. The year standings follow the `recap` setting like the season's: `topOnly` hides the lightest purse, `off` hides all standings.
5. Other players' `goalDone` and `housePainted` show as notices (rule 8.5).

### 8. Interface

1. **The ledger** is one overlay, `ledger`, title "Farm ledger", with three pages: Skills, Log, Year.
   - a. Key L (`ledger`, listed in Controls) opens and closes it on the play screen; Escape closes it. The pause sheet gets a "Farm ledger" button after "How to play" for mouse players; closed from there, it goes back to the pause sheet.
   - b. Opened with L it does not pause a solo game, like the bag. Opened from the pause sheet the game stays paused.
   - c. The pages are a tab list: arrow keys move between tabs, Tab goes into the page. It opens on the page used last in this session, Skills first.
2. **Skills page.** Four cards: icon, name, "Level 2 of 5", a bar **and** "340 of 700 XP", what feeds the line in words, and the five perks as a list. Owned perks carry a check and the word "Owned"; the others name their level. At level 5 the text is "Best there is". A perk that does nothing on this farm says why.
3. **Log page.**
   - a. On top: "Found 14 of 71 products, 22 of 355 entries." (the numbers are an example).
   - b. One button for each category, with its own count: "Crops 5 of 12". A category without products is not shown.
   - c. One row for each product, in table order: picture, name, and one cell for each rarity with its pips and count.
   - d. **Blanks.** A product never booked shows an empty frame and "Not found yet", without its name. An entry never booked shows an empty cell. A screen reader hears "Epic: none yet".
   - e. No scrolling sideways at 800 x 700.
4. **Year page.** "Goals of year 2", "N days left", then five cards built like the season orders' cards, without a reward. Goal texts: "Ship 16 Flarecurls", "Ship 28 animal products", "Ship 19 products that are rare or better", "Tend animals 40 times", "Earn 4000 gold". A line under the first three says that orders count too. Below: "7 stamps", and the six house colours as radio buttons with a patch of the wall, the name, and "Opens at 9 stamps" on the locked ones. One button, "Paint the house", disabled with the reason when nothing would change.
5. **Notices.** `goalDone` goes to everyone: "Year goal done: ship 30 Dewbulbs. 3 stamps now.", plus "New house colour: Pond." when that stamp opened one. `housePainted` by others: "Ada painted the house: Pond." A `goalDone` of the night waits until the summaries are closed, like `orderDone` does.
6. **Day summary** gains, after the orders:
   - a. One line for each level gained: "Water is now level 2: a few more rare fish."
   - b. "New in the log: Epic Dewbulb, Rare Sunpod." At most three names, then "and 2 more". A line is new when its count in the log equals its count in tonight's `breakdown`. It is read when the sheet draws, like the ripe note, so no field is needed for it.
7. **Year recap.** After the summary of winter's last night, its button reads "See the year" and opens the overlay `yearEnd`, title "Year 1 is over". Like `summary`, it needs its button, ignores presses for `SUMMARY_GUARD_MS`, and keeps a solo game paused. In this order:
   - a. The five goals with their progress, and "Done" on the finished ones.
   - b. Stamps earned this year, stamps in all, and the colours that opened.
   - c. The year in numbers: the sum of each tally field over all rows. A field that is 0 is left out.
   - d. With two or more rows, the standings, by the same `recap(rows)` as every night. An idle row reads "Took the year off".
   - e. The four skill levels and the log's completion, as they are now.
   - f. One button: "Start Spring 1".
   A page that was reloaded in between does not show it again, like the day summary.
8. **How to play** gets "Skills" (the tables of rules 1 and 2) and "The farm ledger" (log, goals, stamps). The rarity table shows this farm's own chances, and one line for each category whose perk changes them. All numbers come from the constants (ui.md rule 17).
9. **New message:** `colourLocked`: "Earn more stamps to open this colour."
10. Nothing here flashes, and nothing is told by colour alone.

### 9. Type and save changes

1. This is the whole change to `types.ts` that sign-off approves:

```ts
// src/farm/engine/types.ts, additions and changes only
/** The four farm-wide skill lines (ledger.md rule 1). */
export type SkillLine = 'field' | 'stock' | 'water' | 'workshop'
export type SkillLevel = 0 | 1 | 2 | 3 | 4 | 5
export interface SkillUp { line: SkillLine; /** The level reached. */ level: SkillLevel }
/** The pages of the log (ledger.md rule 3.2). */
export type LogCategoryId = 'crops' | 'animals' | 'orchard' | 'fish' | 'pantry'
/** Progress on the goals of the running year. */
export interface GoalsState { /** Players present on the year's first morning, 1..MAX_PLAYERS. */ size: number; /** Exactly GOALS_PER_YEAR entries. */ progress: number[] }
/** Colour of the farmhouse walls (ledger.md rule 6). No effect on any rule. */
export type HouseColour = 'plain' | 'meadow' | 'pond' | 'honey' | 'slate' | 'peach'
/** One goal of a year. Computed by `yearGoalsOf`, never in state (ledger.md rule 4). */
export type YearGoal =
  | { kind: 'ship'; item: ShopCropId; amount: number }
  | { kind: 'category'; category: LogCategoryId; amount: number }
  | { kind: 'work'; field: keyof Tally; amount: number }
  | { kind: 'fine' | 'earn'; amount: number }
/** The ended year in a `dayEnded` event. */
export interface YearEnd { year: number; size: number; progress: number[]; tallies: TallyRow[] }

// PlayerRecord gains:            thisYear: Tally
// FarmState and FarmSave gain:
//   skills: Record<SkillLine, number>     XP, 0..the last entry of SKILL_LEVELS
//   log: ItemStack[]                      one entry per product and rarity, in first-booked order
//   goals: GoalsState
//   stamps: number                        0..MAX_STAMPS
//   house: HouseColour
// FarmSave.version becomes 6
// DayEndedEvent gains:           skillUps: SkillUp[]; yearEnd: YearEnd | null

export interface PaintHouseIntent extends IntentBase { type: 'paintHouse'; colour: HouseColour }
export interface GoalDoneEvent extends EventBase { type: 'goalDone'; /** 0..GOALS_PER_YEAR-1. */ goal: number; /** The farm's new total. */ stamps: number }
export interface HousePaintedEvent extends EventBase { type: 'housePainted'; playerId: string; colour: HouseColour }
// Intent and GameEvent gain these. RejectReason gains: 'colourLocked'
```

2. **Migration 5 to 6**, one more entry in `SAVE_MIGRATIONS`: `skills` four zeros; `log` empty; `goals` size 1 with five zeros; `stamps` 0; `house` `plain`; `thisYear` of every record is a copy of its `thisSeason`, which is the part of the year that is known. Everything else is kept.
3. **Validation**, added to the older rules:
   - a. Each XP an integer from 0 to 65,535, then cut to the last entry of `SKILL_LEVELS`.
   - b. `log`: entries as in `bin`, unique by item and rarity, products only, counts 1 to `MAX_LOG_COUNT`.
   - c. `goals.size` 1 to 4; five integers from 0 to `MAX_TALLY`, each then cut to its goal's amount (0 on a farm without goals).
   - d. `stamps` 0 to `MAX_STAMPS`; `house` a listed colour. A colour whose stamps are missing is kept.
   - e. `thisYear` like the other tallies.
   - f. `energy` up to `settings.energy + ENERGY_SLACK`, then cut to `maxEnergy`.
4. **Why "cut" and not "refuse".** Today an order's progress above its amount makes the whole save unreadable. If a balance change lowers an amount, every farm in the middle of that season would be lost. So the season orders' progress is cut in the same way from PR 0 on (this replaces "from 0 to that order's amount" in almanac.md rule 10.3). **The balance PRs of updates 1 to 3 have the same problem** if they lower an order amount, so this rule is best built with the first of them. A goal or order that ends up exactly at its new amount counts as done and pays nothing more. If an amount is **raised**, a finished one opens again and can pay a second time, once; that is accepted, and B6 and B9 should lower amounts rather than raise them.
5. **Size.** The log adds at most about 70 characters for each of its entries: about 25,000 for 355. clearing.md and stock.md together estimate about 697,000 of the 786,432 allowed, so it should fit. LG-AC-24 measures it.
6. `isPlayerRecord` asks for `thisYear` and allows energy up to the highest setting plus `ENERGY_SLACK`.

### 10. Protocol changes

1. Each PR that changes a rule or the wire raises `PROTOCOL_VERSION` and `ACCOUNT_PROTOCOL_VERSION` by 2 from what the branch below it has, as in almanac.md rule 11.1. That is every PR of this update: 57 and 58 for PR 0, up to 65 and 66 for PR 4, if update 3 ends at 55 and 56. The page and the Render server must be released together.
2. `FarmRoomState` gains:

| Field | Type | Value |
|---|---|---|
| `skills` | array of 4 `uint16` | XP, in line order |
| `log` | array of `FarmBinEntry` | As `bin`, same order |
| `goalSize` | `uint8` | `goals.size` |
| `goalProgress` | array of 5 `uint32` | `goals.progress` |
| `stamps` | `uint16` | |
| `house` | `uint8` | Position in `HOUSE_COLOURS` |

3. Not synced: `thisYear`, like the other tallies. `buildFarmState` fills it with zeros.
4. `LOCAL_ACTION_TYPES` gains `paintHouse`; its colour must be a listed one. The event checks learn `goalDone`, `housePainted`, `skillUps` and `yearEnd`.
5. **Prediction.** The scratch state of sync.md rule 13.3 also gets the farm's own `skills`, beside `settings`, because of the speed perk. Without them each step would be pulled back at every patch.
6. The converter compares and writes the log only when an entry changed. It changes on a delivery and at night.

### 11. Constants

| Name | Value |
|---|---|
| `SKILL_LINES` | `field`, `stock`, `water`, `workshop` |
| `SKILL_LEVELS` | 100, 300, 700, 1500, 3000 |
| `WORK` | rule 1.2: line, XP and "repeats" by tally field, and for goal 3 whether it scales with players |
| `SKILL_PERKS` | rule 2.1, by line and level |
| `SKILL_ENERGY`, `SKILL_SPEED` | 4, 3 |
| `SKILL_RARE_PER_MILLE`, `SKILL_MACHINE_PERCENT` | 10, 5 |
| `ENERGY_SLACK` | 40. Never lowered, so no save is refused after a balance change |
| `LOG_CATEGORIES` | rule 3.2 |
| `MAX_LOG_COUNT`, `MAX_STAMPS` | 999999999, 9999 |
| `GOALS_PER_YEAR`, `YEAR_SALT` | 5, `0x59454152` |
| `YEAR_SHIP_VALUE`, `YEAR_SECOND_VALUE` | 1500, 1000 |
| `YEAR_VALUE_STEP`, `YEAR_VALUE_SPREAD` | 100, 5 |
| `YEAR_FINE`, `YEAR_FINE_SPREAD`, `YEAR_FINE_OFF_FACTOR` | 15, 10, 5 |
| `YEAR_WORK_XP`, `YEAR_EARN` | 200, 4000 |
| `HOUSE_COLOURS`, `HOUSE_STAMPS` | rule 6.1 |

### 12. Art

10 new one-frame ids, so the manifest totals become 409 ids and 518 frames (D9). All original, in the existing palette.

| Ids | Size | Count |
|---|---|---|
| `house.{meadow,pond,honey,slate,peach}` | 112x64 | 5 |
| `icon.skill.{field,stock,water,workshop}` | 16x16 | 4 |
| `icon.stamp` | 16x16 | 1 |

1. **The house is one drawing.** `house()` in `tools/farm-art/art/structures.ts` takes its two wall keys as arguments: wall and shaded wall. The footing also uses the shade colour today, so a plain colour swap would paint the stones too. Roof, timber, windows, door and footing do not change.

| Colour | Wall | Shade under the eaves |
|---|---|---|
| `plain` (id `house`, as today) | paper | stone-light |
| `meadow` | sprout | leaf-light |
| `pond` | foam | water-light |
| `honey` | sun | straw |
| `slate` | stone-mid | stone-dark |
| `peach` | skin-light | skin-mid |

2. House colours do not follow the season swap: they use the base palette all year. There is no red wall and no red roof (art.md: that read as another game's farm).
3. Skill icons, told apart by shape first: field = a furrow with one sprout; stock = a feed trough; water = a drop over a wave; workshop = a square block with a peg. The stamp is an ink seal with the outline of the house.
4. The landing page's still scene keeps `plain`.

### 13. Final balance pass

The last PR. It changes numbers only: no new rule, field or text. Every change goes into the constants and the spec that owns them, with the old value, the new one and the measurement.

1. **Measure first.** `playtest/farm-measure.mjs` runs scripted farms through the engine in the page (as clearing.md CL-AC-8 does) and prints one table per farm: careful solo, four players, and solo on Relaxed, three game years each, seeds 1 to 5. The scripts send only legal intents. Then one spring, one autumn and one year's end are played by hand.
2. **Checklist.** A target that is missed is either tuned or written down as accepted.

| # | Measure | Target | Tune with |
|---|---|---|---|
| B1 | Gold after each season, solo and four players | No season is below the one before in year 1. Year 3 is less than 5 times year 1 | Prices, order amounts |
| B2 | Day on which every purchase of all updates is owned | Solo: not before the end of year 2 | Upgrade, pen, tree, rod and machine prices |
| B3 | Share of year 3 income by category | None above 50 %, none that was used below 10 % | Sell prices, machine factors |
| B4 | Gold per energy: crops, animals, orchard, fishing, processing | The best is at most three times the worst, and crops are the best | Energy costs, prices |
| B5 | Share of the day's energy left at bedtime, by season | Solo in year 1: below 20 % on most days | Energy costs |
| B6 | Season orders finished in each season | Solo, `normal`: 5 of 5 in spring (AL-AC-16 still passes), 4 or more later | `ORDER_*` |
| B7 | Day of each skill level, by line | Level 1 in the first week; level 5 of the first line in year 2 or 3 for solo | `WORK`, `SKILL_LEVELS` |
| B8 | XP by line in a year | The slowest used line gets at least half of the fastest | `WORK` |
| B9 | Year goals finished in years 1 to 3 | Solo: 3 or 4 of 5. Four players: 4 or 5 | `YEAR_*` |
| B10 | Log entries found after each year | Year 1: more than a third of the products | None: only noted |
| B11 | Rare chances with the best luck, compost, happiness, mini-game and skills together | `common` never below 12 % | `MAX_LUCK` |
| B12 | Walking speed with all perks | One tile never takes less than 130 ms | `SKILL_SPEED` |
| B13 | Full bags: presses refused with `inventoryFull` in one played day | Below 5 | Stack sizes, chest price |
| B14 | clearing.md's performance budget, with a full log and 5 years of play | Still met | |
| B15 | Every "not verified" item in PLAN.md that touches a rule of the four updates | Checked, or listed again with the reason | |

3. Changing an amount or a price must not make a save unreadable. LG-AC-23 loads saves that were made with the old numbers.
4. Numbers that clearing.md rule 3.5 calls part of the save format are not touched here.

## Acceptance criteria

Skills:

- LG-AC-1 [unit] `skillLevel` gives 0, 1, 1, 2, 5 and 5 for 99, 100, 299, 300, 3000 and the cap. XP never passes 3000.
- LG-AC-2 [unit] A day with 3 tilled, 10 planted, 10 watered and 4 harvested gives 24 XP to field and 10 to water. Two players give the sum. A player who left before night counts. Rain, channels and `earned` give nothing.
- LG-AC-3 [unit] Every tally field has a row in `WORK`, and every line has at least one field.
- LG-AC-4 [unit] The night that reaches 100 XP restores 104 energy, lists `{ field, 1 }` in `skillUps`, and a passed-out player wakes with 52. A jump over two levels lists both.
- LG-AC-5 [unit] With all lines at level 5: energy is 132 on a 100-energy farm and 232 on a 200-energy farm, and both survive the state round trip. Giving energy back never passes `maxEnergy`.
- LG-AC-6 [unit] `rollRarity` with `extra` 0 gives every older vector unchanged. Draws 59, 220 and 230 follow rule 2.3e. With luck 4 and `extra` 20 the result is the same as with 0. With luck 0 it is always `common`.
- LG-AC-7 [unit] A crop that ripens in the night a level is gained is rolled with the old level.
- LG-AC-8 [unit] Steps take the ticks of rule 2.4b for every setting, and end on the tile centre. No combination is faster than `fast`.
- LG-AC-9 [unit] Prediction with speed perks equals the engine's own result for the same moves.
- LG-AC-10 [unit] A pulp press (360 minutes) loaded with 0, 1, 2 and 3 perks needs 360, 342, 324 and 306. One that already runs does not change when the level rises.

Log:

- LG-AC-11 [unit] Every item with a sell price is in exactly one category, and no other item is in any.
- LG-AC-12 [unit] Shipping 3 rare and 2 common dewbulbs makes two entries at the day's end and none before. Delivering 2 adds 2 at once. A later night adds to the same entries. Bags and chests add nothing.
- LG-AC-13 [unit] `logProgress` counts products and entries as in rule 3.5, for one page and for all, and on a farm with `rarity` `off`.

Year goals:

- LG-AC-14 [unit] `yearGoalsOf` gives the vector of rule 4.10. For 1,000 seeds: five goals; A is a shop crop; C has products and is not `crops`; the work field repeats; every amount is at least 1.
- LG-AC-15 [unit] Size 4 in year 5 asks 7.5 times the base, rounded up, and 3 times for goal 1 and for `tended`, `collected` and `processed`. `orders` `off` gives an empty list and no stamp. `rarity` `off` counts every item for goal 2 and asks 5 times as many.
- LG-AC-16 [unit] Each goal reaches its amount in its own way (bin, delivery, tallies), gives exactly one stamp and one `goalDone`, and then stands still.
- LG-AC-17 [unit] The last night of winter counts for the old year. `yearEnd` holds the old size and progress and all `thisYear` rows; then goals and `thisYear` are zero and `size` is the players present. On every other night `yearEnd` is null.
- LG-AC-18 [unit] `paintHouse`: each refusal in order; `meadow` is refused with 1 stamp and accepted with 2; stamps do not change.
- LG-AC-19 [unit] The events of one night come in the order of rule 5.

Save, protocol, server:

- LG-AC-20 [unit] A save of the version before loads with the values of rule 9.2 and keeps everything else. A version 1 save runs every step. The new round trip is equal.
- LG-AC-21 [unit] Every invalid field of rule 9.3 gives null: a double log entry, a tool in the log, a count of 0, four goals, an unknown colour.
- LG-AC-22 [unit] Replay of a log with every new intent over a year's end gives equal state and events, in one call or in chunks.
- LG-AC-23 [unit] A save whose order progress, goal progress, XP or energy is above a lowered limit loads and is cut to it. A goal or order that was finished stays finished and does not pay again.
- LG-AC-24 [unit] The biggest legal farm, with every log entry at its cap, is under `MAX_SAVE_CHARS`.
- LG-AC-25 [unit] The state round trip holds with the new fields, tallies zeroed; a second apply changes nothing. `paintHouse` with an unknown colour is refused by the parser.
- LG-AC-26 [server test] Two clients: one paints the house, both see the colour and the event. Both get the same `yearEnd`. A client of the version before is refused with `ERR.version`.

Interface:

- LG-AC-27 [unit] Nav: `ledger` opens on play with no overlay and from pause, goes back to where it came from, and pauses only from pause. `yearEnd` follows `summary` and does not close with Escape.
- LG-AC-28 [unit] The log rows hide the name of an unfound product. The Year page, the summary lines and the year recap give the texts of rule 8, also for one row, for `recap` `off` and with goals `off`.
- LG-AC-29 [playtest `farm-ledger-base`] A save of the version before opens in the browser with bag, gold and plots kept, and a day can be played. 0 console errors.
- LG-AC-30 [playtest `farm-skills`] From a save just below level 1: work, sleep, read the level in the summary, see 104 energy in the HUD, and find the perk "Owned" in the ledger. Keyboard only. Screenshots at 1440x900 and 800x700. 0 console errors.
- LG-AC-31 [playtest `farm-log`] Ship one common and one rare crop: the two entries are found, the rest are blanks, the counts are right, and a reload keeps them. Both sizes. 0 console errors.
- LG-AC-32 [playtest `farm-year`] From a save on winter's last day with 1 stamp and a goal one short: finish it, see the year recap, start spring, paint the house Meadow, see it on the canvas, reload and find it kept. Then two players: both see the recap and the new colour. Both sizes, and once with reduced motion. 0 console errors.
- LG-AC-33 [playtest `farm-measure`] Prints every table of rule 13.1 twice with the same numbers and exits 0. The result for each of B1 to B15 stands in PLAN.md.
- LG-AC-34 [check] Typecheck, lint, all tests, the bake check and the build pass, the name search on `docs/` finds nothing, and all older farm playtests and the four account playtests still pass.

## Pull requests

Stacked, one per row. LG-AC-34 holds for each. Engine, protocol, UI and art go to opus; server, net, renderer and playtests to sonnet (CLAUDE.md). Tasks of about 200 lines are cut in PLAN.md when the build starts.

| PR | Content | Covers | Playtest |
|---|---|---|---|
| **0 Base** | Types, constants, migration, cutting instead of refusing, `thisYear`, schema, converters, all art. No visible change | LG-AC-3, 20, 21, 23 to 25, 29 | `farm-ledger-base.mjs` |
| **1 Skills** | XP at night, perks in energy, rarity, speed and machines, prediction; ledger overlay with its first page; summary lines; How to play | LG-AC-1, 2, 4 to 10, 27 (ledger), 30 | `farm-skills.mjs` |
| **2 Log** | `bookItem`, categories, completion, log page, "New in the log" | LG-AC-11 to 13, 28 (log), 31 | `farm-log.mjs` |
| **3 Year goals** | Goals, stamps, year's end, year recap, house colours, notices, How to play | LG-AC-14 to 19, 22, 26, 27 (recap), 28 (year), 32 | `farm-year.mjs` |
| **4 Balance** | The measuring script, rule 13, design critique of the three pages and the recap at both sizes | LG-AC-33 | `farm-measure.mjs` |

Until PR 1 no XP is counted, until PR 2 the log stays empty and its tab is hidden, and until PR 3 no goal counts and the Year tab is hidden. A farm played between two releases misses only what was not there yet.

## Assumptions

Choices the roadmap left open.

1. Five levels for each line, all perks fixed. A choice of perks would need a rule for who decides in co-op.
2. Clearing feeds the workshop: it is where the materials come from. Without it, that line would stand still until the first machine.
3. Orchard fruit belongs to the stock line, because stock.md counts it in the same tally field as animal products.
4. The roadmap's rarity perk lifts only `rare`. A multiplier would need fractions or break `MAX_LUCK`.
5. The workshop has "quick machines" where the others have speed and rarity, because goods copy the rarity of their input.
6. A delivery counts in the log. Otherwise the best produce, given to an order, would leave a blank.
7. The log hides the names of unfound products. The shop and How to play still show the crops, so it is a tease and not a secret.
8. Year goals pay no gold. Orders already do, and a prize in gold would be one more thing to balance.
9. The reward is the house, not the farmers. One sprite in five colours, shared by all, with one intent. Farmer colours would need at least 32 frames for each new colour (4 directions, 8 frames), and today a farmer's colour tells players apart.
10. `orders` `off` turns the year goals off too, so such a farm keeps the plain house.
11. Anyone may paint. It is free and can be painted back.
12. L opens the ledger; clearing.md took M for the map.

## Out of scope

Skill choice or reset, skills for one player, levels above 5, prizes for a full log, dates or player names in the log, counting past sales, gold for year goals, trading stamps, farmer colours, own colour values, colours for the shop or the pens, ranking between farms, sharing the recap as a picture, a change to `rarity` or `orders` on an existing farm.

## Open questions for the user

1. Is the house enough as the reward, or should farmer coats be in this update too (at least 32 more frames for each colour)?
2. A farm with orders `off` can never open a house colour. Is that right, or should such a farm have all colours from the start?

## Risks

- **All numbers are from paper.** One estimate for a solo farm without upgrades: 34 field XP and 24 water XP a day give field level 1 on day 3, level 3 on day 21 and level 5 after about 90 days. Four full pens would give about 120 stock XP a day, 16 casts 96 water XP, and 16 machines about 120 workshop XP. None of this was played.
- The specs of updates 1 to 3 are drafts. The table "Depends on" lists what must be checked again.
- Prices are part of the goal amounts, so a new price or a new product changes a running year's goals. Rule 9.3c keeps such a save readable; the vector of rule 4.10 must be worked out again.
- Energy, speed and rarity are read in many places. A place that still reads `settings.energy` is off by at most 32 and easy to miss, so PR 1 searches for every use.
- A co-op save that goes to a client leaves out today's tallies (almanac.md rule 6.4). If a room stops in the middle of a day and goes on from such a save, that day's XP is lost too.
- `buildFarmState` rebuilds the log on every patch, up to 355 entries. If clearing.md's frame budget is missed in co-op, build it again only when it changed.
- The colours use palette roles that exist, but nobody has seen `honey` under the straw roof. The design critique of PR 4 decides whether a pair must change; the thresholds and names stay.
- Year 1 goal 1 may ask for something the farm has no pen, rod or machine for yet. That is a hint of what is there to try, and it costs nothing to leave it.
- The names of the lines, pages and colours are plain words. None was checked on the web.
