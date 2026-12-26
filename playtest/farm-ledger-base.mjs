// Browser playtest of the Ledger base (specs/farm/ledger.md rule 9.2; LG-AC-29): a save from the version before opens with all it
// held, 0 XP, an empty log, no stamps and the plain house; a day is played and a reload keeps it. PR 0 has no switch.
// Run: node playtest/farm-ledger-base.mjs [--headed]. Exit 0 = pass. Screenshots: playtest/out/farm-ledger-base/.
import { launchEdge } from './farm-helpers.mjs'
import {
  act, bag, check, constants, continueFarm, hold, openMenu, place, putSave, readSave, reload, runStock, shots, sleepNight, state, tileKey,
  writeFarm,
} from './farm-stock-helpers.mjs'
import { record } from './farm-ledger-helpers.mjs'

const PLOT = tileKey(8, 9) // used from (8,8) facing down

async function launch() {
  try {
    return await launchEdge()
  } catch (error) {
    console.log(`Edge not available, using Playwright's Chromium (${String(error.message).split('\n')[0]})`)
    const { chromium } = await import('playwright')
    return chromium.launch({ headless: !process.argv.includes('--headed'), executablePath: process.env.PW_CHROMIUM || undefined })
  }
}

/** What a version 5 save lacks (rule 9.2). */
function toVersion5(save) {
  save.version = 5
  for (const key of ['skills', 'log', 'goals', 'stamps', 'house']) delete save[key]
  for (const player of Object.values(save.players)) {
    delete player.thisYear
    delete player.coat
  }
}

const held = (s) => JSON.stringify({ gold: s.gold, day: s.day, season: s.season, plots: s.plots, bag: Object.values(s.players)[0].inventory, orders: [s.orders.size, s.orders.progress], upgrades: s.upgrades })
const ledger = (s) => JSON.stringify([s.skills, s.log, s.goals, s.stamps, s.house, Object.values(s.players)[0].coat])

async function run(browser, base) {
  const page = await openMenu(browser, base, 'migrate')
  await writeFarm(page, { seed: 1, overgrowth: 'off', gold: 777, day: 3, upgrades: { wateringCan: 2 }, bag: [{ item: 'dewbulb', count: 7 }], plots: [{ x: 10, y: 9, crop: 'dewbulb', days: 2 }] })
  const old = await readSave(page)
  record(old).thisSeason.harvested = 3
  toVersion5(old)
  await putSave(page, old)
  await continueFarm(page)

  const s = await state(page)
  check('the old farm opens with its gold, date, bag and plots', s.gold === 777 && s.day === 3 && (await bag(page)).some((i) => i?.item === 'dewbulb' && i.count === 7) && s.plots[tileKey(10, 9)]?.crop?.days === 2, held(s))
  const fresh = JSON.stringify([{ field: 0, stock: 0, water: 0, workshop: 0 }, [], { size: 1, progress: [0, 0, 0, 0, 0] }, 0, 'plain', 'own'])
  check('0 XP, an empty log, no stamps, the plain house and the own coat', ledger(s) === fresh, ledger(s))
  const me = Object.values(s.players)[0]
  check('this year starts as this season', JSON.stringify(me.thisYear) === JSON.stringify(me.thisSeason) && me.thisYear.harvested === 3, JSON.stringify([me.thisYear, me.thisSeason]))
  await shots(page, 'migrated')

  await place(page, 8, 8, 'down')
  await hold(page, 'hoe')
  await act(page, 'Space')
  check('a tile is tilled', (await state(page)).plots[PLOT] !== undefined)
  await sleepNight(page)
  check('a day is played', (await state(page)).day === 4, String((await state(page)).day))
  const before = held(await state(page)) + ledger(await state(page))
  await reload(page)
  const after = held(await state(page)) + ledger(await state(page))
  check('a reload keeps the farm', after === before, `${before} -> ${after}`)
  const { SAVE_VERSION } = await constants(page, ['SAVE_VERSION'])
  const version = (await readSave(page)).version
  check('the save is written in the current version, 6 or later', version === SAVE_VERSION && version >= 6, String(version))
  await page.context().close()
}

await runStock({ name: 'farm-ledger-base', feature: null, launch, run })
