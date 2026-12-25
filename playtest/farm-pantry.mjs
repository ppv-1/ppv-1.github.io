// The played week of the Pond and pantry update (specs/farm/pantry.md "Balance model"; PP-AC-33): seven days with ripe crops, fish
// and all 16 machines, printing gold a day from raw goods and from products. Skips until PANTRY_ORDERS_ON, the last switch, is on.
// Run: node playtest/farm-pantry.mjs [--headed]. The farmer jumps to each job (DEV `place`); every action is a key press or click.
// shortcut: the crops are written ripe on day 1 (38 a day), not grown; the fish is one 1-hit catch a day.
import { dialog, launchEdge, press, sleep, waitOverlay, waitUntil } from './farm-helpers.mjs'
import {
  check, closeSheet, constants, hold, me, place, runStock, shots, sleepNight, state, total, written,
} from './farm-stock-helpers.mjs'

const DAYS = 7
const CROP = 'flarecurl'
const PER_DAY = 38
/** `CROPS.flarecurl.growthDays`; checked below. */
const GROWTH_DAYS = 5
const KINDS = ['pulpPress', 'sunRack', 'paddleChurn', 'emberBox']
/** Soil rows 6..20, columns 1..19: plots are used from the row above, so the home trees and the tiles under them are left out. */
const TREES = [[1, 12], [1, 13], [11, 16]]
const SOIL = Array.from({ length: 15 * 19 }, (_, i) => ({ x: 1 + (i % 19), y: 6 + Math.floor(i / 19) }))
  .filter(({ x, y }) => !TREES.some(([tx, ty]) => x === tx && (y === ty || y === ty + 1)))
const spot = (i) => SOIL[i]
/** Rows 22 and 24, every other column, so nothing is walled in. */
const MACHINES = KINDS.flatMap((kind, k) => [0, 1, 2, 3].map((n) => ({ kind, x: 2 + 4 * n + 2 * (k % 2), y: k < 2 ? 22 : 24 })))

async function launch() {
  try {
    return await launchEdge()
  } catch (error) {
    console.log(`Edge not available, using Playwright's Chromium (${String(error.message).split('\n')[0]})`)
    const { chromium } = await import('playwright')
    return chromium.launch({ headless: !process.argv.includes('--headed'), executablePath: process.env.PW_CHROMIUM || undefined })
  }
}

const jump = async (page, x, y, facing) => {
  if (!(await page.evaluate((a) => window.__farm.place(...a), [x, y, facing]))) throw new Error(`place(${x},${y}) refused`)
  await sleep(60)
}
/** Raw and product gold lying in the bin. */
const binSplit = (page) =>
  page.evaluate(async () => {
    const e = await import('/src/farm/engine/index.ts')
    const s = window.__farm.state
    const of = (product) => e.binValue({ ...s, bin: s.bin.filter((stack) => e.isProductId(stack.item) === product) })
    return { raw: of(false), products: of(true) }
  })

async function fishOnce(page) {
  await jump(page, 32, 5, 'up')
  await hold(page, 'withyRod')
  await press(page, 'Space')
  await waitUntil(async () => (await me(page)).line !== null, { what: 'the line to go out' })
  await page.evaluate(() => window.__farm.biteNow())
  await page.waitForFunction(() => window.__farm.fishing?.sinceBiteMs >= 980, null, { polling: 'raf', timeout: 10_000 }) // one ring
  await press(page, 'Space')
  await waitUntil(async () => (await me(page)).line === null, { timeoutMs: 12_000, what: 'the reel' })
}

/** Take out what is done and load one item of what the machine takes. */
async function workMachines(page, takes) {
  for (const { kind, x, y } of MACHINES) {
    await jump(page, x, y - 1, 'down')
    await press(page, 'KeyE')
    const slot = (await me(page)).inventory.findIndex((s) => s !== null && takes[kind].includes(s.item))
    if (slot < 0 || slot > 7) continue
    await press(page, `Digit${slot + 1}`)
    await press(page, 'Space')
  }
}

async function shipAll(page) {
  await place(page, 21, 5, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'shipping')
  // The eggs stay in the bag: the churns need them all week.
  const buttons = dialog(page).getByRole('listitem').filter({ hasNotText: 'Quibbin egg' }).getByRole('button', { name: /^Ship all \d/ })
  // Each click removes its row; wait for that, or the next one can aim at a button that is about to go.
  for (let n = await buttons.count(), i = 0; i < 30 && n > 0; n = await buttons.count(), i += 1) {
    await buttons.first().click()
    await waitUntil(async () => (await buttons.count()) < n, { what: 'the shipped row to go' })
  }
}

async function run(browser, base) {
  const plots = Array.from({ length: PER_DAY * DAYS }, (_, i) => ({ ...spot(i), crop: CROP, days: GROWTH_DAYS }))
  // What the machines take has to be on the hotbar (slots 1 to 8), so the starter kit makes room.
  const page = await written(browser, base, 'week', { seed: 1, overgrowth: 'off', season: 'summer', upgrades: { basket: 1 }, plots, }, (save) => {
    const inventory = Object.values(save.players)[0].inventory
    inventory.fill(null)
    inventory[0] = { item: 'withyRod', count: 1 }
    inventory[1] = { item: 'quibbinEgg', count: 28 }
    for (const { kind, x, y } of MACHINES) save.machines[String(y * 96 + x)] = { kind, load: null }
  })
  const { CROPS, FISH } = await constants(page, ['CROPS', 'FISH'])
  const takes = { pulpPress: [CROP], sunRack: [CROP], paddleChurn: ['quibbinEgg'], emberBox: Object.keys(FISH) }
  check('the written crops are ripe', plots.length === PER_DAY * DAYS && CROPS[CROP].growthDays === GROWTH_DAYS, String(CROPS[CROP].growthDays))
  const sum = { raw: 0, products: 0 }
  for (let day = 1; day <= DAYS; day += 1) {
    for (let i = (day - 1) * PER_DAY; i < day * PER_DAY; i += 1) {
      const { x, y } = spot(i)
      await jump(page, x, y - 1, 'down')
      await press(page, 'KeyE')
    }
    await fishOnce(page)
    await workMachines(page, takes)
    const eggs = await total(page, 'quibbinEgg')
    await shipAll(page)
    const split = await binSplit(page)
    await closeSheet(page)
    sum.raw += split.raw
    sum.products += split.products
    console.log(`day ${day}: raw ${split.raw} gold, products ${split.products} gold (eggs in the bag ${eggs}, gold ${(await state(page)).gold})`)
    if (day === 2) await shots(page, 'machines')
    if (day < DAYS) await sleepNight(page)
  }
  console.log(`week: raw ${sum.raw} gold (${Math.round(sum.raw / DAYS)} a day), products ${sum.products} gold (${Math.round(sum.products / DAYS)} a day)`)
  check('all 16 machines stand', Object.keys((await state(page)).machines).length === 16)
  check('machines made and sold products', sum.products > 0)
  check('raw goods earn more than products', sum.raw > sum.products, JSON.stringify(sum))
  await page.context().close()
}

await runStock({ name: 'farm-pantry', feature: { name: 'pantry', constant: 'PANTRY_ORDERS_ON' }, launch, run })
