// Browser playtest of Tillwick's storage chest, bag sort, Ship all produce and the shop's tabs (specs/farm/clearing.md
// rules 6, 7, 10.4 to 10.6; CL-AC-34, 55, 56). Starts its own servers. Run: node playtest/farm-storage.mjs [--headed].
// The farm is written by the DEV handle (writeFarm, place); every action under test is a real key press or click.
// shortcut: the chest trays are found as the first and last 24 buttons of the sheet besides Close; give them roles if that moves.
import {
  createChecks,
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

const FOLDER = 'farm-storage'
const WIDE = { width: 1280, height: 720 }
const NARROW = { width: 800, height: 700 }
const SEED = 2097
const GOLD = 3000
const TRAY = 24
const COLS = 8
// Rows 1 to 10 grow nothing, so these tiles are bare on every seed.
const STAND = { x: 10, y: 7 }
const CHEST = { x: 10, y: 8 }
const TOOLS = new Set(['hoe', 'wateringCan', 'tanglehook', 'rubblemaul'])
const { check, failed } = createChecks()
const errors = []
const shot = (page, name) => shotTo(page, FOLDER, name)

async function launch() {
  try {
    return { browser: await launchEdge(), name: 'msedge' }
  } catch (error) {
    console.log(`Edge not available, using Playwright's Chromium (${String(error.message).split('\n')[0]})`)
    const { chromium } = await import('playwright')
    return { browser: await chromium.launch({ headless: !process.argv.includes('--headed'), executablePath: process.env.PW_CHROMIUM || undefined }), name: 'chromium' }
  }
}

async function menuReady(page) {
  await page.getByRole('heading', { name: 'Tillwick' }).waitFor({ timeout: 30_000 })
  await waitUntil(() => page.evaluate(() => window.__farm !== undefined), { what: 'dev handle' })
}

async function inPlay(page) {
  await waitUntil(async () => (await farm(page, 'screen')) === 'play' && (await farm(page, 'player')) !== null, { timeoutMs: 60_000, what: 'play screen' })
  await page.locator('canvas').first().waitFor({ timeout: 15_000 })
  await sleep(500)
}

async function openPage(browser, base, label, storage = {}) {
  const context = await browser.newContext({ viewport: WIDE })
  const page = await context.newPage()
  watchErrors(page, label, errors)
  await page.goto(`${base}/farm/`)
  if (Object.keys(storage).length > 0) {
    await page.evaluate((all) => Object.entries(all).forEach(([k, v]) => localStorage.setItem(k, v)), storage)
    await page.reload()
  }
  await menuReady(page)
  return page
}

const state = (page) => farm(page, 'state')
const bag = async (page) => (await farm(page, 'player')).inventory
const chestKey = async (page) => {
  const { MAP_W } = await page.evaluate(async () => ({ MAP_W: (await import('/src/farm/engine/constants.ts')).MAP_W }))
  return String(CHEST.y * MAP_W + CHEST.x)
}
const total = (slots, item) => slots.reduce((n, s) => n + (s?.item === item ? s.count : 0), 0)
const slotOf = async (page, item) => (await bag(page)).findIndex((s) => s?.item === item)
const bodyText = (page) => page.locator('body').innerText()
const place = async (page, x, y, facing) => {
  if (!(await page.evaluate((a) => window.__farm.place(...a), [x, y, facing]))) throw new Error(`place(${x},${y}) refused`)
  await sleep(150)
}
async function closeSheet(page) {
  await press(page, 'Escape')
  await waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'sheet closed' })
}

/** No sheet or card scrolls and the dialog is inside the window. */
const fits = (page) => page.evaluate(() => {
  const d = document.querySelector('[role="dialog"]')
  const r = d.getBoundingClientRect()
  const scrolls = [d, ...d.querySelectorAll('*')].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 1)
  return { inside: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth, scrolls: scrolls.map((e) => e.className) }
})
const fitCheck = async (page, name) => {
  const f = await fits(page)
  check(name, f.inside && f.scrolls.length === 0, JSON.stringify(f))
}

/** Where focus is in the chest sheet: `chest` or `bag` with its slot, or the focused control's name. */
const where = (page) => page.evaluate((n) => {
  const buttons = [...document.querySelectorAll('[role="dialog"] button')].filter((b) => b.textContent.trim() !== 'Close')
  const a = document.activeElement
  const chest = buttons.slice(0, n).indexOf(a)
  if (chest >= 0) return { tray: 'chest', slot: chest }
  const own = buttons.slice(-n).indexOf(a)
  if (own >= 0) return { tray: 'bag', slot: own }
  return { tray: 'other', name: (a?.getAttribute('aria-label') ?? a?.textContent ?? '').trim() }
}, TRAY)

/** Arrow keys only: cross the trays with Up and Down, then move by row and column. */
async function goTo(page, tray, slot) {
  for (let i = 0; i < 20; i += 1) {
    const at = await where(page)
    if (at.tray === tray && at.slot === slot) return
    if (at.tray === 'other') throw new Error(`focus left the trays: ${at.name}`)
    if (at.tray !== tray) await press(page, tray === 'bag' ? 'ArrowDown' : 'ArrowUp')
    else if (Math.floor(at.slot / COLS) !== Math.floor(slot / COLS)) await press(page, at.slot < slot ? 'ArrowDown' : 'ArrowUp')
    else await press(page, at.slot < slot ? 'ArrowRight' : 'ArrowLeft')
  }
  throw new Error(`arrow keys never reached ${tray} slot ${slot}`)
}

async function openChest(page) {
  await press(page, 'KeyE')
  await waitOverlay(page, 'chest')
}

/** The chest by keyboard: a whole stack in with Enter twice, part of a stack out with the quantity field. */
async function keyboardMoves(page, size, item, take) {
  const key = await chestKey(page)
  const chest = async () => (await state(page)).chests[key]
  await openChest(page)
  const heads = await dialog(page).locator('h3').allInnerTexts()
  const tops = await dialog(page).evaluate((d) => [...d.querySelectorAll('h3')].map((h) => h.getBoundingClientRect().top))
  check(`${size}: the trays are stacked, Chest above Bag`, /^Chest/.test(heads[0] ?? '') && /^Bag/.test(heads[1] ?? '') && tops[0] < tops[1], JSON.stringify({ heads, tops }))
  await fitCheck(page, `${size}: the chest sheet does not scroll`)
  await shot(page, `${size}-chest-open`)

  const from = await slotOf(page, item)
  const count = total(await bag(page), item)
  await goTo(page, 'bag', from)
  await press(page, 'Enter')
  const button = await where(page)
  check(`${size}: a pick puts focus on the Store button`, button.tray === 'other' && button.name === `Store ${count}`, JSON.stringify(button))
  await press(page, 'Enter')
  await sleep(200)
  const back = await where(page)
  check(`${size}: Enter twice moves the whole stack`, total(await chest(), item) === count && total(await bag(page), item) === 0, JSON.stringify([await chest(), await bag(page)]))
  check(`${size}: focus returns to the slot the stack came from`, back.tray === 'bag' && back.slot === from, JSON.stringify(back))

  // Down and Up cross between the trays in the same column.
  await goTo(page, 'bag', from % COLS)
  await press(page, 'ArrowUp')
  const up = await where(page)
  check(`${size}: Up from the bag's first row is the chest's last row, same column`, up.tray === 'chest' && up.slot === TRAY - COLS + (from % COLS), JSON.stringify(up))
  await press(page, 'ArrowDown')
  const down = await where(page)
  check(`${size}: Down goes back`, down.tray === 'bag' && down.slot === from % COLS, JSON.stringify(down))

  const inChest = (await chest()).findIndex((s) => s?.item === item)
  await goTo(page, 'chest', inChest)
  await press(page, 'Enter')
  // Rule 10.4h: quantity then button. The quantity field is "-", the number, "+", so the number is two back.
  await press(page, 'Shift+Tab')
  await press(page, 'Shift+Tab')
  await page.keyboard.press('Control+A')
  await page.keyboard.type(String(take))
  await press(page, 'Tab')
  await press(page, 'Tab')
  const takeButton = await where(page)
  check(`${size}: the quantity sets the Take button`, takeButton.name === `Take ${take}`, JSON.stringify(takeButton))
  await press(page, 'Enter')
  await sleep(200)
  check(`${size}: part of the stack is taken`, total(await chest(), item) === count - take && total(await bag(page), item) === take, JSON.stringify([await chest(), await bag(page)]))
  await shot(page, `${size}-chest-moved`)

  // Escape puts a pick back, then closes. A held Enter is not the second press.
  const before = JSON.stringify([await chest(), await bag(page)])
  await goTo(page, 'chest', inChest)
  await press(page, 'Enter')
  await press(page, 'Escape')
  const afterEsc = await where(page)
  check(`${size}: Escape puts the pick back`, (await farm(page, 'overlay')) === 'chest' && afterEsc.tray === 'chest' && afterEsc.slot === inChest, JSON.stringify(afterEsc))
  await page.keyboard.down('Enter')
  await sleep(300)
  await page.keyboard.down('Enter') // a repeat
  await sleep(200)
  await page.keyboard.up('Enter')
  check(`${size}: a held Enter moves nothing`, JSON.stringify([await chest(), await bag(page)]) === before)
  await press(page, 'Escape') // the pick
  await closeSheet(page)
}

async function shop(page) {
  await page.evaluate(() => window.__farm.setTimeScale(100))
  await waitUntil(async () => (await farm(page, 'clock')).dayMinute >= 541, { timeoutMs: 30_000, everyMs: 20, what: 'shop hours' })
  await page.evaluate(() => window.__farm.setTimeScale(1))
  await place(page, 14, 4, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'shop')
}

const focused = (page) => page.evaluate(() => {
  const a = document.activeElement
  return { role: a?.getAttribute('role'), selected: a?.getAttribute('aria-selected'), text: (a?.textContent ?? '').trim() }
})

/** From the open shop: go to a tab by keys, pick its first tile, press the ticket's button. */
async function buyByKeys(page, tab, buttonName) {
  for (let i = 0; i < 12 && (await focused(page)).role !== 'tab'; i += 1) await press(page, 'Shift+Tab')
  await press(page, 'Home')
  for (let i = 0; i < 8 && (await focused(page)).text !== tab; i += 1) await press(page, 'ArrowRight')
  if ((await focused(page)).text !== tab) throw new Error(`no tab ${tab}`)
  await press(page, 'Tab') // the goods
  await press(page, 'Enter') // the ticket's first control
  const button = dialog(page).getByRole('button', { name: buttonName })
  for (let i = 0; i < 6 && !(await button.evaluate((b) => b === document.activeElement)); i += 1) await press(page, 'Tab')
  if (!(await button.evaluate((b) => b === document.activeElement))) throw new Error(`Tab never reached ${buttonName}`)
  await sleep(700) // the press guard of a fresh ticket
  await press(page, 'Enter')
  await sleep(300)
}

async function shopChecks(page) {
  await shop(page)
  check('the shop is titled "Farm supplies"', (await dialog(page).getByRole('heading', { name: 'Farm supplies' }).count()) === 1)
  const tabs = (await dialog(page).getByRole('tablist').getByRole('tab').allInnerTexts()).map((t) => t.trim())
  // clearing.md rule 10.6c: the later updates added Stock and Pond and pantry before Upgrades (stock.md 15.1a, pantry.md rule 7).
  check('the tabs are Seeds, Packs, Storage, Stock, Pond and pantry, Upgrades', JSON.stringify(tabs) === '["Seeds","Packs","Storage","Stock","Pond and pantry","Upgrades"]', JSON.stringify(tabs))
  for (let i = 0; i < 12 && (await focused(page)).role !== 'tab'; i += 1) await press(page, 'Shift+Tab')
  const at = async () => (await focused(page)).text
  await press(page, 'Home')
  const home = await at()
  await press(page, 'ArrowLeft')
  const wrapped = await at()
  await press(page, 'ArrowRight')
  const again = await at()
  await press(page, 'End')
  const end = await focused(page)
  check('tab keys: Home, End, Left and Right wrap, focus stays on the chosen tab', home === 'Seeds' && wrapped === 'Upgrades' && again === 'Seeds' && end.text === 'Upgrades' && end.selected === 'true', JSON.stringify([home, wrapped, again, end]))
  for (const size of [WIDE, NARROW]) {
    await page.setViewportSize(size)
    await sleep(250)
    await press(page, 'Home')
    for (const tab of tabs) {
      await fitCheck(page, `${size.width}x${size.height}: the ${tab} tab does not scroll`)
      await shot(page, `${size.width}x${size.height}-shop-${tab.toLowerCase()}`)
      await press(page, 'ArrowRight')
    }
  }
  await page.setViewportSize(WIDE)
  await sleep(250)

  const before = await state(page)
  const chests = total(await bag(page), 'chest')
  await buyByKeys(page, 'Storage', /^Buy 1 for/)
  const after = await state(page)
  check('a chest is bought by keyboard with gold and materials', total(await bag(page), 'chest') === chests + 1 && after.gold === before.gold - 100 && total(await bag(page), 'wood') === 0 && total(await bag(page), 'fibre') === 0, `${before.gold} -> ${after.gold}, ${JSON.stringify(await bag(page))}`)
  const levels = (s) => Object.values(s.upgrades).reduce((a, b) => a + b, 0)
  await buyByKeys(page, 'Upgrades', /^Upgrade for/)
  check('an upgrade is bought by keyboard alone', levels(await state(page)) === levels(after) + 1, JSON.stringify((await state(page)).upgrades))
  await closeSheet(page)
}

async function solo(browser, base) {
  const page = await openPage(browser, base, 'solo')
  const written = await page.evaluate((o) => window.__farm.writeFarm(o), {
    seed: SEED,
    gold: GOLD,
    // Exactly one chest's materials first, so buying frees their two slots; the rest is for the chest and Sort.
    bag: [
      { item: 'wood', count: 10 }, { item: 'fibre', count: 5 }, { item: 'chest', count: 2 }, { item: 'dewbulb', count: 12 }, { item: 'sunpod', count: 8 },
      { item: 'stone', count: 5 }, { item: 'sunpodSeed', count: 3 }, { item: 'stone', count: 7 },
    ],
  })
  check('writeFarm made the farm', written === true)
  await page.reload()
  await menuReady(page)
  await page.getByRole('button', { name: /^Continue/ }).click()
  await inPlay(page)

  await shopChecks(page)

  // Place the chest.
  await place(page, STAND.x, STAND.y, 'down')
  await press(page, `Digit${(await slotOf(page, 'chest')) + 1}`)
  await press(page, 'Space')
  await sleep(200)
  const key = await chestKey(page)
  check('Use with a chest places it', (await state(page)).chests[key] !== undefined, await bodyText(page))
  await shot(page, '1280x720-placed')

  // (1,1) lies behind (1,2): rule 6.8e. On the 96x64 map (2,2) is the house wall, so stand below the target.
  const count = total(await bag(page), 'chest')
  await place(page, 1, 3, 'up')
  await press(page, 'Space')
  await sleep(300)
  check('a chest that would cut off a tile is refused', Object.keys((await state(page)).chests).length === 1 && total(await bag(page), 'chest') === count && /close off part of the farm/.test(await bodyText(page)))

  // Both ways by keyboard at both sizes.
  await place(page, STAND.x, STAND.y, 'down')
  await keyboardMoves(page, '1280x720', 'dewbulb', 5)
  await page.setViewportSize(NARROW)
  await sleep(300)
  await keyboardMoves(page, '800x700', 'sunpod', 3)
  await page.setViewportSize(WIDE)
  await sleep(300)

  // By pointer, and tools stay with you. The trays' buttons are counted as in `where`.
  await openChest(page)
  const all = dialog(page).locator('button').filter({ hasNotText: /^Close$/ })
  const own = async (i) => all.nth((await all.count()) - TRAY + i)
  const seeds = await slotOf(page, 'sunpodSeed')
  await (await own(seeds)).click()
  await dialog(page).getByRole('button', { name: /^Store 3$/ }).click()
  await sleep(200)
  check('pointer: a stack goes into the chest', total((await state(page)).chests[key], 'sunpodSeed') === 3 && total(await bag(page), 'sunpodSeed') === 0)
  const stored = (await state(page)).chests[key].findIndex((s) => s?.item === 'sunpodSeed')
  await all.nth(stored).click()
  await dialog(page).getByRole('button', { name: /^Take 3$/ }).click()
  await sleep(200)
  check('pointer: a stack comes back to the bag', total((await state(page)).chests[key], 'sunpodSeed') === 0 && total(await bag(page), 'sunpodSeed') === 3)
  const hoe = await slotOf(page, 'hoe')
  const held = JSON.stringify((await state(page)).chests[key])
  await (await own(hoe)).click({ force: true }) // aria-disabled
  await sleep(200)
  check('tools cannot be stored', /Tools stay with you\./.test(await dialog(page).innerText()) && (await dialog(page).getByRole('button', { name: /^Store/ }).count()) === 0 && JSON.stringify((await state(page)).chests[key]) === held)
  await closeSheet(page)

  // A chest with something in it stays.
  await press(page, `Digit${hoe + 1}`)
  await press(page, 'Space')
  await sleep(300)
  check('a non-empty chest cannot be lifted', (await state(page)).chests[key] !== undefined && /Empty the chest before you lift it\./.test(await bodyText(page)))

  // Sort.
  const unsorted = await bag(page)
  await press(page, 'KeyI')
  await waitOverlay(page, 'inventory')
  await dialog(page).getByRole('button', { name: 'Sort', exact: true }).focus()
  await press(page, 'Enter')
  await sleep(300)
  const sorted = await bag(page)
  const rest = sorted.slice(COLS)
  const filled = rest.filter(Boolean)
  const items = [...new Set(unsorted.filter(Boolean).map((s) => s.item))]
  check('Sort leaves the hotbar and every total', JSON.stringify(sorted.slice(0, COLS)) === JSON.stringify(unsorted.slice(0, COLS)) && items.every((i) => total(sorted, i) === total(unsorted, i)), JSON.stringify(sorted))
  check('Sort merges stacks and puts empty slots last', rest.slice(0, filled.length).every(Boolean) && new Set(filled.map((s) => `${s.item}/${s.rarity}`)).size === filled.length && filled.every((s) => !TOOLS.has(s.item)), JSON.stringify(rest))
  await shot(page, '1280x720-bag-sorted')
  await closeSheet(page)

  // Ship all produce.
  const carried = total(await bag(page), 'dewbulb') + total(await bag(page), 'sunpod')
  await place(page, 21, 5, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'shipping')
  const shipAll = dialog(page).getByRole('button', { name: 'Ship all produce' })
  await shipAll.focus()
  await press(page, 'Enter')
  await sleep(500)
  const bin = (await state(page)).bin
  const value = await page.evaluate(async () => (await import('/src/farm/engine/index.ts')).binValue(window.__farm.state))
  check('Ship all produce empties the produce into the bin', total(await bag(page), 'dewbulb') === 0 && total(await bag(page), 'sunpod') === 0 && bin.reduce((n, e) => n + e.count, 0) === carried && carried > 0, JSON.stringify(bin))
  check("the sheet shows the bin's value", value > 0 && (await dialog(page).innerText()).includes(`${value} gold`), String(value))
  check('with no produce the button is disabled', await shipAll.evaluate((b) => b.disabled || b.getAttribute('aria-disabled') === 'true'))
  await shot(page, '1280x720-shipped')
  await closeSheet(page)

  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  const storage = await page.evaluate(() => ({ ...localStorage }))
  const chest = JSON.stringify((await state(page)).chests)
  await page.context().close()
  return { storage, chest }
}

async function coop(browser, base, { storage, chest }) {
  const A = await openPage(browser, base, 'host', storage)
  await A.getByRole('button', { name: 'Co-op' }).click()
  await A.getByLabel('Your name').fill('Ada')
  await A.getByRole('button', { name: /^Host my farm/ }).click()
  await inPlay(A)
  await waitUntil(async () => (await farm(A, 'status'))?.roomCode, { what: 'room code' })
  const B = await openPage(browser, base, 'guest')
  await B.getByRole('button', { name: 'Co-op' }).click()
  await B.getByLabel('Your name').fill('Bo')
  await B.getByLabel('Room code').fill((await farm(A, 'status')).roomCode)
  await B.getByRole('button', { name: 'Join', exact: true }).click()
  await inPlay(B)
  check('co-op: the guest has the same chest contents', JSON.stringify((await state(B)).chests) === chest, JSON.stringify((await state(B)).chests))
  await walkTo(B, STAND.x, STAND.y)
  await face(B, 'down')
  await openChest(B)
  check('co-op: the guest opens the chest and sees its stacks', /of 24 slots used/.test(await dialog(B).innerText()) && !/\b0 of 24/.test(await dialog(B).innerText()))
  await shot(B, 'coop-guest-chest')
}

let vite = null
let server = null
let browser = null
let skipped = false
try {
  const farmPort = await freePort()
  const vitePort = await freePort()
  server = await startFarmServer(farmPort, 1)
  vite = await startViteDev(vitePort, { VITE_FARM_URL: `http://localhost:${farmPort}` })
  browser = (await launch()).browser
  const base = `http://localhost:${vitePort}`
  const probe = await openPage(browser, base, 'probe')
  const switches = await farm(probe, 'switches')
  await probe.context().close()
  if (switches === null) throw new Error('the DEV handle has no switches')
  if (!switches.storage) {
    skipped = true
    console.log('SKIP: storage is switched off')
  } else await coop(browser, base, await solo(browser, base))
} catch (error) {
  console.error(error)
  check('script ran to the end', false, String(error?.message ?? error))
} finally {
  await browser?.close().catch(() => {})
  await shutdown([vite, server])
}
check('0 console errors and 0 page errors', errors.length === 0, errors.join(' | '))
console.log(failed() === 0 ? `RESULT: PASS${skipped ? ' (skipped)' : `, screenshots in playtest/out/${FOLDER}/`}` : `RESULT: FAIL (${failed()} failed checks)`)
process.exitCode = failed() === 0 ? 0 : 1
