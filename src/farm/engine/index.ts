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
//   day-end.ts    | D | FE10  sleep, wake, endDay
export { sealTallies } from './tallies.ts'
export { createFarm, advance, validateIntent, canUseItem, playerIds } from './farm.ts'
export { replay } from './replay.ts'
export { actionTiles, harvestTiles, useItemTiles } from './swath.ts'
export { upgradePrice } from './upgrades.ts'
export { hashState } from './hash.ts'
export { claimedTile, isStepping, SHOP_CROP_IDS, UPGRADE_LINES, zeroTally } from './common.ts'
export { isIntent, applyTime } from './intents.ts'
export { toSave, fromSave, isPlayerRecord } from './save.ts'
export {
  tileAt,
  tileIndex,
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
export { clockOf, isShopOpen } from './clock.ts'
export { shopStock, binValue } from './economy.ts'
export { maxStackOf, selectedItem } from './inventory.ts'
export { isWorldSettings, copySettings, msPerGameMinute, msPerDay, moveSpeedUnits } from './settings.ts'
export { weatherOn, weatherToday, weatherTomorrow, isWet, dayIndexOf } from './weather.ts'
export { boardOf } from './board.ts'
export { currentBoard, deliverStacks } from './orders.ts'
export { rarityOf, settingsLuck } from './rarity.ts'
export { bagLeft } from './packs.ts'
export { fedChannels, hasChannel } from './channels.ts'
export type * from './types.ts'
export * from './constants.ts'
