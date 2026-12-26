// Player-facing text for every engine reject reason (specs/farm/ui.md rule 10, stock.md rule 15.13, pantry.md rule 7.11) and the notices of clearing.md rules 4.3b, 10.11
// and 16.9.
import { cacheAt, CLEARING_TOOLS_ON, DECOR_ON, fixtureAt, isClearingTool, isDecorId, isMachineId, ITEM_NAMES, OBJECTS, productOf, selectedItem, speciesOfCrate, tileIndex, treeOfSapling } from '../engine/index.ts'
import type { ChestLiftedEvent, ChestPlacedEvent, FarmState, GoalDoneEvent, HousePaintedEvent, ItemId, ObjectHitEvent, RejectedEvent, RejectReason, StoredEvent, TileXY, WorldSettings, YearGoal } from '../engine/index.ts'
import { staysText } from './panels/pantry-text.ts'
import { capital } from './panels/skills-model.ts'
import { goalText, openedTexts } from './panels/year-model.ts'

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
  cutsOff: `That would close off part of the farm. Leave a gap${DECOR_ON ? ' or gate' : ''}.`,
  chestNotEmpty: 'Empty the chest before you lift it.',
  notAtChest: 'There is no chest here.',
  chestFull: 'The chest is full.',
  cannotStore: 'Tools stay with you.',
  limitReached: 'The farm has all of these it can hold.',
  penFull: 'This pen is full.',
  troughFull: 'The trough is full.',
  nothingToTend: 'Nothing to tend here now.',
  alreadyComposted: 'This soil has compost already.',
  alreadyOwned: 'You already have one.',
  notWater: 'Cast into a pond.',
  lineOut: 'Your line is already in the water.',
  noLine: 'Your line is not in the water.',
  noBite: 'Nothing is biting yet.',
  machineBusy: 'This machine is already full.',
  notReady: 'Not done yet.',
  colourLocked: 'Earn more stamps to open this colour.',
})

/** `cannotPlace` for the item in hand (clearing.md rule 10.9); null for a channel, which has the plain message. */
function placeText(item: ItemId | null): string | null {
  if (item === 'chest') return 'A chest needs free soil.'
  if (item === 'pen') return 'A pen needs 3 by 3 tiles of free soil.'
  if (speciesOfCrate(item) !== null) return 'An animal needs a pen to move into.'
  if (isMachineId(item)) return 'A machine needs free soil.'
  if (treeOfSapling(item) !== null) return 'A sapling needs free soil.'
  return isDecorId(item) ? `A ${ITEM_NAMES[item].toLowerCase()} needs free soil.` : null
}

/** The message with `item` in hand: `cannotPlace` is about what the player tried to place, and feed belongs in a pen. */
export function rejectText(reason: RejectReason, item: ItemId | null = null): string {
  if (reason === 'notUsable' && item === 'feedMix') return 'Feed goes into the trough of a pen.'
  return (reason === 'cannotPlace' ? placeText(item) : null) ?? REJECT_MESSAGES[reason]
}

/** The message for the local player's refused intent. What stands on the target gives some reasons another meaning (stock.md rule 15.13, pantry.md rule 7.11). */
export function refusalText({ intent, reason }: Pick<RejectedEvent, 'intent' | 'reason'>, state: FarmState, me: string, target: TileXY | null): string {
  const item = selectedItem(state, me)?.item ?? null
  const fixture = target === null ? null : fixtureAt(state, tileIndex(target.x, target.y))
  if (fixture?.kind === 'machine') {
    const { kind, load } = fixture.machine
    if (intent === 'harvest' && reason === 'nothingToHarvest') return 'There is nothing to take out.'
    if (intent === 'harvest' && reason === 'inventoryFull') {
      const product = load === null ? null : productOf(kind, load.item)
      if (product !== null) return staysText(kind, product)
    }
    if (intent === 'useItem' && reason === 'wrongItem') return 'This machine cannot use that.'
    if (intent === 'useItem' && reason === 'occupied' && item === 'hoe') return 'Take out what is done first.'
  }
  if (intent !== 'useItem') return rejectText(reason, item)
  // But for a machine only a pen refuses the item in hand as the wrong one.
  if (reason === 'wrongItem') return 'That does not belong in this pen.'
  if (reason === 'occupied' && item === 'hoe' && fixture?.kind === 'pen' && fixture.pen.animals.at(-1)?.tended) return 'Tended today. It can be crated tomorrow.'
  if (reason === 'occupied' && item === 'hoe' && fixture !== null) return fixture.kind === 'tree' ? 'Pick the fruit first.' : 'Collect what is waiting first.'
  return rejectText(reason, item)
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

/** "Year goal done: ship 30 Dewbulbs."; `goal` is an index of `goals`, those of the year it belongs to. */
export function goalLine(goals: readonly YearGoal[], goal: number, settings: Pick<WorldSettings, 'rarity'>): string {
  const done = goals[goal]
  const text = done === undefined ? '' : goalText(done, settings)
  return `Year goal done${text === '' ? '' : `: ${text.charAt(0).toLowerCase()}${text.slice(1)}`}.`
}

/** Ledger.md rule 8.5: "Year goal done: ship 30 Dewbulbs. 3 stamps now. New farmer coat: Rust." `goals` are those of the year the goal belongs to. */
export function goalDoneText(goals: readonly YearGoal[], { goal, stamps }: Pick<GoalDoneEvent, 'goal' | 'stamps'>, settings: Pick<WorldSettings, 'rarity'>): string {
  return [goalLine(goals, goal, settings), `${stamps} ${stamps === 1 ? 'stamp' : 'stamps'} now.`, ...openedTexts(stamps - 1, stamps)].join(' ')
}

/** Ledger.md rule 8.5: "Ada painted the house: Pond."; null for the painter, who sees it. */
export function paintedText({ playerId, colour }: Pick<HousePaintedEvent, 'playerId' | 'colour'>, state: FarmState, me: string): string | null {
  return playerId === me ? null : `${state.players[playerId]?.name ?? 'Another farmer'} painted the house: ${capital(colour)}.`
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
