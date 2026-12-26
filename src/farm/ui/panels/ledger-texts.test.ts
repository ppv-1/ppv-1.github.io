// Older texts that the skills and the year goals change (specs/farm/ledger.md rules 2, 4.5, 8.5 and 8.8).
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS, MINUTES_PER_HOUR } from '../../engine/index.ts'
import type { DayEndedEvent, SkillLine } from '../../engine/index.ts'
import { addPlayer, makeState } from '../../engine/test-helpers.ts'
import { machineCard } from '../hud/machine-card.ts'
import { hudSnapshot } from '../hud/snapshot.ts'
import { goalDoneText, paintedText, REJECT_MESSAGES } from '../messages.ts'
import { BELOW, machineFarm, ME } from '../session/test-pantry.ts'
import { choiceRows, DEFAULT_CHOICE } from './farm-settings.ts'
import { guideColourRows, guideMachineRows, guidePerkRows, guideSections, guideWorkRows } from './guide.ts'
import { hoursText, pantryPoints } from './pantry-text.ts'
import { skillRarityLines } from './rarity-text.ts'
import { summarize } from './summarize.ts'

vi.mock('../../engine/constants.ts', async (original) => ({ ...(await original<object>()), MACHINES_ON: true, SKILLS_ON: true, LOG_ON: true, YEAR_GOALS_ON: true }))

const skilled = (over: Partial<Record<SkillLine, number>>) => ({ field: 0, stock: 0, water: 0, workshop: 0, ...over })
const night: DayEndedEvent = {
  type: 'dayEnded', t: 0, earnings: 0, breakdown: [], passedOut: [], forced: false, year: 1, season: 'spring', day: 2, weather: 'clear', paidBack: 0, tallies: [], seasonTallies: null, unfed: 0, skillUps: [], yearEnd: null,
}
const section = (title: string, settings = DEFAULT_SETTINGS, skills = skilled({})) => guideSections(settings, false, skills).find((s) => s.title === title)?.text.join(' ')

describe('energy with skills (rule 2.2a)', () => {
  it('is the maximum in the HUD, the summary and How to play', () => {
    const state = makeState()
    addPlayer(state, 'me')
    state.skills = skilled({ field: 100, water: 2200 })
    const hud = hudSnapshot(state, 'me', null, 'none', REJECT_MESSAGES, false)
    expect(hud).toMatchObject({ maxEnergy: 112, energyText: '100/112' })
    expect(summarize([{ ...night, passedOut: ['me'] }], state, 'me', () => '')?.passedOut).toEqual(['You passed out. You start with 56 energy.'])
    expect(section('Energy', DEFAULT_SETTINGS, state.skills)).toContain('You wake with 112 energy.')
    expect(section('Time and sleep', DEFAULT_SETTINGS, state.skills)).toContain('with 56 energy instead of 112.')
  })
})

describe('machine times (rule 2.5)', () => {
  it('are those of the farm', () => {
    expect([0, 350, 1000, 4500].map((workshop) => hoursText({ skills: skilled({ workshop }) }, 'pulpPress'))).toEqual(['6 h', '5 h 42 min', '5 h 24 min', '5 h 6 min'])
    expect(342 / MINUTES_PER_HOUR).toBe(5.7)
    expect(pantryPoints({ skills: skilled({ workshop: 350 }) }, 'pulpPress')[1]?.text).toBe('5 h 42 min a load, nights too')
    expect(guideMachineRows(DEFAULT_SETTINGS, skilled({ workshop: 350 }))[0]?.time).toBe('5 h 42 min')
  })

  it('are on the card, for the next load and in the bar of a busy machine', () => {
    const empty = machineFarm('pulpPress', null, 'dewbulb')
    const card = (state: typeof empty) => machineCard(state, ME, BELOW, false, REJECT_MESSAGES)
    empty.skills.workshop = 350
    expect(card(empty)?.text).toBe('Press 1, ready at 11:42')
    const busy = machineFarm('pulpPress', { item: 'dewbulb', readyAt: 342 })
    busy.skills.workshop = 350
    expect(card(busy)?.run?.percent).toBe(0)
    busy.clockMs = 171 * 400
    expect(card(busy)?.run?.percent).toBe(50)
  })
})

describe('rare chances (rule 8.8)', () => {
  it('has a line for each category whose perk changes them', () => {
    const farm = (rarity: 'off' | 'normal' | 'lucky', skills = skilled({ field: 4500, stock: 350 })) => ({ settings: { ...DEFAULT_SETTINGS, rarity }, skills })
    expect(skillRarityLines(farm('normal'))).toEqual([
      'Crops: rare 18 % and common 76 %, with the field skill.',
      'Animals: rare 17 % and common 77 %, with the stock skill.',
      'Orchard: rare 17 % and common 77 %, with the stock skill.',
    ])
    expect(skillRarityLines(farm('lucky'))[0]).toBe('Crops: rare 34 % and common 54 %, with the field skill.')
    expect(skillRarityLines(farm('normal', skilled({ field: 100 })))).toEqual([])
    expect(skillRarityLines(farm('off'))).toEqual([])
    expect(section('Rare crops', DEFAULT_SETTINGS, skilled({ field: 350 }))).toContain('Crops: rare 17 %')
  })
})

describe('the day summary at the end of a year', () => {
  it('leads to the recap', () => {
    const yearEnd = { year: 1, size: 1, progress: [0, 0, 0, 0, 0], tallies: [] }
    expect(summarize([{ ...night, yearEnd }], makeState(), 'me', () => '')).toMatchObject({ yearEnd, buttonText: 'See the year' })
    expect(summarize([{ ...night, skillUps: [{ line: 'field', level: 1 }] }], makeState(), 'me', () => '')).toMatchObject({ yearEnd: null, buttonText: 'Start Spring 2', skillUps: [{ line: 'field', level: 1 }] })
  })
})

describe('notices (rule 8.5)', () => {
  it('tells everyone about a goal, with what it opened', () => {
    const goals = [{ kind: 'ship', item: 'dewbulb', amount: 30 }] as const
    expect(goalDoneText(goals, { goal: 0, stamps: 3 }, DEFAULT_SETTINGS)).toBe('Year goal done: ship 30 Dewbulbs. 3 stamps now. New farmer coat: Rust.')
    expect(goalDoneText(goals, { goal: 0, stamps: 1 }, DEFAULT_SETTINGS)).toBe('Year goal done: ship 30 Dewbulbs. 1 stamp now.')
    expect(goalDoneText([], { goal: 0, stamps: 5 }, DEFAULT_SETTINGS)).toBe('Year goal done. 5 stamps now. New house colour: Pond.')
  })

  it('tells the others who painted', () => {
    const state = makeState()
    addPlayer(state, 'ada', { name: 'Ada' })
    expect(paintedText({ playerId: 'ada', colour: 'pond' }, state, 'me')).toBe('Ada painted the house: Pond.')
    expect(paintedText({ playerId: 'me', colour: 'pond' }, state, 'me')).toBeNull()
  })
})

describe('How to play (rule 8.8)', () => {
  it('has Skills and The farm ledger with the keys that turn pages', () => {
    expect(section('Skills')).toContain('field, stock, water and workshop')
    expect(section('The farm ledger')).toContain('with L. Page Down and Page Up turn its pages')
    expect(section('The farm ledger', { ...DEFAULT_SETTINGS, orders: 'off' })).toContain('no year goals')
    expect(guideSections(DEFAULT_SETTINGS).flatMap((s) => s.text).join(' ')).not.toMatch(/[!\u2014]|undefined/)
  })

  it('has the tables of the work, the perks and the colours', () => {
    expect(guideWorkRows()[0]).toEqual({ work: 'Till a tile', line: 'Field', xp: 2 })
    expect(guidePerkRows(DEFAULT_SETTINGS).map((row) => [row.level, row.xp, row.perks.length])).toEqual([[1, 100, 4], [2, 350, 4], [3, 1000, 4], [4, 2200, 4], [5, 4500, 4]])
    expect(guidePerkRows({ ...DEFAULT_SETTINGS, moveSpeed: 'fast' })[2]?.perks[0]).toBe('Everyone walks a little faster (no effect here)')
    expect(guideColourRows(DEFAULT_SETTINGS)[0]).toEqual({ stamps: 2, opens: 'House colour Meadow' })
    expect(guideColourRows({ ...DEFAULT_SETTINGS, orders: 'off' })).toEqual([])
  })
})

it('tells before the farm is made that orders off means no colours (LG-AC-41)', () => {
  const choice = { ...DEFAULT_CHOICE, settings: { ...DEFAULT_CHOICE.settings, orders: 'off' as const } }
  expect(choiceRows(choice, false).find((row) => row.key === 'orders')?.help).toBe(
    'The quest board stays empty. No year goals either, so this farm never earns a house colour or a farmer coat.',
  )
})
