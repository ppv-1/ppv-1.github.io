// ledger.md rule 6 (LG-AC-18, 35, 37) with the year goals on; ledger-contract.test.ts covers the switch off.
import { describe, expect, it, vi } from 'vitest'
import { COAT_COLOURS, HOUSE_COLOURS, TICK_MS } from './constants.ts'
import { advance, validateIntent } from './farm.ts'
import { fromSave, toSave } from './save.ts'
import { addPlayer, joinIntent, makeState } from './test-helpers.ts'
import type { CoatColour, FarmState, GameEvent, HouseColour, Intent } from './types.ts'

vi.mock('./constants.ts', async (original) => ({ ...(await original<object>()), YEAR_GOALS_ON: true }))

const paint = (colour: HouseColour, playerId = 'p1'): Intent => ({ type: 'paintHouse', t: 0, playerId, colour })
const wear = (colour: CoatColour, playerId = 'p1'): Intent => ({ type: 'wearCoat', t: 0, playerId, colour })

function farm(stamps: number): FarmState {
  const state = Object.assign(makeState(), { stamps })
  addPlayer(state, 'p1')
  addPlayer(state, 'p2')
  return state
}

function run(state: FarmState, intent: Intent): GameEvent[] {
  return advance(state, [{ ...intent, t: state.time }], state.time + TICK_MS)
}

describe('which colours are open (rule 6.1)', () => {
  it('LG-AC-37 each count of stamps from 0 to 21 opens exactly the listed ones', () => {
    const opens: [number, string][] = [
      [0, 'plain'], [0, 'own'], [2, 'meadow'], [3, 'rust'], [5, 'pond'], [7, 'spruce'],
      [9, 'honey'], [11, 'rain'], [14, 'slate'], [16, 'chalk'], [18, 'dusk'], [20, 'peach'],
    ]
    for (let stamps = 0; stamps <= 21; stamps++) {
      const state = farm(stamps)
      const open = [
        ...HOUSE_COLOURS.filter((colour) => validateIntent(state, paint(colour)) === null),
        ...COAT_COLOURS.filter((colour) => validateIntent(state, wear(colour)) === null),
      ]
      expect(open.sort()).toEqual(opens.filter(([at]) => at <= stamps).map(([, colour]) => colour).sort())
    }
  })

  it.each([['paintHouse', (id: string) => paint('meadow', id)], ['wearCoat', (id: string) => wear('rust', id)]])('LG-AC-18, 35 `%s` refuses in order, and a refusal changes nothing', (_, intent) => {
    const state = farm(1)
    state.players.p1!.asleep = true
    expect([intent('nobody'), intent('p1'), intent('p2')].map((i) => validateIntent(state, i))).toEqual(['unknownPlayer', 'asleep', 'colourLocked'])
    run(state, intent('p2'))
    expect([state.house, state.players.p2?.coat, state.stamps]).toEqual(['plain', 'own', 1])
  })
})

describe('paintHouse (rules 6.2, 6.3)', () => {
  it('LG-AC-18 paints for the whole farm, as often as wanted, and spends nothing', () => {
    const state = farm(2)
    const gold = state.gold
    expect(run(state, paint('meadow'))).toEqual([{ type: 'housePainted', t: 0, playerId: 'p1', colour: 'meadow' }])
    expect(run(state, paint('meadow', 'p2'))).toEqual([{ type: 'housePainted', t: TICK_MS, playerId: 'p2', colour: 'meadow' }])
    expect([state.house, state.stamps, state.gold]).toEqual(['meadow', 2, gold])
    run(state, paint('plain', 'p2'))
    expect(state.house).toBe('plain')
  })
})

describe('wearCoat (rules 6.4, 6.5)', () => {
  it('LG-AC-35 changes the acting player only, with no event, and stamps stay', () => {
    const state = farm(7)
    expect([run(state, wear('rust')), run(state, wear('spruce', 'p2'))]).toEqual([[], []])
    expect([state.players.p1?.coat, state.players.p2?.coat, state.stamps, state.house]).toEqual(['rust', 'spruce', 7, 'plain'])
    run(state, wear('own'))
    expect([state.players.p1?.coat, state.players.p2?.coat]).toEqual(['own', 'spruce'])
  })

  it('LG-AC-35 the coat survives leaving, saving, loading and coming back; a new player has `own`', () => {
    const state = farm(3)
    run(state, wear('rust'))
    run(state, { type: 'leave', t: 0, playerId: 'p1' })
    const loaded = fromSave(JSON.parse(JSON.stringify(toSave(state))))
    if (loaded === null) throw new Error('the save loads')
    run(loaded, joinIntent(0, 'p1'))
    run(loaded, joinIntent(0, 'new'))
    expect([loaded.players.p1?.coat, loaded.players.new?.coat, loaded.stamps]).toEqual(['rust', 'own', 3])
  })
})
