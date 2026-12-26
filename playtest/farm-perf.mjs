// Performance playtest of Tillwick (specs/farm/clearing.md rule 2; CL-AC-8, 9, 12): the engine day, load, and frame
// times while the farmer runs across a planted field; then, with overgrowth on, 1,500 plots on a `wild` farm and one
// whole ring of the lanes.
// Starts its own Vite dev server on a free port. Run: node playtest/farm-perf.mjs [--write-baseline] [--headed].
// Without --write-baseline it compares with farm-perf-baseline.json and exits 1 on a regression or a console error.
// Numbers are a relative check on one machine only: a baseline from another machine or browser means nothing.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import {
  claimedTile,
  createChecks,
  createWithDefaults,
  farm,
  freePort,
  launchEdge,
  press,
  ROOT,
  shotTo,
  shutdown,
  sleep,
  standStill,
  startViteDev,
  waitOverlay,
  waitUntil,
  walkTo,
  watchErrors,
  dialog,
} from './farm-helpers.mjs'

const BASELINE = path.join(ROOT, 'playtest', 'farm-perf-baseline.json')
const VIEWPORT = { width: 1920, height: 1080 }
const RUN_MS = 20_000
// Fixed, so a bigger map later is measured with the same number of plots, filled from the top-left of the map.
const PLOTS = 750
const LIMIT = 1.1
// A frame may be this much slower even where 10% is less: one 60 Hz frame is 16.7 ms, and timer jitter and
// a busy machine move the percentiles by about a millisecond or two without any change to the game.
const FLOOR_MS = 2
const ENGINE_FLOOR_MS = 1
const ENGINE_PLOTS = 500
const ENGINE_RUNS = 20
const LOADS = 5
const FULL_PLOTS = 1500
/** CL-AC-9b: what the full farm must hold on a real GPU. */
const FULL_BUDGET = { medianMs: 16.7, p99Ms: 33 }
// Corners of a lap with no tree, fence or building on the way (today's 40x28 map).
const LAP = [
  { tx: 37, ty: 5, key: 'ArrowRight', axis: 'x' },
  { tx: 37, ty: 25, key: 'ArrowDown', axis: 'y' },
  { tx: 2, ty: 25, key: 'ArrowLeft', axis: 'x' },
  { tx: 2, ty: 5, key: 'ArrowUp', axis: 'y' },
]
// The lanes of clearing.md rule 1.4, from (20,5).
const RING = [
  { tx: 62, ty: 5, key: 'ArrowRight', axis: 'x' },
  { tx: 62, ty: 44, key: 'ArrowDown', axis: 'y' },
  { tx: 20, ty: 44, key: 'ArrowLeft', axis: 'x' },
  { tx: 20, ty: 5, key: 'ArrowUp', axis: 'y' },
]
// The soil just past each corner of RING. A slow frame lets the key go a step late; without something there the
// farmer leaves the lane into the overgrowth, where a rock or a tree stops him short of the next corner.
const CORNER_STOPS = [[63, 5], [62, 45], [19, 44], [20, 4]]

const write = process.argv.includes('--write-baseline')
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

const menu = (page) => page.getByRole('heading', { name: 'Tillwick' }).waitFor({ timeout: 30_000 })
const playing = (page) => waitUntil(() => page.evaluate(() => window.__farm?.screen === 'play' && window.__farm.renderCounts !== null), { what: 'the farm on screen' })

/** Make a farm, then rewrite its save so that `plots` soil tiles are tilled and planted. There is no DEV hook for it. */
async function plantFarm(page, base, plots, settings, stops = []) {
  await page.goto(`${base}/farm/?seed=2097`)
  await menu(page)
  await page.getByRole('button', { name: 'New farm' }).click()
  await createWithDefaults(page)
  await playing(page)
  // Leave play first: a live session would save over the rewritten save on pagehide.
  await press(page, 'Escape')
  await waitOverlay(page, 'pause')
  await dialog(page).getByRole('button', { name: 'Save and quit' }).click()
  await waitUntil(async () => (await farm(page, 'screen')) === 'menu', { what: 'menu' })
  return page.evaluate(async ({ target, settings, stops }) => {
    const { tileAt } = await import('/src/farm/engine/map.ts')
    const { MAP_W, MAP_H } = await import('/src/farm/engine/constants.ts')
    const { cropDef, growsIn } = await import('/src/farm/engine/crops.ts')
    const { CROPS, CHEST_SLOTS } = await import('/src/farm/engine/constants.ts')
    const save = JSON.parse(localStorage.getItem('farm.save'))
    // Only settings this build has, so the script also runs on the commit before the update to take a baseline.
    for (const [key, value] of Object.entries(settings)) if (key in save.settings) save.settings[key] = value
    // A growing crop out of its season makes the save invalid.
    const kinds = Object.keys(CROPS).filter((k) => growsIn(k, save.season))
    save.plots = {}
    // Empty storage chests: they block, and they are part of a valid save.
    const walls = stops.map(([x, y]) => y * MAP_W + x)
    for (const tile of walls) save.chests[String(tile)] = Array(CHEST_SLOTS).fill(null)
    let n = 0
    for (let y = 0; y < MAP_H && n < target; y += 1) {
      for (let x = 0; x < MAP_W && n < target; x += 1) {
        if (tileAt(x, y) !== 'soil' || walls.includes(y * MAP_W + x)) continue
        const kind = kinds[n % kinds.length]
        // Every growth stage and both soil states, so all the sprites are in play.
        save.plots[String(y * MAP_W + x)] = { watered: n % 2 === 0, crop: { kind, days: n % (cropDef(kind).growthDays + 1), withered: false } }
        n += 1
      }
    }
    localStorage.setItem('farm.save', JSON.stringify(save))
    return n
  }, { target: plots, settings, stops })
}

/** Load the page, press Continue, and return ms from navigation to the first frame with the farm renderer up. */
async function openFarm(page, base) {
  await page.goto(`${base}/farm/`)
  await menu(page)
  await page.getByRole('button', { name: /^Continue/ }).click()
  const handle = await page.waitForFunction(
    () => window.__farm?.screen === 'play' && window.__farm.renderCounts !== null && new Promise((r) => requestAnimationFrame(() => r(performance.now()))),
    null,
    { polling: 'raf', timeout: 30_000 },
  )
  return handle.jsonValue()
}

/** Run `lap` from (x, 5) for RUN_MS, or with `wholeLap` until the lap after that is closed; returns the frame times. */
async function runLaps(page, lap, startX, wholeLap = false) {
  // Put, not walked, where the build can: a walk released a slow frame late ends one tile off.
  if (!(await page.evaluate((x) => window.__farm.place?.(x, 5, 'right') ?? false, startX))) await walkTo(page, startX, 5)
  await standStill(page)
  await sleep(500) // the camera and the chunks settle before frames count
  await page.evaluate(() => {
    const frames = []
    let last = null
    const tick = (now) => {
      if (window.__perfStop) return
      if (last !== null) frames.push(now - last)
      last = now
      requestAnimationFrame(tick)
    }
    window.__perfFrames = frames
    requestAnimationFrame(tick)
  })
  const end = Date.now() + RUN_MS
  await page.keyboard.down('Shift')
  const going = (i) => Date.now() < end || (wholeLap && i % lap.length !== 0)
  for (let i = 0; going(i); i += 1) {
    const { tx, ty, key, axis } = lap[i % lap.length]
    const goal = { x: tx, y: ty }
    await page.keyboard.down(key)
    await waitUntil(async () => claimedTile(await farm(page, 'player'))[axis] === goal[axis] || (!wholeLap && Date.now() >= end), { timeoutMs: 15_000, everyMs: 25, what: `run to (${tx},${ty})` })
    await page.keyboard.up(key)
    if (going(i + 1)) await standStill(page)
  }
  await page.keyboard.up('Shift')
  return page.evaluate(() => {
    window.__perfStop = true
    return window.__perfFrames
  })
}

const percentile = (sorted, p) => Math.round(sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] * 100) / 100

const median = (values) => percentile([...values].sort((a, b) => a - b), 50)

/** CL-AC-8: one whole day of `advance` in the page, 500 home plots and one player walking to and fro on row 5. */
const engineDay = (page) => page.evaluate(async ({ plots, runs }) => {
  const { createFarm, advance, tileAt, tileIndex, msPerDay } = await import('/src/farm/engine/index.ts')
  const { DEFAULT_SETTINGS, TICK_MS } = await import('/src/farm/engine/constants.ts')
  const settings = { ...DEFAULT_SETTINGS, ...('overgrowth' in DEFAULT_SETTINGS ? { overgrowth: 'off' } : {}) }
  const times = []
  for (let run = 0; run < runs; run += 1) {
    const state = createFarm(2097, settings)
    advance(state, [{ type: 'join', t: 0, playerId: 'perf', name: 'Perf', record: null }], TICK_MS)
    let n = 0
    // The home field is 40 x 28 on every build.
    for (let y = 6; y < 28 && n < plots; y += 1) {
      for (let x = 0; x < 40 && n < plots; x += 1) {
        if (tileAt(x, y) !== 'soil') continue
        state.plots[String(tileIndex(x, y))] = { watered: n % 2 === 0, crop: { kind: 'dewbulb', days: n % 4, withered: false } }
        n += 1
      }
    }
    if (n !== plots) throw new Error(`the home field took ${n} of ${plots} plots`)
    const end = msPerDay(state.settings)
    const moves = []
    // Twice: from standing, the first press of a new direction only turns.
    for (let t = 1000, dx = 1; t < end; t += 4000, dx = -dx) {
      for (const at of [t, t + TICK_MS]) moves.push({ type: 'move', t: at, playerId: 'perf', dx, dy: 0, run: false })
    }
    advance(state, moves.filter((m) => m.t < 3000), 3000)
    if (state.players.perf.x === 4500) throw new Error('the engine-day player did not walk')
    const from = performance.now()
    advance(state, moves.filter((m) => m.t >= 3000), end)
    times.push(performance.now() - from)
  }
  return times
}, { plots: ENGINE_PLOTS, runs: ENGINE_RUNS })

const frameStats = (frames) => {
  const sorted = [...frames].sort((a, b) => a - b)
  return { medianMs: percentile(sorted, 50), p95Ms: percentile(sorted, 95), p99Ms: percentile(sorted, 99), frames: sorted.length }
}

const vitePort = await freePort()
let vite = null
let browser = null
let result = null
let full = null
try {
  vite = await startViteDev(vitePort)
  const launched = await launch()
  browser = launched.browser
  const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1 })
  const page = await context.newPage()
  watchErrors(page, 'perf', errors)
  const base = `http://localhost:${vitePort}`
  const planted = await plantFarm(page, base, PLOTS, { overgrowth: 'off' })
  const engineDayMs = Math.round(median(await engineDay(page)) * 100) / 100
  const loads = []
  for (let i = 0; i < LOADS; i += 1) loads.push(Math.round(await openFarm(page, base)))
  const plots = Object.keys((await farm(page, 'state')).plots).length
  check(`the save loaded with ${PLOTS} planted plots`, plots === PLOTS && planted === PLOTS, `${plots} loaded, ${planted} written`)
  await sleep(1000)
  const renderCounts = await farm(page, 'renderCounts')
  const displayObjects = renderCounts?.displayObjects ?? null
  const gpu = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl')
    const info = gl?.getExtension('WEBGL_debug_renderer_info')
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown'
  })
  await shotTo(page, 'farm-perf', 'field')
  result = {
    ...frameStats(await runLaps(page, LAP, 2)),
    firstFrameMs: loads[0],
    loadMs: median(loads),
    engineDayMs,
    displayObjects,
    plots,
    viewport: VIEWPORT,
    browser: `${launched.name} ${browser.version()}`,
    gpu,
    commit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim(),
  }
  console.log(JSON.stringify(result, null, 2))
  console.log(`renderCounts, 750 plots: ${JSON.stringify(renderCounts)}`)

  // CL-AC-9b: the full farm, once overgrowth is released.
  if (!(await farm(page, 'switches'))?.overgrowth) console.log('SKIP: overgrowth is switched off, no full-farm run')
  else {
    // A context of its own: with the first save still there, New farm would ask before replacing it.
    await context.close()
    const second = await (await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1 })).newPage()
    watchErrors(second, 'perf-full', errors)
    const written = await plantFarm(second, base, FULL_PLOTS, { overgrowth: 'wild', moveSpeed: 'fast' }, CORNER_STOPS)
    const firstMs = Math.round(await openFarm(second, base))
    await sleep(1000)
    const loaded = Object.keys((await farm(second, 'state')).plots).length
    check(`the full farm loaded with ${FULL_PLOTS} plots`, loaded === FULL_PLOTS && written === FULL_PLOTS, `${loaded} loaded, ${written} written`)
    await shotTo(second, 'farm-perf', 'full')
    const startCounts = await farm(second, 'renderCounts')
    full = { ...frameStats(await runLaps(second, RING, RING[3].tx, true)), firstFrameMs: firstMs }
    console.log(`full farm: ${JSON.stringify(full)}`)
    console.log(`renderCounts, full farm: ${JSON.stringify(startCounts)} at home, ${JSON.stringify(await farm(second, 'renderCounts'))} after the ring`)
  }
} catch (error) {
  console.error(error)
  check('script ran to the end', false, String(error?.message ?? error))
} finally {
  await browser?.close().catch(() => {})
  await shutdown([vite])
}

check('0 console errors and 0 page errors', errors.length === 0, errors.join(' | '))
if (result !== null && !write) {
  const baseline = JSON.parse(readFileSync(BASELINE, 'utf8'))
  if (baseline.browser !== result.browser || baseline.gpu !== result.gpu) console.log(`WARNING: baseline was taken with ${baseline.browser}, ${baseline.gpu}`)
  const within = (name, value, base, floor = FLOOR_MS) => {
    if (base === undefined) return console.log(`NOTE: ${name} ${value} ms, not compared: the baseline file has no value for it`)
    const max = Math.max(base * LIMIT, base + floor)
    const line = `${name} ${value} ms, baseline ${base} ms, limit ${max.toFixed(2)} ms`
    console.log(line)
    // Software rendering presents frames on 60 Hz steps, so a percentile moves by a whole step or not at all.
    if (/SwiftShader|llvmpipe/.test(result.gpu) && /median|p99/.test(name) && base + 1000 / 60 > max) console.log(`NOTE: ${name} moves in steps of about 16.7 ms here; one step over the baseline is already past the limit, so a fail by one step can be timing alone (run again)`)
    check(`${name} is within the limit`, value <= max, line)
  }
  within('medianMs', result.medianMs, baseline.medianMs)
  within('p99Ms', result.p99Ms, baseline.p99Ms)
  // An older baseline has one load, not the median of five.
  within('loadMs', result.loadMs, baseline.loadMs ?? baseline.firstFrameMs, 0)
  within('engineDayMs', result.engineDayMs, baseline.engineDayMs, ENGINE_FLOOR_MS)
  if (full !== null) {
    for (const key of ['medianMs', 'p99Ms']) {
      within(`full farm ${key}`, full[key], baseline[key])
      const line = `full farm ${key} ${full[key]} ms, budget ${FULL_BUDGET[key]} ms`
      // Software rendering cannot hold 60 Hz at any size, so the fixed budget means nothing there.
      if (/SwiftShader|llvmpipe/.test(result.gpu)) console.log(`NOTE: ${line}, not checked without a GPU`)
      else check(`${line}`, Math.round(full[key] * 10) / 10 <= FULL_BUDGET[key])
    }
  }
}
if (write && result !== null && failed() === 0) writeFileSync(BASELINE, `${JSON.stringify(result, null, 2)}\n`)
console.log(failed() === 0 ? 'RESULT: PASS' : `RESULT: FAIL (${failed()} failed checks)`)
process.exitCode = failed() === 0 ? 0 : 1
