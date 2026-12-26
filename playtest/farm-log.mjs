// Browser playtest of the collection log (specs/farm/ledger.md rules 3, 8.1, 8.3, 8.6b; LG-AC-31, LG-AC-40): ship one common and one
// rare crop, the two entries and the blanks, the counts, a reload, every page by Page Down and Page Up. Skips while LOG_ON is off.
// Run: node playtest/farm-log.mjs [--headed]. Exit 0 = pass. Screenshots: playtest/out/farm-log/.
import { dialog, launchEdge, press, sleep } from './farm-helpers.mjs'
import { check, closeSheet, reload, runStock, shot, state, written } from './farm-stock-helpers.mjs'
import { chosenTab, dayStarts, flat, focusInfo, noScroll, openBook, reads, sheetText, shipOne, SIZES, toSummary } from './farm-ledger-helpers.mjs'

async function launch() {
  try {
    return await launchEdge()
  } catch (error) {
    console.log(`Edge not available, using Playwright's Chromium (${String(error.message).split('\n')[0]})`)
    const { chromium } = await import('playwright')
    return chromium.launch({ headless: !process.argv.includes('--headed'), executablePath: process.env.PW_CHROMIUM || undefined })
  }
}

/** The ten log pages in tab order (rule 8.3c): chapter tab, and what the page says. */
const LOG_PAGES = [
  ['Crops'], ['Animals'], ['Orchard'], ['Fish'],
  ['Pantry', /Pantry: pulp press/], ['Pantry', /Pantry: pulp press.*2 of 2/], ['Pantry', /Pantry: sun rack/], ['Pantry', /Pantry: sun rack.*2 of 2/],
  ['Pantry', /Pantry: paddle churn/], ['Pantry', /Pantry: ember box/],
]
const entries = (s) => JSON.stringify(s.log.map((e) => [e.item, e.rarity ?? 'common', e.count]).sort())
const WANT = JSON.stringify([['dewbulb', 'common', 1], ['dewbulb', 'rare', 1]])

/** Page Down through every page, then Page Up back, checking the tab, the counter and that nothing scrolls. */
async function turnAll(page, label, year) {
  const pages = [['Skills'], ...LOG_PAGES, ...(year ? [['Year']] : [])]
  await openBook(page)
  // The book opens on the page used last: go to the front.
  for (let i = 0; i < pages.length; i += 1) await press(page, 'PageUp')
  const wrong = []
  const look = async (i) => {
    const [tab, pattern] = pages[i]
    const text = await sheetText(page)
    const counter = i >= 1 && i <= LOG_PAGES.length ? new RegExp(`Page ${i} of ${LOG_PAGES.length}`) : null
    if (!(await chosenTab(page)).startsWith(tab) || (pattern && !pattern.test(text)) || (counter && !counter.test(text))) wrong.push(`page ${i} (${tab}): tab "${await chosenTab(page)}"`)
  }
  for (let i = 0; i < pages.length; i += 1) {
    await look(i)
    await noScroll(page, `${label} page ${i} (${pages[i][0]})`)
    if (i === 1 || i === 6) await shot(page, `${label}-page-${i}`)
    await press(page, 'PageDown')
    await sleep(80)
  }
  await look(pages.length - 1) // Page Down stops at the last page
  for (let i = pages.length - 2; i >= 0; i -= 1) {
    await press(page, 'PageUp')
    await sleep(80)
    await look(i)
  }
  await press(page, 'PageUp')
  await look(0) // and Page Up at the first
  check(`${label}: Page Down reaches every page, Page Up goes back to Skills`, wrong.length === 0, wrong.slice(0, 4).join(' | '))
  await closeSheet(page)
}

/** From Skills, the tabs by keyboard: Down moves to Crops and opens it. */
async function toCrops(page) {
  await openBook(page)
  for (let i = 0; i < 12; i += 1) await press(page, 'PageUp')
  for (let i = 0; i < 8 && (await focusInfo(page)).role !== 'tab'; i += 1) await press(page, 'Tab')
  await press(page, 'ArrowDown')
  await sleep(100)
}

async function cropsPage(page, label) {
  await toCrops(page)
  const tab = await chosenTab(page)
  check(`${label}: Down on the tabs opens Crops, which counts 1/16`, /^Crops 1\/16/.test(tab) && (await focusInfo(page)).role === 'tab', tab)
  const text = await sheetText(page)
  check(`${label}: "1 of 16 found", Dewbulb and 15 blanks`, /1 of 16 found/.test(text) && /Dewbulb/.test(text) && (text.match(/Not found yet/g) ?? []).length === 15, text)
  check(`${label}: the right page counts one common, one rare and no epic`, /Common 1\b.*Rare 1\b.*Epic none yet/.test(text) && /gold each/.test(text), text)
  check(`${label}: the totals read "Found 1 of 83 products, 2 of 415 entries."`, /Found 1 of 83 products, 2 of 415 entries\./.test(text), text)
  await shot(page, `${label}-crops`)
  await press(page, 'Tab') // into the list of the left page
  await press(page, 'ArrowDown')
  check(`${label}: a blank says how to fill it`, await reads(page, /Ship it, or give it to a season order, and it is written down here\./), await sheetText(page))
  await shot(page, `${label}-blank`)
  await closeSheet(page)
}

async function fullLog(browser, base) {
  const page = await written(browser, base, 'full', { seed: 1, overgrowth: 'off' })
  const log = await page.evaluate(async () => {
    const e = await import('/src/farm/engine/index.ts')
    return e.LOG_CATEGORIES.flatMap((c) => e.logItems(c.id)).flatMap((item) => e.RARITIES.map((rarity) => ({ item, ...(rarity === 'common' ? {} : { rarity }), count: e.MAX_LOG_COUNT })))
  })
  await page.context().close()
  const full = await written(browser, base, 'full-log', { seed: 1, overgrowth: 'off' }, (save) => { save.log = log })
  check('a full log loads: 83 products, 415 entries', (await state(full)).log.length === 415, String((await state(full)).log.length))
  const year = await full.evaluate(async () => (await import('/src/farm/engine/constants.ts')).YEAR_GOALS_ON)
  for (const size of SIZES) {
    await full.setViewportSize(size)
    await sleep(300)
    await turnAll(full, `${size.width}x${size.height} full`, year)
  }
  await full.context().close()
}

async function run(browser, base) {
  const page = await written(browser, base, 'log', { seed: 1, overgrowth: 'off', bag: [{ item: 'dewbulb', count: 1 }, { item: 'dewbulb', count: 1, rarity: 'rare' }] })
  check('a new farm has an empty log', (await state(page)).log.length === 0)
  await shipOne(page)
  await shipOne(page)
  check('nothing is written down before the night', (await state(page)).log.length === 0 && (await state(page)).bin.length === 2, JSON.stringify([(await state(page)).log, (await state(page)).bin]))
  const summary = await toSummary(page)
  check('the night writes two entries', entries(await state(page)) === WANT, entries(await state(page)))
  check('the summary has "New in the log."', /New in the log\./.test(flat(summary)), summary)
  await shot(page, '1280x720-summary-new')
  await dayStarts(page)
  for (const size of SIZES) {
    await page.setViewportSize(size)
    await sleep(300)
    await cropsPage(page, `${size.width}x${size.height}`)
  }
  await page.setViewportSize(SIZES[0])
  await reload(page)
  check('a reload keeps the log', entries(await state(page)) === WANT, entries(await state(page)))
  await page.context().close()
  await fullLog(browser, base)
}

await runStock({ name: 'farm-log', feature: { name: 'log', constant: 'LOG_ON' }, launch, run })
