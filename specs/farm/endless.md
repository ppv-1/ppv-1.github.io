# Endless upgrade spec (Tillwick): the wickflame

Status: **draft of 2026-12-26, for the owner to approve, with its change to the frozen [`types.ts`](../../src/farm/engine/types.ts) (rule 7). Nothing is built.** For an update after the release of pull request 41. Four designs were measured; the three that lost are in the [appendix](#appendix-the-designs-that-lost).

## Purpose

Late gold has nowhere to go ([balance-report.md](balance-report.md), problems 1 and 2). This update adds **one shared purchase with no last level**: a flame at the farmhouse that the farm feeds with gold. Each level costs 1,000 gold more than the one before and makes rare finds a little more likely, for good.

## Scope

Engine, protocol, UI, one icon and one playtest of Tillwick. It amends [game.md](game.md), [sync.md](sync.md), [ui.md](ui.md), [art.md](art.md), [almanac.md](almanac.md), [clearing.md](clearing.md) and [ledger.md](ledger.md). **Where they differ, this spec wins.** Everything it does not mention stays as it is.

## Definitions

| Term | Meaning |
|---|---|
| level | How often the farm has fed the wickflame. 0: never |
| glow | What the level adds to the luck factor of every rarity roll, in 1/10,000 (rule 3) |
| luck, factor | As in almanac.md rules 15.2 and 16 |
| find | Anything that rolls a rarity: a ripe crop, a ripe fruit, an animal product, a fish |
| tool lines | The six lines of `UPGRADE_LINES` |

## Depends on

| # | From | What this spec uses |
|---|---|---|
| D1 | almanac.md 4.2 | The `level` in the intent and the reason `alreadyUpgraded`, for two players who press at once |
| D2 | almanac.md 15.2, 16.1; ledger.md 2.3 | One roll for all finds, `rarityAt(r, luck, extra)`; `MAX_LUCK`; the skill perk `extra` lifts `rare` alone |
| D3 | stock.md 4.5, 6.4, 7.3; pantry.md 4.6, 6.9 | Happiness, compost and hits are luck factors; goods copy the rarity of their input |
| D4 | clearing.md 10.6 | The shop "Farm supplies", its Upgrades tab, tiles and ticket |
| D5 | The release of pull request 41 | `PROTOCOL_VERSION` 53, `ACCOUNT_PROTOCOL_VERSION` 54, `SAVE_VERSION` 6 |
| D6 | The numbers decided on 2026-12-26 | Machine materials halved, `SKILL_LEVELS`, press 150 %, `TREE_GROWTH_DAYS`, `HAPPY_LEFT_ALONE`, year-goal amounts. All measurements here have them |
| D7 | `spending.md`, **not on this branch when this was written** | Nothing in the rules. It takes the small gold of a day (materials, meals); this takes the large gold of a finished farm. If it changes the save, the protocol or the order of the shop, the version numbers and places here move up by one step. The ladder must be measured again with it (EN-AC-20) |

## Rules

### 1. The wickflame

1. It belongs to **the farm**, like the tool upgrades: one level for everybody, paid from the shared gold. `state.wickflame` holds the level, an integer from 0 to `MAX_WICKFLAME_LEVEL` = 9999. A new farm has 0.
2. The level never falls. It cannot be sold, reset or lost.
3. **"No last level" is true in play.** 9999 is only the bound of the stored number: all levels together cost 50,014,998,000 gold, and four greedy players earn about 400,000 a year.
4. It is not an item: nothing is placed, carried or stored.

### 2. Feeding it

1. The intent is `feedFlame { level }`, where `level` is the level the player will get, read from the button: `state.wickflame + 1`. One intent buys one level.
2. **It is sold only when all six tool lines are at `MAX_UPGRADE_LEVEL`.** A newcomer who saves for it first loses 28 to 29 % of the income of years 1 and 2 (see [Measurements](#measurements)); this rule makes that mistake impossible.
3. **Price** of level `n + 1` for a farm at level `n`: `WICKFLAME_PRICE + WICKFLAME_STEP * n` = 3,000 + 1,000 `n`. Gold only, no materials. It does not depend on players, settings or the year.

| Going to level | 1 | 2 | 5 | 10 | 20 | 30 | 40 | 41 | 50 | 60 | 100 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Price | 3,000 | 4,000 | 7,000 | 12,000 | 22,000 | 32,000 | 42,000 | 43,000 | 52,000 | 62,000 | 102,000 |
| All levels so far | 3,000 | 7,000 | 25,000 | 75,000 | 250,000 | 525,000 | 900,000 | 943,000 | 1,375,000 | 1,950,000 | 5,250,000 |

4. **Checks, in this order:** `unknownPlayer`, `asleep`, `notAtShop`, `shopClosed`, `notInStock`, `maxLevel`, `alreadyUpgraded`, `notEnoughGold`.
   - a. `notInStock`: the switch is off, the farm's `rarity` setting is `off` (rule 4.7), or a tool line is below its last level.
   - b. `maxLevel`: the level is 9999.
   - c. `alreadyUpgraded`: `level` is not `state.wickflame + 1`.
5. **Applying** takes the price, raises the level by one and appends `flameFed { playerId, level, cost }`. A refusal changes nothing.
6. **Two players at once.** Both send `level` 41. The first gets it. The second gets `alreadyUpgraded` and pays nothing. So nobody buys a dearer level than the one on their button.
7. The glow acts on every roll after the purchase. Finds that have their rarity keep it. It is bought by day and most rolls are made at night, so the same night counts.

### 3. The glow

1. `glowOf(state)` = `floor(GLOW_MAX * level / (level + GLOW_HALF))` = `floor(5000 * level / (level + 25))`; 0 while the switch is off.
2. **It is bounded.** It is always below 5,000, half of the plain factor 1, while the price grows without end. Level 25 has half of it.
3. **It is added to the luck, never multiplied with it**, after all factors are multiplied: `F = min(luck * 10000 + glow, MAX_LUCK * 10000)`. With luck 0, `F` is 0: `rarity` `off` and a fish with fewer than two hits stay `common`.
4. **The roll.** The limits of almanac.md rule 15.2 are counted in 1/10,000,000: the sum of the per-mille chances from the top, times `F`. The last limit, for `rare`, is `min(220 * F + extra * 10000, 220 * MAX_LUCK * 10000)`.
5. **A second draw makes small steps count.** After `r = nextInt(1000)` the same private stream gives `fine = nextInt(10000)`. The value compared is `r * 10000 + fine`. For fish it is the last draw of the catch.
   - a. With glow 0 every limit is a multiple of 10,000, so `fine` changes nothing: **every older vector and every farm at level 0 rolls exactly as before.**
   - b. Without it a level would often change nothing, because one draw knows only 1,000 steps. With it every level up to 346 raises the chance.
   - c. `state.rng` is not used.
6. What a level gives, `normal` rarity, no skill perk, no other luck. Mean value: one average harvest against level 0, items and prices together.

| Level | Glow | Rare or better | Mythic, 1 in | Mean value | On a `lucky` farm: rare or better, mean value |
|---|---|---|---|---|---|
| 0 | 0 | 22.00 % | 333 | | 44.00 % |
| 1 | 192 | 22.42 % | 327 | + 0.49 % | 44.42 %, + 0.39 % |
| 5 | 833 | 23.83 % | 308 | + 2.15 % | 45.83 %, + 1.71 % |
| 10 | 1428 | 25.14 % | 292 | + 3.68 % | 47.14 %, + 2.93 % |
| 20 | 2222 | 26.89 % | 273 | + 5.72 % | 48.89 %, + 4.55 % |
| 40 | 3076 | 28.77 % | 255 | + 7.92 % | 50.77 %, + 6.30 % |
| 60 | 3529 | 29.76 % | 246 | + 9.09 % | 51.76 %, + 7.23 % |
| 100 | 4000 | 30.80 % | 238 | + 10.30 % | 52.80 %, + 8.19 % |
| No end | below 5000 | below 33 % | above 222 | below + 12.9 % | below 55 %, below + 10.2 % |

7. **Vector**, seed 1, day index 2, `normal`, no perk:

| Tile | `r`, `fine` | Level 0 | Level 39 (glow 3046, limit 2,870,120) | Level 40 (glow 3076, limit 2,876,720) |
|---|---|---|---|---|
| 776 | 171, 1637 | `rare` | `rare` | `rare` |
| 777 | 287, 4587 | `common` | `common` | `rare` |
| 778 | 331, 1351 | `common` | `common` | `common` |

### 4. What it does to the other systems

| # | System | Effect |
|---|---|---|
| 1 | Rolls | All of them: crops, fruit, animal products, fish. One number, no exceptions to learn |
| 2 | `MAX_LUCK` | Still the cap. At factor 4 (`lucky` with a charmwort, for example) the glow does nothing, and `common` never drops below 12 % |
| 3 | Skill perks | `extra` stays separate and still lifts `rare` alone. Both add up |
| 4 | Mystery packs | The bag, its draws and its odds do not change. Pack crops roll like every crop. A charmwort doubles the settings' luck, not the glow |
| 5 | Machines | No roll. Goods copy their input, so they carry the better rarities through |
| 6 | Season orders, year goals | No amount changes. `fine` counts about 30 % more finds at level 40; the careful and greedy bots finish it nearly always already. `bigDay` and `earn` rise with income. Feeding is no order, goal, tally or XP |
| 7 | `rarity` `off` | The wickflame would do nothing, so it is not sold (as rich compost, stock.md rule 7.2). **Such a farm gets no endless purchase** (open question 2) |
| 8 | Presets, `orders` `off` | Standard and Challenge: the `normal` columns of rule 3.6. Relaxed: the `lucky` ones. Farms without orders: no difference |
| 9 | The log | Nothing is written for a level. Rare entries come sooner: about 218 in place of 209 entries after five years with four careful players |
| 10 | Echopod | Its own roll has the glow. The rule "at least `rare`" stays |

### 5. Co-op, accounts and saves

1. A guest may feed the flame, as a guest may buy upgrades. Nothing goes home with a guest.
2. The level is part of the farm and its save, in solo, co-op and cloud worlds alike. No account rule changes.

### 6. Day end

No new step. Steps that roll read the level of that moment.

### 7. Type and save changes (need the owner's approval)

1. This is the whole change to `types.ts`:

```diff
 // src/farm/engine/types.ts
 export interface FarmState {
+  /** Times the wickflame was fed, 0..MAX_WICKFLAME_LEVEL (endless.md rule 1). */ wickflame: number
 }
+/** Feeds the farm's wickflame one level at the shop counter (endless.md rule 2). */
+export interface FeedFlameIntent extends IntentBase {
+  type: 'feedFlame'
+  /** The level the player saw on the button: refused if somebody bought it first. */ level: number
+}
 export type Intent = /* as before */
+  | FeedFlameIntent
+/** The wickflame was fed. */
+export interface FlameFedEvent extends EventBase {
+  type: 'flameFed'
+  playerId: string
+  /** The new level. */ level: number
+  cost: number
+}
 export type GameEvent = /* as before */
+  | FlameFedEvent
 export interface FarmSave {
-  /** Save format version, SAVE_VERSION. */ version: 6
+  /** Save format version, SAVE_VERSION. */ version: 7
+  wickflame: number
 }
```

   No new `RejectReason`, `UpgradeLine` or `UpgradeLevel`: a seventh tool line would need a width, an energy cost and a third level in every table of the tools.
2. **Migration 6 to 7**: `wickflame` 0. Everything else is kept. `SAVE_VERSION` is 7.
3. **Validation**: an integer from 0 to 9999, else the save is refused. A level above 0 with a tool below its last level is accepted and glows. `isIntent`: `level` an integer from 1 to 9999.
4. **Size**: `"wickflame":9999,` is at most 17 characters more. `MAX_SAVE_CHARS` (917,504) and `firestore.rules` **do not change**.
5. A later change of `WICKFLAME_PRICE`, `WICKFLAME_STEP`, `GLOW_MAX` or `GLOW_HALF` needs a protocol step but no migration: only the level is saved.

### 8. Protocol changes

1. `PROTOCOL_VERSION` 55 and `ACCOUNT_PROTOCOL_VERSION` 56, if nothing else is released in between. **The page and the Render server must be released together.**
2. `FarmRoomState` gains `wickflame`, `uint16`, default 0. A read value is cut to 0..9999.
3. `LOCAL_ACTION_TYPES` gains `feedFlame`; the parser asks for an integer `level` from 1 to 9999 and drops other fields.
4. The event check learns `flameFed { playerId: 'string', level: 'int', cost: 'int' }`.
5. **Prediction** needs nothing: the level moves no player. No item code, setting or table changes.

### 9. Constants

| Name | Value |
|---|---|
| `WICKFLAME_ON` | `true`: the feature switch. Off: not sold, no row, glow 0; the saved level is kept |
| `WICKFLAME_PRICE`, `WICKFLAME_STEP` | 3000, 1000 |
| `MAX_WICKFLAME_LEVEL` | 9999 |
| `GLOW_MAX`, `GLOW_HALF` | 5000, 25 |
| `GLOW_PARTS` | 10000: parts of one luck factor, and the range of the second draw |

### 10. Interface

1. **Place:** the Upgrades tab of "Farm supplies", as its seventh and last tile, alone in the third row. The tab still must not scroll at 1280x720 or 800x700. The row is left out when `rarity` is `off` or the switch is off.
2. **How it differs from a tool's row:**

| | Tool, for example the hoe | Wickflame |
|---|---|---|
| Tile | "Level 2, 1500 gold", at the end "Level 3, the last" | "Level 40, 43000 gold"; never "the last" |
| Under the name on the ticket | "Level 2, going to 3" | "Level 40, going to 41" |
| Picture | Changes with the level | Always the same |
| Width strips | Yes | None |
| Text | One sentence | Points (rule 10.3) |
| Button | "Upgrade for 1500", at the end "Best there is" | "Feed for 43000" |

3. **Points** on the ticket, a bold word and a short fact, numbers from the engine. At level 40 on a `normal` farm:
   - **Now** 28.77 % of finds are rare or better
   - **Next** 28.83 %
   - **Finds** crops, fruit, fish, animal products
   - **Price** 1000 gold more each level, no last one
4. The percentages are this farm's own `220 * F` with its `rarity` setting, without skill perks and other luck, rounded to two decimals. So they change at every level up to about 140, which costs over 10 million gold.
5. **States**

| State | Tile | Ticket line | Button |
|---|---|---|---|
| A tool is below its last level | "After the six tools" | "Not lit yet" | "Not for sale yet", disabled: "First bring all six tools to level 3." |
| Level 0 | "Not lit yet, 3000 gold" | "Not lit yet" | "Light for 3000" |
| Too little gold | The price as `tw-warn` | As usual | Disabled: "Not enough gold." |
| Level 9999 | "Level 9999" | "Level 9999" | "Best there is", disabled |

6. The locked tile can be picked and read, so a player knows what comes after the tools. Its points show level 0 and level 1.
7. **Messages**, each under 60 characters:

| When | Text |
|---|---|
| Buyer's result line | "Fed the wickflame to level 41 for 43000 gold." |
| Buyer's result line, level 1 | "Lit the wickflame for 3000 gold." |
| Toast to the others | "Ada fed the wickflame. It is at level 41." |
| Toast to the others, level 1 | "Ada lit the wickflame." |
| `alreadyUpgraded` | "Another farmer just bought that upgrade." (as today) |
| `notInStock` for this intent | "First bring all six tools to level 3." |

   With a name of 16 characters and level 9999 the toast is 56 characters.
8. After a purchase the pick and the focus stay, and `usePressGuard` guards the next press, as for every purchase. Holding the key never buys a second level.
9. **How to play:** the section "Rare crops" gets one line when the level is above 0: "The wickflame is at level 40 and lifts these chances." Its table of chances then includes the glow, and so do the lines of the skills. A new line in the upgrades section: "When all six tools are at level 3, feed the wickflame. It makes rare finds more likely and has no last level."
10. Nothing on the canvas, in the status strip, the day summary or the ledger changes.

### 11. Art and sound

- **Art: one sprite**, `icon.wickflame`, 16x16, 1 frame, in the existing palette: a short thick wick in bark-mid standing in a shallow clay dish, with one upright flame in sun with a pumpkin edge and an ink outline. No lantern, no glass, no candle. It must read at 32 px on paper and on straw. The totals of the manifest rise by 1 id and 1 frame (529 and 743 today).
- **Sound: none new.** `flameFed` plays `coin`, like `upgraded`, and like it is heard by everyone.

## Measurements

The bots of the balance report, 20 seeds, five years, `light`, solo and four players, with the numbers of D6. Means over the seeds; days are medians. They keep the gold for everything still on their shopping list and feed the flame with the rest; the casual bot at most once a day. "Benefit alone" compares with **a control that pays the same prices for levels that do nothing**, so it holds only what the glow earns. Solo differences of a few percent between years are partly chance: the same seeds pull apart once one rare find differs.

**Without the wickflame** gold only piles up:

| Gold in hand, end of year | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| Solo casual / careful / greedy | 2k / 4k / 22k | 17k / 54k / 96k | 100k / 152k / 187k | 189k / 252k / 294k | 282k / 354k / 398k |
| Four casual / careful / greedy | 26k / 97k / 143k | 257k / 409k / 500k | 500k / 733k / 878k | 744k / 1,064k / 1,249k | 990k / 1,402k / 1,641k |

**With it, as specified:**

| Farm | First level, day | Gold in hand, end of year 1 to 5 | Level, end of year 1 to 5 (lowest to highest seed) | Net income, year 1 to 5 | Benefit alone, year 2 to 5 | Spent; of that the glow earned back | Longest wait for a level, years 3 to 5 (median seed) |
|---|---|---|---|---|---|---|---|
| Solo casual | 55 | 2k / 6k / 10k / 15k / 16k | 0 / 3 / 11 / 17 / 21 (20 to 22) | 13k / 53k / 87k / 91k / 97k | 0.1 / 3.1 / 2.4 / 4.0 % | 274k; 3.1 % | 8 days |
| Solo careful | 44 | 4k / 15k / 14k / 15k / 21k | 0 / 7 / 15 / 20 / 24 (21 to 26) | 28k / 74k / 109k / 111k / 109k | 1.0 / 3.4 / 5.4 / 2.7 % | 346k; 3.7 % | 9 days |
| Solo greedy | 39 | 22k / 29k / 22k / 18k / 21k | 0 / 9 / 16 / 22 / 26 (23 to 28) | 46k / 89k / 105k / 118k / 113k | 2.0 / 5.2 / 4.4 / 8.0 % | 397k; 5.1 % | 11 days |
| Four casual | 28 | 22k / 25k / 28k / 34k / 32k | 1 / 20 / 29 / 36 / 42 (41 to 43) | 90k / 239k / 254k / 256k / 259k | 3.0 / 4.6 / 4.7 / 5.2 % | 1,001k; 4.3 % | 7 days |
| Four careful | 24 | 26k / 30k / 35k / 41k / 42k | 10 / 26 / 36 / 44 / 51 (48 to 53) | 162k / 327k / 345k / 350k / 362k | 3.9 / 6.3 / 5.9 / 6.8 % | 1,437k; 5.3 % | 7 days |
| Four greedy | 24 | 75k / 74k / 71k / 58k / 69k | 9 / 27 / 39 / 48 / 56 (51 to 59) | 199k / 394k / 406k / 402k / 422k | 6.0 / 7.1 / 7.8 / 8.0 % | 1,684k; 6.6 % | 8 days |

**Target the ladder is priced against, and the result**

| # | Target | Result |
|---|---|---|
| 1 | From year 3 on, gold in hand at a year's end stays under the price of two levels | Met by all six. Closest: four greedy after year 3, 71k against 85k |
| 2 | From year 3 on, a finished farm feeds the flame about once a season (7 days), solo as well as four players | Four: 7 to 8 days at the longest. Solo: 8 to 11 at the longest, shorter most of the time |
| 3 | The ladder outruns its own benefit: the glow earns back less than a tenth of what was spent in five years | Met: 3 to 7 % |
| 4 | Year 1 is not touched | Met: solo bots start on day 39 to 55, never before the tools are done |

**Why it cannot run away.** Level 1 adds at most 0.49 % to income: at the best farm measured (13,500 gold a day) it takes at least 45 days to pay back, solo (3,800 a day) at least 160. Level 11 takes 378 and 1,341 days, level 41 over 4,000 and 14,000. The gain of a level falls with the square of the level, and the price rises.

**Is a casual solo player pushed to buy it? No.** It is not for sale before the tools are done, it opens nothing, no order or goal asks for it, and five years of it bring that player 2 to 4 % a year. A probe without rule 2.2, a bot that saves for level 1 from day 8 on, fell from 13k to 9k in year 1 and from 53k to 38k in year 2.

**Ladders.** The same farms, levels without effect:

| Price at level `n` | Level after 5 years: solo careful / four careful | Gold in hand, end of year 5: solo careful / four careful / four greedy | Longest wait, years 3 to 5: solo / four | Verdict |
|---|---|---|---|---|
| **3000 + 1000 n** | 24 / 50 | 17k / 42k / 57k | 8 to 11 / 7 to 9 days | Chosen |
| 2000 + 500 n | 33 / 71 | 17k / 34k / 54k | 6 to 9 / 6 to 7 | Near tie (open question 5) |
| 3000 + 2000 n | 17 / 36 | 23k / 48k / 72k | 10 to 13 / 9 to 10 | Waits too long |
| 3000 + 100 n² | 20 / 34 | 33k / 69k / 105k | 11 to 13 / 11 to 12 | Waits grow with every year |
| 3000 x 1.08^n | 30 / 47 | 21k / 69k / 97k | 8 to 11 / 10 to 11 | The same |
| 3000 x 1.15^n | 20 / 30 | 33k / 107k / 146k | 12 to 14 / 15 to 17 | Gold piles up again |

A straight ladder is also the only one a player can say in one sentence: "each level costs 1000 more". The curved ones slow down the farms with the most gold, which are the ones this is for.

## Acceptance criteria

Engine:

- EN-AC-1 [unit] A new farm has level 0. A version 6 save loads with 0 and keeps the rest. A version 7 round trip with level 40 is equal. -1, 10000, 1.5, "3" and a missing field give null.
- EN-AC-2 [unit] The price is 3000, 4000, 43000 and 10001000 at levels 0, 1, 40 and 9998. All of them are below `MAX_GOLD`.
- EN-AC-3 [unit] `feedFlame` gives each refusal of rule 2.4 in that order, also when several hold. A refusal changes nothing.
- EN-AC-4 [unit] With one of the six tools at level 2 it is `notInStock`, for each of the six. With all at 3 it is sold. With `rarity` `off` it is `notInStock`.
- EN-AC-5 [unit] Buying takes the exact price, raises the level by one and emits one `flameFed`. With exactly the price in hand the gold is 0 afterwards; with one less it is `notEnoughGold`.
- EN-AC-6 [unit] Two `feedFlame { level: 41 }` in the same tick at level 40: one `flameFed`, one `alreadyUpgraded`, one price paid.
- EN-AC-7 [unit] `glowOf` is 0, 192, 1428, 2500, 3076 and 4987 at levels 0, 1, 10, 25, 40 and 9999. It rises with every level up to 346, never falls and stays below 5000.
- EN-AC-8 [unit] With glow 0, every older rarity vector stands, and for each `r` from 0 to 999 the result is the same for `fine` 0 and 9999, for every luck from 0 to 4 and every `extra`.
- EN-AC-9 [unit] The vector of rule 3.7.
- EN-AC-10 [unit] With luck 0 every draw is `common` at level 9999. With luck 4 level 0 and level 9999 give the same result. For no luck, `extra` and level is `common` below 12 %.
- EN-AC-11 [unit] A crop, a fruit, an animal product and a fish with two hits each have a draw that is `common` at level 0 and `rare` at level 40. A fish with one hit stays `common`.
- EN-AC-12 [unit] The seeds of 100 mystery packs are the same at level 0 and level 40. `state.rng` is unchanged by a purchase and by a roll.
- EN-AC-13 [unit] Replay of a log with `feedFlame` gives equal states and events, in one call or in chunks. `hashState` changes with the level.
- EN-AC-14 [unit] With `WICKFLAME_ON` off: `notInStock`, glow 0, no shop row, and a saved level survives the round trip.
- EN-AC-15 [unit] The biggest legal farm at level 9999 is below `MAX_SAVE_CHARS`.

Protocol:

- EN-AC-16 [unit] The state round trip keeps the level; a second apply changes nothing; a wire value above 9999 reads as 9999. The parser accepts `level` 1 and 9999, refuses 0, 10000, 2.5 and a missing one, and drops extra fields. A `flameFed` event passes the event check.
- EN-AC-17 [unit] Server test: two clients; one feeds the flame, both see the level, the gold and the event. A client of the version before is refused with `ERR.version`.

Interface:

- EN-AC-18 [unit] The row's texts at level 0, 1, 40 and 9999, while a tool is missing and with too little gold, are those of rule 10. It is the last tile of the tab. It is absent with `rarity` `off`. Every message is under 60 characters, also with a name of 16 characters and level 9999. How to play has its lines and the table includes the glow.
- EN-AC-19 [playtest `farm-wickflame`] From a save with all tools at 3 and 10,000 gold: open the shop with the keyboard, light the flame, feed it once more, read "Level 2", see 3,000 gold, reload and find both kept. On a farm with one tool at level 2 the tile is locked and says why. Two players in one room: both buttons pressed, one level bought, the other player sees the toast. Both sizes, no scroll in the tab, 0 console errors.
- EN-AC-20 [review] `playtest/farm-econ-endless-run.mjs` is run again on the numbers of the release this goes into, `spending.md` included. The four targets hold, or the owner accepts the difference.
- EN-AC-21 [review] A design critique of the tab at 1280x720 and 800x700 at levels 0 and 40 and locked; the icon at 32 px and 48 px.
- EN-AC-22 [review] Typecheck, lint, all tests, the bake check and the build pass, the name search on `docs/` finds nothing, and all older farm playtests and the four account playtests still pass.

## Task breakdown

One pull request. The contract first; the others can then run side by side.

| Task | Owner (PLAN.md) | Paths | Covers |
|---|---|---|---|
| 1. Contract: types, constants, `save-wickflame.ts`, save, `createFarm`, schema, codecs, versions | farm-engine, then farm-protocol (opus) | `src/farm/engine/**`, `src/farm/protocol/**` | EN-AC-1, 13 to 16 |
| 2. Rules: new `wickflame.ts` (`wickflamePrice`, `glowOf`, check, apply); `rarity.ts`, `fishing.ts` and the callers in `crops.ts`, `orchard.ts`, `stock.ts` | farm-engine (opus) | `src/farm/engine/**` | EN-AC-2 to 12 |
| 3. Server test | farm-server (sonnet) | `farm-server/src/**` | EN-AC-17 |
| 4. Icon | farm-art (opus) | `tools/farm-art/**`, generated `src/farm/assets/**`, `specs/farm/art.md` | EN-AC-21 |
| 5. Shop row, messages, sound, How to play | farm-ui-logic (opus) | `src/farm/ui/{messages,dev-seed}.ts`, `ui/panels/`, `ui/audio/` | EN-AC-18 |
| 6. Result line and toasts | farm-ui-shell (opus) | `src/farm/ui/screens/**` | EN-AC-19 |
| 7. Playtest | farm-playtest (sonnet) | `playtest/farm-wickflame.mjs` | EN-AC-19 |
| 8. Measure again, commands in `CLAUDE.md`, plan | main session | `CLAUDE.md`, `specs/farm/PLAN.md` | EN-AC-20, 22 |

## Assumptions

1. **The name.** A wick is what the flame stands on, and it is in the game's own name. Two web searches (2026-12-26, first page) for "wickflame" and "wicklight" found no game item called that. That is not proof.
2. "Rare or better" is shown in place of "luck": it is a number a player can check against what they find.
3. One price for all farms. Four players climb faster (level 51 against 24) and also earn three times as much.
4. A level is bought one at a time, also by a rich farm: every purchase is a small moment, and the first ten take a minute.
5. Year goals are not made harder for a high level, so nobody is punished for feeding.

## Out of scope

Levels for one player, taking a level back, a flame on the map, rewards or colours at certain levels, a record of who fed it, materials in the price, a level in the status strip or the year recap, a second endless purchase, any change to today's prices, goals or skills.

## Open questions for the owner

1. **Is the glow right at half a luck factor (`GLOW_MAX` 5000)?** Half of that brings 0 to 4 % more income in place of 0 to 8 %. Recommendation: keep 5000. At level 40 a player sees 28.8 % against 22 %; with 2500 it would be 25.4 %.
2. **A farm with rare crops `off` gets no endless purchase. Accept that?** Recommendation: yes. No preset switches rarity off, and a second benefit for those farms would be a second feature.
3. **Lock it until all six tools are at level 3?** This includes the sluice, which a farm without channels does not need (3,300 gold). Recommendation: yes, one simple rule that keeps newcomers from a 28 % loss.
4. **Is "Wickflame" the name?** Recommendation: yes. Others in the same voice: "Deep loam" (fits crops only), "Long wick".

5. **1000 more a level, or 500?** With 2000 + 500 `n` levels come a day or two sooner, and four players stand at 71 after five years, not 50. Recommendation: 1000. Its levels are fewer and each one adds more, and 1000 is the easier number to remember.

## Risks

- The bots do everything right and never waste gold. A person earns less, so levels will come later than in the table.
- The ladder was not measured with `spending.md`, with 14-day seasons, on Relaxed or Challenge, or on `wild` land. More income only means a higher level: no ladder that rises for ever can be used up.
- Every roll makes one more draw. The cost was not measured; at most some hundred rolls a night.

## Appendix: the designs that lost

All on the same ladder, bots and seeds. Income: benefit alone, in years 2 to 5.

| | **Wickflame (chosen)** | A. Better prices for rare goods | B. Damp soil | C. Three flames, one ladder |
|---|---|---|---|---|
| Benefit | Rare finds more often | The bin pays more for everything above common | A watered plot may still be wet next morning | The glow in three tracks (crops; animals and fruit; fish), each level put into one |
| Effect per level, limit | Rule 3: + 0.5 luck at most | `3000 L / (L + 25)` in 1/10,000: + 30 % at most | `4000 L / (L + 25)`: 40 % of plots at most | `5000 L / (L + 8)` for each track: + 0.5 luck at most |
| Solo careful | 1.0 / 3.4 / 5.4 / 2.7 % | 1.4 / 5.0 / 6.5 / 7.1 % | -0.2 / -2.0 / -1.9 / -4.5 % | 1.1 / 3.9 / 4.8 / 2.9 % |
| Four careful | 3.9 / 6.3 / 5.9 / 6.8 % | 6.8 / 8.4 / 8.8 / 9.0 % | -0.4 / 0.6 / -0.4 / 0.4 % | 4.2 / 6.3 / 6.3 / 6.9 % |
| Four greedy | 6.0 / 7.1 / 7.8 / 8.0 % | 8.7 / 10.3 / 10.7 / 11.4 % | 2.9 / 2.1 / 3.5 / 2.5 % | 6.4 / 7.1 / 7.9 / 7.6 % |
| Earned back of what was spent, all farms | 3 to 7 % | 5 to 9 % | -3 to 3 % | 3 to 7 % |
| Level after 5 years, solo careful / four careful | 24 / 51 | 24 / 52 | 23 / 50 | 24 / 51 |

- **A lost** because it is gold that buys gold: the farm has too much already, and this feeds the ladder the most. Nothing new happens in the field; the player sees a larger sum at night. It also makes an item worth more than the price the bag, shop hints and log show.
- **B lost** because it gives nothing to the farms it is for. Four players have energy to spare. Solo the bots gained nothing either, and the careful one lost a little; I did not find out why. It also cuts the water skill and the "water" year goal, because dew counts for nobody (ledger.md rule 1.3). It would work on farms with rarity `off`, which is its one advantage.
- **C lost** because it plays the same as the chosen one: the income differs by less than the noise. It needs three rows, a choice that co-op players must agree on, three saved numbers and a larger type change. If the owner wants a choice in the endgame, this is the one to take.

## Measure it again

Overrides and patches are made in memory; no source file changes. Everything is seeded.

| Command | What | Time on 4 cores |
|---|---|---|
| `node playtest/farm-econ-endless-run.mjs play` | Without it, the control and the chosen design | about 75 s |
| `node playtest/farm-econ-endless-run.mjs play NAME ...` | `luck` (chosen), `sale` (A), `damp` (B), `tracks` (C), `luckSmall`, `early`, `x-line500`, `x-line1000`, `x-line2000`, `x-square`, `x-grow8`, `x-grow15`. A design needs the files of `x-line1000` | about 25 s each |
| `node playtest/farm-econ-endless-run.mjs report NAME ...` | The tables again, from the files | 1 s |

`farm-econ-endless-engine.mjs` patches source text. It stops with an error when that text has changed, which it will once this is built.
