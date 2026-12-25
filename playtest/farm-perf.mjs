// Performance playtest of Tillwick: frame times while the farmer runs across a fully planted field.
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
// Corners of a lap with no tree, fence or building on the way (today's 40x28 map).
const LAP = [
  { tx: 37, ty: 5, key: 'ArrowRight', axis: 'x' },
  { tx: 37, ty: 25, key: 'ArrowDown', axis: 'y' },
  { tx: 2, ty: 25, key: 'ArrowLeft', axis: 'x' },
  { tx: 2, ty: 5, key: 'ArrowUp', axis: 'y' },
]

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

/** Make a farm, then rewrite its save so that PLOTS soil tiles are tilled and planted. There is no DEV hook for it. */
async function plantFarm(page, base) {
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
  return page.evaluate(async (target) => {
    const { tileAt } = await import('/src/farm/engine/map.ts')
    const { MAP_W, MAP_H } = await import('/src/farm/engine/constants.ts')
    const { cropDef, growsIn } = await import('/src/farm/engine/crops.ts')
    const { CROPS } = await import('/src/farm/engine/constants.ts')
    const save = JSON.parse(localStorage.getItem('farm.save'))
    // A growing crop out of its season makes the save invalid.
    const kinds = Object.keys(CROPS).filter((k) => growsIn(k, save.season))
    save.plots = {}
    let n = 0
    for (let y = 0; y < MAP_H && n < target; y += 1) {
      for (let x = 0; x < MAP_W && n < target; x += 1) {
        if (tileAt(x, y) !== 'soil') continue
        const kind = kinds[n % kinds.length]
        // Every growth stage and both soil states, so all the sprites are in play.
        save.plots[String(y * MAP_W + x)] = { watered: n % 2 === 0, crop: { kind, days: n % (cropDef(kind).growthDays + 1), withered: false } }
        n += 1
      }
    }
    localStorage.setItem('farm.save', JSON.stringify(save))
    return n
  }, PLOTS)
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

async function runLaps(page) {
  await walkTo(page, 2, 5)
  await standStill(page)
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
  for (let i = 0; Date.now() < end; i += 1) {
    const { tx, ty, key, axis } = LAP[i % LAP.length]
    const goal = { x: tx, y: ty }
    await page.keyboard.down(key)
    await waitUntil(async () => claimedTile(await farm(page, 'player'))[axis] === goal[axis] || Date.now() >= end, { timeoutMs: 15_000, everyMs: 25, what: `run to (${tx},${ty})` })
    await page.keyboard.up(key)
    if (Date.now() < end) await standStill(page)
  }
  await page.keyboard.up('Shift')
  return page.evaluate(() => {
    window.__perfStop = true
    return window.__perfFrames
  })
}

const percentile = (sorted, p) => Math.round(sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] * 100) / 100

const vitePort = await freePort()
let vite = null
let browser = null
let result = null
try {
  vite = await startViteDev(vitePort)
  const launched = await launch()
  browser = launched.browser
  const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1 })
  const page = await context.newPage()
  watchErrors(page, 'perf', errors)
  const base = `http://localhost:${vitePort}`
  const planted = await plantFarm(page, base)
  const firstFrameMs = Math.round(await openFarm(page, base))
  const plots = Object.keys((await farm(page, 'state')).plots).length
  check(`the save loaded with ${PLOTS} planted plots`, plots === PLOTS && planted === PLOTS, `${plots} loaded, ${planted} written`)
  await sleep(1000)
  const displayObjects = (await farm(page, 'renderCounts'))?.displayObjects ?? null
  const gpu = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl')
    const info = gl?.getExtension('WEBGL_debug_renderer_info')
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown'
  })
  await shotTo(page, 'farm-perf', 'field')
  const frames = (await runLaps(page)).sort((a, b) => a - b)
  result = {
    medianMs: percentile(frames, 50),
    p95Ms: percentile(frames, 95),
    p99Ms: percentile(frames, 99),
    frames: frames.length,
    firstFrameMs,
    displayObjects,
    plots,
    viewport: VIEWPORT,
    browser: `${launched.name} ${browser.version()}`,
    gpu,
    commit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim(),
  }
  console.log(JSON.stringify(result, null, 2))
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
  for (const key of ['medianMs', 'p99Ms']) {
    const max = Math.max(baseline[key] * LIMIT, baseline[key] + FLOOR_MS)
    const line = `${key} ${result[key]} ms, baseline ${baseline[key]} ms, limit ${max.toFixed(2)} ms`
    console.log(line)
    check(`${key} is within the limit`, result[key] <= max, line)
  }
}
if (write && result !== null && failed() === 0) writeFileSync(BASELINE, `${JSON.stringify(result, null, 2)}\n`)
console.log(failed() === 0 ? 'RESULT: PASS' : `RESULT: FAIL (${failed()} failed checks)`)
process.exitCode = failed() === 0 ? 0 : 1
