# Spending update spec (Tillwick): materials for gold, and meals

Status: **specified on 2026-12-26 for a later update. Not approved, not built.** It follows the release of the four roadmap updates (`PROTOCOL_VERSION` 53, `ACCOUNT_PROTOCOL_VERSION` 54, `SAVE_VERSION` 6), so it assumes farms that are already played. It needs the user's approval for its change to the frozen [`types.ts`](../../src/farm/engine/types.ts) (rule 4).

## Purpose

[balance-report.md](balance-report.md) found that late gold has no use. This update adds two things to buy again and again (user, 2026-12-26):

1. **Materials**: wood, stone and fibre for gold, at a steep price. It mostly helps a solo farm that has the gold but not the wood.
2. **Meals**: energy for gold. The price doubles with each meal a player eats that day. This is the real use for late gold.

## Scope

Engine, protocol, farm server, UI, one icon and playtests of Tillwick. It amends [game.md](game.md) rules 10 and 15, [clearing.md](clearing.md) rules 5 and 10.6, [sync.md](sync.md) and [ui.md](ui.md). Where they differ, this spec wins.

## Definitions

| Term | Meaning |
|---|---|
| material | `wood`, `stone` or `fibre` (`MaterialId`) |
| meal | One Huskpot, eaten at the counter. Never an item |
| meals today | `record.meals ?? 0` of one player |
| room | `maxEnergy(state) - player.energy` |

## Rules

### 1. Materials for gold

1. While `MATERIAL_SHOP_ON`, `shopStock` offers `wood`, `stone` and `fibre` last, in that order, in every season, at `MATERIAL_PRICES`.
2. **On a farm with `overgrowth` `off` they are not offered** (`notInStock`). Nothing there costs materials (clearing.md rule 5.4).
3. They are bought with today's `buy` action, 1 to `MAX_STACK` at a time. The gold leaves the farm's wallet and the items go into the buyer's bag. The event is today's `bought`. A material has no material cost of its own.
4. Refusals and their order are those of `checkBuy`, unchanged: `unknownPlayer`, `asleep`, `notAtShop`, `shopClosed`, `notInStock`, `notEnoughGold`, `inventoryFull`. (`alreadyOwned` and `notEnoughItems` cannot happen for a material.)
5. Bought materials are the same items as cleared ones. They still cannot be shipped or delivered, so gold never comes back out of them.
6. **There is no daily stock limit.** The price does that work, and a limit would need a saved number:
   - a. A new farm has 150 gold: one piece of wood.
   - b. One unit costs more than the energy to clear it earns in the field. Gold for one energy of clearing: level 1 tools 50 (wood), 38 (stone), 38 (fibre); level 3 tools 100, 75, 75. The best shop crop watered by hand earns 19 with level 1 tools and 33 with level 3. So a player short of energy gets more materials by clearing than by farming and buying. Crops beside channels (up to 99) and trees (up to 135) can beat it, but land by the pond and 24 trees limit those.
   - c. Clearing also gives land, workshop XP and seed mounds. Buying gives none of them.

### 2. Meals

1. The counter serves one meal, the **Huskpot**. While `MEALS_ON`, `buyMeal` buys one and the player eats it at once. It never enters a bag or a chest, so cheap meals cannot be saved up for another day.
2. **Price**: `mealPrice(player) = MEAL_PRICE * 2 ** mealsToday`: 300, 600, 1,200, 2,400. A player eats at most `MEALS_A_DAY` (4) a day, 4,500 gold in all.
3. **Effect**: `player.energy += MEAL_ENERGY` (15). It is the same on farms with 100, 150 and 200 energy, and no skill changes it.
4. **Counted per player, not per farm.** Energy belongs to a player. One count for the farm would make the second player pay for the first one's meal, and two presses at once would fight over one price. The gold is still the farm's.
5. Refusals of `buyMeal`, in order:

| # | Reason | When |
|---|---|---|
| 1 | `unknownPlayer`, `asleep` | As for `buy` |
| 2 | `notAtShop` | Counter not in reach |
| 3 | `shopClosed` | Outside 09:00 to 18:00 |
| 4 | `notInStock` | `MEALS_ON` is off |
| 5 | `limitReached` | Meals today is `MEALS_A_DAY` or more |
| 6 | `tooFull` | Room is below `MEAL_ENERGY`: a meal is never partly wasted |
| 7 | `notEnoughGold` | Price above the farm's gold |

6. Accepted: take the gold, add the energy, raise `meals` by one, then emit `mealEaten { playerId, cost }`. In step 4 of the day end `meals` is removed from every record, present or absent. Leaving and coming back the same day keeps the count.
7. **What it does to energy.** A meal never lifts anyone above `maxEnergy`. The most one player can add in a day is 60, on any farm and at any wealth. What a whole average day's net income buys, for each player:

| Careful player, new balance numbers | Year 1 | Year 2 | Year 3 |
|---|---|---|---|
| Solo: income a day, meals, energy | 990: 2, +30 | 2,600: 3, +45 | 3,780: 3, +45 |
| Four: income a day for each player, meals, energy | 1,440: 2, +30 | 2,810: 3, +45 | 2,900: 3, +45 |

   Savings can always pay for the fourth meal. A solo player who eats at every chance in year 1 manages 20 meals in 28 days: 300 energy, about a tenth of the year's. It **costs** them: 2,900 gold less net income, and everything owned on day 68, not 63. So energy still binds a solo player in year 1.

### 3. How they meet the rest of the game

| Part | Effect |
|---|---|
| Skills | None of the two gives XP. Work done with bought energy gives XP as usual. Four careful players still finish all skills on day 57; solo first level 5 on day 70, was 72 |
| Season orders | Unchanged. Neither can be delivered or counted. More energy makes orders easier |
| Year goals | Spending is never subtracted from `earn`; buying never counts as `cleared`. Measured stamps change by 0.7 a year or less |
| Log and rarity | Unchanged: neither item has a sell price, and no roll changes |
| Co-op | Two players press at once: the server runs them in order. Each pays their own meal price. If the gold runs out, the second gets `notEnoughGold` |
| World settings | Relaxed (150 energy) gets the same +15. Orders `off`: no change. Overgrowth `off`: rule 1.2; meals are sold there too |
| Zestroot | Unchanged. It gives 20 energy and does not count as a meal |
| Accounts | Nothing changes. `firestore.rules` stays as it is |

**A rich existing farm on day one.** It can hold 700,000 gold.

- Materials: it could buy every material that the whole shopping list needs, about 130,000 gold solo and 165,000 for four. Such a farm nearly always owns the list already, so little is left to skip. **No guard needed.**
- Meals: each player can eat four that day, 60 energy, and no more. Four players can spend 18,000 a day, against about 11,600 a day of income, so 700,000 lasts about 110 days. `MEALS_A_DAY` is the guard. **No other is needed.**
- Nothing is taken from the farm and no price depends on its wealth.

### 4. Type changes

This is the whole change to `src/farm/engine/types.ts`:

```ts
// changed
export type ShopItemId = SeedId | 'channel' | 'chest' | MaterialId | StockItemId | 'withyRod' | MachineId

// PlayerRecord gains
  /** Meals eaten today. Absent means none; 0 is never written (spending.md rule 2). */ meals?: number

// new
/** Buys one meal at the shop counter and eats it at once (spending.md rule 2). */
export interface BuyMealIntent extends IntentBase {
  type: 'buyMeal'
}

/** A player bought and ate a meal. */
export interface MealEatenEvent extends EventBase {
  type: 'mealEaten'
  playerId: string
  cost: number
}

// Intent gains:        | BuyMealIntent
// GameEvent gains:     | MealEatenEvent
// RejectReason gains:  | 'tooFull'
```

| Part | Why it cannot be avoided |
|---|---|
| `MaterialId` in `ShopItemId` | `buy` and `bought` only accept what is in this list |
| `meals` | The price depends on it. If it were not saved, a reload would bring back the 300 gold price |
| `BuyMealIntent` | `buy` always puts an item in the bag; as a pack has its own intent, so has a meal |
| `MealEatenEvent` | The buyer's result line, the others' notice and the sound come from events |
| `tooFull` | No reason there says that the player has no room for more energy |

### 5. Save

1. **No migration, and `SAVE_VERSION` stays 6.** Materials need no field. `meals` is optional, and a save without it reads as "none today", which is right for every farm made before.
2. `isPlayerRecord` accepts `meals` when it is absent or an integer from 1 to `MAX_SAVED_MEALS`; anything else refuses the record. The bound is wider than `MEALS_A_DAY`, so a later change of that number never makes a save unreadable.
3. `copyRecord` copies `meals` when present. The state hash then covers it by itself.
4. An older page that opens such a save ignores the field. The worst case is one day of cheap meals.
5. Size: at most 11 characters for each record, under 400 for the fullest world. `MAX_SAVE_CHARS` stays 917,504.

### 6. Protocol

1. `PROTOCOL_VERSION` 53 to **55** and `ACCOUNT_PROTOCOL_VERSION` 54 to **56**, once for both parts. If another update ships first, add 2 to what the code has then. Page and server are released together.
2. `FarmPlayer` gains `meals`, a `uint8`, default 0, because the page works out its own price. `buildFarmState` leaves the field out for 0.
3. `isShopItemId` (engine) and `SHOP_ITEMS` (messages.ts) accept the three materials. `LOCAL_ACTION_TYPES` gains `buyMeal`, which has no fields. The event check learns `mealEaten` (`playerId` string, `cost` integer), and the lists of intents and reasons get their new names.
4. No item code is added.

### 7. Constants

| Name | Value | Changing it after release |
|---|---|---|
| `MATERIAL_SHOP_ON`, `MEALS_ON` | `true`, both on at release | Protocol step |
| `MATERIAL_PRICES` | wood 150, stone 150, fibre 75 | Protocol step |
| `MEAL_PRICE` | 300 | Protocol step |
| `MEAL_ENERGY` | 15 | Protocol step |
| `MEALS_A_DAY` | 4 | Protocol step |
| `MAX_SAVED_MEALS` | 255 (the most the wire holds) | Never lower it |

None of them needs a save migration, now or later. No existing number changes.

### 8. Interface

1. Both stand in **"Farm supplies"**, in the tab that holds the storage chest. Its label changes from "Storage" to **"Supplies"**; its id stays `storage`. So the tab bar stays at six and still fits one row at 800x700. Tiles in order: Storage chest, Wood, Stone, Fibre, Huskpot.
2. **Material tiles** are the tiles and tickets of `itemGood`, like the clay channel: `item.wood`, `item.stone`, `item.fibre`, "150 gold", a quantity field and "Buy 10 for 1500". `shopRows` must leave them out, or they would show under Seeds.
3. **The meal tile** is built like a pack: no quantity field.
   - a. Picture `icon.huskpot`. Name "Huskpot". Price on the tile: this player's next price.
   - b. Beside the name "1 of 4 today", in the place of "3 of 4 placed".
   - c. After the fourth meal the tile and ticket show the price of the first, for tomorrow, and the button is disabled.
   - d. Button "Eat for 600". After a purchase, focus stays and `usePressGuard` holds the next press back, as for packs, because the next one costs double.
4. The energy bar in the HUD shows the new energy by itself.
5. Words on screen, all under 60 characters:

| Where | Text |
|---|---|
| Facts, wood | For building. Cut logs and stumps to get it for free. |
| Facts, stone | For building. Break rocks and boulders to get it for free. |
| Facts, fibre | For tools, chests and compost. Weeds give it for free. |
| Line under Huskpot | Each one today costs twice the last. |
| Facts, Huskpot | Eat it here for 15 energy. |
| `tooFull` | You are not hungry yet. Use some energy first. |
| `limitReached` for `buyMeal` | That is enough for one day. |
| Result, buyer | You ate a Huskpot for 600 gold. |
| Notice, other players (`{name}` up to 16) | {name} ate a Huskpot for 2400 gold. |

   The numbers come from the constants. `bought` keeps its result line and notice for materials. On `limitReached` the tile's own text is used, not the one about things the farm can hold.
6. **How to play**: "Storage" gains "The shop also sells wood, stone and fibre, for much more than they are worth." (left out with Overgrowth off). The energy section gains "A Huskpot at the shop gives 15 energy. Each one in a day costs twice the last."
7. **Name.** "Huskpot" is made up, from the farm's own brindlehusk. One web search (2026-12-26, first page) found no item of that name in a game. There is no recipe: it uses up no brindlehusk.

### 9. Art and sound

- Art: one new id, `icon.huskpot`, 16x16, 1 frame: a lidded clay pot with a husk leaf tied to the handle, in palette colours. Manifest +1 id and +1 frame. Materials use their item pictures.
- Sound: no new one. `mealEaten` plays `coin`, for the buyer only.

## Pricing: what was measured

**Method.** The bots of `playtest/farm-econ-bot.mjs`, copied and extended, 20 seeds, 3 years, `light`, with the new balance numbers in both columns. The purchases were applied to the state by the script, because the engine has no `buyMeal` yet. The bot buys missing materials whenever it can pay, and eats once it owns everything it wants. It then spends the energy on the field, clearing or fishing.

**Target.** Four careful players end year 3 with under a fifth of the 714,000 gold of the report (143,000), and a casual solo player loses nothing by buying neither.

| Gold in hand, end of year 1 / 2 / 3 | Without | With both |
|---|---|---|
| Solo casual | 2k / 17k / 100k | 2k / 6k / 28k |
| Solo careful | 4k / 54k / 152k | 3k / 16k / 31k |
| Four careful | 97k / 409k / 733k | 42k / 80k / **81k** |
| Four greedy | 143k / 500k / 878k | 81k / 154k / 195k |

(714,000 becomes 733,000 with the new balance numbers alone.)

| Bought in year 1 / 2 / 3 | Wood | Stone | Gold for materials | Meals | Gold for meals |
|---|---|---|---|---|---|
| Solo casual | 0 / 27 / 0 | 0 / 1 / 0 | 0 / 4k / 0 | 0 / 8 / 81 | 0 / 7k / 66k |
| Solo careful | 18 / 113 / 0 | 1 / 16 / 0 | 3k / 19k / 0 | 0 / 12 / 101 | 0 / 13k / 105k |
| Four careful | 105 / 0 / 0 | 4 / 0 / 0 | 16k / 0 / 0 | 47 / 323 / 337 | 48k / 293k / 345k |

**The target is met, but only if players really eat.** Four careful players, gold after year 3, by the number of meals each stops at:

| None | 2 a day | 3 a day | 4 a day |
|---|---|---|---|
| 724k | 569k | 351k | 81k |

So the fourth meal, 2,400 gold for 15 energy, does nearly half of the work. A person may well find it poor value and stop earlier. Then a good part of the late gold stays.

- **Materials are not a use for late gold.** They take 16,000 of four players' gold in all, once. What they do: solo careful waits for wood on 11 days, was 32, and owns everything on day 54, was 63. That is two days before the spec's own limit of day 56 (ledger.md B2). A higher price does not help: at 200 a piece it is day 55. Clearing stays the main source: a careful solo farm buys 131 wood and cuts 463.
- **Meals do not run away.** Every meal added costs more than it brings back, except the first of the day for the best solo player from year 2 on: the greedy bot ends 8 % richer with one a day, the careful one breaks even. With both parts, yearly net income in year 3 rises by 7 % for four careful players, 13 % solo careful and 54 % solo greedy, before the cost of the meals; all of them hold less gold in the end.
- **Casual solo** owns everything on day 56 without buying either, and nothing in the game asks for a meal.

## Acceptance criteria

- SP-AC-1 [unit] `shopStock` ends with wood 150, stone 150, fibre 75 in every season; with `overgrowth` `off` or the switch off they are missing and `buy` gives `notInStock`.
- SP-AC-2 [unit] `buy` of 10 wood takes 1,500 gold, puts 10 wood on top of the wood in the bag and emits `bought`. Each refusal of rule 1.4 comes in order. Bought wood pays for a pen.
- SP-AC-3 [unit] No material can be shipped or delivered, and buying changes no tally, XP, goal or log entry.
- SP-AC-4 [unit] Four meals cost 300, 600, 1,200 and 2,400 and give 15 energy each; the fifth is `limitReached`. Player 2's first meal then still costs 300.
- SP-AC-5 [unit] Each refusal of rule 2.5 in order. With room 15 a meal is accepted, with 14 it is `tooFull`. A refused meal changes nothing.
- SP-AC-6 [unit] Energy after a meal is at most `maxEnergy`, on a 100, 150 and 200 energy farm and with all skill perks.
- SP-AC-7 [unit] The day end removes `meals` from present and absent records, also when it is forced. Leaving and joining on the same day keeps it.
- SP-AC-8 [unit] Two players with 300 gold together: both send `buyMeal` in one tick; one eats, the other gets `notEnoughGold`, gold is 0.
- SP-AC-9 [unit] A version 6 save from the release before loads with no meals and saves again as version 6 with the same content. `meals` 1, 4 and 255 load; 0, 256, 1.5 and "1" are refused. With 5 loaded, `buyMeal` gives `limitReached`.
- SP-AC-10 [unit] Replay of a log with both purchases over a day end gives equal state and events, in one call or in chunks.
- SP-AC-11 [unit] The state round trip keeps `meals`, and 0 comes back as no field. The parser accepts `buyMeal` (extra fields dropped) and `buy` of a material, and refuses `buy` of "huskpot".
- SP-AC-12 [server test] Two clients: one buys wood and eats a meal, both see the gold, the energy and both events. A client with version 53 is refused with `ERR.version`.
- SP-AC-13 [unit] The Supplies tab has the five tiles in order; Seeds has no material; the meal tile shows the price and count of the local player only; every text of rule 8.5 is under 60 characters with the longest name.
- SP-AC-14 [unit] `mealEaten` of the local player plays `coin`, of another player nothing.
- SP-AC-15 [unit] The bake has `icon.huskpot`, 16x16, one frame; the manifest totals and `--check` are up to date.
- SP-AC-16 [playtest `farm-spending`] Keyboard only, from a save with 5,000 gold: buy 5 wood, work until 30 energy is gone, eat two Huskpots, read 300 then 600 and the energy in the HUD; reload and see the third at 1,200; sleep and see 300 again. Six tabs in one row, no tab scrolls at 1280x720 or 800x700. 0 console errors.
- SP-AC-17 [playtest `farm-econ`] The bots buy through real intents. Four careful players end year 3 under 143,000 gold, and four meals a player is never passed. The table above is printed again and corrected here if it differs.
- SP-AC-18 [review] Design critique at both sizes of the five-tile tab and the meal ticket after 0, 1 and 4 meals. Original-IP check of the name and the icon.

## Tasks

The contract first, then the rest at once. Each task runs `npm run typecheck`.

| Task | Paths | Work | Check |
|---|---|---|---|
| SP1 Contract, opus | `src/farm/engine/{types,constants,common,intents,index}.ts`, new `src/farm/engine/meals.ts` (signatures), `src/farm/protocol/{constants,schema}.ts` | Types, constants with both switches off, `isShopItemId`, `copyRecord`, version numbers | `npm run typecheck`; `npx vitest run src/farm/engine` |
| SP2 Engine, opus | engine `economy.ts`, `meals.ts`, `day-end.ts`, `farm.ts`, `save.ts` and tests | Rules 1, 2 and 5 | SP-AC-1 to 10 |
| SP3 Protocol, opus | the rest of `src/farm/protocol/**` | Rule 6 | SP-AC-11 |
| SP4 Server, sonnet | `farm-server/src/**` | Room test only | SP-AC-12 |
| SP5 UI, opus | `src/farm/ui/**` | Rule 8, sound | SP-AC-13, 14 |
| SP6 Art, opus | `tools/farm-art/**`, `src/farm/assets/` | Rule 9 | SP-AC-15 |
| SP7 Playtests, sonnet | `playtest/farm-spending.mjs`, `playtest/farm-econ-*.mjs`, the tab name in `playtest/farm-upgrades.mjs` | Both scripts | SP-AC-16, 17 |
| SP8 Release, main session | both switches on, all older playtests, SP-AC-18 | | full verification of CLAUDE.md |

## Assumptions

Choices the user did not make.

1. One meal, not a menu. More kinds would do the same thing.
2. Eaten at the counter, so only from 09:00 to 18:00. That is one more reason to plan the day.
3. Counted per player (rule 2.4).
4. A cap of four on top of the doubling. Without it a rich farm would buy a fifth for 4,800.
5. No daily stock for materials (rule 1.6).
6. A meal that does not fit is refused, not partly wasted.
7. The press guard (600 ms) is the only protection against a double press. On a line slower than that, a second press could buy the next meal at double price. A field with the seen price would prevent it, at the cost of one more field and reason.
8. Both parts in one release with one protocol step.

## Out of scope

- **An endless farm upgrade is planned as its own later update and is not part of this release.**
- Cooking, recipes, a kitchen, meals as items, gifts or orders, meals that give speed or luck, selling materials, a price that depends on wealth or player count, buying land or skills, taxes or upkeep.

## Open questions for the user

1. **Four meals a day, or three?** Recommended: four. It is what empties the purse: 81,000 against 351,000 gold after year 3 for four careful players. The price is up to 60 extra energy a day in place of 45.
2. **May a careful solo farm own everything on day 54, two days before the limit of day 56?** Recommended: yes. Waiting for wood was the complaint, and a higher price does not change it.
3. **Is "Supplies" right for the tab that is "Storage" today, and "Huskpot" for the meal?** Recommended: yes to both. The other way is a seventh tab, which wraps to a second line at 800x700.

## Not measured

- What people do. The bots eat whenever they can pay; a person may never buy the third or fourth meal.
- Farms that already hold a lot of gold when this ships: only worked out on paper (rule 3), not played.
- Bots that use bought materials for fences, paving or compost.
- `wild` farms, long seasons, and the Relaxed and Challenge presets.
- Whether seven tabs really wrap at 800x700; the row is full with six (clearing.md rule 10.6c).
