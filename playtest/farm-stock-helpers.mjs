// Shared by the six playtests of the Stock update (specs/farm/stock.md). Builds on farm-helpers.mjs; nothing in src/ imports it.
// Farms come from the DEV `writeFarm` plus edits of the save text; every action under test is a real key press.
import {
  createChecks,
  dialog,
  farm,
  freePort,
  press,
  shotTo,
  shutdown,
  sleep,
  startFarmServer,
  startViteDev,
  waitOverlay,
  waitUntil,
  watchErrors,
} from './farm-helpers.mjs'

export const WIDE = { width: 1280, height: 720 }
export const NARROW = { width: 800, height: 700 }
export const SHOT_SIZES = [{ width: 1440, height: 900 }, NARROW]
export const { check, failed } = createChecks()
const errors = []
let folder = 'farm-stock'

export const shot = (page, name) => shotTo(page, folder, name)

/** Screenshots at 1440x900 and 800x700 (stock.md, after SK-AC-47), then back to 1280x720. */
export async function shots(page, name) {
  for (const size of SHOT_SIZES) {
    await page.setViewportSize(size)
    await sleep(300)
    await shot(page, `${size.width}x${size.height}-${name}`)
  }
  await page.setViewportSize(WIDE)
  await sleep(300)
}

export const state = (page) => farm(page, 'state')
export const me = (page) => farm(page, 'player')
export const bag = async (page) => (await me(page)).inventory
export const total = async (page, item) => (await bag(page)).reduce((n, s) => n + (s?.item === item ? s.count : 0), 0)
export const bodyText = async (page) => (await page.locator('body').innerText()).replace(/\s+/g, ' ')

export const constants = (page, names) =>
  page.evaluate(async (list) => {
    const c = await import('/src/farm/engine/constants.ts')
    return Object.fromEntries(list.map((n) => [n, c[n]]))
  }, names)

export const tileKey = (x, y) => String(y * 96 + x)

export async function menuReady(page) {
  await page.getByRole('heading', { name: 'Tillwick' }).waitFor({ timeout: 30_000 })
  await waitUntil(() => page.evaluate(() => window.__farm !== undefined), { what: 'dev handle' })
}

export async function inPlay(page) {
  await waitUntil(async () => (await farm(page, 'screen')) === 'play' && (await me(page)) !== null, { timeoutMs: 60_000, what: 'play screen' })
  await page.locator('canvas').first().waitFor({ timeout: 15_000 })
  await sleep(500)
}

export async function continueFarm(page) {
  await page.getByRole('button', { name: /^Continue/ }).click()
  await inPlay(page)
}

export async function openMenu(browser, base, label) {
  const context = await browser.newContext({ viewport: WIDE })
  const page = await context.newPage()
  watchErrors(page, label, errors)
  await page.goto(`${base}/farm/`)
  await menuReady(page)
  return page
}

export const readSave = async (page) => JSON.parse(await page.evaluate(() => localStorage.getItem('farm.save')))

/** Menu only: put a save text in this browser and reload, so the menu reads it. */
export async function putSave(page, save) {
  await page.evaluate((text) => localStorage.setItem('farm.save', text), JSON.stringify(save))
  await page.reload()
  await menuReady(page)
}

/** Menu only: `writeFarm(options)`, then `edit` on the save it wrote. */
export async function writeFarm(page, options, edit) {
  if (!(await page.evaluate((o) => window.__farm.writeFarm(o), options))) throw new Error(`writeFarm refused ${JSON.stringify(options)}`)
  const save = await readSave(page)
  edit?.(save)
  await putSave(page, save)
}

/** A new page on a written farm, in play. */
export async function written(browser, base, label, options, edit) {
  const page = await openMenu(browser, base, label)
  await writeFarm(page, options, edit)
  await continueFarm(page)
  return page
}

/** Save as a closing tab does, reload and continue. */
export async function reload(page) {
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await page.reload()
  await menuReady(page)
  await continueFarm(page)
}

/** DEV jump (solo only); walking is what the decor script tests. */
export async function place(page, x, y, facing) {
  if (!(await page.evaluate((a) => window.__farm.place(...a), [x, y, facing]))) throw new Error(`place(${x},${y}) refused`)
  await sleep(150)
}

/** Put an item of the hotbar in hand by its number key. */
export async function hold(page, item) {
  const slot = (await bag(page)).findIndex((s) => s?.item === item)
  if (slot < 0 || slot > 7) throw new Error(`${item} is not on the hotbar: ${JSON.stringify(await bag(page))}`)
  await press(page, `Digit${slot + 1}`)
  await sleep(100)
}

/** Press a key and give the engine and the HUD time. */
export async function act(page, code) {
  await press(page, code)
  await sleep(250)
}

export async function closeSheet(page) {
  await press(page, 'Escape')
  await waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'sheet closed' })
}

/** Open the sleep prompt at the door (solo: jumps there) and sleep; returns the summary's text with its line breaks. */
export async function sleepNight(page) {
  await place(page, 5, 5, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'sleep')
  await dialog(page).getByRole('button', { name: 'Sleep' }).click()
  await waitOverlay(page, 'summary', 15_000)
  const text = await dialog(page).innerText()
  await startDay(page)
  return text
}

export async function startDay(page) {
  await sleep(700) // the summary button ignores input for 600 ms after opening
  await dialog(page).getByRole('button', { name: /^Start (Spring|Summer|Autumn|Winter) \d+$/ }).click()
  await waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'summary closed' })
  await sleep(150)
}

/** The rarity the engine will roll on `tile` at the end of today with this luck factor, worked out before the night. */
export const rollTonight = (page, tile, factor) =>
  page.evaluate(async ([t, f]) => {
    const e = await import('/src/farm/engine/index.ts')
    const { rollRarity } = await import('/src/farm/engine/rarity.ts')
    const s = window.__farm.state
    return rollRarity(s.seed, e.dayIndexOf(s, s.settings), t, e.settingsLuck(s.settings) * f)
  }, [tile, factor])

// ---- The shop's Stock tab, by keyboard (stock.md rule 15.1) ----

const focusedNow = (page) =>
  page.evaluate(() => {
    const a = document.activeElement
    return { role: a?.getAttribute('role'), text: (a?.textContent ?? '').replace(/\s+/g, ' ').trim() }
  })
export const focused = focusedNow

export async function openShop(page) {
  await page.evaluate(() => window.__farm.setTimeScale(100))
  await waitUntil(async () => {
    const { dayMinute } = await farm(page, 'clock')
    return dayMinute >= 541 && dayMinute < 1000
  }, { timeoutMs: 40_000, everyMs: 20, what: 'shop hours' })
  await page.evaluate(() => window.__farm.setTimeScale(1))
  await place(page, 14, 4, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'shop')
}

/** From the open shop to the section index of the Stock tab. */
export async function toIndex(page) {
  // The section index is a tab list too, so look for the one named Goods.
  const onGoods = () => page.evaluate(() => document.activeElement?.closest('[role="tablist"]')?.getAttribute('aria-label') === 'Goods')
  for (let i = 0; i < 20 && !(await onGoods()); i += 1) await press(page, 'Shift+Tab')
  await press(page, 'Home')
  for (let i = 0; i < 8 && (await focusedNow(page)).text !== 'Stock'; i += 1) await press(page, 'ArrowRight')
  if ((await focusedNow(page)).text !== 'Stock') throw new Error('no tab Stock')
  await press(page, 'Tab')
}

/** From the open shop to the first row of a section (Animals, Orchard or Yard). */
export async function toSection(page, section) {
  await toIndex(page)
  await press(page, 'Home')
  for (let i = 0; i < 4 && (await focusedNow(page)).text !== section; i += 1) await press(page, 'ArrowDown')
  if ((await focusedNow(page)).text !== section) throw new Error(`no section ${section}: ${(await focusedNow(page)).text}`)
  await press(page, 'Tab')
}

/** The texts of the open section's rows, picked one by one with Down. */
export async function sectionRows(page, section) {
  await toSection(page, section)
  const rows = [(await focusedNow(page)).text]
  for (let i = 0; i < 12; i += 1) {
    await press(page, 'ArrowDown')
    const next = (await focusedNow(page)).text
    if (next === rows.at(-1)) break
    rows.push(next)
  }
  return rows
}

/** Pick a row and buy `count` of it, keys only. The shop is open. */
export async function buy(page, section, name, count = 1) {
  await toSection(page, section)
  for (let i = 0; i < 12 && !(await focusedNow(page)).text.startsWith(name); i += 1) await press(page, 'ArrowDown')
  if (!(await focusedNow(page)).text.startsWith(name)) throw new Error(`no row ${name} in ${section}`)
  await press(page, 'Enter') // the ticket's first control: the quantity
  if (count !== 1) {
    await page.keyboard.press('Control+A')
    await page.keyboard.type(String(count))
  }
  const button = dialog(page).getByRole('button', { name: /^Buy .*for/ })
  const on = () => button.evaluate((b) => b === document.activeElement)
  for (let i = 0; i < 6 && !(await on()); i += 1) await press(page, 'Tab')
  if (!(await on())) throw new Error(`Tab never reached the Buy button for ${name}`)
  await sleep(700) // the press guard of a fresh ticket
  await act(page, 'Enter')
}

export const insideWindow = (page) =>
  page.evaluate(() => {
    const r = document.querySelector('[role="dialog"]').getBoundingClientRect()
    return r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth
  })

// ---- The run ----

/**
 * Servers, browser, the switch and the RESULT line. `feature` is null for PR 0, which has no switch; else
 * { name: 'pens', constant: 'PENS_ON' }. `launch` is the script's own.
 */
export async function runStock({ name, feature, launch, coop = false, run }) {
  folder = name
  let vite = null
  let server = null
  let browser = null
  let skipped = false
  try {
    const vitePort = await freePort()
    let env = {}
    if (coop) {
      const farmPort = await freePort()
      server = await startFarmServer(farmPort, 1)
      env = { VITE_FARM_URL: `http://localhost:${farmPort}` }
    }
    vite = await startViteDev(vitePort, env)
    browser = await launch()
    const base = `http://localhost:${vitePort}`
    const probe = await openMenu(browser, base, 'probe')
    const switches = await farm(probe, 'switches')
    const on = feature === null || (switches?.[feature.name] ?? (await constants(probe, [feature.constant]))[feature.constant])
    await probe.context().close()
    if (on) await run(browser, base, switches ?? {})
    else {
      skipped = true
      console.log(`SKIP: ${feature.name} is switched off`)
    }
  } catch (error) {
    console.error(error)
    check('script ran to the end', false, String(error?.message ?? error))
  } finally {
    await browser?.close().catch(() => {})
    await shutdown([vite, server])
  }
  check('0 console errors and 0 page errors', errors.length === 0, errors.join(' | '))
  console.log(failed() === 0 ? `RESULT: PASS${skipped ? ' (skipped)' : `, screenshots in playtest/out/${folder}/`}` : `RESULT: FAIL (${failed()} failed checks)`)
  process.exitCode = failed() === 0 ? 0 : 1
}
