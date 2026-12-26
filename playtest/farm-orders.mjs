// Browser playtest of the season orders (specs/farm/almanac.md AL-AC-26 and the orders part of 25 and 28), solo then co-op.
// Real key presses only; the farm is prepared by editing the save between two visits. Starts its own servers on free
// ports. Run: node playtest/farm-orders.mjs [--headed]. Exit 0 = pass. Screenshots: playtest/out/farm-orders/.
import {
  createChecks,
  createWithDefaults,
  dialog,
  face,
  farm,
  freePort,
  launchEdge,
  openTopics,
  press,
  shotTo,
  shutdown,
  sleep,
  standStill,
  startFarmServer,
  startViteDev,
  tileOf,
  waitOverlay,
  waitUntil,
  walkTo,
  watchErrors,
} from './farm-helpers.mjs'

const FOLDER = 'farm-orders'
const { check, failed } = createChecks()
const errors = []
const plotKey = (x, y) => String(y * 96 + x)
const shot = (page, name) => shotTo(page, FOLDER, name)
const ripe = { watered: false, crop: { kind: 'dewbulb', days: 3, withered: false } }
const oneLine = (text) => text.replace(/\s+/g, ' ')

async function openPage(context, base, label, url = '/farm/?seed=1') {
  const page = await context.newPage()
  watchErrors(page, label, errors)
  await page.goto(`${base}${url}`)
  await ready(page)
  return page
}

async function ready(page) {
  await page.getByRole('heading', { name: 'Tillwick' }).waitFor({ timeout: 20_000 })
  await waitUntil(() => page.evaluate(() => window.__farm !== undefined), { what: 'dev handle' })
}

async function inPlay(page) {
  await waitUntil(async () => (await farm(page, 'screen')) === 'play' && (await farm(page, 'player')) !== null, { timeoutMs: 60_000, what: 'play screen' })
  await page.locator('canvas').first().waitFor({ timeout: 15_000 })
  await sleep(500)
}

/** Save and quit, change the save, and continue with it. */
async function prepare(page, edit, { resume = true } = {}) {
  await press(page, 'Escape')
  await waitOverlay(page, 'pause')
  await dialog(page).getByRole('button', { name: 'Save and quit' }).click()
  await waitUntil(async () => (await farm(page, 'screen')) === 'menu', { what: 'menu' })
  const save = JSON.parse(await page.evaluate(() => localStorage.getItem('farm.save')))
  edit(save)
  await page.evaluate((text) => localStorage.setItem('farm.save', text), JSON.stringify(save))
  await page.reload()
  await ready(page)
  if (!resume) return
  await page.getByRole('button', { name: /^Continue/ }).click()
  await inPlay(page)
}

/** The guest, along row 5 to tile x in single taps: with two pages on one machine a held key can be let go a step late. */
async function stepTo(page, x) {
  for (let i = 0; i < 30; i += 1) {
    await standStill(page)
    const at = tileOf(await farm(page, 'player')).x
    if (at === x) return
    const key = at < x ? 'ArrowRight' : 'ArrowLeft'
    await page.keyboard.down(key)
    await sleep(35)
    await page.keyboard.up(key)
  }
  throw new Error(`stepTo(${x}) did not arrive`)
}

async function openBoard(page, x = 16) {
  if (x === 16) {
    await walkTo(page, x, 5)
    await face(page, 'up')
  } else await stepTo(page, x)
  await press(page, 'KeyE')
  await waitOverlay(page, 'board')
  await sleep(100)
}

/** Press Tab until the focused control has this text, then Enter. Fails after 12 stops. */
async function tabTo(page, text) {
  for (let i = 0; i < 12; i++) {
    if (oneLine(await page.evaluate(() => document.activeElement?.textContent ?? '')).trim() === text) return
    await page.keyboard.press('Tab')
  }
  throw new Error(`no control "${text}" in the Tab order`)
}

const closed = (page) => waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'overlay closed' })
const fits = (page) =>
  page.evaluate(() => {
    const sheet = document.querySelector('[role=dialog]')
    const r = sheet.getBoundingClientRect()
    return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && sheet.scrollWidth <= sheet.clientWidth && sheet.scrollHeight <= sheet.clientHeight
  })

async function endDay(page) {
  await walkTo(page, 5, 5)
  await face(page, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'sleep')
  await dialog(page).getByRole('button', { name: 'Sleep' }).click()
  await waitOverlay(page, 'summary', 15_000)
  return oneLine(await dialog(page).innerText())
}

const farmPort = await freePort()
const vitePort = await freePort()
let vite = null
let farmServer = null
let browser = null
try {
  farmServer = await startFarmServer(farmPort, 1)
  vite = await startViteDev(vitePort, { VITE_FARM_URL: `http://localhost:${farmPort}` })
  browser = await launchEdge()
  const base = `http://localhost:${vitePort}`

  // ---- Solo, 1440x900 ----
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await openPage(context, base, 'solo')
  await page.getByRole('button', { name: 'New farm' }).click()
  await createWithDefaults(page)
  await inPlay(page)
  await prepare(page, (save) => {
    save.day = 3
    save.players[0].inventory[5] = { item: 'dewbulb', count: 4 }
    for (const x of [15, 16, 17]) save.plots[plotKey(x, 6)] = ripe
    save.bin = [{ item: 'dewbulb', count: 5 }]
  })
  await walkTo(page, 19, 5)
  await sleep(200)
  await shot(page, '1440x900-board-in-field')
  await walkTo(page, 16, 5)
  await face(page, 'up')
  await sleep(200)
  check('the action line at the board reads E: Read the board', /Read the board/.test(await page.locator('.hud-action').innerText()), await page.locator('.hud-action').innerText())
  await openBoard(page)
  const open = oneLine(await dialog(page).innerText())
  // pantry.md rule 7.13: an index of every order with its count, beside one open order (the first one the bag can serve).
  const rows = (await dialog(page).locator('.pnl-index-row').allInnerTexts()).map((t) => oneLine(t).trim())
  check('five orders with goal and progress in the index', JSON.stringify(rows) === JSON.stringify(['Deliver 5 Sunpods 0/5', 'Deliver 7 Dewbulbs 0/7', 'Deliver 10 Dewbulbs 0/10', 'Harvest 15 crops 0/15', 'Ship 250 gold in one day 0/250']), JSON.stringify(rows))
  check('the days left, the ribbons, and the open order with reward and bag', ['5 days left', 'Deliver 7 Dewbulbs', 'Pays 525 gold', '0 of 7', 'In your bag 4', 'Ribbons'].every((t) => open.includes(t)), open)
  // Every other order opens by arrow key with its own reward; a delivery with nothing to give says so.
  await page.locator('.pnl-index-row[tabindex="0"]').focus()
  await page.keyboard.press('Home')
  const details = []
  for (let i = 0; i < 5; i += 1) {
    details.push(oneLine(await page.locator('.pnl-order-open').innerText()))
    await page.keyboard.press('ArrowDown')
  }
  check('each order opens with its reward', details.every((t) => /Pays [1-9]\d* gold/.test(t)) && details[0].includes('None in your bag') && details[3].includes('0 of 15') && details[4].includes('Best day: 0 of 250'), JSON.stringify(details))
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowDown')
  check('1440x900: the board fits with no scroll', await fits(page))
  const time0 = (await farm(page, 'state')).time
  await sleep(400)
  check('the board does not pause the solo farm', (await farm(page, 'state')).time > time0)
  await shot(page, '1440x900-board')

  const gold0 = (await farm(page, 'state')).gold
  await tabTo(page, 'Deliver 4')
  await shot(page, '1440x900-board-focus')
  await page.keyboard.press('Enter')
  await waitUntil(async () => (await farm(page, 'state')).orders.progress[1] === 4, { what: '4 of 7' })
  await sleep(350)
  check('the first part moves the card to 4 of 7 and pays nothing yet', oneLine(await dialog(page).innerText()).includes('4 of 7') && (await farm(page, 'state')).gold === gold0)
  await press(page, 'KeyE')
  await closed(page)
  check('E closes the board', true)

  for (const x of [15, 16, 17]) {
    await walkTo(page, x, 5)
    await face(page, 'down')
    await press(page, 'KeyE')
  }
  await openBoard(page)
  await tabTo(page, 'Deliver 3')
  await page.keyboard.press('Enter')
  await waitUntil(async () => (await farm(page, 'state')).gold === gold0 + 525, { what: 'the reward' })
  await sleep(350)
  const done = oneLine(await dialog(page).innerText())
  check('the second part finishes the order: 525 gold, Done and 7 of 7', /Done/.test(done) && done.includes('7 of 7') && done.includes('Order done: 7 Dewbulbs. 525 gold.'), done)
  check('harvests counted by themselves', (await farm(page, 'state')).orders.progress[3] >= 3)
  check('focus stays in the sheet when the button goes', await page.evaluate(() => document.querySelector('[role=dialog]').contains(document.activeElement)))
  await shot(page, '1440x900-board-done')
  await press(page, 'Escape')
  await closed(page)
  check('Escape closes the board', (await farm(page, 'overlay')) === null)

  const night = await endDay(page)
  check('the summary lists the order of that night', /Season orders Order done: big shipping day 100 gold/.test(night), night)
  await shot(page, '1440x900-summary')
  await sleep(700)
  await press(page, 'Enter')
  await closed(page)
  const before = (await farm(page, 'state')).orders
  await page.reload()
  await ready(page)
  await page.getByRole('button', { name: /^Continue/ }).click()
  await inPlay(page)
  check('a reload keeps the progress', JSON.stringify((await farm(page, 'state')).orders) === JSON.stringify(before) && before.progress[1] === 7 && before.progress[4] === 250, JSON.stringify(before))

  // ---- Solo, 800x700: the last night of spring, all done but one ----
  await page.setViewportSize({ width: 800, height: 700 })
  await prepare(page, (save) => {
    save.day = 7
    save.orders.progress = [2, 7, 9, 15, 250]
    save.players[0].inventory[5] = { item: 'dewbulb', count: 1 }
    save.ribbons = { spring: 1, summer: 0, autumn: 2, winter: 0 }
  })
  await openBoard(page)
  check('800x700: last day, and the board fits with no scroll', oneLine(await dialog(page).innerText()).includes('Last day') && (await fits(page)))
  await tabTo(page, 'Deliver 1')
  await page.keyboard.press('Enter')
  await waitUntil(async () => (await farm(page, 'state')).orders.progress[2] === 10, { what: '10 of 10' })
  await sleep(350)
  await shot(page, '800x700-board')
  // The finished order's row has the focus and no button follows it.
  await page.keyboard.press('Tab')
  check('Tab wraps to Close after the last button is gone', await page.evaluate(() => document.activeElement?.textContent === 'Close'))
  await press(page, 'KeyE')
  await closed(page)
  const springEnd = await endDay(page)
  check('the last night of spring pays back 2 sunpods', /Paid back for unfinished deliveries 60 gold/.test(springEnd), springEnd)
  await shot(page, '800x700-summary-season-end')
  await sleep(700)
  await press(page, 'Enter')
  await closed(page)
  await press(page, 'Escape')
  await waitOverlay(page, 'pause')
  await dialog(page).getByRole('button', { name: 'How to play' }).click()
  await openTopics(page)
  const guide = dialog(page).getByRole('heading', { name: 'Season orders' })
  await guide.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  check('How to play explains the orders', /5 orders each season/.test(await dialog(page).innerText()))
  await shot(page, '800x700-guide')
  await press(page, 'Escape')
  await press(page, 'Escape')
  await closed(page)

  // ---- Orders off ----
  await prepare(page, (save) => {
    save.settings.orders = 'off'
    save.orders.progress = [0, 0, 0, 0, 0]
  })
  await openBoard(page)
  check('with orders off the board says so', /No orders on this farm\./.test(await dialog(page).innerText()))
  await shot(page, '800x700-board-off')
  await press(page, 'Escape')
  await closed(page)

  // ---- Co-op: the host's farm, a guest sees the host deliver ----
  await page.setViewportSize({ width: 1280, height: 720 })
  await prepare(
    page,
    (save) => {
      Object.assign(save, { year: 1, season: 'spring', day: 3, plots: {}, bin: [] })
      save.settings.orders = 'normal'
      Object.assign(save.orders, { size: 1, progress: [0, 3, 0, 0, 0] })
      save.players[0].inventory = save.players[0].inventory.map((s, i) => (i === 5 ? { item: 'dewbulb', count: 1 } : i === 9 ? { item: 'dewbulb', count: 3 } : i < 5 ? s : null))
    },
    { resume: false },
  )
  await page.getByRole('button', { name: 'Co-op' }).click()
  await page.getByLabel('Your name').fill('Ada')
  await page.getByRole('button', { name: /^Host my farm/ }).click()
  await inPlay(page)
  await waitUntil(async () => (await farm(page, 'status'))?.roomCode, { what: 'room code' })
  const code = (await farm(page, 'status')).roomCode
  const guestContext = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  const guest = await openPage(guestContext, base, 'guest')
  await guest.getByRole('button', { name: 'Co-op' }).click()
  await guest.getByLabel('Your name').fill('Bo')
  await guest.getByLabel('Room code').fill(code)
  await guest.getByRole('button', { name: 'Join', exact: true }).click()
  await inPlay(guest)
  await openBoard(guest, 17)
  // the guest has nothing to deliver, so the Dewbulb order is opened by its row
  await dialog(guest).getByRole('button', { name: /^Deliver 7 Dewbulbs/ }).click()
  check('the guest sees the saved progress', oneLine(await dialog(guest).innerText()).includes('3 of 7'), oneLine(await dialog(guest).innerText()))
  await openBoard(page)
  await tabTo(page, 'Deliver 4')
  await page.keyboard.press('Enter')
  await waitUntil(async () => oneLine(await dialog(guest).innerText()).includes('7 of 7'), { timeoutMs: 8000, what: 'the guest card at 7 of 7' })
  check('two slots fill the order and the guest sees it done', /Done/.test(await dialog(guest).innerText()) && /Order done: 7 Dewbulbs\. 525 gold\./.test(await dialog(guest).innerText()), oneLine(await dialog(guest).innerText()))
  check('no refusal on the host', /Order done: 7 Dewbulbs\. 525 gold\./.test(await dialog(page).innerText()))
  await shot(guest, 'coop-guest-board')
  await press(guest, 'Escape')
  await closed(guest)
  await page.keyboard.press('Escape')
  await closed(page)
  check('both wallets agree', (await farm(page, 'state')).gold === (await farm(guest, 'state')).gold)
} catch (error) {
  console.error(error)
  check('script ran to the end', false, String(error?.message ?? error))
} finally {
  await browser?.close().catch(() => {})
  await shutdown([vite, farmServer])
}
check('0 console errors and 0 page errors', errors.length === 0, errors.join(' | '))
console.log(`screenshots: playtest/out/${FOLDER}/`)
console.log(failed() === 0 ? 'RESULT: PASS' : `RESULT: FAIL (${failed()} failed checks)`)
process.exitCode = failed() === 0 ? 0 : 1
