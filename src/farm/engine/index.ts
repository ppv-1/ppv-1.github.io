// Public API of the farm engine: specs/farm/game.md rule 19 and the almanac.md additions. Everything else is internal.
//
// Module map (file | group | task):
//   constants.ts  | skeleton | FE1  rule-2 numbers, MAP_ROWS, CROPS, ITEM_NAMES, SAVE_MIGRATIONS
//   common.ts     | skeleton | FE1  shared primitives: id guards, player lookup, own-key writes, reach test, record copy
//   test-helpers.ts | skeleton | FE1 hand-built FarmState fixtures for unit tests (not exported here)
//   rng.ts        | A | FE2   mulberry32 nextU32, nextInt
//   hash.ts       | A | FE2   fnv1a, canonicalJson, hashState
//   map.ts        | A | FE3   terrain, tile index, walkable, spawn tiles, plotAt, player tile, reach, target tile
//   crops.ts      | A | FE4   cropDef, cropStage, isRipe, growsIn, sellPrice, growCrop, bestRipe
//   crop-effects.ts | M1  auraTiles; charmwort, mistcup, hastebloom and echopod (almanac.md rule 17.6)
//   clock.ts      | A | FE4   clockOf, isShopOpen, nextDate
//   inventory.ts  | A | FE5   maxStackOf, starter kit, canAdd, addItems, removeFromSlot, moveStack, selectedItem
//   settings.ts   | AM1   isWorldSettings, copySettings, msPerGameMinute, msPerDay, moveSpeedUnits (almanac.md rule 14)
//   upgrades.ts   | U1    upgrade, upgradePrice (rule 4.2)
//   swath.ts      | U1    actionTiles (rule 4.3)
//   signals.ts    | T1    ping (rule 7.1)
//   tallies.ts    | T1    the day and season rows of dayEnded (rule 6.3)
//   stream.ts, weather.ts, board.ts, rarity.ts, packs.ts, channels.ts | AM2   seeded streams and read-only lookups
//   orders.ts     | O1    currentBoard, deliver, deliverStacks, harvest and bigDay progress, season end (rule 3)
//   pack-shop.ts  | M1    buyPack (rule 17)
//   economy.ts    | B | FE9   shopStock, binValue, buy and ship
//   save.ts       | B | FE11  toSave, fromSave(With), validateSave, isPlayerRecord, playerRecord
//   intents.ts    | C | FE6   isIntent, applyTime
//   farm.ts       | C | FE6   createFarm, advance, tick loop, dispatcher, validateIntent, canUseItem, playerIds
//   players.ts    | C | FE6   join, leave, selectSlot, moveItem
//   movement.ts   | C | FE7   move, facing, collision, per-tick step
//   replay.ts     | C | FE12  replay
//   actions.ts    | D | FE8   useItem, harvest
//   objects.ts    | E2    objectAt, generatedObject, plainObject, regrowWeeds (clearing.md rule 3)
//   clearing.ts   | E3    hits, drops, grantTools (clearing.md rule 4)
//   materials.ts  | E3    takeMaterials and what things cost (clearing.md rule 5)
//   caches.ts     | E4    seed caches, rings, seed back (clearing.md rule 16)
//   chest.ts      | E5    storage chest, store, sortBag, cutsOff (clearing.md rules 6 and 7)
//   save-clearing.ts | E1 save migration 2 to 3 (clearing.md rule 11.3)
//   fixtures.ts, place-fixture.ts, stock-shop.ts | SK-C1  lookups, shared placing and lifting, prices (stock.md rule 1)
//   stock.ts      | SK1   pens and animals (stock.md rules 2 to 4)
//   orchard.ts    | SK2   orchard trees (stock.md rule 6)
//   compost.ts    | SK3   compost on a plot (stock.md rule 7)
//   decor.ts      | SK4   fences, gates, slabs (stock.md rule 8)
//   stock-orders.ts | SK5 the sixth order (stock.md rule 10)
//   save-stock.ts | SK6   save migration 3 to 4 (stock.md rule 11.3)
//   fishing.ts    | PP1   cast, reel, the catch (pantry.md rules 1, 2 and 4)
//   machines.ts   | PP2   place, load, take out, lift (pantry.md rules 5 and 6)
//   pantry-orders.ts | PP3 the `catch` and `make` orders (pantry.md rule 8)
//   save-pantry.ts | PP4  save migration 4 to 5 (pantry.md rule 9.2)
//   ledger.ts     | LG-C1 bookItem, the night step, starting values (ledger.md rules 3.1 and 5)
//   skills.ts     | LG1   levels, perks, XP (ledger.md rules 1 and 2)
//   log.ts        | LG2   the collection log (ledger.md rule 3)
//   year-goals.ts | LG3   year goals and stamps (ledger.md rule 4)
//   colours.ts    | LG3   paintHouse, wearCoat (ledger.md rule 6)
//   save-ledger.ts | LG4  save migration 5 to 6 (ledger.md rule 9.2)
//   day-end.ts    | D | FE10  sleep, wake, endDay
export { sealTallies } from './tallies.ts'
export { createFarm, advance, validateIntent, canUseItem, playerIds } from './farm.ts'
export { replay } from './replay.ts'
export { actionTiles, harvestTiles, useItemTiles } from './swath.ts'
export { upgradePrice } from './upgrades.ts'
export { hashState } from './hash.ts'
export {
  claimedTile,
  compostOf,
  DECOR_IDS,
  FISH_IDS,
  isDecorId,
  isFishId,
  isMachineId,
  isMaterialId,
  isProduceId,
  isProductId,
  isRawId,
  isStepping,
  isStockItemId,
  isToolId,
  MACHINE_IDS,
  MATERIAL_IDS,
  productOf,
  SHOP_CROP_IDS,
  SPECIES_IDS,
  speciesOfCrate,
  STOCK_PRODUCT_IDS,
  TREE_IDS,
  treeOfSapling,
  UPGRADE_LINES,
  zeroTally,
} from './common.ts'
export { isIntent, applyTime } from './intents.ts'
export { toSave, fromSave, isPlayerRecord } from './save.ts'
export {
  tileAt,
  tileIndex,
  tileOfIndex,
  tilesAround,
  isWalkable,
  plotAt,
  inReach,
  targetTile,
  DOOR_TILE,
  COUNTER_TILE,
  BIN_TILE,
  BOARD_TILE,
} from './map.ts'
export { bestRipe, cropDef, cropStage, isRipe, sellPrice } from './crops.ts'
export { auraTiles } from './crop-effects.ts'
export { clockOf, farmMinute, isShopOpen } from './clock.ts'
export { shopStock, binValue } from './economy.ts'
export { maxStackOf, selectedItem } from './inventory.ts'
export { isWorldSettings, copySettings, msPerGameMinute, msPerDay, moveSpeedUnits } from './settings.ts'
export { weatherOn, weatherToday, weatherTomorrow, isWet, dayIndexOf } from './weather.ts'
export { boardOf } from './board.ts'
export { currentBoard, deliverStacks } from './orders.ts'
export { rarityAt, rarityOf, settingsLuck } from './rarity.ts'
export { bagLeft } from './packs.ts'
export { fedChannels, hasChannel } from './channels.ts'
export { generatedObject, objectAt, plainObject } from './objects.ts'
export { isClearingTool } from './clearing.ts'
export { shopMaterials, takeMaterials, upgradeMaterials } from './materials.ts'
export { cacheAt, cachesOf, foundCaches } from './caches.ts'
export { chestAt, cutsOff } from './chest.ts'
export { blocks, decorAt, fixtureAt, machineAt, machineLimit, penAt, penCover, placedMachines, treeAt } from './fixtures.ts'
export { feedCount, penTiles } from './stock.ts'
export { treeStage } from './orchard.ts'
export { machineState } from './machines.ts'
export { machineMinutes, maxEnergy, perkCount, rareExtra, skillLevel } from './skills.ts'
export { logItems, logProgress, logRarities } from './log.ts'
export { currentGoals, yearGoalsOf } from './year-goals.ts'
export type { Fixture, FixtureSource } from './fixtures.ts'
export type { ClearingTool } from './clearing.ts'
export type { SeedCache } from './caches.ts'
export type { LogProgress } from './log.ts'
export type * from './types.ts'
export * from './constants.ts'
