// Browser playtest of Tillwick's co-op recap, pennant, pings and purchase notices (specs/farm/almanac.md rules 6, 7, 9.5 to 9.7; AL-AC-29).
// Two players in separate visible pages on a farm two days before the season ends. Starts its own servers on free ports.
// Run: node playtest/farm-recap.mjs [--headed]. Exit 0 = pass. Only the starting save is edited; the rest is real key presses.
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
  standStill,
  tileOf,
  watchErrors,
} from './farm-helpers.mjs'

const FOLDER = 'farm-recap'
const NARROW = { width: 800, height: 700 }
const { check, failed } = createChecks()
const errors = []
const plotKey = (x, y) => String(y * 96 + x)
const shot = (page, name) => shotTo(page, FOLDER, name)
const oneLine = (text) => text.replace(/\s+/g, ' ')
const closed = (page) => waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'overlay closed' })

/** walkTo for two pages: one short tap a step. Two software-rendered pages run at about 12 fps, where letting go of a
 * held key reaches the server later than the 250 ms of a step, so the helpers' walkTo ends one tile too far. */
async function walkTo(page, tx, ty) {
  const at = async () => tileOf(await farm(page, 'player'))
  const axes = (await at()).y < ty ? ['y', 'x', 'y'] : ['x', 'y'] // going down, leave row 4 first
  await standStill(page)
  for (const axis of axes) {
    const goal = axis === 'x' ? tx : ty
    for (let taps = 0, here = (await at())[axis]; here !== goal; here = (await at())[axis], taps++) {
      if (taps > 80) throw new Error(`walkTo(${tx},${ty}) is stuck at (${(await at()).x},${(await at()).y})`)
      await page.keyboard.press(axis === 'x' ? (goal > here ? 'ArrowRight' : 'ArrowLeft') : goal > here ? 'ArrowDown' : 'ArrowUp', { delay: 30 })
      await sleep(400)
      await standStill(page)
    }
  }
}

async function openPage(browser, base, label) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  const page = await context.newPage()
  watchErrors(page, label, errors)
  await page.goto(`${base}/farm/?seed=1`)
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

async function ship(page) {
  await walkTo(page, 21, 5)
  await face(page, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'shipping')
  await dialog(page).getByRole('button', { name: /Ship all/ }).first().click()
  await waitUntil(async () => (await farm(page, 'player')).inventory.every((s) => s === null || s.item !== 'dewbulb'), { what: 'the crops in the bin' })
  await press(page, 'Escape')
  await closed(page)
}

async function goToBed(page, x) {
  await walkTo(page, x, 5)
  await face(page, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'sleep')
  await dialog(page).getByRole('button', { name: 'Sleep' }).click()
}

/** Pixels of one colour in a box of canvas px, read from a screenshot (device scale 1). */
async function countColour(page, box, [r, g, b]) {
  const png = (await page.screenshot()).toString('base64')
  return page.evaluate(async ({ b64, box, rgb }) => {
    const img = new Image()
    img.src = `data:image/png;base64,${b64}`
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.width
    c.height = img.height
    const ctx = c.getContext('2d')
    ctx.drawImage(img, 0, 0)
    const data = ctx.getImageData(Math.round(box.x), Math.round(box.y), Math.round(box.w), Math.round(box.h)).data
    let n = 0
    for (let i = 0; i < data.length; i += 4) if (data[i] === rgb[0] && data[i + 1] === rgb[1] && data[i + 2] === rgb[2]) n++
    return n
  }, { b64: png, box, rgb: [r, g, b] })
}

// Palette roles berry (the pennant) and paper (the marks); both are drawn over weather and night, so the colour is exact.
const PENNANT = [0xa8, 0x34, 0x4a]
const PAPER = [0xf1, 0xe4, 0xc4]
/** The band over a player's head where the plate and the pennant are. */
async function plateBand(page, id) {
  const { zoom, offsetX, offsetY } = await farm(page, 'camera')
  const p = (await farm(page, 'state')).players[id]
  return { x: (p.x * 16 * zoom) / 1000 - offsetX - 60, y: ((p.y * 16) / 1000 - 24) * zoom - offsetY - 22, w: 60, h: 20 } // left of the middle: the pennant stands before the name
}
/** The place of a look mark: the box above the centre of its tile. */
async function markBox(page, tx, ty) {
  const { zoom, offsetX, offsetY } = await farm(page, 'camera')
  return { x: tx * 16 * zoom - offsetX, y: (ty * 16 + 8 - 19) * zoom - offsetY, w: 16 * zoom, h: 19 * zoom }
}

const hasPennant = async (page, id) => (await countColour(page, await plateBand(page, id), PENNANT)) > 15
const hasMark = async (page, tx, ty) => (await countColour(page, await markBox(page, tx, ty), PAPER)) > 100
/** The sheet inside the view and no text cut at its sides. */
const fitsWidth = (page) =>
  page.evaluate(() => {
    const sheet = document.querySelector('[role=dialog]')
    const r = sheet.getBoundingClientRect()
    return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && sheet.scrollWidth <= sheet.clientWidth
  })
/** The rows of one recap table of the summary (pantry.md rule 7.7b), on one line. */
const part = (page, heading) =>
  page.evaluate((h) => document.querySelector(`[role=dialog] table[aria-label="${h}"] tbody`)?.innerText.replace(/\s+/g, ' ').trim() ?? null, heading)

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

  // ---- A farm on day 6 with ripe crops, hosted by Ada; Bo joins ----
  const A = await openPage(browser, base, 'A')
  await A.getByRole('button', { name: 'New farm' }).click()
  await createWithDefaults(A)
  await inPlay(A)
  await press(A, 'Escape')
  await waitOverlay(A, 'pause')
  await dialog(A).getByRole('button', { name: 'Save and quit' }).click()
  await waitUntil(async () => (await farm(A, 'screen')) === 'menu', { what: 'menu' })
  const save = JSON.parse(await A.evaluate(() => localStorage.getItem('farm.save')))
  save.day = 6
  save.players[0].inventory[3] = { item: 'dewbulb', count: 4 }
  for (const x of [8, 9, 10, 18]) save.plots[plotKey(x, 6)] = { watered: false, crop: { kind: 'dewbulb', days: 3, withered: false } }
  await A.evaluate((text) => localStorage.setItem('farm.save', text), JSON.stringify(save))
  await A.reload()
  await ready(A)
  await A.getByRole('button', { name: 'Co-op' }).click()
  await A.getByLabel('Your name').fill('Ada')
  await A.getByRole('button', { name: /^Host my farm/ }).click()
  await inPlay(A)
  await waitUntil(async () => (await farm(A, 'status'))?.roomCode, { what: 'room code' })
  const B = await openPage(browser, base, 'B')
  await B.emulateMedia({ reducedMotion: 'reduce' })
  await B.getByRole('button', { name: 'Co-op' }).click()
  await B.getByLabel('Your name').fill('Bo')
  await B.getByLabel('Room code').fill((await farm(A, 'status')).roomCode)
  await B.getByRole('button', { name: 'Join', exact: true }).click()
  await inPlay(B)
  const a = (await farm(A, 'player')).id
  const b = (await farm(B, 'player')).id

  // ---- Day 6: Ada earns more than Bo ----
  const harvest = async (page, x) => {
    await walkTo(page, x, 5)
    await face(page, 'down')
    await press(page, 'KeyE')
    await waitUntil(async () => (await farm(page, 'state')).plots[plotKey(x, 6)]?.crop == null, { what: `the harvest at ${x}` })
  }
  await walkTo(B, 8, 7) // out of Ada's way: farmers block each other
  await harvest(A, 18)
  await harvest(B, 8)

  // ---- Pings: one each way, then one at a tile out of view ----
  await A.mouse.move(5, 715) // off any tile that matters; the next key clears the hover
  await walkTo(A, 12, 5)
  await face(A, 'right')
  await press(A, 'KeyF')
  await waitUntil(() => hasMark(B, 13, 5), { timeoutMs: 2500, everyMs: 50, what: "Ada's mark on Bo's page" })
  check("Bo sees Ada's look mark on the tile she faces", true)
  check('Ada sees her own mark too', await hasMark(A, 13, 5))
  const still = [await countColour(B, await markBox(B, 13, 5), PAPER), await countColour(B, await markBox(B, 13, 5), PAPER)]
  check('with reduced motion the mark stands still', still[0] === still[1], JSON.stringify(still))
  await shot(B, '1280x720-b-sees-look')
  await waitUntil(async () => !(await hasMark(B, 13, 5)), { timeoutMs: 5000, what: 'the mark to end' })
  check('the mark ends by itself', true)
  const cheerBox = async () => {
    const band = await plateBand(A, b)
    return { x: band.x + 30, y: band.y - 60, w: 60, h: 60 }
  }
  await press(B, 'KeyC')
  await waitUntil(async () => (await countColour(A, await cheerBox(), PAPER)) > 100, { timeoutMs: 2500, everyMs: 50, what: "Bo's cheer on Ada's page" })
  check("Ada sees Bo's cheer above his name", true)
  await shot(A, '1280x720-a-sees-cheer')
  await walkTo(A, 20, 5)
  await sleep(3000)
  await A.mouse.move(1270, 600)
  await press(A, 'KeyF')
  await sleep(300)
  await shot(B, '1280x720-b-mark-at-edge')

  // ---- Notice: Ada buys, Bo is told ----
  await walkTo(A, 14, 5)
  await walkTo(A, 14, 4)
  await face(A, 'up')
  await waitUntil(async () => (await farm(A, 'clock')).hour >= 9, { timeoutMs: 90_000, what: 'the shop to open' })
  await press(A, 'KeyE')
  await waitOverlay(A, 'shop')
  await dialog(A).getByRole('button', { name: /^Buy/ }).first().click()
  const toast = B.getByText(/^Ada bought 1 .+ for \d+ gold\.$/)
  await toast.waitFor({ timeout: 3000 })
  check('Bo is told what Ada bought', true)
  await shot(B, '1280x720-b-notice')
  await press(A, 'Escape')
  await closed(A)
  await walkTo(A, 14, 5)

  await ship(A)
  await walkTo(A, 20, 8) // out of Bo's way
  await ship(B)

  const start = async (page) => {
    await sleep(700) // the button ignores input for 600 ms
    await dialog(page).getByRole('button', { name: /^Start / }).click()
    await closed(page)
  }
  await goToBed(B, 4)
  await goToBed(A, 6)
  await waitOverlay(A, 'summary', 20_000)
  await waitOverlay(B, 'summary', 20_000)
  const day6 = await part(A, "Today's recap")
  check('day 6: Ada is the top earner and Bo has the lightest purse', /^Ada Top earner .*gold Bo Lightest purse .*gold$/.test(day6), day6)
  check('day 6: both pages show the same recap', day6 === (await part(B, "Today's recap")), await part(B, "Today's recap"))
  check('day 6: no season recap yet', (await part(A, 'Spring recap')) === null)
  check('1280x720: the sheet is inside the view', await fitsWidth(A))
  await shot(A, '1280x720-summary')
  await start(A)
  await start(B)
  await sleep(300)
  for (const [page, label] of [[A, 'A'], [B, 'B']]) check(`${label}: the pennant is beside Ada and not beside Bo`, (await hasPennant(page, a)) && !(await hasPennant(page, b)))
  await shot(B, '1280x720-pennant')

  // ---- Day 7, the last of spring: Bo earns, Ada only tills ----
  await harvest(B, 9)
  await harvest(B, 10)
  await ship(B)
  await walkTo(A, 6, 5)
  await face(A, 'down')
  await press(A, 'Digit1')
  await press(A, 'Space')
  await waitUntil(async () => (await farm(A, 'state')).plots[plotKey(6, 6)] !== undefined, { what: 'the tilled tile' })
  await goToBed(A, 4)
  await goToBed(B, 6)
  await waitOverlay(A, 'summary', 20_000)
  await waitOverlay(B, 'summary', 20_000)
  const day7 = await part(B, "Today's recap")
  check('day 7: Bo is the top earner, Ada is named for her tilling', /^Bo Top earner .*Ada Lightest purse Tilled 100 % of the soil 0 gold$/.test(day7), day7)
  const season = await part(B, 'Spring recap')
  check('the season recap has Ada first', /^Ada Top earner .*Bo Lightest purse /.test(season ?? ''), String(season))
  check('both pages show the same day and season recap', day7 === (await part(A, "Today's recap")) && season === (await part(A, 'Spring recap')))
  await A.setViewportSize(NARROW)
  await sleep(300)
  for (const page of [A, B]) {
    const box = await dialog(page).getByRole('button', { name: /^Start / }).boundingBox()
    check(`${page === A ? '800x700' : '1280x720'}: the Start button is in view without a scroll`, box !== null && box.y + box.height <= page.viewportSize().height - 16, JSON.stringify(box))
  }
  check('800x700: the sheet is inside the view', await fitsWidth(A))
  await shot(A, '800x700-summary-season')
  await shot(B, '1280x720-summary-season')
  await start(A)
  await start(B)
  await sleep(300)
  check('the pennant moved to Bo', (await hasPennant(A, b)) && !(await hasPennant(A, a)))
  await press(B, 'KeyC')
  await sleep(300)
  await shot(A, '800x700-cheer-pennant')
  await press(A, 'Escape')
  await waitOverlay(A, 'pause')
  await dialog(A).getByRole('button', { name: 'How to play' }).click()
  await openTopics(A)
  await dialog(A).getByRole('heading', { name: 'Playing together' }).evaluate((el) => el.scrollIntoView({ block: 'start' }))
  await shot(A, '800x700-guide')
  check('How to play explains pings and the recap', /Cheer with C\./.test(await dialog(A).innerText()))
} catch (error) {
  console.error(error)
  check('script ran to the end', false, String(error?.message ?? error))
} finally {
  await browser?.close().catch(() => {})
  await shutdown([vite, farmServer])
}
check('0 console errors and 0 page errors (both players)', errors.length === 0, errors.join(' | '))
console.log(`screenshots: playtest/out/${FOLDER}/`)
console.log(failed() === 0 ? 'RESULT: PASS' : `RESULT: FAIL (${failed()} failed checks)`)
process.exitCode = failed() === 0 ? 0 : 1
