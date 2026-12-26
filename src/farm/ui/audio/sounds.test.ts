import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '../../engine/index.ts'
import type { GameEvent, GameEventType, Tally } from '../../engine/index.ts'
import { makeState } from '../../engine/test-helpers.ts'
import { NAV_START, navReduce } from '../nav.ts'
import { rainFalls, soundsFor, type SoundId } from './sounds.ts'

const ME = 'me'
const tile = { t: 0, playerId: ME, tx: 1, ty: 1 }
const own = { t: 0, playerId: ME }
const harvested = { ...tile, type: 'harvested', crop: 'dewbulb', count: 1, bonus: false, regrows: false, seedBack: false } as const
const none: Tally = { earned: 0, tilled: 0, planted: 0, watered: 0, harvested: 0, cleared: 0, tended: 0, collected: 0, fished: 0, made: 0 }

/** One row per event type; the Record makes a new type a compile error until rule 8.2 says what it sounds like. */
const ROWS: Record<GameEventType, [GameEvent, SoundId[]][]> = {
  objectHit: [
    [{ ...tile, type: 'objectHit', kind: 'cache', left: 2 }, ['soil']],
    [{ ...tile, type: 'objectHit', kind: 'cache', left: 0 }, ['soil', 'shine']],
    [{ ...tile, type: 'objectHit', kind: 'weed', left: 0 }, ['cut']],
    [{ ...tile, type: 'objectHit', kind: 'log', left: 1 }, ['chop']],
    [{ ...tile, type: 'objectHit', kind: 'log', left: 0 }, ['chop', 'break']],
    [{ ...tile, type: 'objectHit', kind: 'stump', left: 1 }, ['chop']],
    [{ ...tile, type: 'objectHit', kind: 'stump', left: 0 }, ['chop', 'break']],
    [{ ...tile, type: 'objectHit', kind: 'rock', left: 1 }, ['knock']],
    [{ ...tile, type: 'objectHit', kind: 'rock', left: 0 }, ['knock', 'break']],
    [{ ...tile, type: 'objectHit', kind: 'boulder', left: 1 }, ['knock']],
    [{ ...tile, type: 'objectHit', kind: 'boulder', left: 0 }, ['knock', 'break']],
  ],
  tilled: [[{ ...tile, type: 'tilled' }, ['soil']]],
  cleared: [[{ ...tile, type: 'cleared', crop: 'dewbulb' }, ['soil']]],
  channelLaid: [[{ ...tile, type: 'channelLaid' }, ['soil']]],
  channelLifted: [[{ ...tile, type: 'channelLifted' }, ['soil']]],
  chestPlaced: [[{ ...tile, type: 'chestPlaced' }, ['soil']]],
  chestLifted: [[{ ...tile, type: 'chestLifted' }, ['soil']]],
  watered: [[{ ...tile, type: 'watered' }, ['pour']]],
  planted: [[{ ...tile, type: 'planted', crop: 'dewbulb' }, ['seed']]],
  harvested: [
    [harvested, ['pick']],
    [{ ...harvested, rarity: 'rare' }, ['pick']],
    [{ ...harvested, rarity: 'epic' }, ['shine']],
    [{ ...harvested, rarity: 'legendary' }, ['shine']],
    [{ ...harvested, rarity: 'mythic' }, ['shine']],
  ],
  bought: [[{ ...own, type: 'bought', item: 'dewbulbSeed', count: 1, cost: 1 }, ['coin']]],
  packOpened: [[{ ...own, type: 'packOpened', size: 3, seeds: [], cost: 1 }, ['coin']]],
  shipped: [[{ ...own, type: 'shipped', item: 'dewbulb', count: 1, value: 1 }, ['coin']]],
  delivered: [[{ ...own, type: 'delivered', order: 0, item: 'dewbulb', count: 1, value: 1 }, ['coin']]],
  upgraded: [[{ ...own, type: 'upgraded', line: 'hoe', level: 2, cost: 1 }, ['coin']]],
  stored: [[{ ...tile, type: 'stored', to: 'chest', item: 'dewbulb', count: 1 }, ['thud']]],
  // Stock update (stock.md rule 15.11).
  placed: [[{ ...tile, type: 'placed', item: 'railFence' }, ['soil']]],
  lifted: [[{ ...tile, type: 'lifted', item: 'railFence' }, ['soil']]],
  composted: [[{ ...tile, type: 'composted', kind: 'rich' }, ['soil']]],
  fed: [[{ ...tile, type: 'fed', item: 'feedMix', count: 1, servings: 3 }, ['thud']]],
  tended: [[{ ...tile, type: 'tended', species: 'quibbin', happiness: 50 }, ['seed']]],
  collected: [
    [{ ...tile, type: 'collected', item: 'quibbinEgg', count: 1 }, ['pick']],
    [{ ...tile, type: 'collected', item: 'veilpear', count: 1, rarity: 'epic' }, ['shine']],
    [{ ...tile, type: 'collected', item: 'dewbulbCordial', count: 1 }, ['pick']],
  ],
  // Pond and pantry update (pantry.md rule 7.9); `tug` is no event.
  lineCast: [[{ ...tile, type: 'lineCast' }, ['pour']]],
  reeled: [
    [{ ...tile, type: 'reeled', fish: null }, []],
    [{ ...tile, type: 'reeled', fish: 'siltwink' }, ['pick']],
    [{ ...tile, type: 'reeled', fish: 'siltwink', rarity: 'rare' }, ['pick']],
    [{ ...tile, type: 'reeled', fish: 'wickfin', rarity: 'epic' }, ['shine']],
  ],
  machineLoaded: [[{ ...tile, type: 'machineLoaded', kind: 'pulpPress', item: 'dewbulb' }, ['thud']]],
  orderDone: [[{ t: 0, type: 'orderDone', order: 0, reward: 1, ribbon: false }, ['done']]],
  rejected: [[{ ...own, type: 'rejected', intent: 'useItem', reason: 'noEnergy' }, ['refuse']]],
  dayEnded: [
    [
      {
        t: 0, type: 'dayEnded', earnings: 0, breakdown: [], passedOut: [], forced: false, year: 1, season: 'spring', day: 2,
        weather: 'rain', paidBack: 0, tallies: [{ ...none, playerId: ME, name: 'Me' }], seasonTallies: null, unfed: 0, skillUps: [], yearEnd: null,
      },
      ['night'],
    ],
    [
      {
        t: 0, type: 'dayEnded', earnings: 0, breakdown: [], passedOut: [], forced: false, year: 1, season: 'spring', day: 2,
        weather: 'rain', paidBack: 0, tallies: [], seasonTallies: null, unfed: 0, skillUps: [{ line: 'field', level: 1 }], yearEnd: null,
      },
      ['night', 'shine'],
    ],
  ],
  // Ledger update.
  goalDone: [[{ t: 0, type: 'goalDone', goal: 0, stamps: 1 }, ['done']]],
  housePainted: [[{ ...own, type: 'housePainted', colour: 'pond' }, ['pour']]],
  playerJoined: [[{ ...own, type: 'playerJoined', name: 'Me', restored: false }, []]],
  playerLeft: [[{ ...own, type: 'playerLeft' }, []]],
  slept: [[{ ...own, type: 'slept' }, []]],
  woke: [[{ ...own, type: 'woke' }, []]],
  seasonChanged: [[{ t: 0, type: 'seasonChanged', season: 'summer', year: 1 }, []]],
  withered: [[{ t: 0, type: 'withered', tiles: [1] }, []]],
  pinged: [[{ ...tile, type: 'pinged', kind: 'look' }, []]],
}
const FARM_WIDE: readonly GameEventType[] = ['upgraded', 'orderDone', 'goalDone', 'dayEnded']

describe('soundsFor (CL-AC-35)', () => {
  for (const [type, rows] of Object.entries(ROWS)) {
    it(`gives the sounds of rule 8.2 for ${type}`, () => {
      for (const [event, sounds] of rows) {
        expect(soundsFor([event], ME)).toEqual(sounds)
        expect(soundsFor([event], 'somebody else')).toEqual(FARM_WIDE.includes(event.type) ? sounds : [])
      }
    })
  }

  it('gives each id once per call, in the order of the events', () => {
    const hits = ROWS.objectHit.map(([event]) => event)
    expect(soundsFor([...hits, ...hits], ME)).toEqual(['soil', 'shine', 'cut', 'chop', 'break', 'knock'])
    expect(soundsFor([], ME)).toEqual([])
  })
})

describe('rainFalls', () => {
  // Seed 1 starts clear, storm, rain (almanac.md rule 2.4); seed 296 has rain on winter 1.
  const play = navReduce(NAV_START, { type: 'play' })
  const wet = makeState({ seed: 1, day: 3 })

  it('is true on a rain or storm day on the play screen', () => {
    expect(rainFalls(wet, play)).toBe(true)
    expect(rainFalls(makeState({ seed: 1, day: 2 }), play)).toBe(true)
    expect(rainFalls(wet, navReduce(play, { type: 'open', overlay: 'shop' }))).toBe(true)
  })

  it('is false on a dry day, in winter and with weather off', () => {
    expect(rainFalls(makeState({ seed: 1, day: 1 }), play)).toBe(false)
    expect(rainFalls(makeState({ seed: 296, season: 'winter', day: 1 }), play)).toBe(false)
    expect(rainFalls(makeState({ seed: 1, day: 3, settings: { ...DEFAULT_SETTINGS, weather: 'off' } }), play)).toBe(false)
  })

  it('is false off the play screen, in a pause, over the day summary and after the farm ended', () => {
    const pause = navReduce(play, { type: 'open', overlay: 'pause' })
    expect(rainFalls(wet, NAV_START)).toBe(false)
    expect(rainFalls(wet, pause)).toBe(false)
    expect(rainFalls(wet, navReduce(pause, { type: 'open', overlay: 'guide' }))).toBe(false)
    const summary = navReduce(play, { type: 'open', overlay: 'summary' })
    expect(rainFalls(wet, summary)).toBe(false)
    expect(rainFalls(wet, navReduce(summary, { type: 'open', overlay: 'yearEnd' }))).toBe(false)
    expect(rainFalls(wet, navReduce(play, { type: 'open', overlay: 'ended' }))).toBe(false)
  })
})
