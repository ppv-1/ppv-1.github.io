// Browser playtest of crop rarity (specs/farm/almanac.md rules 15.9 to 15.13, AL-AC-46). Real key presses; the farm is
// prepared by editing the save between two visits (the roll itself has unit tests). Starts its own servers on free
// ports. Run: node playtest/farm-rarity.mjs [--headed]. Exit 0 = pass. Screenshots: playtest/out/farm-rarity/.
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
  startFarmServer,
  startViteDev,
  waitOverlay,
  waitUntil,
  walkTo,
  watchErrors,
} from './farm-helpers.mjs'

const FOLDER = 'farm-rarity'
const { check, failed } = createChecks()
const errors = []
const plotKey = (x, y) => String(y * 96 + x)
const shot = (page, name) => shotTo(page, FOLDER, name)
const oneLine = (text) => text.replace(/\s+/g, ' ')
const ripe = (rarity) => ({ watered: false, crop: { kind: 'dewbulb', days: 3, withered: false, ...(rarity === undefined ? {} : { rarity }) } })
/** Row 6 from x = 6: rare, epic, legendary, mythic, common (all ripe), then one that still grows. */
const FIELD = [['rare', 6], ['epic', 7], ['legendary', 8], ['mythic', 9], [undefined, 10]]

async function ready(page) {
  await page.getByRole('heading', { name: 'Tillwick' }).waitFor({ timeout: 20_000 })
  await waitUntil(() => page.evaluate(() => window.__farm !== undefined), { what: 'dev handle' })
}

async function inPlay(page) {
  await waitUntil(async () => (await farm(page, 'screen')) === 'play' && (await farm(page, 'player')) !== null, { timeoutMs: 60_000, what: 'play screen' })
  await page.locator('canvas').first().waitFor({ timeout: 15_000 })
  await sleep(500)
}

async function openPage(browser, base, label, width = 1280, height = 720) {
  const context = await browser.newContext({ viewport: { width, height } })
  const page = await context.newPage()
  watchErrors(page, label, errors)
  await page.goto(`${base}/farm/?seed=1`)
  await ready(page)
  await page.getByRole('button', { name: 'New farm' }).click()
  await createWithDefaults(page)
  await inPlay(page)
  return page
}

/** Save and quit, change the save, and continue with it. */
async function prepare(page, edit) {
  await press(page, 'Escape')
  await waitOverlay(page, 'pause')
  await dialog(page).getByRole('button', { name: 'Save and quit' }).click()
  await waitUntil(async () => (await farm(page, 'screen')) === 'menu', { what: 'menu' })
  const save = JSON.parse(await page.evaluate(() => localStorage.getItem('farm.save')))
  edit(save)
  await page.evaluate((text) => localStorage.setItem('farm.save', text), JSON.stringify(save))
  await page.reload()
  await ready(page)
  await page.getByRole('button', { name: /^Continue/ }).click()
  await inPlay(page)
}

const closed = (page) => waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'overlay closed' })

async function closeOverlays(page) {
  while ((await farm(page, 'overlay')) !== null) {
    await press(page, 'Escape')
    await sleep(150)
  }
}

/** The part of the sheet that may scroll or overflow: it must fit the window with no scroll. */
const fits = (page) =>
  page.evaluate(() => {
    const sheet = document.querySelector('[role=dialog]')
    const r = sheet.getBoundingClientRect()
    return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && sheet.scrollWidth <= sheet.clientWidth
  })

/** PNG (base64) of the lower left 10 x 10 art pixels of tile (tx, ty), where the marker sits. */
async function markerSpot(page, tx, ty) {
  const cam = await farm(page, 'camera')
  const box = await page.locator('canvas').first().boundingBox()
  const z = cam.zoom
  const clip = { x: Math.round(box.x + tx * 16 * z - cam.offsetX), y: Math.round(box.y + (ty * 16 + 6) * z - cam.offsetY), width: 10 * z, height: 10 * z }
  return (await page.screenshot({ clip })).toString('base64')
}

async function harvestAt(page, x) {
  await walkTo(page, x, 5)
  await face(page, 'down')
  await press(page, 'KeyE')
}

async function sleepAtDoor(page) {
  await walkTo(page, 5, 5)
  await face(page, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'sleep')
  await dialog(page).getByRole('button', { name: 'Sleep' }).click()
  await waitOverlay(page, 'summary', 15_000)
  return oneLine(await dialog(page).innerText())
}

async function openGuide(page) {
  await press(page, 'Escape')
  await waitOverlay(page, 'pause')
  await dialog(page).getByRole('button', { name: 'How to play' }).click()
  await waitOverlay(page, 'guide')
  await openTopics(page)
  await sleep(150)
  return oneLine(await dialog(page).innerText())
}

async function mainPass(browser, base) {
  const page = await openPage(browser, base, 'normal')
  await prepare(page, (save) => {
    save.day = 3
    for (const [rarity, x] of FIELD) save.plots[plotKey(x, 6)] = ripe(rarity)
    save.plots[plotKey(11, 6)] = { watered: true, crop: { kind: 'dewbulb', days: 1, withered: false } }
    const bag = save.players[0].inventory
    bag[3] = { item: 'dewbulb', count: 2, rarity: 'epic' }
    bag[4] = { item: 'sunpod', count: 3, rarity: 'rare' }
    bag[5] = { item: 'sunpod', count: 1, rarity: 'legendary' }
    bag[6] = { item: 'dewbulb', count: 6 }
    save.bin = [{ item: 'dewbulb', count: 2 }, { item: 'dewbulb', count: 1, rarity: 'epic' }]
  })
  await walkTo(page, 8, 5)
  await sleep(300)

  // Field: a marker on each rare ripe crop and none on a common one; it twinkles, and holds still with reduced motion.
  const common = await markerSpot(page, 10, 6)
  const spots = []
  for (const [rarity, x] of FIELD.slice(0, 4)) {
    const spot = await markerSpot(page, x, 6)
    spots.push(spot)
    check(`the ${rarity} ripe crop carries a marker`, spot !== common)
  }
  await shot(page, 'field-1280x720')
  const first = await markerSpot(page, 6, 6)
  await sleep(700)
  check('markers twinkle slowly with motion', first !== (await markerSpot(page, 6, 6)))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await sleep(400)
  const still = await markerSpot(page, 6, 6)
  await sleep(700)
  check('reduced motion: the markers stay still', still === (await markerSpot(page, 6, 6)))
  await shot(page, 'field-reduced-motion')
  await page.emulateMedia({ reducedMotion: 'no-preference' })

  // Harvest the mythic crop: three items of that rarity and a toast for everyone.
  await harvestAt(page, 9)
  await sleep(250)
  const toast = await page.locator('.hud-action').innerText()
  check('harvesting a mythic crop shows its toast', /harvested a mythic Dewbulb\./.test(toast), toast)
  await shot(page, 'toast-mythic')
  const state = await farm(page, 'state')
  const mythic = state.players[Object.keys(state.players)[0]].inventory.find((s) => s?.rarity === 'mythic')
  check('the harvest is 3 or 4 mythic dewbulbs in one stack', mythic?.item === 'dewbulb' && mythic.count >= 3 && mythic.count <= 4, JSON.stringify(mythic))
  check('the crop is gone from the field', state.plots[plotKey(9, 6)].crop === null)

  // Hotbar and bag: the word and the pips.
  await press(page, 'Digit4')
  await sleep(150)
  check('the hand card says Epic Dewbulb', (await page.locator('.hud-hand-name').innerText()) === 'Epic Dewbulb')
  check('a hotbar slot is named with its rarity and count', (await page.locator('[aria-label="Slot 4: Epic Dewbulb, 2"]').count()) >= 1)
  await shot(page, 'hotbar')
  await press(page, 'KeyI')
  await waitOverlay(page, 'inventory')
  await sleep(150)
  const labels = await dialog(page).locator('button[aria-label^="Slot"]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))
  check('the bag names Epic Dewbulb, Rare Sunpod, Legendary Sunpod and Mythic Dewbulb', ['Epic Dewbulb, 2', 'Rare Sunpod, 3', 'Legendary Sunpod', 'Mythic Dewbulb'].every((t) => labels.some((l) => l.includes(t))), labels.join(' | '))
  check('the common dewbulb keeps its plain name', labels.some((l) => /: Dewbulb, 6/.test(l)))
  await dialog(page).locator('button[aria-label^="Slot 4:"]').focus()
  await sleep(100)
  check('the focused slot says what it sells for at its rarity', /Sells for 100 gold/.test(await dialog(page).locator('.pnl-result').innerText()), await dialog(page).locator('.pnl-result').innerText())
  await shot(page, 'bag-1280x720')
  await closeOverlays(page)

  // Shipping bin: two dewbulb lines side by side (no duplicate React keys), prices at their rarity.
  await walkTo(page, 21, 5)
  await face(page, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'shipping')
  await sleep(150)
  const bag = oneLine(await dialog(page).innerText())
  check('shipping names the rare stacks and prices each at its rarity', ['Epic Dewbulb', 'Rare Sunpod', '45 gold each', 'Legendary Sunpod', '105 gold each', 'Mythic Dewbulb', '350 gold each'].every((t) => bag.includes(t)), bag)
  check('the bin lists the epic and the common dewbulb as two lines', /Dewbulb x 2 100 gold/.test(bag) && /Epic Dewbulb x 1 100 gold/.test(bag), bag)
  await shot(page, 'shipping-1280x720')
  await dialog(page).getByRole('button', { name: 'Ship all 1' }).last().click()
  await sleep(250)
  const after = oneLine(await dialog(page).innerText())
  check('shipping the legendary sunpod puts its own line in the bin', /Legendary Sunpod x 1 105 gold/.test(after), after)
  check('the bin total adds the three lines', /Pays at day end 305 gold/.test(after), after)
  await closeOverlays(page)

  // Order board: Deliver takes the lowest rarity first and says so; the epic pays its difference at once.
  await walkTo(page, 16, 5)
  await face(page, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'board')
  await sleep(150)
  // pantry.md rule 7.13: the board is an index with one open order, so the 7-Dewbulb order has to be opened.
  await dialog(page).getByRole('button', { name: /^Deliver 7 Dewbulbs/ }).click()
  const button = dialog(page).getByRole('button', { name: 'Deliver 7, with 1 epic' })
  check('the Deliver button reads "Deliver 7, with 1 epic"', (await button.count()) === 1, oneLine(await dialog(page).innerText()))
  await shot(page, 'board-1280x720')
  const gold = (await farm(page, 'state')).gold
  await button.click()
  await sleep(300)
  const delivered = await farm(page, 'state')
  check('the order pays its 525 gold, the epic dewbulb 50 more at once, and 7 count', delivered.gold === gold + 525 + 50 && delivered.orders.progress[1] === 7, `gold ${gold} -> ${delivered.gold}, progress ${delivered.orders.progress}`)
  check('the board says the order is done', /Done/.test(await dialog(page).innerText()))
  await closeOverlays(page)

  // Narrow window: the same sheets and the field still read well.
  await page.setViewportSize({ width: 800, height: 700 })
  await sleep(300)
  await walkTo(page, 8, 5)
  await sleep(200)
  await shot(page, 'field-800x700')
  await press(page, 'KeyI')
  await waitOverlay(page, 'inventory')
  check('800x700: the bag fits', await fits(page))
  await shot(page, 'bag-800x700')
  await closeOverlays(page)
  await walkTo(page, 16, 5)
  await face(page, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'board')
  await dialog(page).getByRole('button', { name: /^Deliver 10 Dewbulbs/ }).click() // an unfinished order, so the open card has a button
  const spill = await dialog(page).locator('.pnl-order-open').evaluate((c) => {
    const buttons = [...c.querySelectorAll('button')]
    return { buttons: buttons.length, out: c.scrollWidth > c.clientWidth || buttons.some((b) => b.getBoundingClientRect().right > c.getBoundingClientRect().right) }
  })
  check('800x700: no Deliver button runs out of its card', spill.buttons > 0 && !spill.out, JSON.stringify(spill))
  check('800x700: the board fits', await fits(page))
  await shot(page, 'board-800x700')
  await closeOverlays(page)
  await walkTo(page, 21, 5)
  await face(page, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'shipping')
  check('800x700: the shipping sheet fits with no sideways scroll', await fits(page))
  await shot(page, 'shipping-800x700')
  await closeOverlays(page)
  const guide = await openGuide(page)
  check('How to play shows the farm odds, 78 % to 0.3 %', ['Rare crops', '78 %', '16 %', '4.5 %', '1.2 %', '0.3 %', '150 %', '700 %'].every((t) => guide.includes(t)), guide.slice(-700))
  await dialog(page).getByRole('heading', { name: 'Rare crops' }).evaluate((el) => el.scrollIntoView())
  await shot(page, 'guide-800x700')
  await closeOverlays(page)

  // Day end: the summary names what stands ripe now, and the lines are told apart by rarity.
  const summary = await sleepAtDoor(page)
  check('the summary names the best ripe crop now', summary.includes('A legendary Dewbulb is ripe.'), summary)
  check('the summary lists Dewbulb and Epic Dewbulb as two lines', /Epic Dewbulb x 1 100 gold/.test(summary) && /Dewbulb x 2 100 gold/.test(summary), summary)
  check('the summary does not say the crop "ripened"', !/ripened/i.test(summary))
  check('800x700: the summary fits', await fits(page))
  await shot(page, 'summary-800x700')
  await page.setViewportSize({ width: 1280, height: 720 })
  await sleep(300)
  await shot(page, 'summary-1280x720')
  await page.context().close()
}

/** A farm with another rarity setting, looked at through How to play and the day summary. */
async function settingPass(browser, base, rarity) {
  const page = await openPage(browser, base, rarity)
  await prepare(page, (save) => {
    save.settings.rarity = rarity
    save.plots[plotKey(6, 6)] = ripe()
  })
  const guide = await openGuide(page)
  if (rarity === 'lucky') {
    check('lucky: How to play shows the doubled odds', ['Rare crops', '56 %', '32 %', '9 %', '2.4 %', '0.6 %'].every((t) => guide.includes(t)), guide.slice(-600))
    await dialog(page).getByRole('heading', { name: 'Rare crops' }).evaluate((el) => el.scrollIntoView())
    await shot(page, 'guide-lucky')
  } else {
    check('off: no rarity text in How to play', !/Rare crops|Epic|Legendary|Mythic/.test(guide), guide.match(/.{0,80}(Rare crops|Epic|Legendary|Mythic).{0,40}/)?.[0])
  }
  await closeOverlays(page)
  const summary = await sleepAtDoor(page)
  check(`${rarity}: the summary has no ripe-crop line for a common crop`, !/ is ripe\./.test(summary), summary)
  await page.context().close()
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
  await mainPass(browser, base)
  await settingPass(browser, base, 'lucky')
  await settingPass(browser, base, 'off')
} catch (error) {
  console.error(error)
  check('script ran to the end', false, String(error?.message ?? error))
} finally {
  await browser?.close().catch(() => {})
  await shutdown([vite, farmServer])
}
check('0 console errors and 0 page errors', errors.length === 0, errors.join(' | '))
console.log(`screenshots: playtest/out/${FOLDER}/`)
const bad = failed()
console.log(bad === 0 ? 'RESULT: PASS' : `RESULT: FAIL (${bad} failed checks)`)
process.exitCode = bad === 0 ? 0 : 1
