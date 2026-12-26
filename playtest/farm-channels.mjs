// Browser playtest of Tillwick's water channels, solo (specs/farm/almanac.md rules 5 and 9.2; AL-AC-28, channel part).
// Real key presses: buy at the counter, lay from the pond, sleep, see the plots watered, hold the hoe, lift, then a frost day.
// Starts its own servers on free ports. Run: node playtest/farm-channels.mjs [--headed]. Exit 0 = pass.
// Edits only the save: the date, to reach a winter frost day without playing 21 days.
import {
  claimedTile,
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

const FOLDER = 'farm-channels'
const WIDE = { width: 1280, height: 720 }
const NARROW = { width: 800, height: 700 }
// Seed 2: days 0 and 1 are clear, winter day 2 (index 22) is frost after a clear winter day 1.
const SEED = 2
const RUN = [5, 6, 7, 8] // channels in column 30, from the pond's south shore down
const COLUMN = 30
const NEAR = { x: 31, y: 7 } // beside the run
const FAR = { x: 25, y: 7 }
const { check, failed } = createChecks()
const errors = []
const plotKey = (x, y) => String(y * 96 + x)
const shot = (page, name) => shotTo(page, FOLDER, name)

async function menuReady(page) {
  await page.getByRole('heading', { name: 'Tillwick' }).waitFor({ timeout: 20_000 })
  await waitUntil(() => page.evaluate(() => window.__farm !== undefined), { what: 'dev handle' })
}

async function inPlay(page) {
  await waitUntil(async () => (await farm(page, 'screen')) === 'play' && (await farm(page, 'player')) !== null, { timeoutMs: 60_000, what: 'play screen' })
  await page.locator('canvas').first().waitFor({ timeout: 15_000 })
  await sleep(500)
}

/** The colour of the clay basin's bed on a tile, from a screenshot: the 6 px bed, at art pixel (6, 7), no ripple or crack there. */
async function bedColour(page, tx, ty) {
  await sleep(250)
  const png = (await page.screenshot()).toString('base64')
  return page.evaluate(async ({ b64, x, y }) => {
    const img = new Image()
    img.src = `data:image/png;base64,${b64}`
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.width
    c.height = img.height
    const ctx = c.getContext('2d')
    ctx.drawImage(img, 0, 0)
    const { zoom, offsetX, offsetY } = window.__farm.camera
    const px = Math.round(x * 16 * zoom - offsetX + 6.5 * zoom)
    const py = Math.round(y * 16 * zoom - offsetY + 7.5 * zoom)
    const [r, g, b] = ctx.getImageData(px, py, 1, 1).data
    return { r, g, b }
  }, { b64: png, x: tx, y: ty })
}

/** dry = clay brown, wet = pond blue, frozen = pale ice. */
function kind({ r, g, b }) {
  if (b - r > 55) return 'wet'
  if (b > r && g > 150) return 'frozen'
  return b < r ? 'dry' : '?'
}
const kindOf = async (page, tx, ty) => kind(await bedColour(page, tx, ty))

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

const sheetFits = (page) => page.evaluate(() => {
  const d = document.querySelector('[role="dialog"]')
  const r = d.getBoundingClientRect()
  return { inside: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth, noSideways: d.scrollWidth <= d.clientWidth }
})

const state = (page) => farm(page, 'state')
const hint = (page) => page.locator('.hud-action').innerText()
const slotOf = async (page, item) => (await farm(page, 'player')).inventory.findIndex((s) => s?.item === item)
const bagCount = async (page, item) => (await farm(page, 'player')).inventory.reduce((n, stack) => n + (stack?.item === item ? stack.count : 0), 0)
const channelTiles = async (page) => (await state(page)).channels

/** Walk to the west side of a tile in column 29 and face the channel column. */
async function standWest(page, y) {
  await walkTo(page, COLUMN - 1, y)
  await face(page, 'right')
}

/** Pass out at 02:00 (time scale 1000), read the summary, press its Start button. Returns the summary text. */
async function nextDay(page) {
  await page.evaluate(() => window.__farm.setTimeScale(1000))
  await waitOverlay(page, 'summary', 40_000)
  await page.evaluate(() => window.__farm.setTimeScale(1))
  const text = await dialog(page).innerText()
  await sleep(650) // the summary button ignores input for 600 ms
  await dialog(page).getByRole('button', { name: /^Start / }).click()
  await waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'summary closed' })
  await sleep(300)
  return text
}

async function solo(browser, base) {
  const context = await browser.newContext({ viewport: WIDE })
  const page = await context.newPage()
  watchErrors(page, 'solo', errors)
  await page.goto(`${base}/farm/?seed=${SEED}`)
  await menuReady(page)
  await page.getByRole('button', { name: 'New farm' }).click()
  await createWithDefaults(page)
  await inPlay(page)

  // Wait for the counter to open, then read the shop.
  await page.evaluate(() => window.__farm.setTimeScale(100))
  await waitUntil(async () => (await farm(page, 'clock')).dayMinute >= 541, { timeoutMs: 30_000, everyMs: 20, what: 'shop hours' })
  await page.evaluate(() => window.__farm.setTimeScale(1))
  await openShop(page)
  // clearing.md rule 10.6b: "Farm supplies" has no headings; the clay channel is the Seeds tab's tile after the seeds, the Upgrades tab is last.
  const names = await dialog(page).locator('.pnl-tile .pnl-strong').allInnerTexts()
  const tabs = await dialog(page).locator('.pnl-tabs [role=tab]').allInnerTexts()
  check('the Seeds tab has the seeds, then the clay channel, and the Upgrades tab is last', JSON.stringify(names) === JSON.stringify(['Dewbulb seeds', 'Sunpod seeds', 'Clay channel']) && tabs[0] === 'Seeds' && tabs.at(-1) === 'Upgrades', `${names} | ${tabs}`)
  await dialog(page).getByRole('tab', { name: 'Upgrades' }).click()
  await dialog(page).getByRole('button', { name: /^Sluice/ }).click()
  const sluice = await dialog(page).innerText()
  check('the Upgrades list has the sluice with its effect', /Next: water runs 28 tiles/.test(sluice), sluice.replace(/\n/g, ' | '))
  await dialog(page).getByRole('tab', { name: 'Seeds' }).click()
  await dialog(page).getByRole('button', { name: /^Clay channel/ }).click()
  check('the channel row says what it does', /Waters the 8 tiles around it each morning, if the pond reaches it\./.test(await dialog(page).innerText()))
  await shot(page, '1280x720-shop')
  const wide = await sheetFits(page)
  check('1280x720: the sheet is inside the screen', wide.inside && wide.noSideways, JSON.stringify(wide))
  await page.setViewportSize(NARROW)
  await sleep(250)
  const narrow = await sheetFits(page)
  check('800x700: the sheet is inside the screen', narrow.inside && narrow.noSideways, JSON.stringify(narrow))
  await page.getByText('Waters the 8 tiles').scrollIntoViewIfNeeded()
  await shot(page, '800x700-shop-channels')
  await page.setViewportSize(WIDE)
  await sleep(250)

  // Buy 4 clay channels (120 gold of 150) with the quantity field and the Buy button.
  await page.getByLabel('How many Clay channel').fill('4')
  await dialog(page).getByRole('button', { name: /^Buy 4 for 120/ }).click()
  await sleep(300)
  check('4 channels cost 120 gold and are in the bag', (await state(page)).gold === 30 && (await bagCount(page, 'channel')) === 4, `${(await state(page)).gold} gold, ${await bagCount(page, 'channel')} channels`)
  check('the result line names the purchase', /Bought 4 Clay channel for 120 gold\./.test(await dialog(page).innerText()), await dialog(page).locator('.pnl-ticket-result').innerText())
  await closeSheet(page)

  // Lay the run from the pond's shore: (30,5) is path beside the water at (30,4).
  const slot = await slotOf(page, 'channel')
  await standWest(page, RUN[0])
  await press(page, `Digit${slot + 1}`)
  check('the hint says Lay channel', /Lay channel/.test(await hint(page)), await hint(page))
  const energy0 = (await farm(page, 'player')).energy
  await press(page, 'Space')
  await sleep(200)
  check('a lay costs 2 energy and puts the channel on the target', (await farm(page, 'player')).energy === energy0 - 2 && (await channelTiles(page)).includes(RUN[0] * 96 + COLUMN))
  for (const y of RUN.slice(1)) {
    await standWest(page, y)
    await press(page, `Digit${slot + 1}`)
    await press(page, 'Space')
  }
  await sleep(300)
  check('the 4 channels stand in column 30', JSON.stringify(await channelTiles(page)) === JSON.stringify(RUN.map((y) => y * 96 + COLUMN)), JSON.stringify(await channelTiles(page)))
  check('the bag is empty of channels', (await bagCount(page, 'channel')) === 0)
  // The path channel wears a grate over the bed, so only the soil channels are read by colour; the grate is for the screenshot.
  check('the soil channels are fed at once (blue)', (await kindOf(page, COLUMN, 6)) === 'wet' && (await kindOf(page, COLUMN, 8)) === 'wet', JSON.stringify([await bedColour(page, COLUMN, 6), await bedColour(page, COLUMN, 8)]))
  await shot(page, '1280x720-laid')

  // Two plots: one beside the run, one far from it.
  for (const [x, dir, from] of [[NEAR.x, 'left', NEAR.x + 1], [FAR.x, 'right', FAR.x - 1]]) {
    await walkTo(page, from, NEAR.y)
    await face(page, dir)
    await press(page, 'Digit1')
    await press(page, 'Space')
  }
  await sleep(300)
  const plots = (await state(page)).plots
  check('two plots are tilled and dry', plots[plotKey(NEAR.x, NEAR.y)]?.watered === false && plots[plotKey(FAR.x, FAR.y)]?.watered === false)

  // Holding the hoe over the run lifts nothing.
  await walkTo(page, COLUMN - 1, 5)
  await face(page, 'down')
  await press(page, 'Digit1')
  await page.keyboard.down('Space') // fresh press: tills (29,6), beside the run
  await page.keyboard.down('ArrowRight')
  await waitUntil(async () => claimedTile(await farm(page, 'player')).x === COLUMN, { timeoutMs: 5000, everyMs: 10, what: 'column 30' })
  await page.keyboard.up('ArrowRight')
  await page.keyboard.down('ArrowDown')
  await waitUntil(async () => claimedTile(await farm(page, 'player')).y === 8, { timeoutMs: 8000, everyMs: 10, what: 'row 8' })
  await page.keyboard.up('ArrowDown')
  await sleep(400)
  await page.keyboard.up('Space')
  await sleep(200)
  check('a held hoe walked down the run and lifted no channel', (await channelTiles(page)).length === 4, JSON.stringify(await channelTiles(page)))

  // Sleep: plots beside the run are watered, the far one is not.
  const summary = await nextDay(page)
  const after = (await state(page)).plots
  check('next morning the plot beside the run is watered and the far plot is dry', after[plotKey(NEAR.x, NEAR.y)]?.watered === true && after[plotKey(FAR.x, FAR.y)]?.watered === false, JSON.stringify([after[plotKey(NEAR.x, NEAR.y)], after[plotKey(FAR.x, FAR.y)]]))
  check('the tile the held hoe tilled beside the run is watered too', after[plotKey(COLUMN - 1, 6)]?.watered === true)
  check('the summary is for a clear day with no frost note', /Clear today/.test(summary) && !/frozen/.test(summary), summary.replace(/\n/g, ' | ').slice(0, 300))
  await walkTo(page, COLUMN - 2, NEAR.y)
  await sleep(300)
  await shot(page, '1280x720-morning-watered')
  await page.setViewportSize(NARROW)
  await sleep(300)
  await shot(page, '800x700-morning-watered')
  await page.setViewportSize(WIDE)
  await sleep(300)

  // A fresh press lifts: (30,7) is cut, so (30,8) behind it goes dry.
  await standWest(page, 7)
  await press(page, 'Digit1')
  check('the hint says Lift channel', /Lift channel/.test(await hint(page)), await hint(page))
  const energy1 = (await farm(page, 'player')).energy
  await press(page, 'Space')
  await sleep(300)
  check('a press lifts one channel, back into the bag, for 2 energy', (await channelTiles(page)).length === 3 && (await bagCount(page, 'channel')) === 1 && (await farm(page, 'player')).energy === energy1 - 2)
  check('cutting the run dries what is behind the cut', (await kindOf(page, COLUMN, 6)) === 'wet' && (await kindOf(page, COLUMN, 8)) === 'dry', JSON.stringify([await bedColour(page, COLUMN, 6), await bedColour(page, COLUMN, 8)]))
  await shot(page, '1280x720-lifted')

  // The guide.
  await press(page, 'Escape')
  await waitOverlay(page, 'pause')
  await dialog(page).getByRole('button', { name: 'How to play' }).click()
  await openTopics(page)
  const heading = dialog(page).getByRole('heading', { name: 'Water channels' })
  await heading.evaluate((el) => el.scrollIntoView())
  check('How to play has a Water channels section with the frost line', /fed/.test(await dialog(page).innerText()) && /frozen/.test(await dialog(page).innerText()))
  await shot(page, '1280x720-guide')
  await press(page, 'Escape')
  await press(page, 'Escape')
  await waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'resumed' })

  // Frost: move the save to winter day 1, so that the next morning (index 22) is frost.
  await press(page, 'Escape')
  await waitOverlay(page, 'pause')
  await dialog(page).getByRole('button', { name: 'Save and quit' }).click()
  await waitUntil(async () => (await farm(page, 'screen')) === 'menu', { what: 'menu' })
  await page.evaluate(() => {
    const save = JSON.parse(localStorage.getItem('farm.save'))
    save.season = 'winter'
    save.day = 1
    localStorage.setItem('farm.save', JSON.stringify(save))
  })
  await page.reload()
  await menuReady(page)
  await page.getByRole('button', { name: /^Continue/ }).click()
  await inPlay(page)
  const note = await nextDay(page)
  check('the frost summary says the channels are frozen', /Frost today\. Channels are frozen and water nothing\./.test(note), note.replace(/\n/g, ' | ').slice(0, 300))
  const frozen = (await state(page)).plots
  check('on frost the plots beside fed channels stay dry', frozen[plotKey(NEAR.x, NEAR.y)]?.watered === false)
  await walkTo(page, COLUMN - 2, NEAR.y)
  await sleep(300)
  check('fed channels are frozen (pale) and the cut one stays dry', (await kindOf(page, COLUMN, 6)) === 'frozen' && (await kindOf(page, COLUMN, 8)) === 'dry', JSON.stringify([await bedColour(page, COLUMN, 6), await bedColour(page, COLUMN, 8)]))
  await shot(page, '1280x720-frost')
  await page.setViewportSize(NARROW)
  await sleep(300)
  await shot(page, '800x700-frost')
  await context.close()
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
  await solo(browser, `http://localhost:${vitePort}`)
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
