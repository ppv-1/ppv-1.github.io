// The models of the farm ledger with every feature on (specs/farm/ledger.md rule 8). `ledger-off.test.ts` has the farm without them.
import { describe, expect, it, vi } from 'vitest'
import { COAT_COLOURS, COAT_STAMPS, currentGoals, DEFAULT_SETTINGS, HOUSE_COLOURS, HOUSE_STAMPS, logProgress, MACHINE_IDS, RARITIES, SKILL_LINES } from '../../engine/index.ts'
import type { FarmState, YearEnd, YearGoal } from '../../engine/index.ts'
import { addPlayer, makeState } from '../../engine/test-helpers.ts'
import { bookLayout, bookPages, bookTabs, logRowPx, pageByKey, summaryWidth, tabByKey } from './book.ts'
import type { BookPage } from './book.ts'
import { logEntry, logPage } from './log-model.ts'
import { perkReason, plantedRow, skillCards, skillPage } from './skills-model.ts'
import { nightPage } from './summarize.ts'
import { colourPicker, goalRows, goalText, openedTexts, stampCard, yearPage } from './year-model.ts'
import { yearRecap } from './year-recap.ts'

vi.mock('../../engine/constants.ts', async (original) => ({
  ...(await original<object>()),
  CLEARING_TOOLS_ON: true,
  WILD_SEEDS_ON: true,
  PENS_ON: true,
  ORCHARD_ON: true,
  STOCK_ORDERS_ON: true,
  FISHING_ON: true,
  MACHINES_ON: true,
  PANTRY_ORDERS_ON: true,
  SKILLS_ON: true,
  LOG_ON: true,
  YEAR_GOALS_ON: true,
}))

const pageOf = (title: string, part = 1): BookPage => {
  const page = bookPages().find((p) => p.title === title && (p.log?.part ?? 1) === part)
  if (page === undefined) throw new Error(title)
  return page
}
const none = { earned: 0, tilled: 0, planted: 0, watered: 0, harvested: 0, cleared: 0, tended: 0, collected: 0, fished: 0, made: 0 }

describe('book', () => {
  it('has ten log pages between Skills and Year, six of them in the Pantry (LG-AC-38)', () => {
    expect(bookPages().map(({ title, log }) => [title, log?.items.length ?? 0, log?.nth ?? 0])).toEqual([
      ['Skills', 0, 0],
      ['Crops', 16, 1],
      ['Animals', 3, 2],
      ['Orchard', 3, 3],
      ['Fish', 10, 4],
      ['Pantry: pulp press', 16, 5],
      ['Pantry: pulp press', 3, 6],
      ['Pantry: sun rack', 16, 7],
      ['Pantry: sun rack', 3, 8],
      ['Pantry: paddle churn', 3, 9],
      ['Pantry: ember box', 10, 10],
      ['Year', 0, 0],
    ])
    expect(bookPages().every(({ log }) => log === null || log.of === 10)).toBe(true)
    expect(MACHINE_IDS.every((kind) => bookPages().some((p) => p.chapter === 'pantry' && p.log?.items.some((item) => item.endsWith({ pulpPress: 'Cordial', sunRack: 'Dried', paddleChurn: 'Churned', emberBox: 'Smoked' }[kind]))))).toBe(true)
  })

  it('turns through every page and stops at both ends', () => {
    let page = 0
    const seen = [page]
    while (seen.length <= bookPages().length) seen.push((page = pageByKey('PageDown', page) ?? -1))
    expect(seen).toEqual([...bookPages().keys(), bookPages().length - 1])
    expect(pageByKey('PageUp', 3)).toBe(2)
    expect(pageByKey('PageUp', 0)).toBe(0)
    expect(pageByKey('ArrowDown', 3)).toBeNull()
  })

  it('counts on the tabs, keeps the tab of a second page, and moves by arrow, Home and End', () => {
    const state = makeState()
    state.log = [{ item: 'dewbulb', count: 2 }, { item: 'dewbulb', count: 1, rarity: 'rare' }, { item: 'siltwink', count: 1 }]
    const tabs = bookTabs(state, 6)
    expect(tabs.map((t) => [t.name, t.count, t.selected, t.page])).toEqual([
      ['Skills', '', false, 0],
      ['Crops', '1/16', false, 1],
      ['Animals', '0/3', false, 2],
      ['Orchard', '0/3', false, 3],
      ['Fish', '1/10', false, 4],
      ['Pantry', '0/51', true, 5],
      ['Year', '0/5', false, 11],
    ])
    expect(tabs[1]?.label).toBe('Crops, 1 of 16 found')
    expect(['ArrowUp', 'ArrowDown', 'Home', 'End', 'x'].map((key) => tabByKey(tabs, key))).toEqual([4, 11, 0, 11, null])
  })

  it('fits both windows', () => {
    const wide = bookLayout(1280, 720)
    expect(wide).toMatchObject({ narrow: false, book: { width: 1096, height: 660 }, stampColumns: 10, numberColumns: 4 })
    const small = bookLayout(800, 700)
    expect(small).toMatchObject({ narrow: true, book: { width: 670, height: 656 }, stampColumns: 5, numberColumns: 3 })
    for (const [layout, width] of [[wide, 1280], [small, 800], [bookLayout(900, 700), 900]] as const) expect(layout.book.width + layout.tab.open).toBeLessThanOrEqual(width - 32)
    expect([12, 13].map(logRowPx)).toEqual([40, 32])
    expect([800, 1280].map(summaryWidth)).toEqual([768, 1000])
  })
})

describe('skills chapter (rule 8.2)', () => {
  it('draws the planted row: ripe, growing, bare', () => {
    expect(plantedRow('field', 0, 0)).toEqual(['crop.flarecurl.0', null, null, null, null])
    expect(plantedRow('water', 2, 782)).toEqual(['crop.mistcup.3', 'crop.mistcup.3', 'crop.mistcup.1', null, null])
    expect(plantedRow('water', 2, 999)[2]).toBe('crop.mistcup.2')
    expect(plantedRow('stock', 5, 4500)).toEqual(Array.from({ length: 5 }, () => 'crop.brindlehusk.3'))
    // The lower of two levels gained in one night.
    expect(plantedRow('field', 1, 400)[1]).toBe('crop.flarecurl.2')
  })

  it('says the level, the XP, what feeds the line and the perks', () => {
    const state = makeState()
    state.skills.water = 1640
    expect(skillCards(state).map((card) => card.name)).toEqual(['Field', 'Stock', 'Water', 'Workshop'])
    expect(skillCards(state)[2]).toMatchObject({ icon: 'icon.skill.water', levelText: 'Level 3 of 5' })
    const page = skillPage(state, 'water')
    expect(page).toMatchObject({ title: 'Water, level 3', percent: 74, progressText: '1640 of 2200 XP', feedsText: 'Watering and fishing feed this line.', xpText: 'XP each: water a crop 1, land a fish 6.' })
    expect(page.perks.map((perk) => [perk.text, perk.owned, perk.note])).toEqual([
      ['+4 energy every morning', true, 'Owned'],
      ['1 more rare fish in every 100', true, 'Owned'],
      ['Everyone walks a little faster', true, 'Owned'],
      ['+4 energy every morning', false, '2200 XP'],
      ['1 more rare fish in every 100', false, '4500 XP'],
    ])
    expect(skillPage(state, 'workshop').perks[1]?.text).toBe('Machines finish 5 % sooner')
    state.skills.water = 4500
    expect(skillPage(state, 'water')).toMatchObject({ percent: 100, progressText: 'Best there is' })
    expect(skillPage(state, 'field')).toMatchObject({ percent: 0, progressText: '0 of 100 XP' })
  })

  it('gives a reason only for a perk without effect on this farm', () => {
    const off = makeState({ settings: { rarity: 'off', moveSpeed: 'fast' } })
    expect(skillPage(off, 'field').perks.map((perk) => perk.reason)).toEqual([
      null,
      'No effect here: every crop is common on this farm.',
      'No effect here: everyone is as fast as can be on this farm.',
      null,
      'No effect here: every crop is common on this farm.',
    ])
    expect(SKILL_LINES.flatMap((line) => skillPage(makeState(), line).perks).every((perk) => perk.reason === null)).toBe(true)
    expect(perkReason({ rarity: 'off', moveSpeed: 'fast' }, 'workshop', 'machines')).toBeNull()
  })
})

describe('log chapters (rule 8.3, LG-AC-28)', () => {
  const state = makeState()
  state.log = [{ item: 'flarecurl', count: 6, rarity: 'epic' }, { item: 'flarecurl', count: 96 }, { item: 'dewbulbCordial', count: 1 }]

  it('shows a gap between the pips and hides the name of an unfound product', () => {
    const page = logPage(state, pageOf('Crops'))
    expect(page).toMatchObject({ title: 'Crops', partText: '', foundText: '1 of 16 found', pageText: 'Page 1 of 10' })
    const found = page?.rows.find((row) => row.found)
    expect(found).toMatchObject({ name: 'Flarecurl', frame: 'item.flarecurl', label: 'Flarecurl: Common 96, Rare none yet, Epic 6, Legendary none yet, Mythic none yet' })
    expect(found?.pips.map(({ frame }) => frame.split('.')[2])).toEqual(['full', 'open', 'full', 'open', 'open'])
    const blank = page?.rows.find((row) => !row.found)
    expect(blank).toMatchObject({ name: 'Not found yet', frame: 'log.unseen', pips: [], label: 'Not found yet' })
    expect(logPage(state, pageOf('Skills'))).toBeNull()
  })

  it('counts a machine over its two pages', () => {
    expect(logPage(state, pageOf('Pantry: pulp press', 2))).toMatchObject({ partText: '2 of 2', foundText: '1 of 19 found', pageText: 'Page 6 of 10' })
  })

  it('gives the entry of one product, or how to find it', () => {
    const entry = logEntry(state, 'flarecurl')
    expect(entry.rarities.map((row) => [row.word, row.ring, row.countText, row.priceText])).toEqual([
      ['Common', 'log.frame.common', '96', '120 gold each'],
      ['Rare', null, 'none yet', ''],
      ['Epic', 'log.frame.epic', '6', '240 gold each'],
      ['Legendary', null, 'none yet', ''],
      ['Mythic', null, 'none yet', ''],
    ])
    expect(entry.footText).toBe('Found 2 of 83 products, 3 of 415 entries.')
    expect(logEntry(state, 'sunpod')).toMatchObject({ found: false, name: 'Not found yet', frame: 'log.unseen', rarities: [], text: 'Ship it, or give it to a season order, and it is written down here.' })
  })

  it('counts what the engine counts, and one rarity on a farm without rare crops', () => {
    const { found, products, entries, maxEntries } = logProgress(state)
    expect(logEntry(state, 'sunpod').footText).toBe(`Found ${found} of ${products} products, ${entries} of ${maxEntries} entries.`)
    const plain = { ...state, settings: { ...DEFAULT_SETTINGS, rarity: 'off' as const } }
    expect(logPage(plain, pageOf('Crops'))?.rows.find((row) => row.found)?.pips).toHaveLength(1)
    expect(logEntry(plain, 'flarecurl').rarities).toHaveLength(1)
  })
})

describe('year chapter (rule 8.4, LG-AC-28)', () => {
  it('says every kind of goal, also for one', () => {
    const text = (goal: YearGoal, rarity: 'off' | 'normal' = 'normal') => goalText(goal, { rarity })
    expect(text({ kind: 'ship', item: 'flarecurl', amount: 12 })).toBe('Ship 12 Flarecurls')
    expect(text({ kind: 'ship', item: 'flarecurl', amount: 1 })).toBe('Ship 1 Flarecurl')
    expect(text({ kind: 'category', category: 'animals', amount: 28 })).toBe('Ship 28 animal products')
    expect(text({ kind: 'category', category: 'fish', amount: 45 })).toBe('Ship 45 fish')
    expect(text({ kind: 'fine', amount: 19 })).toBe('Ship 19 products that are rare or better')
    expect(text({ kind: 'fine', amount: 95 }, 'off')).toBe('Ship 95 products')
    expect(text({ kind: 'work', field: 'tended', amount: 40 })).toBe('Tend animals 40 times')
    expect(text({ kind: 'work', field: 'made', amount: 101 })).toBe('Make 101 goods')
    expect(text({ kind: 'earn', amount: 25_000 })).toBe('Earn 25000 gold')
  })

  it('shows progress, and a full bar only for a finished goal', () => {
    const goals: YearGoal[] = [{ kind: 'earn', amount: 1000 }, { kind: 'fine', amount: 19 }]
    expect(goalRows(goals, [999, 19], DEFAULT_SETTINGS).map((row) => [row.percent, row.progressText, row.done])).toEqual([[99, '999 of 1000', false], [100, '19 of 19', true]])
  })

  it('has the goals of the running year and the days that are left of it', () => {
    const page = yearPage(makeState({ year: 2, season: 'winter', day: 3 }))
    expect(page).toMatchObject({ title: 'Goals of year 2', daysLeft: '5 days left', offLeft: null, offRight: null })
    expect(page.goals).toHaveLength(5)
    expect(yearPage(makeState({ season: 'spring', day: 1 })).daysLeft).toBe('28 days left')
    expect(yearPage(makeState({ season: 'winter', day: 7 })).daysLeft).toBe('Last day')
  })

  it('says that a farm with orders off has none (LG-AC-41)', () => {
    const state = makeState({ settings: { orders: 'off' } })
    expect(yearPage(state)).toMatchObject({ goals: [], offLeft: 'No goals on this farm.', offRight: 'This farm plays without season orders, so it earns no stamps, house colours or coats.' })
    expect(bookTabs(state, 0).at(-1)).toMatchObject({ name: 'Year', count: '', label: 'Year' })
  })

  it('marks what each place of the stamp card opens', () => {
    const card = stampCard(makeState())
    expect(card.heading).toBe('0 stamps')
    expect(card.places).toHaveLength(20)
    expect(card.places.filter((place) => place.opens).map((place) => place.text)).toEqual(['2 Meadow', '3 Rust', '5 Pond', '7 Spruce', '9 Honey', '11 Rain', '14 Slate', '16 Chalk', '18 Dusk', '20 Peach'])
    const seven = stampCard({ stamps: 7 })
    expect(seven.places[8]).toEqual({ stamp: 9, earned: false, opens: true, text: '9 Honey', label: '9 stamps: house colour Honey, not open yet' })
    expect(seven.places[6]).toEqual({ stamp: 7, earned: true, opens: true, text: '', label: '7 stamps: farmer coat Spruce, open' })
    expect(seven.places[0]).toMatchObject({ earned: true, opens: false, label: '' })
    expect(stampCard({ stamps: 23 })).toMatchObject({ heading: '23 stamps', places: { length: 20 } })
    expect(openedTexts(2, 5)).toEqual(['New farmer coat: Rust.', 'New house colour: Pond.'])
  })
})

describe('colour pickers (rules 8.4c to 8.4f)', () => {
  function farm(stamps: number): FarmState {
    const state = makeState({ season: 'winter' })
    addPlayer(state, 'other')
    addPlayer(state, 'me')
    return Object.assign(state, { stamps })
  }

  it('sends only another open colour, and never picks a locked one', () => {
    const state = farm(5)
    const now = colourPicker(state, 'me', 'house', null, false)
    expect(now.tiles.map((tile) => [tile.name, tile.text, tile.chosen])).toEqual([
      ['Plain', 'Painted now', true],
      ['Meadow', 'Open', false],
      ['Pond', 'Open', false],
      ['Honey', 'Opens at 9 stamps', false],
      ['Slate', 'Opens at 14 stamps', false],
      ['Peach', 'Opens at 20 stamps', false],
    ])
    expect(now).toMatchObject({ button: 'Paint the house', action: null, reason: 'The house has this colour now.', preview: { ground: 'ground.winter.0', frames: ['house'] } })
    expect(colourPicker(state, 'me', 'house', 'pond', false)).toMatchObject({ action: { type: 'paintHouse', colour: 'pond' }, reason: null, preview: { frames: ['house.pond'] } })
    expect(colourPicker(state, 'me', 'house', 'honey', true)).toMatchObject({ action: null, preview: { frames: ['house'] } })
    expect(colourPicker(state, 'me', 'house', 'honey', true).tiles[3]?.text).toBe('At 9 stamps')
  })

  it('shows the coat over the farmer of the own spawn slot', () => {
    const state = farm(3)
    const spawn = state.players['me']?.spawnIndex
    const picker = colourPicker(state, 'me', 'coat', 'rust', false)
    expect(picker).toMatchObject({ label: 'My coat', button: 'Wear this coat', action: { type: 'wearCoat', colour: 'rust' } })
    expect(picker.preview.frames).toEqual([`player.${spawn}.down.idle`, 'coat.rust.down.idle'])
    expect(picker.tiles.map((tile) => tile.name)).toEqual(['Own', 'Rust', 'Spruce', 'Rain', 'Chalk', 'Dusk'])
    expect(picker.tiles[0]).toMatchObject({ text: 'Worn now', frames: [`player.${spawn}.down.idle`] })
  })

  it('opens each colour exactly at its count (LG-AC-37)', () => {
    for (let stamps = 0; stamps <= 21; stamps++) {
      const open = (kind: 'house' | 'coat') => colourPicker(farm(stamps), 'me', kind, null, false).tiles.filter((tile) => tile.state !== 'locked').map((tile) => tile.colour)
      expect(open('house')).toEqual(HOUSE_COLOURS.filter((colour) => HOUSE_STAMPS[colour] <= stamps))
      expect(open('coat')).toEqual(COAT_COLOURS.filter((colour) => COAT_STAMPS[colour] <= stamps))
    }
  })
})

describe('Written down tonight (rule 8.6)', () => {
  const line = (item: 'dewbulb' | 'sunpod' | 'flarecurl' | 'snowknot' | 'duskgourd', count = 1) => ({ item, count, rarity: 'common' as const, name: item, gold: 0 })

  it('tells each level with its perk and planted row', () => {
    const state = makeState()
    state.skills.workshop = 310
    const night = nightPage({ goalLines: [], skillUps: [{ line: 'workshop', level: 1 }, { line: 'workshop', level: 2 }], lines: [] }, state)
    expect(night.levels.map(({ title, perk, reason }) => [title, perk, reason])).toEqual([
      ['Workshop is now level 1', '+4 energy every morning.', null],
      ['Workshop is now level 2', 'Machines finish 5 % sooner.', null],
    ])
    expect(night).toMatchObject({ heading: 'Written down tonight', logged: [], more: null, empty: null })
  })

  it('names at most three new entries, and only those that began tonight', () => {
    const state = makeState()
    state.log = [{ item: 'dewbulb', count: 9 }, { item: 'sunpod', count: 1 }, { item: 'flarecurl', count: 2 }, { item: 'snowknot', count: 1 }, { item: 'duskgourd', count: 1 }]
    const night = nightPage({ goalLines: [], skillUps: [], lines: [line('dewbulb'), line('sunpod'), line('flarecurl', 2), line('snowknot'), line('duskgourd')] }, state)
    expect(night.logged.map(({ name }) => name)).toEqual(['sunpod', 'flarecurl', 'snowknot'])
    expect(night.more).toBe('and 1 more')
    expect(nightPage({ goalLines: [], skillUps: [], lines: [line('dewbulb')] }, state).empty).toBe('Nothing new tonight.')
  })
})

describe('year recap (rule 8.7, LG-AC-28)', () => {
  const rows = [{ ...none, playerId: 'a', name: 'Ada', earned: 70, planted: 3 }, { ...none, playerId: 'b', name: 'Bram', earned: 30, planted: 1 }, { ...none, playerId: 'c', name: 'Cy' }]
  const end = (over: Partial<YearEnd> = {}): YearEnd => ({ year: 1, size: 1, progress: [0, 0, 0, 0, 0], tallies: rows, ...over })

  it('has the goals of the ended year, the stamps, what opened, and the numbers', () => {
    const state = makeState({ year: 2 })
    const amounts = currentGoals(makeState()).map((goal) => goal.amount)
    Object.assign(state, { stamps: 3, house: 'meadow', log: [{ item: 'dewbulb', count: 1 }] })
    const recap = yearRecap(end({ progress: [amounts[0] ?? 0, 0, amounts[2] ?? 0, 0, 0] }), state, true)
    expect(recap).toMatchObject({ title: 'Year 1 is over', goalsNote: null, stampsText: '2 stamps this year, 3 in all.', opened: ['New house colour: Meadow.', 'New farmer coat: Rust.'], house: 'house.meadow', button: 'Start Spring 1' })
    expect(recap.goals.map((goal) => goal.done)).toEqual([true, false, true, false, false])
    expect(recap.numbers).toEqual([{ label: 'Gold earned', value: 100 }, { label: 'Seeds planted', value: 4 }])
    expect(recap.logText).toBe('The farm now: 1 of 83 products in the log')
    expect(recap.skills.map((skill) => skill.levelText)).toEqual(Array.from({ length: 4 }, () => 'Level 0 of 5'))
  })

  it('follows the recap setting, and has no standings alone', () => {
    const titles = (recap: 'off' | 'topOnly' | 'full', tallies = rows, coop = true) => yearRecap(end({ tallies }), makeState({ settings: { recap } }), coop).standings
    expect(titles('full')?.heading).toBe("This year's standings")
    expect(titles('full')?.recap.lines.map((line) => [line.title, line.note])).toEqual([['top', 'Planted 75 % of the seeds'], ['lightest', 'Planted 25 % of the seeds'], [null, 'Took the year off']])
    expect(titles('topOnly')?.recap.lines.map((line) => line.title)).toEqual(['top', null, null])
    expect([titles('off'), titles('full', rows.slice(0, 1)), titles('full', rows, false)]).toEqual([null, null, null])
  })

  it('has no goals or stamps with orders off', () => {
    expect(yearRecap(end(), makeState({ settings: { orders: 'off' } }), false)).toMatchObject({ goals: [], goalsNote: 'No goals on this farm.', stampsText: null, opened: [], house: null })
  })

  it('uses plain texts', () => {
    const state = makeState()
    const all = JSON.stringify([yearPage(state), stampCard(state), skillCards(state), yearRecap(end(), state, true), RARITIES.length])
    expect(all).not.toMatch(/[!\u2014]|undefined|NaN/)
  })
})
