// Browser playtest of Tillwick's overgrowth (specs/farm/clearing.md rule 3; CL-AC-20, CL-AC-57).
// Starts its own Vite dev server on a free port. Run: node playtest/farm-overgrowth.mjs [--headed]. Exit 0 = pass.
// Farms are made by the New farm screen or by the DEV `writeFarm`; skips while the `overgrowth` switch is off.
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
  startViteDev,
  waitOverlay,
  waitUntil,
  walkTo,
  watchErrors,
} from './farm-helpers.mjs'

const FOLDER = 'farm-overgrowth'
const WIDE = { width: 1440, height: 900 }
const NARROW = { width: 800, height: 700 }
const SEED = 1
const STRAW = 'rgb(217, 178, 106)' // --tw-straw
// The ring of lanes (rule 1.4), as straight legs short enough for one walkTo leg.
const RING = [[30, 5], [62, 5], [62, 25], [62, 44], [40, 44], [20, 44], [20, 25], [20, 5], [4, 5]]
// Rule 3.13d, seed 1, `light`, whole map: with the caches and rings, and the plain draw alone.
const LIGHT_WITH_CACHES = { weed: 1060, log: 356, rock: 455, stump: 179, boulder: 199, cache: 14 }
const LIGHT_PLAIN = { weed: 1077, log: 364, rock: 462, stump: 151, boulder: 174, cache: 0 }
// Rule 3.13e: the regrowth draws of day index 1, seed 1.
const DRAWS_DAY_1 = [[10, 24], [77, 45], [31, 47], [58, 31], [76, 13], [23, 46], [71, 24], [91, 32]]
const { check, failed } = createChecks()
const errors = []
const shot = (page, name) => shotTo(page, FOLDER, name)

async function launch() {
  try {
    return await launchEdge()
  } catch (error) {
    console.log(`Edge not available, using Playwright's Chromium (${String(error.message).split('\n')[0]})`)
    const { chromium } = await import('playwright')
    return chromium.launch({ headless: !process.argv.includes('--headed'), executablePath: process.env.PW_CHROMIUM || undefined })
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

async function openMenu(browser, base) {
  const context = await browser.newContext({ viewport: WIDE })
  const page = await context.newPage()
  watchErrors(page, 'solo', errors)
  await page.goto(`${base}/farm/?seed=${SEED}`)
  await menuReady(page)
  return page
}

async function continueFarm(page) {
  await page.reload()
  await menuReady(page)
  await page.getByRole('button', { name: /^Continue/ }).click()
  await inPlay(page)
}

async function writtenFarm(browser, base, options) {
  const page = await openMenu(browser, base)
  if (!(await page.evaluate((o) => window.__farm.writeFarm(o), options))) throw new Error(`writeFarm refused ${JSON.stringify(options)}`)
  await continueFarm(page)
  return page
}

/** The objects on the map, counted by kind, with those in the clear rows and in the home field apart. */
const census = (page) => page.evaluate(async () => {
  const e = await import('/src/farm/engine/index.ts')
  const state = window.__farm.state
  const all = { weed: 0, log: 0, rock: 0, stump: 0, boulder: 0, cache: 0 }
  const home = { ...all }
  let clearRows = 0
  let newLand = 0
  for (let tile = 0; tile < e.MAP_W * e.MAP_H; tile += 1) {
    const object = e.objectAt(state, tile)
    if (object === null) continue
    const x = tile % e.MAP_W
    const y = Math.floor(tile / e.MAP_W)
    all[object.kind] += 1
    if (x < e.HOME_W && y < e.HOME_H) {
      home[object.kind] += 1
      if (y <= e.CLEAR_ROWS) clearRows += 1
    } else newLand += 1
  }
  return { all, home, homeTotal: Object.values(home).reduce((a, b) => a + b, 0), clearRows, newLand, total: Object.values(all).reduce((a, b) => a + b, 0) }
})

/** The map canvas as 192 x 128 pixels, one string per pixel. */
async function mapPixels(page) {
  await press(page, 'KeyM')
  await waitOverlay(page, 'map')
  await sleep(300)
  const pixels = await dialog(page).getByRole('img', { name: 'Map of the farm' }).evaluate((canvas) => {
    const copy = document.createElement('canvas')
    copy.width = canvas.width
    copy.height = canvas.height
    const ctx = copy.getContext('2d')
    ctx.drawImage(canvas, 0, 0)
    const { data } = ctx.getImageData(0, 0, copy.width, copy.height)
    const out = []
    for (let i = 0; i < data.length; i += 4) out.push(`${data[i]},${data[i + 1]},${data[i + 2]}`)
    return { w: copy.width, h: copy.height, out }
  })
  await press(page, 'Escape')
  await waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'map closed' })
  return pixels
}

/** Did any pixel on or next to the 2 px of a tile change? The farmer's square is 4 x 4. */
function changedNear(a, b, tx, ty) {
  for (let y = ty * 2 - 1; y <= ty * 2 + 2; y += 1) {
    for (let x = tx * 2 - 1; x <= tx * 2 + 2; x += 1) if (a.out[y * a.w + x] !== b.out[y * b.w + x]) return true
  }
  return false
}

async function sleepAtDoor(page) {
  await page.evaluate(() => window.__farm.place(5, 5, 'up'))
  await sleep(100)
  await press(page, 'KeyE')
  await waitOverlay(page, 'sleep')
  await dialog(page).getByRole('button', { name: 'Sleep' }).click()
  await waitOverlay(page, 'summary', 15_000)
  await sleep(700) // the summary button ignores input for 600 ms after opening
  await dialog(page).getByRole('button', { name: /^Start (Spring|Summer|Autumn|Winter) \d+$/ }).click()
  await waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'summary closed' })
}

/** World settings by keyboard: the two cards at both sizes, then an `off` farm (CL-AC-57, CL-AC-20). */
async function newOffFarm(browser, base, switches) {
  const page = await openMenu(browser, base)
  await page.getByRole('button', { name: 'New farm' }).click()
  const sheet = dialog(page)
  const group = sheet.getByRole('group', { name: /Overgrowth/ }).or(sheet.getByRole('radiogroup', { name: /Overgrowth/ }))
  await group.first().waitFor({ timeout: 10_000 })
  for (const size of [WIDE, NARROW]) {
    await page.setViewportSize(size)
    await sleep(300)
    const label = `${size.width}x${size.height}`
    const box = await sheet.getByRole('button', { name: 'Create farm' }).boundingBox()
    check(`${label}: Create farm is in view without scrolling`, box !== null && box.y >= 0 && box.y + box.height <= size.height && box.x + box.width <= size.width, JSON.stringify(box))
    await shot(page, `${label}-world-settings`)
  }
  await page.setViewportSize(WIDE)
  const radios = group.first().getByRole('radio')
  check('Overgrowth is three radios with Light picked', (await radios.count()) === 3 && (await radios.nth(1).isChecked()))
  await radios.nth(1).focus()
  await page.keyboard.press('ArrowDown')
  check('ArrowDown picks Wild', await radios.nth(2).isChecked())
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  check('ArrowUp twice picks Off', await radios.nth(0).isChecked())
  await sheet.getByRole('button', { name: 'Create farm' }).click()
  await inPlay(page)
  const state = await farm(page, 'state')
  const off = await census(page)
  check('the new farm has overgrowth off', state.settings.overgrowth === 'off', state.settings.overgrowth)
  check('off shows open land: only the seed caches, if any', off.total === off.all.cache && off.all.cache === (switches.wildSeeds ? 14 : 0), JSON.stringify(off.all))
  await shot(page, '1440x900-off')
  await page.context().close()
  return off
}

/** A new `light` farm: what stands where, the ring walk, the map, a rock in the way, the bag (CL-AC-20). */
async function newLightFarm(browser, base, switches) {
  const page = await openMenu(browser, base)
  await page.getByRole('button', { name: 'New farm' }).click()
  await dialog(page).getByRole('button', { name: 'Create farm' }).click()
  await inPlay(page)
  const light = await census(page)
  const want = switches.wildSeeds ? LIGHT_WITH_CACHES : LIGHT_PLAIN
  check('light, seed 1: the counts of rule 3.13d', JSON.stringify(light.all) === JSON.stringify(want), JSON.stringify(light.all))
  check('the clear rows are empty and the home field has no stump, boulder or cache', light.clearRows === 0 && light.home.stump + light.home.boulder + light.home.cache === 0 && light.newLand > light.homeTotal, JSON.stringify(light))

  const before = await mapPixels(page)
  check('the map canvas is 192 x 128', before.w === 192 && before.h === 128, `${before.w}x${before.h}`)
  await page.keyboard.down('Shift')
  for (const [x, y] of RING) {
    await walkTo(page, x, y)
    if (x === 62 && y === 44) {
      await page.keyboard.up('Shift')
      const there = await mapPixels(page)
      check('the map shows the farmer move from the yard to the far lane', changedNear(before, there, 4, 5) && changedNear(before, there, 62, 44))
      await shot(page, '1440x900-ring')
      await press(page, 'KeyM')
      await waitOverlay(page, 'map')
      await shot(page, '1440x900-map')
      await page.setViewportSize(NARROW)
      await sleep(300)
      await shot(page, '800x700-map')
      await press(page, 'KeyM')
      await waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'M closes the map' })
      await shot(page, '800x700-ring')
      await page.setViewportSize(WIDE)
      await page.keyboard.down('Shift')
    }
  }
  await page.keyboard.up('Shift')
  check('the whole ring of lanes can be walked', true)

  const rock = await page.evaluate(() => window.__farm.nearestObject('rock'))
  check('a rock can be stood beside', rock?.stand != null, JSON.stringify(rock))
  await page.evaluate(({ x, y, facing }) => window.__farm.place(x, y, facing), rock.stand)
  await press(page, 'Digit1')
  const at = await farm(page, 'player')
  const arrow = `Arrow${rock.stand.facing[0].toUpperCase()}${rock.stand.facing.slice(1)}`
  await page.keyboard.down(arrow)
  await sleep(800)
  await page.keyboard.up(arrow)
  const after = await farm(page, 'player')
  check('pushing against a rock does not move the farmer', after.x === at.x && after.y === at.y, `${at.x},${at.y} -> ${after.x},${after.y}`)
  if (switches.clearingTools) check('with the hoe in hand the hint names the tool', /Rock: needs the Rubblemaul/.test(await page.locator('body').innerText()))
  await press(page, 'Space')
  await page.getByText('Clear this tile first.').first().waitFor({ timeout: 5000 })
  const tilled = (await farm(page, 'state')).plots
  check('the hoe is refused on a rock and nothing is tilled', Object.keys(tilled).length === 0, JSON.stringify(tilled))
  await shot(page, '1440x900-rock')

  await press(page, 'KeyI')
  await waitOverlay(page, 'inventory')
  await press(page, 'Enter')
  const picked = await dialog(page).locator('.tw-selected').first().evaluate((el) => getComputedStyle(el).backgroundColor)
  check('the picked bag slot is straw', picked === STRAW, picked)
  await press(page, 'Escape')
  if ((await farm(page, 'overlay')) !== null) await press(page, 'Escape')
  await press(page, 'Escape')
  await waitOverlay(page, 'pause')
  check('the pause sheet shows the setting', /Overgrowth:?\s+Light/.test(await dialog(page).innerText()))
  await page.context().close()
  return light
}

/** A version 2 save: the home field stays clear, the new land is overgrown (rule 3.7). */
async function migratedFarm(browser, base) {
  const page = await openMenu(browser, base)
  const made = await page.evaluate((seed) => {
    if (!window.__farm.writeFarm({ seed })) return false
    const save = JSON.parse(localStorage.getItem('farm.save'))
    save.version = 2
    for (const key of ['objects', 'chests', 'clearHome']) delete save[key]
    delete save.settings.overgrowth
    delete save.upgrades.tanglehook
    delete save.upgrades.rubblemaul
    for (const player of save.players) {
      delete player.today.cleared
      delete player.thisSeason.cleared
    }
    localStorage.setItem('farm.save', JSON.stringify(save))
    return true
  }, SEED)
  check('a version 2 save was written', made)
  await continueFarm(page)
  const state = await farm(page, 'state')
  const moved = await census(page)
  check('the migrated farm is light with a clear home field', state.clearHome === true && state.settings.overgrowth === 'light' && moved.homeTotal === 0 && moved.newLand > 1000, JSON.stringify(moved))
  await shot(page, '1440x900-migrated')
  await page.context().close()
}

/** One night on a `light` farm. With `till`, one tile beside a draw is tilled first. Returns the new marks and what the rule allows. */
async function oneNight(browser, base, options, till) {
  const page = await writtenFarm(browser, base, options)
  let near = null
  if (till) {
    near = await page.evaluate(async (draws) => {
      const e = await import('/src/farm/engine/index.ts')
      const state = window.__farm.state
      const bare = (x, y) => e.tileAt(x, y) === 'soil' && e.objectAt(state, y * e.MAP_W + x) === null
      for (const [x, y] of draws) {
        if (y <= e.CLEAR_ROWS || !bare(x, y)) continue
        for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
          // Stand above the tile that will be tilled, which itself lies beside the draw.
          if (bare(x + dx, y + dy) && bare(x + dx, y + dy - 1)) return { tile: [x + dx, y + dy], stand: [x + dx, y + dy - 1] }
        }
      }
      return null
    }, DRAWS_DAY_1)
    if (near === null) throw new Error('no bare draw with a free neighbour on this seed')
    await page.evaluate(([x, y]) => window.__farm.place(x, y, 'down'), near.stand)
    await press(page, 'Digit1')
    await press(page, 'Space')
    await waitUntil(async () => Object.keys((await farm(page, 'state')).plots).length === 1, { timeoutMs: 5000, what: 'the tilled plot' })
  }
  const allowed = await page.evaluate(async (draws) => {
    const e = await import('/src/farm/engine/index.ts')
    const state = window.__farm.state
    const placed = [...Object.keys(state.plots), ...Object.keys(state.chests), ...state.channels.map(String)].map(Number)
    return draws
      .filter(([x, y]) => e.tileAt(x, y) === 'soil' && y > e.CLEAR_ROWS && e.objectAt(state, y * e.MAP_W + x) === null)
      .filter(([x, y]) => placed.every((t) => Math.max(Math.abs((t % e.MAP_W) - x), Math.abs(Math.floor(t / e.MAP_W) - y)) > e.REGROW_GAP))
      .map(([x, y]) => String(y * e.MAP_W + x))
  }, DRAWS_DAY_1)
  const marks = (await farm(page, 'state')).objects
  await sleepAtDoor(page)
  const after = (await farm(page, 'state')).objects
  const fresh = Object.keys(after).filter((k) => !(k in marks))
  await shot(page, `1440x900-night-${options.overgrowth}${till ? '-tilled' : ''}`)
  await page.context().close()
  return { fresh: fresh.sort(), allowed: allowed.sort(), weeds: fresh.every((k) => after[k]?.kind === 'weed' && after[k].hp === 1) }
}

async function run(browser, base) {
  const probe = await openMenu(browser, base)
  // The fallback covers a build whose DEV handle has no `switches` yet.
  const switches = await probe.evaluate(async () => {
    if (window.__farm.switches) return window.__farm.switches
    const c = await import('/src/farm/engine/constants.ts')
    return { overgrowth: c.OVERGROWTH_ON, clearingTools: c.CLEARING_TOOLS_ON, wildSeeds: c.WILD_SEEDS_ON }
  })
  await probe.context().close()
  if (!switches.overgrowth) return false

  const off = await newOffFarm(browser, base, switches)
  const light = await newLightFarm(browser, base, switches)
  const page = await writtenFarm(browser, base, { seed: SEED, overgrowth: 'wild' })
  const wild = await census(page)
  check('off, light and wild differ, in that order', off.total < light.total && light.total < wild.total && wild.clearRows === 0, `${off.total} ${light.total} ${wild.total}`)
  await shot(page, '1440x900-wild')
  await page.context().close()
  await migratedFarm(browser, base)

  const night = await oneNight(browser, base, { seed: SEED, overgrowth: 'light' }, false)
  check('overnight weeds grow exactly on the allowed draws', night.allowed.length > 0 && night.weeds && JSON.stringify(night.fresh) === JSON.stringify(night.allowed), JSON.stringify(night))
  const tilled = await oneNight(browser, base, { seed: SEED, overgrowth: 'light' }, true)
  check('a draw within 3 tiles of a plot grows nothing', tilled.allowed.length < night.allowed.length && JSON.stringify(tilled.fresh) === JSON.stringify(tilled.allowed), JSON.stringify(tilled))
  const none = await oneNight(browser, base, { seed: SEED, overgrowth: 'off' }, false)
  check('an off farm grows nothing overnight', none.fresh.length === 0, JSON.stringify(none.fresh))
  return true
}

let vite = null
let browser = null
let ran = true
try {
  const vitePort = await freePort()
  vite = await startViteDev(vitePort)
  browser = await launch()
  ran = await run(browser, `http://localhost:${vitePort}`)
} catch (error) {
  console.error(error)
  check('script ran to the end', false, String(error?.message ?? error))
} finally {
  await browser?.close().catch(() => {})
  await shutdown([vite])
}
check('0 console errors and 0 page errors', errors.length === 0, errors.join(' | '))
if (!ran) console.log('SKIP: overgrowth is switched off')
console.log(failed() === 0 ? `RESULT: PASS${ran ? `, screenshots in playtest/out/${FOLDER}/` : ' (skipped)'}` : `RESULT: FAIL (${failed()} failed checks)`)
process.exitCode = failed() === 0 ? 0 : 1
