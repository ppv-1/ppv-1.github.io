// Browser playtest of Tillwick's wild seeds, solo and co-op (specs/farm/clearing.md rule 16; CL-AC-54).
// Starts its own servers on free ports. Run: node playtest/farm-wild.mjs [--headed]. Exit 0 = pass.
// Farms come from the DEV `writeFarm`; the walk, the hits, the crop and the sleeping are real key presses.
// Skips while the `wildSeeds` or `clearingTools` switch is off.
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

const FOLDER = 'farm-wild'
const WIDE = { width: 1280, height: 720 }
const NARROW = { width: 800, height: 700 }
const WILD_NAMES = /Larkspindle|Emberquill|Tawnyburr|Hushcap/
// Rule 16.5, seed 1: the near cache (43,19) holds 1 emberquill seed, a summer crop of 5 days.
const CACHE = { x: 43, y: 19, crop: 'emberquill', count: 1 }
const EXTRA_SEEDS = 4 // so that five harvests give the seed back a chance to show
const ROW = [8, 9, 10, 11, 12] // tiles of row 7, in the clear rows
const HOOK_KEY = 'Digit4'
const SEASONS = ['spring', 'summer', 'autumn', 'winter']
const { check, failed } = createChecks()
const errors = []
const shot = (page, name) => shotTo(page, FOLDER, name)
const plotKey = (x, y) => String(y * 96 + x)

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

async function openMenu(browser, base, label) {
  const context = await browser.newContext({ viewport: WIDE })
  const page = await context.newPage()
  watchErrors(page, label, errors)
  await page.goto(`${base}/farm/?seed=1`)
  await menuReady(page)
  return page
}

async function writeFarm(page, options) {
  if (!(await page.evaluate((o) => window.__farm.writeFarm(o), options))) throw new Error(`writeFarm refused ${JSON.stringify(options)}`)
  await page.reload()
  await menuReady(page)
}

async function continueFarm(page) {
  await page.getByRole('button', { name: /^Continue/ }).click()
  await inPlay(page)
}

async function written(browser, base, label, options) {
  const page = await openMenu(browser, base, label)
  await writeFarm(page, options)
  await continueFarm(page)
  return page
}

const me = async (page) => farm(page, 'player')
const have = async (page, item) => (await me(page)).inventory.reduce((n, s) => n + (s?.item === item ? s.count : 0), 0)
const mounds = async (page) => farm(page, 'mounds')
const mound = async (page) => (await mounds(page)).find((m) => m.x === CACHE.x && m.y === CACHE.y)

const goTo = async (page, x, y, facing = 'down') => {
  if (!(await page.evaluate((s) => window.__farm.place(s.x, s.y, s.facing), { x, y, facing }))) throw new Error(`place(${x},${y}) refused`)
  await sleep(150)
}

/** Walk by arrow keys round whatever blocks: a shortest path over open tiles, walked leg by leg. */
async function walkPath(page, goal) {
  const corners = await page.evaluate(async ({ goal }) => {
    const e = await import('/src/farm/engine/index.ts')
    const state = window.__farm.state
    const self = window.__farm.player
    const index = (x, y) => y * e.MAP_W + x
    const others = new Set(Object.values(state.players).filter((p) => p.x !== self.x || p.y !== self.y).map((p) => index(Math.floor(p.x / 1000), Math.floor(p.y / 1000))))
    const open = (x, y) => e.isWalkable(e.tileAt(x, y) ?? 'wall') && !e.objectAt(state, index(x, y)) && !state.chests[index(x, y)] && !others.has(index(x, y))
    const start = index(Math.floor(self.x / 1000), Math.floor(self.y / 1000))
    const end = index(goal.x, goal.y)
    const from = new Map([[start, start]])
    const queue = [start]
    for (let i = 0; i < queue.length && !from.has(end); i += 1) {
      const x = queue[i] % e.MAP_W
      const y = Math.floor(queue[i] / e.MAP_W)
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (open(nx, ny) && !from.has(index(nx, ny))) {
          from.set(index(nx, ny), queue[i])
          queue.push(index(nx, ny))
        }
      }
    }
    if (!from.has(end)) return null
    const path = [end]
    while (path[0] !== start) path.unshift(from.get(path[0]))
    const out = []
    let run = 0
    for (let i = 1; i < path.length; i += 1) {
      run += 1
      // A corner, the goal, or a leg long enough for one walkTo.
      if (i === path.length - 1 || path[i + 1] - path[i] !== path[i] - path[i - 1] || run === 30) {
        out.push([path[i] % e.MAP_W, Math.floor(path[i] / e.MAP_W)])
        run = 0
      }
    }
    return out
  }, { goal })
  if (corners === null) throw new Error(`no open path to (${goal.x},${goal.y})`)
  for (const [x, y] of corners) await walkTo(page, x, y)
}

/** Walk to the mound and take its three hits. */
async function clearMound(page) {
  const { stand } = await mound(page)
  await walkPath(page, stand)
  await face(page, stand.facing)
  await press(page, HOOK_KEY)
  await page.getByText('Hit seed mound (3 left)').first().waitFor({ timeout: 5000 })
  check('the hint counts the hits of the mound', true)
  for (let i = 0; i < 3; i += 1) {
    await press(page, 'Space')
    await sleep(350)
  }
  await waitUntil(async () => (await mound(page)).found, { timeoutMs: 3000, what: 'the mound cleared' })
}

/** Open the map, return the colour of the four pixels of each tile and the text, and close it. */
async function mapRead(page, tiles, shotName) {
  await press(page, 'KeyM')
  await waitOverlay(page, 'map')
  await sleep(300)
  const text = await dialog(page).innerText()
  const colours = await dialog(page).getByRole('img', { name: 'Map of the farm' }).evaluate((canvas, list) => {
    const copy = document.createElement('canvas')
    copy.width = canvas.width
    copy.height = canvas.height
    const ctx = copy.getContext('2d')
    ctx.drawImage(canvas, 0, 0)
    return list.map(({ x, y }) => {
      const d = ctx.getImageData(x * 2, y * 2, 2, 2).data
      return [0, 4, 8, 12].map((i) => `${d[i]},${d[i + 1]},${d[i + 2]}`).join(' ')
    })
  }, tiles)
  if (shotName) await shot(page, shotName)
  await press(page, 'Escape')
  await waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'map closed' })
  return { text, colours }
}

async function sleepAtDoor(page) {
  await goTo(page, 5, 5, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'sleep')
  await dialog(page).getByRole('button', { name: 'Sleep' }).click()
  await waitOverlay(page, 'summary', 15_000)
  await sleep(700) // the summary button ignores input for 600 ms after opening
  await dialog(page).getByRole('button', { name: /^Start (Spring|Summer|Autumn|Winter) \d+$/ }).click()
  await waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'summary closed' })
  await sleep(150)
}

/** Which of the row's crops are ripe, and which still need water today. */
const rowState = (page) => page.evaluate(async (keys) => {
  const e = await import('/src/farm/engine/index.ts')
  const { plots } = window.__farm.state
  return keys.map((k) => ({ ripe: plots[k]?.crop ? e.isRipe(plots[k].crop) : false, dry: !plots[k]?.watered }))
}, ROW.map((x) => plotKey(x, 7)))

/** Rule 16.7 worked out from the engine's stream: how many of the row's harvests today give a seed back. */
const expectedBack = (page) => page.evaluate(async (tiles) => {
  const e = await import('/src/farm/engine/index.ts')
  const { stream } = await import('/src/farm/engine/stream.ts')
  const { nextInt } = await import('/src/farm/engine/rng.ts')
  const state = window.__farm.state
  const day = e.dayIndexOf(state, state.settings)
  return tiles.filter((tile) => nextInt(stream(state.seed, day * e.MAP_W * e.MAP_H + tile, e.SEED_BACK_SALT), 100) < e.SEED_BACK_PERCENT).length
}, ROW.map((x) => 7 * 96 + x))

async function solo(browser, base) {
  // `off` leaves only the caches on the map, so the walk needs no clearing.
  const page = await written(browser, base, 'solo', { seed: 1, overgrowth: 'off', season: 'summer', bag: [{ item: `${CACHE.crop}Seed`, count: EXTRA_SEEDS }] })
  const all = await mounds(page)
  const target = await mound(page)
  check('seed 1 has 14 mounds, none found, the near one at (43,19)', all.length === 14 && all.every((m) => !m.found) && target?.crop === CACHE.crop && target?.count === CACHE.count, JSON.stringify(all.slice(0, 2)))
  // Plain bare ground of the home field, and every mound.
  const tiles = [{ x: 8, y: 9 }, ...all]
  const before = await mapRead(page, tiles)
  check('the map counts 0 of 14 mounds', /0 of 14 seed mounds found\./.test(before.text), before.text.replace(/\n/g, ' | '))
  check('no unfound mound shows on the map', before.colours.slice(1).every((c) => c === before.colours[0]), JSON.stringify(before.colours))

  await clearMound(page)
  await page.getByText(/You found 1 Emberquill seeds?\./).first().waitFor({ timeout: 5000 })
  check('the finder gets the notice', true)
  const seedItem = `${CACHE.crop}Seed`
  check('the seed is in the bag', (await have(page, seedItem)) === EXTRA_SEEDS + CACHE.count, String(await have(page, seedItem)))
  await shot(page, '1280x720-found')
  const after = await mapRead(page, tiles, '1280x720-map-found')
  const at = tiles.findIndex((t) => t.x === CACHE.x && t.y === CACHE.y)
  check('the map counts 1 of 14 and marks only the found tile', /1 of 14 seed mounds found\./.test(after.text) && after.colours[at] !== after.colours[0] && after.colours.slice(1).every((c, i) => i + 1 === at || c === after.colours[0]), JSON.stringify(after.colours))
  await page.setViewportSize(NARROW)
  await sleep(200)
  await mapRead(page, tiles, '800x700-map-found')
  await page.setViewportSize(WIDE)

  // Plant the found seed and the others.
  const slot = (await me(page)).inventory.findIndex((s) => s?.item === seedItem)
  if (slot < 0 || slot > 7) throw new Error(`the seeds are not on the hotbar: slot ${slot}`)
  for (const x of ROW) {
    await goTo(page, x, 6)
    for (const key of ['Digit1', `Digit${slot + 1}`, 'Digit2']) {
      await press(page, key)
      await press(page, 'Space')
      await sleep(150)
    }
  }
  const planted = (await farm(page, 'state')).plots
  check('five wild seeds are planted', ROW.every((x) => planted[plotKey(x, 7)]?.crop?.kind === CACHE.crop), JSON.stringify(planted))

  // Sleep through the days, watering each morning.
  let days = 0
  let row = await rowState(page)
  while (!row.every((p) => p.ripe) && days < 12) {
    await sleepAtDoor(page)
    days += 1
    row = await rowState(page)
    for (const [i, x] of ROW.entries()) {
      if (row[i].ripe || !row[i].dry) continue
      await goTo(page, x, 6)
      await press(page, 'Digit2')
      await press(page, 'Space')
      await sleep(150)
    }
  }
  check('the crop ripens', row.every((p) => p.ripe), `${days} nights, ${JSON.stringify(row)}`)
  await shot(page, '1280x720-ripe')

  const expected = await expectedBack(page)
  const held = { seed: await have(page, seedItem), produce: await have(page, CACHE.crop) }
  for (const x of ROW) {
    await goTo(page, x, 6)
    await press(page, 'KeyE')
    await sleep(250)
  }
  // Rarity gives one stack per kind, and the bag also counts the bonus produce.
  const got = { seeds: (await have(page, seedItem)) - held.seed, produce: (await have(page, CACHE.crop)) - held.produce }
  check('five wild crops are harvested', got.produce >= ROW.length, JSON.stringify(got))
  check('a seed comes back as rule 16.7 says, and at least once', expected >= 1 && got.seeds === expected, `${got.seeds} back, ${expected} expected`)
  await shot(page, '1280x720-harvested')
  await page.context().close()
}

/** Rule 16.6: the counter never sells a wild seed, in any season. */
async function shop(browser, base) {
  for (const season of SEASONS) {
    const page = await written(browser, base, `shop-${season}`, { seed: 1, season, gold: 5000 })
    await page.evaluate(() => window.__farm.setTimeScale(100))
    await waitUntil(async () => (await farm(page, 'clock')).dayMinute >= 541, { timeoutMs: 20_000, everyMs: 20, what: 'shop hours' })
    await page.evaluate(() => window.__farm.setTimeScale(1))
    await goTo(page, 14, 4, 'up')
    await press(page, 'KeyE')
    await waitOverlay(page, 'shop')
    const text = await dialog(page).innerText()
    check(`the ${season} shop sells no wild seed`, /Clay channel|Channel|seeds/i.test(text) && !WILD_NAMES.test(text), text.replace(/\n/g, ' | ').slice(0, 300))
    await page.context().close()
  }
}

/** Rules 3.7 and 16.1: the mound stands at its place on an `off` farm (seen in solo) and on a migrated one. */
async function migrated(browser, base) {
  const page = await openMenu(browser, base, 'migrated')
  await page.evaluate(() => {
    window.__farm.writeFarm({ seed: 1 })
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
  })
  await page.reload()
  await menuReady(page)
  await continueFarm(page)
  const there = await mound(page)
  check('a migrated farm has the mound at the known place', (await farm(page, 'state')).clearHome === true && there?.found === false, JSON.stringify(there))
  await page.context().close()
}

async function coop(browser, base) {
  const A = await openMenu(browser, base, 'host')
  await writeFarm(A, { seed: 1, overgrowth: 'off' })
  await A.getByRole('button', { name: 'Co-op' }).click()
  await A.getByLabel('Your name').fill('Ada')
  await A.getByRole('button', { name: /^Host my farm/ }).click()
  await inPlay(A)
  await waitUntil(async () => (await farm(A, 'status'))?.roomCode, { what: 'room code' })
  const B = await openMenu(browser, base, 'guest')
  await B.getByRole('button', { name: 'Co-op' }).click()
  await B.getByLabel('Your name').fill('Bo')
  await B.getByLabel('Room code').fill((await farm(A, 'status')).roomCode)
  await B.getByRole('button', { name: 'Join', exact: true }).click()
  await inPlay(B)
  await clearMound(A)
  await B.getByText(/Ada found 1 Emberquill seeds?\./).first().waitFor({ timeout: 5000 })
  check('the other player gets the notice', true)
  await shot(B, 'coop-guest-notice')
  await A.context().close()
  await B.context().close()
}

async function run(browser, base) {
  const probe = await openMenu(browser, base, 'probe')
  // The fallback covers a build whose DEV handle has no `switches` yet.
  const switches = await probe.evaluate(async () => {
    if (window.__farm.switches) return window.__farm.switches
    const c = await import('/src/farm/engine/constants.ts')
    return { wildSeeds: c.WILD_SEEDS_ON, clearingTools: c.CLEARING_TOOLS_ON }
  })
  await probe.context().close()
  if (!switches.wildSeeds || !switches.clearingTools) return false
  await solo(browser, base)
  await shop(browser, base)
  await migrated(browser, base)
  await coop(browser, base)
  return true
}

let vite = null
let server = null
let browser = null
let ran = true
try {
  const farmPort = await freePort()
  const vitePort = await freePort()
  server = await startFarmServer(farmPort, 1)
  vite = await startViteDev(vitePort, { VITE_FARM_URL: `http://localhost:${farmPort}` })
  browser = await launch()
  ran = await run(browser, `http://localhost:${vitePort}`)
} catch (error) {
  console.error(error)
  check('script ran to the end', false, String(error?.message ?? error))
} finally {
  await browser?.close().catch(() => {})
  await shutdown([vite, server])
}
check('0 console errors and 0 page errors', errors.length === 0, errors.join(' | '))
if (!ran) console.log('SKIP: wild seeds is switched off')
console.log(failed() === 0 ? `RESULT: PASS${ran ? `, screenshots in playtest/out/${FOLDER}/` : ' (skipped)'}` : `RESULT: FAIL (${failed()} failed checks)`)
process.exitCode = failed() === 0 ? 0 : 1
