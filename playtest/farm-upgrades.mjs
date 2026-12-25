// Browser playtest of Tillwick's tool upgrades, solo and co-op (specs/farm/almanac.md rules 4, 7.3, 9.2, 9.4; AL-AC-28, upgrade part).
// Starts its own servers on free ports. Run: node playtest/farm-upgrades.mjs [--headed]. Exit 0 = pass.
// Only the gold of the save is edited; levels, plots and water come from real key presses.
import {
  createChecks,
  createWithDefaults,
  dialog,
  face,
  farm,
  freePort,
  launchEdge,
  press,
  shotTo,
  shutdown,
  sleep,
  startFarmServer,
  startViteDev,
  waitOverlay,
  waitUntil,
  walkTo,
  watchErrors,
} from './farm-helpers.mjs'

const FOLDER = 'farm-upgrades'
const WIDE = { width: 1440, height: 900 }
const NARROW = { width: 800, height: 700 }
const ROW = [8, 9, 10] // tiles of row 6, below the path
const GOLD = 9000
const { check, failed } = createChecks()
const errors = []
const plotKey = (x, y) => String(y * 96 + x)
const shot = (page, name) => shotTo(page, FOLDER, name)

async function openPage(browser, base, label, storage = {}) {
  const context = await browser.newContext({ viewport: WIDE })
  const page = await context.newPage()
  watchErrors(page, label, errors)
  await page.goto(`${base}/farm/?seed=1`)
  if (Object.keys(storage).length > 0) {
    await page.evaluate((all) => Object.entries(all).forEach(([k, v]) => localStorage.setItem(k, v)), storage)
    await page.reload()
  }
  await menuReady(page)
  return page
}

async function menuReady(page) {
  await page.getByRole('heading', { name: 'Tillwick' }).waitFor({ timeout: 20_000 })
  await waitUntil(() => page.evaluate(() => window.__farm !== undefined), { what: 'dev handle' })
}

async function inPlay(page) {
  await waitUntil(async () => (await farm(page, 'screen')) === 'play' && (await farm(page, 'player')) !== null, { timeoutMs: 60_000, what: 'play screen' })
  await page.locator('canvas').first().waitFor({ timeout: 15_000 })
  await sleep(500)
}

/** Which tiles carry the reach highlight now: its sun-coloured corner pixels, read from a screenshot. */
async function highlighted(page, tiles) {
  await sleep(150)
  const png = (await page.screenshot()).toString('base64')
  return page.evaluate(async ({ b64, list }) => {
    const img = new Image()
    img.src = `data:image/png;base64,${b64}`
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.width
    c.height = img.height
    const ctx = c.getContext('2d')
    ctx.drawImage(img, 0, 0)
    const { zoom, offsetX, offsetY } = window.__farm.camera
    const size = 16 * zoom
    const half = Math.floor(zoom / 2)
    const isSun = (x, y) => {
      const [r, g, b] = ctx.getImageData(x, y, 1, 1).data
      return Math.abs(r - 0xe8) < 6 && Math.abs(g - 0xb8) < 6 && Math.abs(b - 0x3a) < 6
    }
    return list.filter(({ x, y }) => {
      const left = x * size - offsetX
      const top = y * size - offsetY
      return isSun(left + half, top + half) && isSun(left + size - 1 - half, top + size - 1 - half)
    }).map((t) => t.x)
  }, { b64: png, list: tiles })
}
const row6 = [7, 8, 9, 10, 11].map((x) => ({ x, y: 6 }))

async function openShop(page) {
  await walkTo(page, 14, 4)
  await face(page, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'shop')
}

async function closeSheet(page) {
  await press(page, 'Escape')
  await waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'sheet closed' })
}

/** Tab to the upgrade button of a tool; the keyboard only. */
async function tabTo(page, name) {
  for (let i = 0; i < 60; i += 1) {
    if (await page.evaluate((n) => (document.activeElement?.getAttribute('aria-label') ?? '').startsWith(n), name)) return
    await page.keyboard.press('Tab')
  }
  throw new Error(`Tab never reached "${name}"`)
}

/** The focused control: inside the visible part of the sheet, with a focus ring, not under the sticky result line. */
const focusState = (page) => page.evaluate(() => {
  const el = document.activeElement
  const r = el.getBoundingClientRect()
  const hit = document.elementFromPoint(r.left + r.width / 2, r.bottom - 3)
  return { outline: getComputedStyle(el).outlineStyle, seen: r.top >= 0 && r.bottom <= innerHeight && el.contains(hit) }
})

const sheetFits = (page) => page.evaluate(() => {
  const d = document.querySelector('[role="dialog"]')
  const r = d.getBoundingClientRect()
  return { inside: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth, noSideways: d.scrollWidth <= d.clientWidth, scrolls: d.scrollHeight > d.clientHeight }
})

const energy = async (page) => (await farm(page, 'player')).energy
const levels = async (page) => (await farm(page, 'state')).upgrades

async function solo(browser, base) {
  const page = await openPage(browser, base, 'solo')
  await page.getByRole('button', { name: 'New farm' }).click()
  await createWithDefaults(page)
  await inPlay(page)

  // Level 1: one tile at a time.
  for (const x of ROW) {
    await walkTo(page, x, 5)
    await face(page, 'down')
    await press(page, 'Digit1')
    if (x === 9) check('level 1 hoe highlights the target only', JSON.stringify(await highlighted(page, row6)) === '[9]')
    await press(page, 'Space')
  }
  const tilled = (await farm(page, 'state')).plots
  check('three tiles tilled one by one', ROW.every((x) => tilled[plotKey(x, 6)] !== undefined) && (await energy(page)) === 88, String(await energy(page)))
  await page.evaluate(() => window.__farm.setTimeScale(100))
  await waitUntil(async () => (await farm(page, 'clock')).dayMinute >= 541, { timeoutMs: 20_000, everyMs: 20, what: 'shop hours' })
  await page.evaluate(() => window.__farm.setTimeScale(1))

  await openShop(page)
  const poor = (await dialog(page).innerText()).split(/^Upgrades$/m)[1] ?? ''
  check('with 150 gold each upgrade gives its reason as text', (poor.match(/Not enough gold\./g) ?? []).length === 4, poor.replace(/\n/g, ' | '))
  await shot(page, '1440x900-shop-poor')
  await closeSheet(page)

  // Gold for the rest: edit the save on the menu, then Continue.
  await press(page, 'Escape')
  await waitOverlay(page, 'pause')
  await dialog(page).getByRole('button', { name: 'Save and quit' }).click()
  await waitUntil(async () => (await farm(page, 'screen')) === 'menu', { what: 'menu' })
  await page.evaluate((gold) => localStorage.setItem('farm.save', JSON.stringify({ ...JSON.parse(localStorage.getItem('farm.save')), gold })), GOLD)
  await page.reload()
  await menuReady(page)
  const storage = await page.evaluate(() => ({ ...localStorage }))
  await page.getByRole('button', { name: /^Continue/ }).click()
  await inPlay(page)
  check('the prepared farm has gold', (await farm(page, 'state')).gold === GOLD)

  // The sheet at both sizes.
  await openShop(page)
  const text = await dialog(page).innerText()
  check('seed rows come first, then Channels, then Upgrades with three tools and the sluice', text.indexOf('Dewbulb seeds') > 0 && text.indexOf('Dewbulb seeds') < text.indexOf('Channels') && text.indexOf('Channels') < text.indexOf('Upgrades') && /Harvest basket/.test(text) && /Sluice/.test(text), text.replace(/\n/g, ' | '))
  await shot(page, '1440x900-shop')
  const wide = await sheetFits(page)
  check('1440x900: the sheet is inside the screen', wide.inside && wide.noSideways, JSON.stringify(wide))
  await page.setViewportSize(NARROW)
  await sleep(200)
  const narrow = await sheetFits(page)
  check('800x700: the sheet is inside the screen', narrow.inside && narrow.noSideways, JSON.stringify(narrow))
  await shot(page, '800x700-shop')
  await tabTo(page, 'Upgrade Sluice')
  const atEnd = await focusState(page)
  check('800x700: Tab reaches the last upgrade, in view with a focus ring', atEnd.seen && atEnd.outline !== 'none', JSON.stringify(atEnd))
  await shot(page, '800x700-shop-end')

  // Buy with the keyboard. A second quick press must not buy level 3 as well.
  await tabTo(page, 'Upgrade Watering can')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await sleep(400)
  check('a double press buys one level for 500 gold', (await levels(page)).wateringCan === 2 && (await farm(page, 'state')).gold === GOLD - 500, JSON.stringify([await levels(page), (await farm(page, 'state')).gold]))
  check('the result line names the purchase', /Upgraded the watering can to level 2 for 500 gold\./.test(await dialog(page).innerText()))
  const bought = await focusState(page)
  check('800x700: focus stays on the button, in view', bought.seen, JSON.stringify(bought))
  await shot(page, '800x700-shop-bought')
  await page.setViewportSize(WIDE)
  await sleep(300)
  await shot(page, '1440x900-shop-bought')
  await closeSheet(page)

  // Three tiles with one press.
  await walkTo(page, 9, 5)
  await face(page, 'down')
  await press(page, 'Digit2')
  const lit = await highlighted(page, row6)
  check('the level 2 can highlights the 3 tiles', JSON.stringify(lit) === JSON.stringify(ROW), JSON.stringify(lit))
  await shot(page, '1440x900-highlight')
  const before = await energy(page)
  await press(page, 'Space')
  const plots = (await farm(page, 'state')).plots
  check('one press waters 3 tiles for 4 energy', ROW.every((x) => plots[plotKey(x, 6)]?.watered === true) && (await energy(page)) === before - 4, `${before} -> ${await energy(page)}`)
  await sleep(300)
  await shot(page, '1440x900-watered')

  // The highest level.
  await openShop(page)
  await tabTo(page, 'Upgrade Hoe')
  await page.keyboard.press('Enter')
  await sleep(800)
  await page.keyboard.press('Enter')
  await sleep(500)
  check('the hoe is at level 3 and its row says so', (await levels(page)).hoe === 3 && /Best there is/.test(await dialog(page).innerText()))
  check('focus stays in the sheet at the highest level', await page.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'Hoe: best there is'))
  await shot(page, '1440x900-shop-best')
  await closeSheet(page)
  await walkTo(page, 9, 7)
  await face(page, 'down')
  await press(page, 'Digit1')
  const five = await highlighted(page, row6.map(({ x }) => ({ x, y: 8 })))
  check('the level 3 hoe highlights 5 tiles', five.length === 5, JSON.stringify(five))
  await press(page, 'KeyI')
  await waitOverlay(page, 'inventory')
  await shot(page, '1440x900-bag')
  await closeSheet(page)

  // Reload keeps the levels.
  const want = JSON.stringify([await levels(page), (await farm(page, 'state')).gold])
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await page.reload()
  await menuReady(page)
  await page.getByRole('button', { name: 'How to play' }).click()
  await waitOverlay(page, 'guide')
  await dialog(page).getByRole('heading', { name: 'Upgrades' }).scrollIntoViewIfNeeded()
  await shot(page, '1440x900-guide')
  await press(page, 'Escape')
  await page.getByRole('button', { name: /^Continue/ }).click()
  await inPlay(page)
  check('a reload keeps the levels and the gold', JSON.stringify([await levels(page), (await farm(page, 'state')).gold]) === want, want)
  await page.context().close()
  return storage
}

async function coop(browser, base, storage) {
  const A = await openPage(browser, base, 'host', storage)
  await A.getByRole('button', { name: 'Co-op' }).click()
  await A.getByLabel('Your name').fill('Ada')
  await A.getByRole('button', { name: /^Host my farm/ }).click()
  await inPlay(A)
  await waitUntil(async () => (await farm(A, 'status'))?.roomCode, { what: 'room code' })
  await openShop(A) // before the guest joins, who would stand in the way on the path
  const B = await openPage(browser, base, 'guest')
  await B.getByRole('button', { name: 'Co-op' }).click()
  await B.getByLabel('Your name').fill('Bo')
  await B.getByLabel('Room code').fill((await farm(A, 'status')).roomCode)
  await B.getByRole('button', { name: 'Join', exact: true }).click()
  await inPlay(B)
  await walkTo(B, 9, 5)
  await face(B, 'down')
  await press(B, 'Digit2')
  await tabTo(A, 'Upgrade Watering can')
  await A.keyboard.press('Enter')
  await B.getByText('Ada upgraded the watering can to level 2 for 500 gold.').waitFor({ timeout: 5000 })
  check('the guest sees the toast with the buyer, tool, level and price', true)
  await shot(B, 'coop-guest-toast')
  await waitUntil(async () => (await levels(B)).wateringCan === 2, { timeoutMs: 5000, what: 'level on the guest' })
  check('the guest has the new level and the shared gold', (await farm(B, 'state')).gold === GOLD - 500)
  check('the buyer gets the result line and no toast', /Upgraded the watering can/.test(await dialog(A).innerText()) && (await A.getByText('Ada upgraded').count()) === 0)
  const lit = await highlighted(B, row6)
  check('the guest highlight covers 3 tiles', JSON.stringify(lit) === JSON.stringify(ROW), JSON.stringify(lit))
  await press(B, 'Space')
  await waitUntil(async () => { const p = (await farm(A, 'state')).plots; return ROW.every((x) => p[plotKey(x, 6)]?.watered === true) }, { timeoutMs: 5000, what: 'the host to see 3 watered tiles' })
  check('one press of the guest waters 3 tiles for both', true)
  await shot(B, 'coop-guest-watered')
}

let vite = null
let server = null
let browser = null
try {
  const farmPort = await freePort()
  const vitePort = await freePort()
  server = await startFarmServer(farmPort, 1)
  vite = await startViteDev(vitePort, { VITE_FARM_URL: `http://localhost:${farmPort}` })
  browser = await launchEdge()
  const base = `http://localhost:${vitePort}`
  const storage = await solo(browser, base)
  await coop(browser, base, storage)
} catch (error) {
  console.error(error)
  check('script ran to the end', false, String(error?.message ?? error))
} finally {
  await browser?.close().catch(() => {})
  await shutdown([vite, server])
}
check('0 console errors and 0 page errors', errors.length === 0, errors.join(' | '))
console.log(failed() === 0 ? `RESULT: PASS, screenshots in playtest/out/${FOLDER}/` : `RESULT: FAIL (${failed()} failed checks)`)
process.exitCode = failed() === 0 ? 0 : 1
