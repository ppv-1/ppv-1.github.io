// Sleep, wake and the day-end procedure (specs/farm/game.md rules 4, 13.3, 15.4). Owner: Group D, task FE10.
// Depends on: constants, common (getPlayer, checkAwakeActor, playerInReach, sortedKeys, sortedPlotIndices), channels,
// map (DOOR_TILE, spawnCentre), clock (nextDate), crops (growsIn, sellPrice), crop-effects, orders (countBigDay, endSeasonOrders).
// check<X>/apply<X> contract: see the header of economy.ts.
import { checkAwakeActor, getPlayer, playerInReach, sortedKeys, sortedPlotIndices } from './common.ts'
import { wateredByChannels } from './channels.ts'
import { grantTools } from './clearing.ts'
import { CLEARING_TOOLS_ON, MACHINES_ON, MAX_GOLD, ORCHARD_ON, OVERGROWTH_ON, PENS_ON, SEASONS, STORM_GROWTH_DAYS, TICK_MS, YEAR_GOALS_ON } from './constants.ts'
import { nextDate } from './clock.ts'
import { growTiles, helpedTiles } from './crop-effects.ts'
import { growsIn, sellPrice } from './crops.ts'
import { endDayLedger } from './ledger.ts'
import { finishLoads } from './machines.ts'
import { DOOR_TILE, spawnCentre } from './map.ts'
import { regrowWeeds } from './objects.ts'
import { growTrees } from './orchard.ts'
import { countBigDay, endSeasonOrders } from './orders.ts'
import { rarityOf, withRarity } from './rarity.ts'
import { maxEnergy } from './skills.ts'
import { endPensDay } from './stock.ts'
import { dayIndexOf, isWet, weatherToday } from './weather.ts'
import { takeTallies } from './tallies.ts'
import type { FarmState, GameEvent, Plot, RejectReason, ShipLine, SleepIntent, WakeIntent } from './types.ts'
import { endYearGoals } from './year-goals.ts'

/** almanac.md rule 14.6: passing out gives half of the morning energy. */
const PASS_OUT_DIVISOR = 2

/** Rule 15.2 `sleep` row: `unknownPlayer`, `asleep`, `notAtBed` (DOOR_TILE not in reach). Reads only. */
export function checkSleep(state: FarmState, intent: SleepIntent): RejectReason | null {
  const actor = checkAwakeActor(state, intent.playerId)
  if (actor !== null) return actor
  const player = getPlayer(state, intent.playerId)
  if (player === null) return 'unknownPlayer'
  return playerInReach(player, DOOR_TILE.x, DOOR_TILE.y) ? null : 'notAtBed'
}

/** Rule 15.4: `asleep = true`, `moveX = moveY = 0`, `run = false`; a line comes in (pantry.md rule 1.5). Appends `slept { t: state.time, playerId }`. */
export function applySleep(state: FarmState, intent: SleepIntent, events: GameEvent[]): void {
  const player = getPlayer(state, intent.playerId)
  if (player === null) return
  player.asleep = true
  player.moveX = 0
  player.moveY = 0
  player.run = false
  player.line = null
  events.push({ type: 'slept', t: state.time, playerId: intent.playerId })
}

/** Rule 15.2 `wake` row: `unknownPlayer`, `notAsleep`. Reads only. */
export function checkWake(state: FarmState, intent: WakeIntent): RejectReason | null {
  const player = getPlayer(state, intent.playerId)
  if (player === null) return 'unknownPlayer'
  return player.asleep ? null : 'notAsleep'
}

/** Rule 15.4: `asleep = false`. Appends `woke { t: state.time, playerId }`. */
export function applyWake(state: FarmState, intent: WakeIntent, events: GameEvent[]): void {
  const player = getPlayer(state, intent.playerId)
  if (player === null) return
  player.asleep = false
  events.push({ type: 'woke', t: state.time, playerId: intent.playerId })
}

/** The plots in ascending tile index, paired with their index (rule 18.5). */
function plotsInOrder(state: FarmState): { index: number; plot: Plot }[] {
  const out: { index: number; plot: Plot }[] = []
  for (const index of sortedPlotIndices(state)) {
    const plot = state.plots[String(index)]
    if (plot !== undefined) out.push({ index, plot })
  }
  return out
}

/**
 * Rule 4, the whole day-end procedure in its exact order: 1 pay the bin (breakdown in bin order, gold clamped to
 * MAX_GOLD, bin emptied, best night kept for the `bigDay` order); 2 grow watered live crops by one day
 * (STORM_GROWTH_DAYS after a storm) up to growthDays, ascending index, with a rarity roll for each that ripens (almanac.md rule 15.2) and the charmworts and echopods of rule 17.6, then the orchard trees and the pens (stock.md rule 9.3, 9.4); 3 clear every `watered`, then `endDayLedger` (ledger.md rule 5); 4 every `casts` back to 0, and energy: present asleep `maxEnergy`, present awake half of it (only possible when `forced`),
 * absent `maxEnergy`; 5 next date, `clockMs = 0`; 6 on a season change wither live crops that do not grow in the
 * new season (they lose their rarity), pay back unfinished deliveries and start the new board (after winter also the new year goals), then a rain or storm morning waters every plot, and any other but frost the plots beside fed channels; growing mistcups water theirs in any weather, a new pack can be bought, weeds come back (clearing.md rule 3.10) and missing clearing tools are granted (rule 4.3); 7 everyone `asleep = false`; 8 present players to
 * `spawnCentre(spawnIndex)`, facing 'down', move 0; 9 append, after any `orderDone` of step 1 and `goalDone` of step 3, `dayEnded` (passedOut =
 * present awake ids ascending when forced, else []), then `seasonChanged` if the season changed, then `withered { tiles }` (ascending) if any crop withered.
 * Called by farm.runTick in the simulation phase BEFORE `state.time` advances, so every event gets
 * `t = state.time + TICK_MS`. MUTATES `state`.
 */
export function endDay(state: FarmState, forced: boolean, events: GameEvent[]): void {
  const t = state.time + TICK_MS
  const presentIds = sortedKeys(state.players)

  // 1. Pay the bin.
  const breakdown: ShipLine[] = state.bin.map((entry) => {
    const gold = entry.count * (sellPrice(entry.item, rarityOf(entry)) ?? 0)
    return withRarity({ item: entry.item as ShipLine['item'], count: entry.count, gold }, rarityOf(entry))
  })
  const earnings = breakdown.reduce((sum, line) => sum + line.gold, 0)
  state.gold = Math.min(MAX_GOLD, state.gold + earnings)
  state.bin = []
  countBigDay(state, earnings, t, events)

  // 2. Grow watered live crops, 2 days after a storm (the day that ended, almanac.md rule 8.2), then trees and animals. 3. Clear watered flags.
  const growth = weatherToday(state) === 'storm' ? STORM_GROWTH_DAYS : 1
  const plots = plotsInOrder(state)
  const watered = plots.filter(({ plot }) => plot.watered).map(({ index }) => index)
  growTiles(state, watered, growth, helpedTiles(state, 'luck')) // the charmworts as they stand before anything grows
  if (ORCHARD_ON) growTrees(state)
  const unfed = PENS_ON ? endPensDay(state) : 0
  for (const { plot } of plots) plot.watered = false
  const skillUps = endDayLedger(state, breakdown, t, events)

  // 4. Restore energy. Passed out = present and awake, recorded before step 7 wakes everyone.
  const passedOut: string[] = []
  const fullEnergy = maxEnergy(state)
  for (const id of presentIds) {
    const player = getPlayer(state, id)
    if (player === null) continue
    player.casts = 0
    if (player.asleep) {
      player.energy = fullEnergy
    } else {
      player.energy = fullEnergy / PASS_OUT_DIVISOR
      if (forced) passedOut.push(id)
    }
  }
  for (const id of sortedKeys(state.absent)) {
    const record = state.absent[id]
    if (record === undefined) continue
    record.energy = fullEnergy
    record.casts = 0
  }

  // 5. Advance the date.
  const date = nextDate(state, state.settings)
  const seasonChanged = date.season !== state.season
  const yearRepeats = dayIndexOf(date, state.settings) < dayIndexOf(state, state.settings)
  const paidBack = seasonChanged ? endSeasonOrders(state) : 0
  const yearEnded = seasonChanged && date.season === SEASONS[0]
  const endedYear = YEAR_GOALS_ON && yearEnded ? endYearGoals(state) : null
  state.year = date.year
  state.season = date.season
  state.day = date.day
  state.clockMs = 0
  // pantry.md rule 5.5: the only night on which machines need a step.
  if (MACHINES_ON && yearRepeats) finishLoads(state)

  // 6. Season change withers.
  const witheredTiles: number[] = []
  if (seasonChanged) {
    for (const { index, plot } of plots) {
      const crop = plot.crop
      if (crop !== null && !crop.withered && !growsIn(crop.kind, state.season)) {
        crop.withered = true
        delete crop.rarity
        witheredTiles.push(index)
      }
    }
  }

  // almanac.md rule 8 step 8: rain and storm water every plot, else fed channels water theirs unless frozen.
  const weather = weatherToday(state)
  if (isWet(weather)) for (const { plot } of plots) plot.watered = true
  else if (weather !== 'frost') {
    for (const tile of wateredByChannels(state)) {
      const plot = state.plots[String(tile)]
      if (plot !== undefined) plot.watered = true
    }
  }
  const misted = helpedTiles(state, 'waters')
  for (const { index, plot } of plots) if (misted.has(index)) plot.watered = true
  state.packBought = false
  if (OVERGROWTH_ON) regrowWeeds(state)
  if (CLEARING_TOOLS_ON) for (const record of [...Object.values(state.players), ...Object.values(state.absent)]) grantTools(record)

  // 7. Wake everyone. 8. Spawn.
  for (const id of presentIds) {
    const player = getPlayer(state, id)
    if (player === null) continue
    player.asleep = false
    const at = spawnCentre(player.spawnIndex)
    player.x = at.x
    player.y = at.y
    player.facing = 'down'
    player.moveX = 0
    player.moveY = 0
    player.run = false
    player.line = null
  }

  // 9. Emit, with the tally rows, which are reset here (almanac.md rule 6.3).
  const { tallies, seasonTallies, yearTallies } = takeTallies(state, seasonChanged, yearEnded)
  events.push({
    type: 'dayEnded',
    t,
    earnings,
    breakdown,
    passedOut,
    forced,
    year: state.year,
    season: state.season,
    day: state.day,
    weather,
    paidBack,
    tallies,
    seasonTallies,
    unfed,
    skillUps,
    yearEnd: endedYear === null || yearTallies === null ? null : { ...endedYear, tallies: yearTallies },
  })
  if (seasonChanged) events.push({ type: 'seasonChanged', t, season: state.season, year: state.year })
  if (witheredTiles.length > 0) events.push({ type: 'withered', t, tiles: witheredTiles })
}
