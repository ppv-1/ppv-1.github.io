// Player-facing text for every engine reject reason (specs/farm/ui.md rule 10) and the notices of clearing.md rules 4.3b, 10.11 and 16.9.
import { cacheAt, CLEARING_TOOLS_ON, isClearingTool, ITEM_NAMES, OBJECTS, tileIndex } from '../engine/index.ts'
import type { ChestLiftedEvent, ChestPlacedEvent, FarmState, ItemId, ObjectHitEvent, RejectReason, StoredEvent } from '../engine/index.ts'

export const REJECT_MESSAGES: Readonly<Record<RejectReason, string>> = Object.freeze({
  unknownPlayer: 'You are not on the farm right now.',
  alreadyPresent: 'You are already on this farm.',
  farmFull: 'The farm is full.',
  asleep: 'You are asleep. Get up first.',
  notAsleep: 'You are already awake.',
  sameSlot: 'That is the same slot.',
  emptySlot: 'That slot is empty.',
  outOfReach: 'Too far away. Step closer.',
  noItem: 'Nothing is selected.',
  notUsable: 'That does nothing on the ground. Ship it instead.',
  notTillable: 'The hoe cannot work this ground.',
  notTilled: 'Till the soil first.',
  occupied: 'Something is already growing here.',
  nothingToHarvest: 'Nothing ripe here.',
  noEnergy: 'Too tired. Sleep to get your energy back.',
  inventoryFull: 'Your bag is full.',
  notAtShop: 'Stand next to the counter to buy.',
  shopClosed: 'The shop is open from 09:00 to 18:00.',
  notInStock: 'The shop does not sell that this season.',
  notEnoughGold: 'Not enough gold.',
  notAtBin: 'Stand next to the bin to ship.',
  cannotShip: 'Only produce can be shipped.',
  notEnoughItems: 'You do not have that many.',
  notAtBed: 'Go to your front door to sleep.',
  alreadyWatered: 'Already watered today.',
  outOfSeason: 'That seed does not grow this season.',
  notAtBoard: 'Stand next to the order board.',
  orderDone: 'That order is already done.',
  wrongItem: 'That order asks for something else.',
  cannotPlace: 'A channel cannot go there.',
  maxLevel: 'That is already the best there is.',
  alreadyUpgraded: 'Another farmer just bought that upgrade.',
  packSoldOut: 'Sold out until tomorrow.',
  overgrown: 'Clear this tile first.',
  nothingToClear: 'There is nothing to clear here.',
  wrongTool: 'That needs the other clearing tool.',
  toolTooWeak: 'That needs a better tool. Upgrade it at the shop.',
  chestLimit: 'The farm has all the chests it can hold.',
  cutsOff: 'That would close off part of the farm. Leave a gap.',
  chestNotEmpty: 'Empty the chest before you lift it.',
  notAtChest: 'There is no chest here.',
  chestFull: 'The chest is full.',
  cannotStore: 'Tools stay with you.',
})

/** The message with `item` in hand: `cannotPlace` is about a channel or a chest (clearing.md rule 10.9). */
export function rejectText(reason: RejectReason, item: ItemId | null = null): string {
  return reason === 'cannotPlace' && item === 'chest' ? 'A chest needs free soil.' : REJECT_MESSAGES[reason]
}

/** The message at the shop counter, where `notEnoughItems` is about materials (clearing.md rule 10.9). */
export function counterText(reason: RejectReason): string {
  return reason === 'notEnoughItems' ? 'You need more materials.' : REJECT_MESSAGES[reason]
}

/** Clearing.md rules 10.11 and 16.9: only a found seed mound gets a notice, for the finder and in co-op for the others. */
export function clearingNotice(event: ObjectHitEvent | ChestPlacedEvent | ChestLiftedEvent | StoredEvent, state: FarmState, me: string): string | null {
  switch (event.type) {
    case 'objectHit': {
      if (event.kind !== 'cache' || event.left > 0) return null
      const found = cacheAt(state.seed, tileIndex(event.tx, event.ty))
      if (found === null) return null
      const seeds = ITEM_NAMES[`${found.crop}Seed`]
      const who = event.playerId === me ? 'You' : (state.players[event.playerId]?.name ?? 'Another farmer')
      return `${who} found ${found.count} ${found.count === 1 ? seeds.replace(/s$/, '') : seeds}.`
    }
    case 'chestPlaced':
    case 'chestLifted':
    case 'stored':
      return null
  }
}

/** Clearing.md rule 4.3b, shown once a session while `toolsWaiting`. */
export const TOOLS_WAITING_TEXT = 'Your bag is full. Free a slot and your new tools come in the morning.'

/** The local player still misses a clearing tool, because the bag was full. */
export function toolsWaiting(state: FarmState, me: string): boolean {
  const bag = state.players[me]?.inventory
  if (!CLEARING_TOOLS_ON || bag === undefined) return false
  const held = new Set(bag.map((stack) => stack?.item).filter(isClearingTool))
  return Object.values(OBJECTS).some(({ tool }) => !held.has(tool))
}
