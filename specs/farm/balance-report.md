# Balance report (Tillwick): what the four updates do to a farm, measured

2026-12-26, on `feat/farm-clearing` at `f9fb9d9`, every switch on. No game number was changed. Scripts and how to run them again: [last section](#run-it-again).

## Applied on 2026-12-26

The user approved these six changes, and they are in `src/farm/engine/constants.ts`. No released save holds any of these fields, so there is no migration.

| Constant | Was | Is |
|---|---|---|
| `MACHINES.*.materials` (wood/stone: press, rack, churn, ember box) | 30/10, 40/0, 30/5, 10/40 | 15/5, 20/0, 15/2, 5/20 |
| `SKILL_LEVELS` | 100, 300, 700, 1500, 3000 | 100, 350, 1000, 2200, 4500 |
| `MACHINES.pulpPress.percent` | 140 | 150 |
| `TREE_GROWTH_DAYS` | 7 | 4 |
| `HAPPY_LEFT_ALONE` | -4 | -2 |
| `YEAR_EARN`, `YEAR_FINE`, `YEAR_FINE_SPREAD`, `YEAR_SHIP_VALUE`, `YEAR_SECOND_VALUE` | 4000, 15, 10, 1500, 1000 | 25000, 70, 30, 1000, 600 |

Measured again with the new numbers in the source (20 seeds, `light`, median day; the farms are the same, byte for byte, as those of the option `ALL`):

| | Before | After |
|---|---|---|
| All owned, solo careful / four careful | day 82 / 34 | day 63 / 28 |
| First level 5, solo careful / four careful | day 62 / 21 | day 72 / 28 |
| All 20 levels, four careful | day 45 | day 57 |
| Year goals done, year 1 / 2 / 3, solo careful | 3.3 / 4.3 / 3.5 | 3.1 / 4.3 / 4.0 |
| The same, four careful | 4.5 / 4.5 / 4.3 | 4.5 / 4.8 / 4.6 |
| The same, solo casual | 3.2 / 3.9 / 3.9 | 1.3 / 4.1 / 4.2 |
| Days short of wood, solo careful | 45 | 32 |

A casual solo player now finishes one or two year goals in year 1, below the target of 3 (B9). The rest of this report describes the farm **before** these changes, and the options in `farm-econ-options.mjs` were measured against it: run now, they come on top of the new numbers, so `P3` and `ALL` would halve the materials a second time.

## Summary

**The five biggest problems**

1. **Money has nowhere to go.** Four careful players net 152,000 gold in year 1, and everything they can buy once costs about 65,000. They own all of it on day 34 and hold 714,000 gold after year 3. Solo, the same comes later: 27,000 net in year 1, all owned on day 82, 136,000 in hand after year 3.
2. **No price fixes that.** Tripling every level 3 tool and every machine moves "all owned" for four careful players from day 34 to day 38. Late gold needs something to spend it on again and again, which is a new rule, not a number.
3. **Wood, not gold, holds a solo farm back.** A careful solo player had the gold but not the wood on 45 of 84 days. Halving machine prices changes nothing; halving their materials brings "all owned" from day 82 to day 63.
4. **Four players run out of skills early in year 2.** Their first level 5 comes on day 21 and all 20 levels are done on day 45. Solo, the first level 5 comes on day 62, which is where the spec wants it.
5. **The jobs pay very differently for the same energy.** As played, fishing gives 3 to 5 gold per energy, a field 15 to 35, an orchard 100 or more. The spec wants the best at most 3 times the worst; it is about 30 times.

**Good news.** Energy binds a solo player, as intended. Year goals land on target (3 to 4 of 5 solo, 4 to 5 for four). No seed leaves a solo farm short of wood. The animal change to 22 costs one or two days of payback, no more. `light` and `wild` play almost the same: yearly income differs by 4 % or less, for every bot.

**Against the spec's targets** (ledger.md rule 13), as shipped:

| Target | Solo careful | Four careful |
|---|---|---|
| B1 no season ends poorer in year 1; year 3 under 5 × year 1 | autumn ends poorer than summer (it buys more); 3.4 ×: met | met; 2.1 × |
| B2 all owned not before day 56 | day 82: met | day 34 (no target set) |
| B3 no source above 50 % or under 10 % in year 3 | missed: crops with orders 53 %, fishing 0 % | missed: 59 %, orchard 4 %, fishing 6 %, animals 8 % |
| B4 best at most 3 × worst per energy, crops best | missed: 30 ×, trees best | missed, the same |
| B5 under 20 % energy left on most days | met | met, a third of it on filler |
| B6 orders: 5 of 5 in spring, then 4 or more | 4.0 in spring, then 4.3 to 7.3 | met |
| B7 level 1 in week 1; first level 5 in year 2 or 3 | met but for water (day 9) and stock (day 17); day 62 | first level 5 already on day 21 |
| B8 slowest line at least half the fastest | 47 % | 25 % |
| B9 year goals: solo 3 or 4, four players 4 or 5 | 3.3 / 4.3 / 3.5: met | 4.5 / 4.5 / 4.3: met |

**What I would change now, all without a migration if it ships in this release** (measured together as `ALL`):

| Constant | Now | Proposed | Why |
|---|---|---|---|
| `MACHINES.*.materials` | 30/10, 40/0, 30/5, 10/40 (wood/stone) | half of each, rounded down | Problem 3 |
| `SKILL_LEVELS` | 100, 300, 700, 1500, 3000 | 100, 350, 1000, 2200, 4500 | Problem 4, and solo still gets a level 5 in year 3 |
| `MACHINES.pulpPress.percent` | 140 | 150 | Today the sun rack beats the press on all 19 crops and fruits |
| `TREE_GROWTH_DAYS` | 7 | 4 | A spring veilpear gives 2 fruits in year 1, not 1 |
| `HAPPY_LEFT_ALONE` | -4 | -2 | Softer for a player who misses a day; feeding alone still gives nothing |
| `YEAR_EARN`, `YEAR_FINE` (+ `_SPREAD`), `YEAR_SHIP_VALUE`, `YEAR_SECOND_VALUE` | 4000, 15 (+10), 1500, 1000 | 25000, 70 (+30), 1000, 600 | Two goals are always done, orchard goals hardly ever |

Together these help solo (careful: +15 % income in year 3, all owned on day 63) and do not solve problems 1 and 2. **Your decision on those two comes first:** a repeatable thing to buy, or accept that a farm is "finished" in year 2.

**Watch out:** anything that shortens tree growth or fruit time *after* the release makes every saved farm with a ripe tree unreadable (`parseTrees` in `save.ts`). Do it before the release or with a migration.

## How to read the numbers

**The first measurement looked much poorer than it was.** `farm-measure.mjs` printed 750 to 3,100 gold after a solo year 1. That is gold in hand after shopping, from a bot that never plants more than 24 plots. The new bots also end year 1 with about 2,300 to 4,200 in hand (casual and careful), but they earned 13,000 to 27,000 and spent it.

- **20 seeds, 3 years (84 days), `light` and `wild`, solo and four players.** Day 28 ends year 1, day 56 year 2.
- Tables show the mean, then the lowest and highest seed in brackets. "Day" figures are medians. Tables here are `light` unless they say otherwise.
- **Net income** is all income less seeds and feed, before purchases.
- **Noise.** Options that cannot matter to a bot still move a year's income by up to 5 %, because one early purchase shifts by a day. I call anything under that "no measurable effect".
- **Migration and protocol step.** Animals, trees, machines, fishing, skills and goals are not on `master` yet, so their numbers can change in this release with no migration. The season orders of the almanac update **are** live, so lowering their amounts needs one now. Page and server both run the rules (sync.md rule 11), so after this release *every* option here needs a protocol step. In this release, 53/54 already covers it.

### The bots

All three send only legal actions (`validateIntent` first), and their gold is checked to the last coin against the engine. They harvest, tend, feed, pick, water, plant, deliver, buy, load machines at 06:00, 12:05 and 18:12, use up their energy and sleep.

| | Casual | Careful | Greedy |
|---|---|---|---|
| Energy for watering, at most | 25 % | 50 % (90 % while the board needs a crop) | 75 % |
| Crops | even mix, board first | even mix, board first, sown in time | best profit per energy, ignores the board |
| Water channels | no | no | 33 of them, from about day 9 on |
| Fishing hits | 1 | 2 | 3 |
| Buys | a bit of everything, in order | the same | what pays back, trees and rod late |

**What they do not do:** open mystery packs, use compost, build fences, use far pond or night fish on purpose, or trade materials between bags. They jump to each job; the walk is charged as time, but a fence or a log in the way is not. They never make a mistake, always tend every animal, and know the season's crops by heart. So **a person will earn less and take longer**; the casual bot is the nearest to a relaxed player.

| Holds for all three bots | Depends on how you play |
|---|---|
| Gold piles up once the list is bought | Whether energy binds: hard for careful and greedy solo, hardly for casual |
| Four players finish the skills around day 45 | How short of wood solo is: 17 days casual, 43 to 45 careful and greedy |
| Fishing pays least per energy, trees most | Season orders done: planning and watering decide |
| The `earn` and `fine` goals are always done, `tend` and `make` orders too | Year 1 income: 13k to 45k solo |
| `light` or `wild` makes little difference; the day is long enough | How soon machines and animals pay back |

## 1. Energy

**Method.** Bots always use up their energy, so "under 20 % left" is true on 99 % of days and says nothing. Better: how much goes to *filler* (fishing, and clearing nobody needs), and what happens when one cost is halved.

| Filler, share of energy | Year 1: spring / summer / autumn / winter | Year 2 | Year 3 |
|---|---|---|---|
| Solo careful | 16 / 10 / 31 / 1 % | 2 / 1 / 0 / 1 % | 2 / 2 / 4 / 13 % |
| Solo greedy | 14 / 12 / 15 / 0 % | 0 / 0 / 1 / 1 % | 0 / 0 / 1 / 1 % |
| Solo casual | 34 / 79 / 74 / 74 % | 65 / 46 / 11 / 1 % | 13 / 53 / 53 / 59 % |
| Four careful | 29 / 28 / 30 / 4 % | 20 / 36 / 43 / 38 % | 46 / 30 / 40 / 38 % |

| 100 energy buys | Tool level 1 | Level 2 | Level 3 |
|---|---|---|---|
| Tiles tilled / watered / harvested | 25 / 50 / 100 | 38 / 75 / 150 | 50 / 100 / 167 |
| Weeds / logs / rocks cleared | 50 / 17 / 25 | 75 / 25 / 38 | 100 / 33 / 50 |
| Stumps / boulders | not possible | 15 / 13 | 20 / 17 |
| Tiles planted, or animals tended | 100 | | |
| Casts | 17 | | |
| Machines loaded or emptied | free | | |

**What it means.**
- Energy binds a solo player who works the field hard, from winter of year 1 on. It does not bind four players: from the second summer a third or more of careful players' energy is filler, and a quarter of greedy players' in year 3.
- **Time never binds (all).** The work takes a perfect player 1 to 3 real minutes of the 8 minute day. A person needs longer; how much was not measured.
- A larger bar is the strongest lever by far: 150 energy gives solo +41 % in year 1. Of the single costs, **watering moves year 1 most** (+44 % solo careful, +37 % four careful) and **clearing moves solo year 2 most** (+29 %), because it brings the wood in.

| Option | Now → proposed | Net income, solo careful, Y1 / Y2 / Y3 | Four careful | Save, protocol |
|---|---|---|---|---|
| As shipped | | 27k / 66k / 92k | 152k / 304k / 322k | |
| **None (my pick)** | | | | Energy is meant to bind (target B5), and every relief adds to problem 1 |
| E3 clearing costs half | `ENERGY_TANGLEHOOK`, `ENERGY_RUBBLEMAUL` 2 → 1; their `SWATH_MAX_ENERGY` 2, 4, 5 → 1, 2, 3 | 29k / 85k / 105k | 172k / 313k / 321k | none |
| E1 watering costs half | `ENERGY_WATER` 2 → 1; `SWATH_MAX_ENERGY.wateringCan` 2, 4, 5 → 1, 2, 3 | 39k / 76k / 99k | 208k / 371k / 387k | live number: protocol step |

If testers say the day feels too short, take E3: it helps solo and leaves late four-player farms as they are. Also measured: the hoe at half cost gives 3 to 8 % in year 1; casts at 3 energy have no measurable effect.

## 2. Money

**Method.** Every gold piece is booked to a source. Processed goods count for the job that made the raw item; the machine gets only what it added.

| Gold in hand, mean | Y1 spring | summer | autumn | winter | Y2 winter | Y3 winter |
|---|---|---|---|---|---|---|
| Solo casual | 765 | 748 | 1,271 | 2,273 | 19k | 96k |
| Solo careful | 853 | 2,198 | 1,835 | 4,174 | 54k | 136k |
| Solo greedy | 1,257 | 2,427 | 3,707 | 23k | 92k | 176k |
| Four casual | 1,974 | 3,860 | 5,629 | 25k | 249k | 490k |
| Four careful | 2,545 | 4,925 | 17k | 100k | 391k | 714k |
| Four greedy | 5,227 | 12k | 23k | 147k | 482k | 860k |

| Net income | Year 1 | Year 2 | Year 3 | Year 3 / year 1 (target under 5) |
|---|---|---|---|---|
| Solo casual | 13k (7k to 17k) | 50k (36k to 61k) | 83k (76k to 90k) | 6.6 |
| Solo careful | 27k (20k to 38k) | 66k (56k to 76k) | 92k (81k to 110k) | 3.4 |
| Solo greedy | 45k (36k to 52k) | 81k (59k to 97k) | 92k (80k to 111k) | 2.0 |
| Four careful | 152k (128k to 169k) | 304k (266k to 338k) | 322k (295k to 344k) | 2.1 |

The almanac's paper model says 6,800 gold for a solo year 1.

**When things can be bought, solo** (median day; first the day the gold in hand covered it, then the day it was bought):

| Purchase | Casual | Careful | Greedy | The specs meant |
|---|---|---|---|---|
| First level 2 clearing tool | 4, 4 | 6, 7 | 4, 13 | in spring (day 1 to 7): met |
| Second one | 4, 7 | 6, 7 | 4, 19 | early summer: a little early |
| Watering can 2 | 5, 7 | 7, 8 | 5, 5 | not said |
| Hoe 2 / basket 2 | 4, 13 / 4, 16 | 7, 10 / 7, 12 | 5, 15 / 5, 5 | not said |
| Pen with quibbins | 4, 9 | 7, 11 | 5, 23 | late in the first summer (day 12 to 14): met |
| First fennock / lumbrel | 4, 24 / 7, 34 | 7, 25 / 8, 47 | not bought / 5, 38 | a farm "with every upgrade" for four lumbrel pens |
| Rod | 4, 13 | 7, 12 | 5, 27 | not said |
| Chest | 1, 17 | 4, 13 | 4, 38 | not said |
| First tree (veilpear / rustquince / frostmedlar) | 4, 17 / 4, 19 / 5, 20 | 7, 14 / 7, 14 / 7, 16 | 5, 27 for all | not said |
| Ember box / pulp press | 7, 21 / 12, 22 | 7, 18 / 12, 21 | 5, 55 / 12, 56 | after all twelve upgrades (about day 42): **far earlier** |
| Sun rack / paddle churn | 21, 27 / 7, 30 | 12, 30 / 10, 30 | 13, 55 / 5, 70 | the same |
| Watering can 3 / basket 3 / hoe 3 | 28, 34 / 25, 39 / 21, 40 | 14, 15 / 13, 23 / 12, 25 | 14, 14 / 13, 15 / 13, 21 | not said |
| Tanglehook 3 / rubblemaul 3 | 12, 40 / 12, 42 | 12, 33 / 12, 42 | 12, 22 / 12, 27 | not said |
| Everything | 63 | 82 | never | not before day 56: met |

Four careful players buy the first of each thing between day 8 and day 22, and own everything on day 34 (31 to 42). The spec gives four players no target.

**Gold per energy, by source** (exact, from the engine's tables; rarity and bonus items included):

| Source | Gold per energy | Gold a day |
|---|---|---|
| Shop crops by hand, tools 1 / 3 | snowknot 7 / 12, sunpod 9 / 16, dewbulb 10 / 17, brindlehusk 11 / 18, flarecurl 15 / 27, **duskgourd 19 / 33** | 16 to 33 a tile |
| The same beside a channel | 19 (snowknot) to 99 (duskgourd) | |
| Wild crops, tools 1 / 3 | hushcap 22 / 37, emberquill 26 / 47, larkspindle 29 / 50, tawnyburr 33 / 58 | 50 to 51 a tile |
| Pack crops | echopod 1.5, hastebloom 2, zestroot 3, mistcup 5, charmwort 6, gildplum 66 | 3 to 109 a tile |
| Quibbin, content / happy / thriving | 11 / 16 / 21 | 15 / 22 / 29 each |
| Fennock | 20 / 29 / 38 | 30 / 44 / 58 each |
| Lumbrel | 35 / 50 / 64 | 58 / 83 / 107 each |
| Veilpear / rustquince / frostmedlar | 81 / 108 / 135 | 81 / 108 / 135 a fruit, one every third day in season |
| Fishing, 1 / 2 / 3 hits | 3.4 / 4.0 / 4.5 | 20 / 24 / 27 a cast; far pond at night in autumn 29 / 34 / 39 |
| Machines | free | see question 4 |

The seeds in the caches (29 a farm) are worth about 26,000 gold if every one is planted until it stops giving seeds back.

**Shares of net income in year 3** (target: none above 50 %, none under 10 %): crops with orders 37 to 73 % solo and 45 to 63 % for four; animals 7 to 28 %; orchard 3 to 14 %; machines 8 to 26 %; **fishing 0 to 3 % solo**, 4 to 13 % for four.

**What it means.** Year 1 income is two to seven times the paper plan, depending on the bot (all). After the shopping list ends, gold only piles up (all). Fishing is a pastime, as pantry.md says it should be; the rod still pays back in 15 to 20 casts.

| Option | Now → proposed | Effect | Save, protocol |
|---|---|---|---|
| **M5 prices grow with the players (my pick of the numbers)** | every shop price of tools, machines, animals, pens and trees × (`mostPlayers` + 1) / 2 | Four careful: year 1 net 152k → 110k, all owned day 34 → 41. Four greedy: no change in "all owned". Solo unchanged | A new rule, not a constant. No migration: `mostPlayers` is saved |
| M4 dearer end game | level 3 tools and machines × 3 | Four careful: all owned 34 → 38. Solo careful: never in 3 years | protocol step |
| M1 + M2 less income | `REWARD_SMALL_PERCENT` 150 → 125, `REWARD_LARGE_PERCENT` 175 → 140; `CROPS.duskgourd.sellPrice` 170 → 140 | Each takes 8 to 15 % off the careful players' year 1 and less later; small against the surplus | protocol step, no migration |

None of the three is enough. I would add a repeatable purchase (for example, stamps or house colours that cost gold) and leave prices as they are. That is your direction to set.

## 3. Skills

**Method.** XP a day before the cap, so a full line still shows its flow.

| XP a day, year 1 / 2 / 3 | Field | Stock | Water | Workshop | Slowest / fastest line in year 1 (target 50 %) |
|---|---|---|---|---|---|
| Solo casual | 9/21/25 | 17/79/113 | 35/35/56 | 27/40/47 | 26 % |
| Solo careful | 32/50/58 | 15/67/108 | 28/32/44 | 23/39/43 | 47 % |
| Solo greedy | 54/88/87 | 5/49/94 | 24/31/36 | 16/17/22 | 8 % |
| Four careful | 162/242/243 | 41/114/116 | 147/278/372 | 104/180/145 | 25 % |

| Day of level 1 / 2 / 3 / 4 / 5 | Field | Stock | Water | Workshop | All 20 levels |
|---|---|---|---|---|---|
| Solo careful | 5/12/25/40/68 | 17/25/34/46/62 | 9/16/25/52/never | 4/14/29/52/never | never (2 of 20 seeds) |
| Solo greedy | 4/11/17/29/41 | 28/35/43/58/73 | 8/16/31/54/never | 6/17/45/84/never | never |
| Four careful | 1/4/8/14/22 | 14/18/24/32/45 | 4/7/11/16/22 | 2/3/6/16/29 | 45 (43 to 46) |

Each level gives its perk at once: levels 1 and 4 energy, 2 and 5 rarer finds, 3 speed (workshop: 2, 3 and 5 faster machines).

**What it means.** Solo is right (B7 is met for field, water and workshop level 1 in about the first week). Stock starts late because it needs a pen, then becomes the fastest line. For four players, field and water are flooded: work scales with players, levels do not. Stock does not scale, since a farm has at most 12 animals, so it decides the day everything is done.

| Option | Now → proposed | Solo careful: first level 5 | Four careful: first level 5, all levels | Save, protocol |
|---|---|---|---|---|
| **K4 (my pick)** | `SKILL_LEVELS` 100, 300, 700, 1500, 3000 → 100, 350, 1000, 2200, 4500 | day 62 → 77 | day 21 → 29, 45 → 58 | none now. After release: no migration, but shown levels can drop |
| K1 | → 100, 400, 1200, 3000, 6000 | never in 3 years (greedy: day 81) | 35, 71 | the same |
| K3 | `WORK.fished.xp` 6 → 3, `WORK.cleared.xp` 2 → 1 | no change | no change | none now. It doubles the amount of a "catch fish" year goal |

Only a rule that scales levels with the players would slow four players without slowing solo.

## 4. Machines

**Method.** All 51 recipes with three visits a day (06:00, 12:05, 18:12), common goods; then what the machines really added on the farms. Loading and emptying cost no energy, two presses a load.

| Best and worst recipes | Gain a load | Gain a day | Machine paid back after |
|---|---|---|---|
| Dried gildplum / gildplum cordial | 420 / 240 | 840 / 720 | 2 days |
| Smoked moonladle | 160 | 320 | 3 days |
| Dried tawnyburr / duskgourd / emberquill | 140 / 119 / 112 | 280 / 238 / 224 | 5 to 7 days |
| Dried flarecurl, flarecurl cordial | 84, 48 | 168, 144 | 9, 8 days |
| Lumbrel butter / fennock felt / quibbin custard | 42 / 24 / 12 | 126 / 72 / 36 | 8 / 14 / 28 days |
| Smoked siltwink (the most common fish) | 12 | 24 | 33 days |
| Dried snowknot / sunpod | 24 / 21 | 48 / 42 | 31 / 36 days |

- **Dominated: all 19 pulp press recipes.** The sun rack beats the press for the same item, both per load and per day, for 300 gold more.
- Dominant: gildplum. It is rare (2 in every 20 pack seeds), so this is a treat, not a problem.

| As played | Machines at the end | Added a machine and day | Average price (1,125) paid back after | Share of year 3 income | Gold per real minute at the machines, year 3 (the field: 4,000) |
|---|---|---|---|---|---|
| Solo casual | 16 | 40 | 28 days | 18 % | 640 |
| Solo careful | 15.8 | 53 | 21 days | 16 % | 810 |
| Solo greedy | 6.2 | 82 | 14 days | 8 % | 890 |
| Four careful | 28 | 99 | 11 days | 22 % | 1,010 |

**What it means.** Machines do **not** earn little solo once they stand: 15,000 gold in year 3, for no energy. They come late. In year 1 they add only about 2,000, because 16 machines need 440 wood. Per minute of play a machine is worth about a fifth of the field, so it is something to do while waiting, not the main work.

| Option | Now → proposed | Effect | Save, protocol |
|---|---|---|---|
| **P3 (my pick)** | every `MACHINES.*.materials` halved, rounded down | Solo careful: year 3 92k → 105k, all owned 82 → 63. Four careful: 34 → 28 | none now |
| **P1 (my pick)** | `MACHINES.pulpPress.percent` 140 → 150 | Press 255 a day on duskgourd against 238 for the rack; the rack still wins a load. Dominated recipes 19 → 0. Income: no measurable effect | none now |
| P2 | all `MACHINES.*.price` halved | No measurable effect: gold is not what is missing | none now |

## 5. Orchard

**Method.** One tree of each kind planted on every day of year 1, stepped through the engine for six years; mean over the seven days of each season. Fruit is picked the day it is ripe.

| Tree (price) | Planted in | Fruit in year 1 | Year 2 | Gold in 3 years | Paid back after days |
|---|---|---|---|---|---|
| Veilpear (300) | spring / summer | 1.0 / 0 | 4.7 / 4.0 | 831 / 727 | 33 / 27 to 33 |
| | autumn / winter | 0 / 0 | 4.0 / 3.3 | 727 / 647 | 20 to 26 / 19 to 33 |
| Rustquince (400) | spring / summer | 3.3 / 1.0 | 4.7 / 4.7 | 1,370 / 1,108 | 19 to 33 / 33 |
| | autumn / winter | 0 / 0 | 4.0 / 4.0 | 970 / 970 | 27 to 33 / 20 to 26 |
| Frostmedlar (500) | spring / summer | 4.0 / 3.0 | 5.0 / 4.7 | 1,751 / 1,655 | 20 to 26 / 19 to 33 |
| | autumn / winter | 0.7 / 0 | 4.6 / 4.0 | 1,347 / 1,212 | 33 / 27 to 33 |

- **Against crops on the same tile:** the best shop crop brings 1,760 to 2,340 gold in the same time, so a tree earns 35 to 75 % of a crop. But land is never short: even a full farm uses about 320 of 5,086 soil tiles.
- **Against energy, trees win by far:** 81 to 135 gold per energy, against 7 to 33 for a crop by hand. All 24 trees bring about 12,000 gold a year, as stock.md says.

**What it means.** "Pays back in a bit under a year" is right. The weak spot is year 1: a veilpear planted in summer gives nothing before spring, and the player has no way to know that.

| Option | Now → proposed | Effect | Save, protocol |
|---|---|---|---|
| **T1 (my pick)** | `TREE_GROWTH_DAYS` 7 → 4 | Spring veilpear 1.0 → 2.0 fruits in year 1, rustquince 3.3 → 3.9, later years about the same. Farm income: no measurable effect | none now. **After release: migration, or farms with a ripe tree cannot be read** |
| T3 | `TREE_FRUIT_DAYS` 3 → 2 | About half as much fruit again; solo careful year 3 + 10 % | the same |
| T2 | saplings at half price | Paid back after 13 to 27 days; farm income: no measurable effect | protocol step only |

## 6. Animals after the change to 22

**Method.** A pen stepped through the engine for 84 days with bought feed, using the exact mean of every rarity roll. One animal, crate price only.

| Crate paid back on day | Stock.md says | Now, full care | Now, tended every other day | Before (from 50), full care |
|---|---|---|---|---|
| Quibbin | 8 | **9** | 12 | 8 |
| Fennock | 9 | **11** | 16 | 9 |
| Lumbrel | 11 | **12** | 18 | 11 |

| Net of one animal in 84 days | Careless (fed every other day, never tended) | Feeding only | Tended 1 day in 2 | 2 days in 3 | Full care |
|---|---|---|---|---|---|
| Quibbin | -504 | **-1,008** | 1,832 | 2,074 | 2,324 |
| Fennock | -1,008 | **-2,016** | 3,664 | 4,148 | 4,647 |
| Lumbrel | -1,512 | **-3,024** | 6,915 | 7,763 | 8,637 |

Net in the first 28 days, full care: 710 / 1,420 / 2,652, as stock.md says (714 / 1,428 / 2,666). Only its "Crate paid back" column is out of date: it should read 9, 11 and 12.

**What it means.** The change does little harm to a player who cares. But **a player who only feeds never gets one product and pays for feed for ever**, since each untended night costs 4 points and the animal starts 8 short. Nothing in the numbers tells them why.

| Option | Now → proposed | Effect | Save, protocol |
|---|---|---|---|
| **A2 (my pick)** | `HAPPY_LEFT_ALONE` -4 → -2 | Every other day pays 5 % more over 84 days (lumbrel 6,915 → 7,231) and is Happy after 15 nights, not 21. Feeding only still gives nothing, as you decided | none now |
| A1 | `HAPPY_LEFT_ALONE` → 0, `HAPPY_START` → 30 | Feeding only earns 1,255 / 4,896 (quibbin / lumbrel) and stays Content. Undoes the decision of 26 December | none now |
| A3 | `FEED_PRICE` 12 → 8 | Full care + 12 to 14 %; a careless player loses less | none now |

Whatever you choose, the pen card should say "Needs tending to give eggs" when a fed animal makes nothing.

## 7. Orders and year goals

| Season orders done | `deliver` A / B / large C | `harvest` | `bigDay` | `tend` | `collect` | `catch` | `make` |
|---|---|---|---|---|---|---|---|
| Solo casual | 65 / 62 / 23 % | 77 % | 81 % | 100 % | 99 % | 80 % | 100 % |
| Solo careful | 93 / 90 / 73 % | 98 % | 93 % | 100 % | 87 % | 10 % | 100 % |
| Solo greedy | 71 / 73 / 54 % | 96 % | 100 % | 100 % | 62 % | 3 % | 100 % |
| Four careful | 97 / 98 / 96 % | 100 % | 100 % | 100 % | 90 % | 89 % | 100 % |

- **By season, solo careful:** year 1 4.0 of 5, 4.3 of 5, 5.0 of 6.3, 6.0 of 7.0. So spring is one short of the target (5 of 5): 11 of 20 farms miss the 250 gold day and 8 the large dewbulb order.
- **Trivial:** `tend` and `make` (all, 100 %). **Never done: none.** `catch` is low only because the careful and greedy bots hardly fish.
- **Planning matters:** the careful bot sows the board's crops first and does 57 to 59 % of the summer flarecurl and brindlehusk orders solo; the casual bot has no water to spare for them and does 1 to 6 %. An autumn duskgourd order must be sown on day 1 (6 days to grow, 7 in the season): 58 % solo careful.

| Year goals done | Solo casual | Solo careful | Solo greedy | Four careful |
|---|---|---|---|---|
| `earn`, `fine` | 98 to 100 % | 100 % | 100 % | 100 % |
| `ship` one crop | 25 % | 60 % | 73 % | 92 % |
| Animals / fish / orchard / pantry products | 100 / 90 / 10 / 100 % | 100 / 5 / 30 / 75 % | 75 / 0 / 60 / 38 % | 25 / 100 / 5 / 100 % |
| Work: `planted` / `made` / `collected` / `fished` | 0 / 63 / 71 / 100 % | 25 / 63 / 57 / 22 % | 100 / 13 / 57 / 0 % | 100 % each |
| Work: `tended`, `watered`, `harvested` | 83 to 100 % | 100 % | 93 to 100 % | 100 % |
| **Stamps, year 1 / 2 / 3** | 3.2 / 3.9 / 3.9 | 3.3 / 4.3 / 3.5 | 3.3 / 4.2 / 4.0 | 4.5 / 4.5 / 4.3 |

**What it means.** The totals are on target, so at about 11 stamps in three years solo the last house colour (20) comes in year 6. But they are right for the wrong reason: two goals cannot be missed (solo careful earns 28,000 in year 1 against a goal of 4,000), which hides that orchard goals almost never succeed. With four players the animal and orchard goals fail because the churns and racks turn those goods into pantry products, which do not count.

| Option | Now → proposed | Effect | Save, protocol |
|---|---|---|---|
| **G2 (my pick)** | `YEAR_EARN` 4000 → 25000, `YEAR_FINE` 15 → 70 (spread 10 → 30), `YEAR_SHIP_VALUE` 1500 → 1000, `YEAR_SECOND_VALUE` 1000 → 600 | Stamps solo careful 2.9 / 4.5 / 3.9, four careful 4.5 / 4.8 / 4.5: about the same number, more of them earned. Solo careful: `earn` 100 → 87 %, `fine` 100 → 93 %, `ship` 60 → 78 %, orchard 30 → 45 %. Four: animals 25 → 50 %, orchard 5 → 35 % | none now. After release: migration, two amounts fall |
| O2 harder trivial orders | `STOCK_ORDER_PERCENT.normal` 70 → 100, `ORDER_MAKE` 6 → 18, `REWARD_PER_MADE` 40 → 20 | Solo careful: `collect` 87 → 62 %, `tend` and `make` stay near 100 %. Solo greedy: `make` 100 → 31 %. No measurable effect on income | none now |
| O1 smaller duskgourd orders | `ORDER_SMALL.duskgourd` 4 → 3, `ORDER_LARGE.duskgourd` 8 → 5 | Duskgourd orders 80 → 83 % solo careful, 88 → 90 % four | **migration now: these amounts are live** |

I would leave the orders alone.

## 8. Overgrowth and materials

**Method.** Every tile of 20 seeds; one hit costs 2 energy with a level 1 tool. Rings by steps from the house: near under 60, middle to 99, far 100 and more.

| Energy to clear all of it (days of 100 energy) | `light` | `wild` | Wood there, `light` |
|---|---|---|---|
| Home field, 840 tiles | 167 (94 to 252), 1.7 days | 328 (264 to 426), 3.3 days | 25 |
| Near, 1,107 | 2,449 (2,202 to 2,682), 24 days | 3,375, 34 days | 343 |
| Middle, 2,007 | 4,418 (3,808 to 4,994), 44 days | 6,105, 61 days | 635 |
| Far, 1,132 | 2,995 (2,580 to 3,276), 30 days | 3,868, 39 days | 439 |

**Reaching the land is nearly free:** the lanes lead to every ring. The cheapest way to a seed mound costs 4 energy near, 3 middle and 17 far on `light` (8, 11 and 30 on `wild`; at most 60).

| Materials | Wood | Stone | Fibre |
|---|---|---|---|
| Tools / 8 chests / 4 pens | 100 / 80 / 160 | 70 / 0 / 80 | 40 / 40 / 0 |
| 16 machines solo / 28 for four | 440 / 770 | 220 / 385 | 0 |
| **Everything, solo / four** | **780 / 1,110** | 370 / 535 | 80 |
| On a `light` map | 1,441 (1,156 to 1,646) | 1,161 (962 to 1,284) | 1,020 (951 to 1,113) |

- **Is any seed short of wood?** Solo: none of 200 seeds. Four players: 1 of 200 (the lowest has 1,046 wood; the average is 1,407). Fences (2 wood each) and gates (4) come on top, and logs never grow back.
- **Wood is slow, not missing.** A log is 3 hits for 2 wood. Solo careful spends 36 to 47 energy a day on materials in years 1 and 2 and is still short of wood on 45 days; four careful on 10.

| Option | Now → proposed | Solo careful: days short of wood, all owned | Four careful | Save, protocol |
|---|---|---|---|---|
| **P3, from question 4 (my pick)** | machine materials halved | 45 → 32, 82 → 63 | 10 → 7, 34 → 28 | none now |
| W1 | `OBJECTS.log.amount` 2 → 3, `OBJECTS.stump.amount` 4 → 6 | 45 → 26, 82 → 68 | 10 → 6, 34 → 31 | none now; the map does not change |
| E3, from question 1 | clearing at half cost | 45 → 14, 82 → 55 | 10 → 3, 34 → 27 | none now |

P3 also closes the one short farm in 200 and leaves more wood for fences.

## 9. Seeds

| Measure (careful) | Solo: lowest, highest | Highest / lowest | Four: lowest, highest | Highest / lowest |
|---|---|---|---|---|
| Net income, year 1 | seed 20: 20k, seed 12: 38k | 1.9 | seed 15: 128k, seed 14: 169k | 1.3 |
| Gold after year 3 | seed 5: 117k, seed 8: 161k | 1.4 | seed 16: 662k, seed 8: 762k | 1.2 |
| Machines add, 3 years | seed 9: 19k, seed 8: 33k | 1.8 | seed 10: 151k, seed 11: 180k | 1.2 |
| Animals, 3 years | seed 12: 12k, seed 7: 32k | 2.7 | seed 3: 49k, seed 16: 62k | 1.3 |
| Orchard, 3 years | seed 5: 18k, seed 8: 26k | 1.5 | seed 15: 22k, seed 14: 28k | 1.3 |
| XP, 3 years | seed 16, seed 13 (both 15k) | 1.1 | seed 4: 59k, seed 11: 61k | 1.0 |
| Orders done | seed 16: 63, seed 18: 75 | 1.2 | seed 16: 84, seed 12: 90 | 1.1 |
| Stamps | seed 16: 9, seed 18: 15 | 1.7 | seed 18: 12, seed 20: 14 | 1.2 |
| Wood gathered | seed 10: 694, seed 12: 860 | 1.2 | seed 10: 1,156, seed 16: 1,466 | 1.3 |

**Why.** Not the weather: wet days in year 1 explain little of it (correlation 0.0 solo careful, 0.14 four careful, at most 0.32 for any bot). What goes with a good year 1 is an **early watering can 3** (-0.83 solo careful, -0.98 casual) and **early rare finds** (0.70). So one or two lucky harvests in the first weeks bring the wide can forward, and the farm grows from there. Seed 16 is lowest for the casual and the four greedy players, and has the fewest orders done; I found no single cause for it. No seed is unfair, and four players even it out.

**A lucky start still counts in year 3** (1.4 to 1). I measured no option against it.

## What I could not measure

- **People.** Walking around obstacles, mistakes, reading menus, forgotten animals, and learning the rules. Real income should be below the careful bot; by how much, only players can show.
- Mystery packs in play, compost, fences, far-pond trips and night fishing (only their table values).
- Four players who divide the work badly, join late or leave.
- Long seasons and the Relaxed and Challenge presets with the new bots.
- What "all owned" feels like for someone who does not want everything.

**Only a person can judge:** whether an 8 minute day feels rushed or slow; whether carrying wood is a goal or a chore; whether watering 60 plots is calm or dull; whether fishing is worth it for its own sake; whether a farm that is "finished" in year 2 with friends is a problem at all; and whether the first year is generous or too easy.

## Run it again

Everything is seeded: a second run writes the same files, byte for byte. Overrides are put in memory by a loader hook; no source file is touched.

| Command | What | Time on 4 cores |
|---|---|---|
| `node playtest/farm-econ-run.mjs`, then `node playtest/farm-econ-report.mjs` | All 12 farm types, every table of played farms, also `wild` | about 30 s |
| `node playtest/farm-econ-tables.mjs [NAME=VALUE ...]` | The exact tables: energy, crops, animals, trees, fish, recipes, land | about 5 s |
| `node playtest/farm-econ-run.mjs options [ID ...]`, then `node playtest/farm-econ-report.mjs options` | Every option (`farm-econ-options.mjs`) | about 5 min |
| `node playtest/farm-econ-run.mjs try NAME=VALUE ...` | Your own numbers; the results are in `playtest/out/farm-econ/try-*.json` | about 13 s |
