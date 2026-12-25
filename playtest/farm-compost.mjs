// Browser playtest of the two composts (specs/farm/stock.md rule 7; SK-AC-36).
// Skips while the `compost` switch is off. Run: node playtest/farm-compost.mjs [--headed]. Exit 0 = pass.
// The soil overlays are judged by eye on the screenshots; the plot's state is what is checked.
import { launchEdge } from './farm-helpers.mjs'
import {
  act, bag, bodyText, buy, check, closeSheet, hold, openShop, place, rollTonight, runStock, sectionRows, shots, sleepNight, state,
  tileKey, total, written,
} from './farm-stock-helpers.mjs'

const SEED = 2097 // no rain or storm in spring
const RICH = { x: 10, y: 8 }
const QUICK = { x: 12, y: 8 }
const key = (t) => tileKey(t.x, t.y)

async function launch() {
  try {
    return await launchEdge()
  } catch (error) {
    console.log(`Edge not available, using Playwright's Chromium (${String(error.message).split('\n')[0]})`)
    const { chromium } = await import('playwright')
    return chromium.launch({ headless: !process.argv.includes('--headed'), executablePath: process.env.PW_CHROMIUM || undefined })
  }
}

const plot = async (page, t) => (await state(page)).plots[key(t)]
const at = (page, t) => place(page, t.x, t.y - 1, 'down')

async function water(page) {
  for (const t of [RICH, QUICK]) {
    const p = await plot(page, t)
    if (p.watered || p.crop.days >= 3) continue
    await at(page, t)
    await hold(page, 'wateringCan')
    await act(page, 'Space')
  }
}

async function grow(browser, base) {
  const page = await written(browser, base, 'grow', { seed: SEED, gold: 500, bag: [{ item: 'fibre', count: 8 }] })
  await openShop(page)
  await buy(page, 'Yard', 'Rich compost')
  await buy(page, 'Yard', 'Quick compost')
  check('both composts are bought with gold and fibre', (await total(page, 'richCompost')) === 1 && (await total(page, 'quickCompost')) === 1 && (await state(page)).gold === 480 && (await total(page, 'fibre')) === 0, JSON.stringify([(await state(page)).gold, await bag(page)]))
  await closeSheet(page)

  for (const t of [RICH, QUICK]) {
    await at(page, t)
    for (const item of ['hoe', 'dewbulbSeed', 'wateringCan']) {
      await hold(page, item)
      await act(page, 'Space')
    }
  }
  await at(page, QUICK)
  await hold(page, 'quickCompost')
  await act(page, 'Space')
  await at(page, RICH)
  await hold(page, 'richCompost')
  await act(page, 'Space')
  check('each plot has its compost', (await plot(page, RICH)).compost === 'rich' && (await plot(page, QUICK)).compost === 'quick', JSON.stringify((await state(page)).plots))
  check('the hint names the compost', /Rich compost/.test(await bodyText(page)), await bodyText(page))
  await shots(page, 'composted')

  await sleepNight(page)
  check('night 1: quick gives a second day and is used up', (await plot(page, QUICK)).crop.days === 2 && (await plot(page, QUICK)).compost === undefined && (await plot(page, RICH)).crop.days === 1, JSON.stringify((await state(page)).plots))
  await water(page)
  await sleepNight(page)
  check('night 2: the quick plot is ripe one morning sooner', (await plot(page, QUICK)).crop.days === 3 && (await plot(page, RICH)).crop.days === 2 && (await plot(page, RICH)).compost === 'rich', JSON.stringify((await state(page)).plots))
  await water(page)
  await at(page, RICH)
  await shots(page, 'rich-before-ripe')
  const rarity = await rollTonight(page, Number(key(RICH)), 2)
  await sleepNight(page)
  const ripe = await plot(page, RICH)
  check('night 3: the rich crop ripens with double luck and the compost is gone', ripe.crop.days === 3 && ripe.compost === undefined && (ripe.crop.rarity ?? 'common') === rarity, JSON.stringify([ripe, rarity]))
  await at(page, RICH)
  await shots(page, 'rich-after-ripe')
  await page.context().close()
}

/** Rule 7.1: with rarity off only the row of rich compost is missing. */
async function rarityOff(browser, base) {
  const names = []
  for (const rarity of ['normal', 'off']) {
    const page = await written(browser, base, `rarity-${rarity}`, { seed: SEED, gold: 500 }, (save) => {
      save.settings.rarity = rarity
    })
    await openShop(page)
    const rows = await sectionRows(page, 'Yard')
    names.push(['Rich compost', 'Quick compost', 'Rail fence', 'Field gate', 'Paving slab'].filter((n) => rows.some((r) => r.startsWith(n))))
    await shots(page, `yard-rarity-${rarity}`)
    await page.context().close()
  }
  check('rarity off: only the rich compost row is missing', names[0].includes('Rich compost') && names[0].includes('Quick compost') && JSON.stringify(names[1]) === JSON.stringify(names[0].filter((n) => n !== 'Rich compost')), JSON.stringify(names))
}

async function run(browser, base) {
  await grow(browser, base)
  await rarityOff(browser, base)
}

await runStock({ name: 'farm-compost', feature: { name: 'compost', constant: 'COMPOST_ON' }, launch, run })
