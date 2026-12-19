// Public API of the farm engine: exactly specs/farm/game.md rule 19. Everything else is internal.
//
// Module map (file | group | task):
//   constants.ts  | skeleton | FE1  rule-2 numbers, MAP_ROWS, CROPS, ITEM_NAMES, SAVE_MIGRATIONS
//   common.ts     | skeleton | FE1  shared primitives: id guards, player lookup, own-key writes, reach test, record copy
//   test-helpers.ts | skeleton | FE1 hand-built FarmState fixtures for unit tests (not exported here)
//   rng.ts        | A | FE2   mulberry32 nextU32, nextInt
//   hash.ts       | A | FE2   fnv1a, canonicalJson, hashState
//   map.ts        | A | FE3   terrain, tile index, walkable, spawn tiles, plotAt, player tile, reach, target tile
//   crops.ts      | A | FE4   cropDef, cropStage, isRipe, growsIn, sellPrice
//   clock.ts      | A | FE4   clockOf, seasonOf, isShopOpen, nextDate
//   inventory.ts  | A | FE5   maxStackOf, starter kit, canAdd, addItems, removeFromSlot, moveStack, selectedItem
//   economy.ts    | B | FE9   shopStock, binValue, buy and ship
//   save.ts       | B | FE11  toSave, fromSave(With), validateSave, isPlayerRecord, playerRecord
//   intents.ts    | C | FE6   isIntent, applyTime
//   farm.ts       | C | FE6   createFarm, advance, tick loop, dispatcher, validateIntent, canUseItem, playerIds
//   players.ts    | C | FE6   join, leave, selectSlot, moveItem
//   movement.ts   | C | FE7   move, facing, collision, per-tick step
//   replay.ts     | C | FE12  replay
//   actions.ts    | D | FE8   useItem, harvest
//   day-end.ts    | D | FE10  sleep, wake, endDay
export { createFarm, advance, validateIntent, canUseItem, playerIds } from './farm.ts'
export { replay } from './replay.ts'
export { hashState } from './hash.ts'
export { isIntent, applyTime } from './intents.ts'
export { toSave, fromSave, isPlayerRecord, playerRecord } from './save.ts'
export {
  tileAt,
  tileIndex,
  tileOfIndex,
  isWalkable,
  spawnTile,
  plotAt,
  playerTile,
  reachOf,
  inReach,
  targetTile,
  DOOR_TILE,
  COUNTER_TILE,
  BIN_TILE,
} from './map.ts'
export { cropDef, cropStage, isRipe, sellPrice } from './crops.ts'
export { clockOf, seasonOf, isShopOpen } from './clock.ts'
export { shopStock, binValue } from './economy.ts'
export { maxStackOf, selectedItem } from './inventory.ts'
export type * from './types.ts'
export * from './constants.ts'
