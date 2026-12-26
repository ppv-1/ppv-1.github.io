// Casting, reeling in and the catch (specs/farm/pantry.md rules 1, 2 and 4). Owner: PP1. farm.ts calls the checks only while FISHING_ON; while it is off
// `cast` and `reel` are `notUsable`. A landed fish is counted with `countFished` of orders.ts. The line comes in by itself (rule 1.5) in movement.ts,
// players.ts and day-end.ts, which are done. Do not import actions.ts, movement.ts or day-end.ts.
// check<X>/apply<X> contract: see the header of economy.ts.
// Depends on: clock, common, constants, hash, inventory, map, orders, rarity, rng, stream, weather.
import { dayMinuteOf } from './clock.ts'
import { checkAwakeActor, FISH_IDS, getPlayer, playerInReach } from './common.ts'
import {
  BITE_MIN_MS,
  BITE_STEPS,
  CAST_STRIDE,
  DUSK_MINUTE,
  ENERGY_CAST,
  FISH,
  FISH_SALT,
  HIT_LUCK,
  HOME_W,
  MAX_CASTS,
  REEL_MAX_MS,
  REEL_MIN_MS,
  ROD_SCARCE_FACTOR,
  SCARCE_WEIGHT,
  TICK_MS,
} from './constants.ts'
import { fnv1a } from './hash.ts'
import { addItems } from './inventory.ts'
import { tileAt } from './map.ts'
import { countFished } from './orders.ts'
import { rarityAt, settingsLuck, withRarity } from './rarity.ts'
import { rareExtra } from './skills.ts'
import { nextInt } from './rng.ts'
import { stream } from './stream.ts'
import type { CastIntent, FarmState, FishId, FishingLine, GameEvent, Player, Rarity, ReelIntent, RejectReason } from './types.ts'
import { dayIndexOf, weatherToday } from './weather.ts'

const HEX_RADIX = 16
const PER_MILLE = 1000

/** Rule 4.3: the fish that can bite on this line, in table order. */
function bitersOf(state: FarmState, line: FishingLine): FishId[] {
  const weather = weatherToday(state)
  const time = dayMinuteOf(line.biteAt, state.settings) < DUSK_MINUTE ? 'day' : 'night'
  const pond = line.tx < HOME_W ? 'home' : 'far'
  return FISH_IDS.filter((id) => {
    const fish = FISH[id]
    return (
      fish.seasons.includes(state.season) &&
      (fish.weather === 'any' || fish.weather.includes(weather)) &&
      (fish.time === 'any' || fish.time === time) &&
      (fish.pond === 'both' || fish.pond === pond)
    )
  })
}

/** almanac.md rule 4.8: the weight of a fish on this farm; the rod line lifts only the scarce ones. */
function weightOf(state: FarmState, id: FishId): number {
  const { weight } = FISH[id]
  return weight <= SCARCE_WEIGHT ? weight * (ROD_SCARCE_FACTOR[state.upgrades.withyRod - 1] ?? 1) : weight
}

/**
 * Rules 4.1 to 4.6: the draws of the player's latest cast, `casts` counted already: the bite step, the fish, the rarity, always in this order from
 * a fresh stream, never from `state.rng`. `biteMs` is the wait from the cast to the bite. `fish` fits the season, the weather, the pond of the
 * line's tile and the time of `line.biteAt`; `applyCast` does not know that time yet, so it passes any and reads only `biteMs`. `rarity` is
 * `rarityAt` with the luck of `hits`. The page must never call it (rule 10.5), so index.ts does not export it. Reads only.
 */
export function catchOf(state: FarmState, player: Player, line: FishingLine, hits: ReelIntent['hits']): { biteMs: number; fish: FishId; rarity: Rarity } {
  const index = dayIndexOf(state, state.settings) * CAST_STRIDE + player.casts - 1
  const rng = stream(state.seed, index, (FISH_SALT ^ parseInt(fnv1a(player.id), HEX_RADIX)) >>> 0)
  const biteMs = BITE_MIN_MS + TICK_MS * nextInt(rng, BITE_STEPS)
  const biters = bitersOf(state, line)
  const r = nextInt(rng, biters.reduce((sum, id) => sum + weightOf(state, id), 0))
  // The siltwink always bites (rule 4.5), so one is found.
  let total = 0
  const fish = biters.find((id) => (total += weightOf(state, id)) > r) ?? 'siltwink'
  const rarity = rarityAt(nextInt(rng, PER_MILLE), settingsLuck(state.settings) * (HIT_LUCK[hits] ?? 0), rareExtra(state, 'water'))
  return { biteMs, fish, rarity }
}

/**
 * Rule 1.2 `cast` row, whole: `unknownPlayer`, `asleep`, `outOfReach`, `noItem`, `notUsable` (not the rod), `notWater`, `lineOut`, `noEnergy`,
 * `inventoryFull` (no empty slot). Reads only.
 */
export function checkCast(state: FarmState, intent: CastIntent): RejectReason | null {
  const actor = checkAwakeActor(state, intent.playerId)
  if (actor !== null) return actor
  const player = getPlayer(state, intent.playerId)
  if (player === null) return 'unknownPlayer'
  if (!playerInReach(player, intent.tx, intent.ty)) return 'outOfReach'
  const stack = player.inventory[player.selectedSlot] ?? null
  if (stack === null) return 'noItem'
  if (stack.item !== 'withyRod') return 'notUsable'
  if (tileAt(intent.tx, intent.ty) !== 'water') return 'notWater'
  if (player.line !== null) return 'lineOut'
  if (player.energy < ENERGY_CAST) return 'noEnergy'
  return player.inventory.includes(null) ? null : 'inventoryFull'
}

/** Rules 1.3 and 1.4: energy, the held move vector, `casts`, then the line. Appends `lineCast`. */
export function applyCast(state: FarmState, intent: CastIntent, events: GameEvent[]): void {
  const player = getPlayer(state, intent.playerId)
  if (player === null) return
  const { tx, ty } = intent
  player.energy -= ENERGY_CAST
  player.moveX = 0
  player.moveY = 0
  player.run = false
  player.casts = Math.min(MAX_CASTS, player.casts + 1)
  const { biteMs } = catchOf(state, player, { tx, ty, biteAt: state.clockMs }, 0)
  player.line = { tx, ty, biteAt: state.clockMs + biteMs }
  events.push({ type: 'lineCast', t: state.time, playerId: intent.playerId, tx, ty })
}

/** Rule 2.1 `reel` row, whole: `unknownPlayer`, `asleep`, `noLine`, `noBite`. Reads only. */
export function checkReel(state: FarmState, intent: ReelIntent): RejectReason | null {
  const actor = checkAwakeActor(state, intent.playerId)
  if (actor !== null) return actor
  const line = getPlayer(state, intent.playerId)?.line ?? null
  if (line === null) return 'noLine'
  return intent.hits > 0 && state.clockMs < line.biteAt + REEL_MIN_MS ? 'noBite' : null
}

/** Rules 2.2 and 2.3: the line ends, and the fish goes in the bag if there is one and it fits. Appends `reeled` with the line's tile, then calls `countFished` for a fish. */
export function applyReel(state: FarmState, intent: ReelIntent, events: GameEvent[]): void {
  const player = getPlayer(state, intent.playerId)
  if (player === null || player.line === null) return
  const { line } = player
  player.line = null
  const reeled = { type: 'reeled' as const, t: state.time, playerId: intent.playerId, tx: line.tx, ty: line.ty }
  if (intent.hits > 0 && state.clockMs <= line.biteAt + REEL_MAX_MS) {
    const { fish, rarity } = catchOf(state, player, line, intent.hits)
    if (addItems(player.inventory, fish, 1, rarity)) {
      events.push(withRarity({ ...reeled, fish }, rarity))
      countFished(state, player, events)
      return
    }
  }
  events.push({ ...reeled, fish: null })
}
