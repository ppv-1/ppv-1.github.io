// Browser playtest of the `catch` and `make` orders, the season board and the co-op recap (specs/farm/pantry.md rules 7.7, 7.13 and
// 8; PP-AC-32, 41). Skips while PANTRY_ORDERS_ON is off. Run: node playtest/farm-pantry-orders.mjs [--headed]. Exit 0 = pass.
// shortcut: the index rows are whatever takes the focus by Up and Down; the fish is reeled with one press on the first ring.
import { dialog, face, farm, launchEdge, press, sleep, waitOverlay, waitUntil, walkTo } from './farm-helpers.mjs'
import {
  act, check, closeSheet, continueFarm, focused, hold, inPlay, me, NARROW, openMenu, place, putSave, readSave, runStock, shot, sleepNight,
  startDay, state, tileKey, WIDE, writeFarm, written,
} from './farm-stock-helpers.mjs'

const SMALL = { width: 480, height: 360 }
const FOUR = [6, 8, 10, 12]

async function launch() {
  try {
    return await launchEdge()
  } catch (error) {
    console.log(`Edge not available, using Playwright's Chromium (${String(error.message).split('\n')[0]})`)
    const { chromium } = await import('playwright')
    return chromium.launch({ headless: !process.argv.includes('--headed'), executablePath: process.env.PW_CHROMIUM || undefined })
  }
}

const record = (save) => Object.values(save.players)[0]
const seeded = (count, fished) => (save) => {
  for (const x of FOUR.slice(0, count)) save.machines[tileKey(x, 12)] = { kind: 'pulpPress', load: { item: 'dewbulb', readyAt: 0 } }
  record(save).thisSeason.fished = fished
}
const boardOf = (page) => page.evaluate(async () => (await import('/src/farm/engine/index.ts')).currentBoard(window.__farm.state))
const sheetText = async (page) => (await dialog(page).innerText()).replace(/\s+/g, ' ')

async function openBoard(page, walk) {
  if (walk) {
    await walkTo(page, 16, 5)
    await face(page, 'up')
  } else await place(page, 16, 5, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'board')
  await sleep(200)
}

/** Every row from the top by Down, with what the open side reads for it. */
async function rows(page) {
  await press(page, 'Home')
  const found = []
  for (let i = 0; i < 10; i += 1) {
    const row = (await focused(page)).text
    if (row === found.at(-1)?.row) break
    found.push({ row, sheet: await sheetText(page) })
    await press(page, 'ArrowDown')
  }
  return found
}

const scrolls = (page) =>
  page.evaluate(() => [...document.querySelectorAll('[role="dialog"], [role="dialog"] *')]
    .filter((e) => e.clientHeight > 1 && e.scrollHeight > e.clientHeight + 1 && ['auto', 'scroll'].includes(getComputedStyle(e).overflowY))
    .map((e) => `${e.className} ${e.scrollHeight}>${e.clientHeight}`))

async function without(browser, base) {
  // Three machines and no fish: neither kind.
  const page = await written(browser, base, 'none', { seed: 1, overgrowth: 'off', day: 7 }, seeded(3, 0))
  await sleepNight(page)
  const kinds = (await boardOf(page)).map((o) => o.kind)
  check('no fish and three machines: neither catch nor make', !kinds.includes('catch') && !kinds.includes('make'), JSON.stringify(kinds))
  await page.context().close()
}

async function solo(browser, base, switches) {
  const pens = switches.stockOrders ? [{ x: 14, y: 16, species: 'quibbin', trough: 15, animals: [{}] }] : []
  const page = await written(browser, base, 'board', { seed: 1, overgrowth: 'off', day: 7, pens }, seeded(4, 1))
  await sleepNight(page)
  const orders = await boardOf(page)
  const size = 7 + (switches.stockOrders ? 1 : 0)
  const catchAt = orders.findIndex((o) => o.kind === 'catch')
  const makeAt = orders.findIndex((o) => o.kind === 'make')
  check(`the new board has ${size} orders, catch and make last`, orders.length === size && catchAt === size - 2 && makeAt === size - 1, JSON.stringify(orders.map((o) => o.kind)))

  // Put what one delivery needs in the bag, and a rod.
  const deliver = orders.findIndex((o) => o.kind === 'deliver')
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  const save = await readSave(page)
  const inv = record(save).inventory
  inv[inv.indexOf(null)] = { item: orders[deliver].crop, count: 2 }
  inv[inv.indexOf(null)] = { item: 'withyRod', count: 1 }
  await page.reload()
  await putSave(page, save)
  await continueFarm(page)

  await openBoard(page)
  check('at opening the focus is on the deliverable order', /Deliver/.test((await focused(page)).text) && /In your bag/.test(await sheetText(page)), (await focused(page)).text)
  for (const size_ of [WIDE, NARROW]) {
    const at = `${size_.width}x${size_.height}`
    await page.setViewportSize(size_)
    await sleep(300)
    const list = await rows(page)
    check(`${at}: Up and Down reach all ${size} orders`, list.length === size, JSON.stringify(list.map((r) => r.row)))
    check(`${at}: the catch and make cards say what counts`, /Counts ?each fish landed/i.test(list[catchAt]?.sheet ?? '') && /Counts ?each product taken out of a machine/i.test(list[makeAt]?.sheet ?? ''), JSON.stringify([list[catchAt]?.row, list[makeAt]?.row]))
    check(`${at}: the goals are named`, /Catch \d+ fish/.test(list[catchAt]?.row ?? '') && /Make \d+ goods in machines/.test(list[makeAt]?.row ?? ''), JSON.stringify([list[catchAt]?.row, list[makeAt]?.row]))
    const box = await dialog(page).boundingBox()
    check(`${at}: the board does not scroll and lies in the window`, (await scrolls(page)).length === 0 && box.y >= 0 && box.y + box.height <= size_.height, `${await scrolls(page)} ${JSON.stringify(box)}`)
    await shot(page, `${at}-board`)
  }
  await page.setViewportSize(WIDE)
  await press(page, 'Home')
  for (let i = 0; i < deliver; i += 1) await press(page, 'ArrowDown')
  await press(page, 'Tab')
  check('Tab goes to the Deliver button', /^Deliver/.test((await focused(page)).text), (await focused(page)).text)
  await sleep(700)
  await act(page, 'Enter')
  check('a delivery by keyboard raises its order', (await state(page)).orders.progress[deliver] === 2, JSON.stringify((await state(page)).orders))
  await closeSheet(page)

  await place(page, FOUR[0], 11, 'down')
  await act(page, 'KeyE')
  check('a product raises "make"', (await state(page)).orders.progress[makeAt] === 1, JSON.stringify((await state(page)).orders))

  await place(page, 32, 5, 'up') // the home pond
  await hold(page, 'withyRod')
  for (let attempt = 0; attempt < 3 && (await state(page)).orders.progress[catchAt] === 0; attempt += 1) {
    await press(page, 'Space')
    await waitUntil(async () => (await me(page)).line !== null, { what: 'the line to go out' })
    await page.evaluate(() => window.__farm.biteNow())
    await page.waitForFunction(() => window.__farm.fishing?.sinceBiteMs >= 980, null, { polling: 'raf', timeout: 10_000 }) // one ring
    await press(page, 'Space')
    await waitUntil(async () => (await me(page)).line === null, { timeoutMs: 12_000, what: 'the reel' })
  }
  check('a catch raises "catch"', (await state(page)).orders.progress[catchAt] === 1, JSON.stringify((await state(page)).orders))
  await page.context().close()
}

/** Four players; the host fished today and the machines stand done, so the recap has something to name. */
async function coop(browser, base) {
  const names = ['Ada', 'Bo', 'Cy', 'Di']
  const host = await openMenu(browser, base, names[0])
  await writeFarm(host, { seed: 1, overgrowth: 'off', day: 3 }, (save) => {
    record(save).today.fished = 3
    record(save).thisSeason.fished = 3
  })
  await host.getByRole('button', { name: 'Co-op' }).click()
  await host.getByLabel('Your name').fill(names[0])
  await host.getByRole('button', { name: /^Host my farm/ }).click()
  await inPlay(host)
  await waitUntil(async () => (await farm(host, 'status'))?.roomCode, { what: 'room code' })
  const code = (await farm(host, 'status')).roomCode
  const pages = [host]
  for (const name of names.slice(1)) {
    const page = await openMenu(browser, base, name)
    await page.setViewportSize(SMALL)
    await page.getByRole('button', { name: 'Co-op' }).click()
    await page.getByLabel('Your name').fill(name)
    await page.getByLabel('Room code').fill(code)
    await page.getByRole('button', { name: 'Join', exact: true }).click()
    await inPlay(page)
    pages.push(page)
  }
  await host.setViewportSize(SMALL)
  // Asleep players do not block, so one after the other to the door, along row 6.
  for (const page of [...pages].reverse()) {
    await walkTo(page, (await me(page)).x / 1000 - 0.5, 6)
    await walkTo(page, 5, 6)
    await walkTo(page, 5, 5)
    await face(page, 'up')
    await press(page, 'KeyE')
    await waitOverlay(page, 'sleep')
    await dialog(page).getByRole('button', { name: 'Sleep' }).click()
  }
  await waitOverlay(host, 'summary', 30_000)
  for (const size of [WIDE, NARROW]) {
    const at = `${size.width}x${size.height}`
    await host.setViewportSize(size)
    await sleep(300)
    const sheet = await sheetText(host)
    check(`${at}: the recap names all four and Ada's "Best at" is fishing`, names.every((n) => sheet.includes(n)) && /Ada.{0,60}?Caught 100 % of the fish/.test(sheet) && /Best at/.test(sheet), sheet)
    const button = await dialog(host).getByRole('button', { name: /^Start / }).boundingBox()
    check(`${at}: the start button is in view`, button !== null && button.y >= 0 && button.y + button.height <= size.height, JSON.stringify(button))
    await shot(host, `${at}-coop-recap`)
  }
  await startDay(host)
  for (const page of pages) await page.context().close()
}

async function run(browser, base, switches) {
  await without(browser, base)
  await solo(browser, base, switches)
  await coop(browser, base)
}

await runStock({ name: 'farm-pantry-orders', feature: { name: 'pantryOrders', constant: 'PANTRY_ORDERS_ON' }, launch, coop: true, run })
