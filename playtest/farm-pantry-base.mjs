// Browser playtest of the Pond and pantry base (specs/farm/pantry.md rule 9.2; PP-AC-29): a save from the version before opens with
// all it held, a day is played and a reload keeps it. PR 0 has no switch. Run: node playtest/farm-pantry-base.mjs [--headed].
import { launchEdge } from './farm-helpers.mjs'
import {
  act, check, constants, continueFarm, hold, openMenu, place, putSave, readSave, reload, runStock, shots, sleepNight, state, tileKey, writeFarm,
} from './farm-stock-helpers.mjs'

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

/** What a version 4 save lacks (rule 9.2). */
function toVersion4(save) {
  save.version = 4
  delete save.machines
  delete save.mostPlayers
  delete save.orders.extras
  for (const record of Object.values(save.players)) {
    delete record.casts
    for (const tally of [record.today, record.thisSeason]) {
      delete tally.fished
      delete tally.made
    }
  }
}

const held = (s) => JSON.stringify({ gold: s.gold, day: s.day, season: s.season, plots: s.plots, bag: Object.values(s.players)[0].inventory, orders: [s.orders.size, s.orders.progress], upgrades: s.upgrades })

async function run(browser, base) {
  const page = await openMenu(browser, base, 'migrate')
  await writeFarm(page, { seed: 1, overgrowth: 'off', gold: 777, day: 3, upgrades: { wateringCan: 2 }, bag: [{ item: 'dewbulb', count: 7 }], plots: [{ x: 10, y: 9, crop: 'dewbulb', days: 2 }] })
  const old = await readSave(page)
  toVersion4(old)
  await putSave(page, old)
  await continueFarm(page)
  const s = await state(page)
  check('the old farm opens with its gold, date, bag and plots', s.gold === 777 && s.day === 3 && Object.values(s.players)[0].inventory.some((i) => i?.item === 'dewbulb' && i.count === 7) && s.plots[tileKey(10, 9)]?.crop?.days === 2, held(s))
  check('the new fields have the values of rule 9.2', JSON.stringify(s.machines) === '{}' && s.mostPlayers === s.orders.size && s.orders.extras.catch === false && s.orders.extras.make === false && Object.values(s.players)[0].casts === 0, JSON.stringify([s.machines, s.mostPlayers, s.orders.extras]))
  await shots(page, 'migrated')

  await place(page, 8, 8, 'down')
  await hold(page, 'hoe')
  await act(page, 'Space')
  check('a tile is tilled', (await state(page)).plots[PLOT] !== undefined)
  await sleepNight(page)
  check('a day is played', (await state(page)).day === 4, String((await state(page)).day))
  const before = held(await state(page))
  await reload(page)
  check('a reload keeps the farm', held(await state(page)) === before, `${before} -> ${held(await state(page))}`)
  // pantry.md says 5; the Ledger update raises it again, so follow the engine.
  const { SAVE_VERSION } = await constants(page, ['SAVE_VERSION'])
  const version = (await readSave(page)).version
  check('the save is written in the current version, 5 or later', version === SAVE_VERSION && version >= 5, String(version))
  await page.context().close()
}

await runStock({ name: 'farm-pantry-base', feature: null, launch, run })
