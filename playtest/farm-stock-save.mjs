// Browser playtest of the version 3 save migration (specs/farm/stock.md rule 11.3; SK-AC-33). PR 0 has no switch.
// Run: node playtest/farm-stock-save.mjs [--headed]. Exit 0 = pass. Screenshots: playtest/out/farm-stock-save/.
import { launchEdge } from './farm-helpers.mjs'
import { act, bag, check, hold, openMenu, place, putSave, readSave, reload, continueFarm, constants, runStock, shots, sleepNight, state, tileKey, writeFarm } from './farm-stock-helpers.mjs'

const SEED = 2097 // no rain in spring
const PLOT = tileKey(10, 8)

async function launch() {
  try {
    return await launchEdge()
  } catch (error) {
    console.log(`Edge not available, using Playwright's Chromium (${String(error.message).split('\n')[0]})`)
    const { chromium } = await import('playwright')
    return chromium.launch({ headless: !process.argv.includes('--headed'), executablePath: process.env.PW_CHROMIUM || undefined })
  }
}

/** Make a fresh save a version 3 one, with a crop in the ground. */
function toVersion3(save) {
  save.version = 3
  for (const key of ['pens', 'trees', 'decor']) delete save[key]
  delete save.orders.animals
  for (const player of save.players) {
    for (const tally of [player.today, player.thisSeason]) {
      delete tally.tended
      delete tally.collected
    }
  }
  save.plots[PLOT] = { watered: false, crop: { kind: 'dewbulb', days: 1, withered: false } }
}

async function run(browser, base) {
  const page = await openMenu(browser, base, 'migrate')
  await writeFarm(page, { seed: SEED, gold: 777, bag: [{ item: 'dewbulb', count: 5 }] })
  const old = await readSave(page)
  toVersion3(old)
  await putSave(page, old)
  await continueFarm(page)

  const opened = await state(page)
  check('a version 3 save opens with its gold and plots', opened.gold === 777 && JSON.stringify(opened.plots) === JSON.stringify(old.plots), JSON.stringify([opened.gold, opened.plots]))
  check('it opens with its bag', JSON.stringify(await bag(page)) === JSON.stringify(old.players[0].inventory), JSON.stringify(await bag(page)))
  check('the new fields start empty', JSON.stringify([opened.pens, opened.trees, opened.decor, opened.orders.animals]) === '[{},{},{},0]', JSON.stringify([opened.pens, opened.trees, opened.decor, opened.orders.animals]))
  await shots(page, 'opened')

  await place(page, 10, 7, 'down')
  await hold(page, 'wateringCan')
  await act(page, 'Space')
  await sleepNight(page)
  const before = { gold: (await state(page)).gold, plots: (await state(page)).plots, bag: await bag(page) }
  check('the day is played: the crop grew', before.plots[PLOT]?.crop?.days === 2, JSON.stringify(before.plots))

  await reload(page)
  const save = await readSave(page)
  const after = { gold: (await state(page)).gold, plots: (await state(page)).plots, bag: await bag(page) }
  // stock.md says 4; a later update raises it again, so follow the engine.
  const { SAVE_VERSION } = await constants(page, ['SAVE_VERSION'])
  check('the save is written in the current version, 4 or later', save.version === SAVE_VERSION && save.version >= 4, String(save.version))
  check('after the reload: the same gold, plots and bag', JSON.stringify(after) === JSON.stringify(before), JSON.stringify([before, after]))
  await shots(page, 'reloaded')
}

await runStock({ name: 'farm-stock-save', feature: null, launch, run })
