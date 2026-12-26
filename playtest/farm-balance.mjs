// Plays the first spring of the paper model (specs/farm/clearing.md, Risks; CL-AC-44) on a fixed seed and prints what
// came of each day beside the model. It reports: a difference from the model is not a failure.
// Run: node playtest/farm-balance.mjs [--headed]. The farmer jumps to each job (DEV `place`), so walking costs no time;
// every action is a real key press, and the clock is skipped with `setTimeScale`.
// shortcut: no replanting after the first harvest; add it if the price pass needs a second crop.
import {
  createChecks,
  createWithDefaults,
  dialog,
  farm,
  freePort,
  launchEdge,
  press,
  shotTo,
  shutdown,
  sleep,
  startViteDev,
  waitOverlay,
  waitUntil,
  watchErrors,
} from './farm-helpers.mjs'

const FOLDER = 'farm-balance'
const SEED = 1
const SPRING_DAYS = 7
const PLOTS = 9
const PLOT_Y = 6
const PLOT_X = 8
const RIPE_DAY = 4
/** What the two level 2 tools need together; wood first, as the model does. */
const WANT = [['log', 'wood', 20], ['weed', 'fibre', 10], ['rock', 'stone', 10]]
const MODEL = [
  '63 energy for 9 seeds, 87 left: about 43 hits',
  'water 18, about 80 hits on days 2 and 3',
  'materials for both level 2 tools are there',
  '9 dewbulbs ship for 450 gold',
  '250 gold buys one level 2 tool, or seeds',
  'level 2 competes with seeds and orders',
  'one tool in spring, the second in early summer',
]
const { check, failed } = createChecks()
const errors = []

async function launch() {
  try {
    return { browser: await launchEdge(), name: 'msedge' }
  } catch (error) {
    console.log(`Edge not available, using Playwright's Chromium (${String(error.message).split('\n')[0]})`)
    const { chromium } = await import('playwright')
    return { browser: await chromium.launch({ headless: !process.argv.includes('--headed'), executablePath: process.env.PW_CHROMIUM || undefined }), name: 'chromium' }
  }
}

const state = (page) => farm(page, 'state')
const me = (page) => farm(page, 'player')
const total = (slots, item) => slots.reduce((n, s) => n + (s?.item === item ? s.count : 0), 0)
const slotOf = async (page, item) => (await me(page)).inventory.findIndex((s) => s?.item === item)
const select = async (page, item) => press(page, `Digit${(await slotOf(page, item)) + 1}`)
const place = async (page, x, y, facing) => {
  if (!(await page.evaluate((a) => window.__farm.place(...a), [x, y, facing]))) throw new Error(`place(${x},${y}) refused`)
  await sleep(80)
}
async function closeSheet(page) {
  await press(page, 'Escape')
  await waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'sheet closed' })
}
async function activate(page, locator) {
  await locator.focus()
  await sleep(700) // the shop's press guard
  await press(page, 'Enter')
  await sleep(250)
}

/** Till and plant on day 1, water while unripe, harvest when ripe. */
async function farmWork(page, day) {
  for (let i = 0; i < PLOTS && day <= RIPE_DAY; i += 1) {
    await place(page, PLOT_X + i, PLOT_Y - 1, 'down')
    if (day === RIPE_DAY) await press(page, 'KeyE')
    else {
      if (day === 1) {
        await select(page, 'hoe')
        await press(page, 'Space')
        await select(page, 'dewbulbSeed')
        await press(page, 'Space')
      }
      await select(page, 'wateringCan')
      await press(page, 'Space')
    }
  }
}

/** Spend the day's energy on objects, by what the tools still need. Returns the hits made. */
async function clearLand(page, turn) {
  let hits = 0
  for (;;) {
    const player = await me(page)
    if (player.energy < 2) return hits
    const short = WANT.find(([, material, n]) => total(player.inventory, material) < n)
    const kind = short?.[0] ?? WANT[turn++ % WANT.length][0]
    const object = await page.evaluate((k) => window.__farm.nearestObject(k), kind)
    if (object?.stand == null) return hits
    await place(page, object.stand.x, object.stand.y, object.stand.facing)
    await select(page, kind === 'rock' ? 'rubblemaul' : 'tanglehook')
    for (let i = 0; i < object.hp && (await me(page)).energy >= 2; i += 1) {
      const before = (await me(page)).energy
      await press(page, 'Space')
      if ((await me(page)).energy === before) throw new Error(`a hit on the ${kind} at (${object.x},${object.y}) did nothing`)
      hits += 1
    }
  }
}

async function ship(page) {
  await place(page, 21, 5, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'shipping')
  const buttons = dialog(page).getByRole('button', { name: /^Ship all \d/ })
  while ((await buttons.count()) > 0) {
    const left = await buttons.count()
    await activate(page, buttons.first())
    if ((await buttons.count()) >= left) throw new Error('Ship all shipped nothing')
  }
  await closeSheet(page)
}

/** Buy every level 2 clearing tool that gold and materials allow. */
async function shop(page) {
  await page.evaluate(() => window.__farm.setTimeScale(100))
  await waitUntil(async () => (await farm(page, 'clock')).dayMinute >= 541, { timeoutMs: 30_000, everyMs: 20, what: 'shop hours' })
  await page.evaluate(() => window.__farm.setTimeScale(1))
  const { gold, upgrades } = await state(page)
  const inventory = (await me(page)).inventory
  const can = (line, other) => upgrades[line] === 1 && gold >= 250 && total(inventory, 'wood') >= 10 && total(inventory, other) >= 10
  if (!can('tanglehook', 'fibre') && !can('rubblemaul', 'stone')) return
  await place(page, 14, 4, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'shop')
  // With storage on the shop has tabs and tiles; without it, one sheet with a button for each line.
  const tab = dialog(page).getByRole('tab', { name: 'Upgrades' })
  for (const [line, name, material] of [['tanglehook', 'Tanglehook', 'fibre'], ['rubblemaul', 'Rubblemaul', 'stone']]) {
    const now = await state(page)
    const bag = (await me(page)).inventory
    if (now.upgrades[line] !== 1 || now.gold < 250 || total(bag, 'wood') < 10 || total(bag, material) < 10) continue
    if ((await tab.count()) > 0) {
      await tab.click()
      await dialog(page).getByText(name, { exact: true }).first().click()
      await activate(page, dialog(page).getByRole('button', { name: /^Upgrade for/ }))
    } else await activate(page, dialog(page).getByRole('button', { name: new RegExp(`^Upgrade ${name}`) }))
    check(`bought ${name} level 2`, (await state(page)).upgrades[line] === 2)
  }
  await closeSheet(page)
}

async function sleepIn(page) {
  await place(page, 5, 5, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'sleep')
  await dialog(page).getByRole('button', { name: 'Sleep' }).click()
  await waitOverlay(page, 'summary', 15_000)
  await sleep(700)
  await dialog(page).getByRole('button', { name: /^Start / }).click()
  await waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'summary closed' })
  await sleep(150)
}

async function spring(page, base) {
  await page.goto(`${base}/farm/?seed=${SEED}`)
  await page.getByRole('heading', { name: 'Tillwick' }).waitFor({ timeout: 30_000 })
  await page.getByRole('button', { name: 'New farm' }).click()
  await createWithDefaults(page)
  await waitUntil(async () => (await farm(page, 'screen')) === 'play' && (await me(page)) !== null, { timeoutMs: 60_000, what: 'play screen' })
  await sleep(500)

  const rows = []
  for (let day = 1; day <= SPRING_DAYS; day += 1) {
    const start = { gold: (await state(page)).gold, energy: (await me(page)).energy }
    await farmWork(page, day)
    if (day === RIPE_DAY) await ship(page)
    const hits = await clearLand(page, day)
    // Sleeping pays the bin, so what the harvest earned can be spent the next morning, before the next night.
    const spent = start.energy - (await me(page)).energy
    if (day > RIPE_DAY) await shop(page)
    const player = await me(page)
    const now = await state(page)
    rows.push({
      day,
      goldMorning: start.gold,
      goldNight: now.gold,
      energySpent: spent,
      hits,
      wood: total(player.inventory, 'wood'),
      fibre: total(player.inventory, 'fibre'),
      stone: total(player.inventory, 'stone'),
      hook: now.upgrades.tanglehook,
      maul: now.upgrades.rubblemaul,
      model: MODEL[day - 1],
    })
    console.log(JSON.stringify(rows.at(-1)))
    await sleepIn(page)
  }
  console.table(rows)
  const { upgrades, season } = await state(page)
  await shotTo(page, FOLDER, 'summer-1')
  check('spring was played to the end', season === 'summer', season)
  check('a level 2 clearing tool is owned before summer', upgrades.tanglehook >= 2 || upgrades.rubblemaul >= 2, JSON.stringify(upgrades))
}

let vite = null
let browser = null
let skipped = false
try {
  const vitePort = await freePort()
  vite = await startViteDev(vitePort)
  browser = (await launch()).browser
  const base = `http://localhost:${vitePort}`
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage()
  watchErrors(page, 'balance', errors)
  await page.goto(`${base}/farm/`)
  await waitUntil(() => page.evaluate(() => window.__farm !== undefined), { what: 'dev handle' })
  const switches = await farm(page, 'switches')
  if (switches === null) throw new Error('the DEV handle has no switches')
  if (!switches.clearingTools || !switches.overgrowth) {
    skipped = true
    console.log(`SKIP: ${switches.clearingTools ? 'overgrowth' : 'clearing tools'} is switched off`)
  } else await spring(page, base)
} catch (error) {
  console.error(error)
  check('script ran to the end', false, String(error?.message ?? error))
} finally {
  await browser?.close().catch(() => {})
  await shutdown([vite])
}
check('0 console errors and 0 page errors', errors.length === 0, errors.join(' | '))
console.log(failed() === 0 ? `RESULT: PASS${skipped ? ' (skipped)' : ''}` : `RESULT: FAIL (${failed()} failed checks)`)
process.exitCode = failed() === 0 ? 0 : 1
