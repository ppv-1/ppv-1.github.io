// Browser playtest of Tillwick's sound (specs/farm/clearing.md rule 8; CL-AC-37). Starts its own Vite dev server.
// Run: node playtest/farm-audio.mjs [--headed]. Exit 0 = pass. Nothing is heard: the DEV list `sounds` shows what was
// asked for, and an init script counts AudioContexts and the running rain loop.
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

const FOLDER = 'farm-audio'
// No rain before summer on this seed, so the first days are watered by hand.
const SEED = 2097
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

/** Counts contexts, and keeps the looping sources started without arguments (the rain loop; effects start at a time). */
function spy() {
  window.__audio = { made: 0, loops: new Set() }
  const Real = window.AudioContext
  window.AudioContext = class extends Real {
    constructor(...args) {
      super(...args)
      window.__audio.made += 1
    }
  }
  const { start, stop } = AudioBufferSourceNode.prototype
  AudioBufferSourceNode.prototype.start = function (...args) {
    if (this.loop && args.length === 0) window.__audio.loops.add(this)
    return start.apply(this, args)
  }
  AudioBufferSourceNode.prototype.stop = function (...args) {
    window.__audio.loops.delete(this)
    return stop.apply(this, args)
  }
}

const made = (page) => page.evaluate(() => window.__audio.made)
const loops = (page) => page.evaluate(() => window.__audio.loops.size)
const sounds = (page) => farm(page, 'sounds')
const shot = (page, name) => shotTo(page, FOLDER, name)

async function menuReady(page) {
  await page.getByRole('heading', { name: 'Tillwick' }).waitFor({ timeout: 30_000 })
  await waitUntil(() => page.evaluate(() => window.__farm !== undefined), { what: 'dev handle' })
}

async function inPlay(page) {
  await waitUntil(async () => (await farm(page, 'screen')) === 'play' && (await farm(page, 'player')) !== null, { timeoutMs: 60_000, what: 'play screen' })
  await page.locator('canvas').first().waitFor({ timeout: 15_000 })
  await sleep(500)
}

const count = (list, id) => list.filter((s) => s === id).length
/** Do `act` and check that one of `ids` is asked for once more. */
async function asks(page, name, ids, act) {
  const before = await sounds(page)
  await act()
  await sleep(300)
  const after = await sounds(page)
  check(name, ids.some((id) => count(after, id) > count(before, id)), `${JSON.stringify(before.slice(-6))} -> ${JSON.stringify(after.slice(-6))}`)
}

async function nextDay(page) {
  await page.evaluate(() => window.__farm.setTimeScale(1000))
  await waitOverlay(page, 'summary', 40_000)
  await page.evaluate(() => window.__farm.setTimeScale(1))
  await sleep(700) // the summary button ignores input for 600 ms
  await dialog(page).getByRole('button', { name: /^Start / }).click()
  await waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'summary closed' })
  await sleep(200)
}

// DEV `place`: what is under test is the sound, not the walk.
async function jump(page, x, y, facing) {
  if (!(await page.evaluate((a) => window.__farm.place(...a), [x, y, facing]))) throw new Error(`place(${x},${y}) refused`)
  await sleep(150)
}
const toPlot = (page) => jump(page, 5, 5, 'down')

async function play(page, base) {
  await page.goto(`${base}/farm/?seed=${SEED}`)
  await menuReady(page)
  await sleep(500)
  check('no AudioContext before the first press', (await made(page)) === 0, String(await made(page)))
  await page.keyboard.press('Tab')
  await sleep(200)
  check('one AudioContext after the first press', (await made(page)) === 1, String(await made(page)))
  await page.getByRole('button', { name: 'New farm' }).click()
  await createWithDefaults(page)
  await inPlay(page)

  await toPlot(page)
  await press(page, 'Digit1')
  await asks(page, 'tilling asks for soil', ['soil'], () => press(page, 'Space'))
  await press(page, 'Digit3')
  await asks(page, 'planting asks for seed', ['seed'], () => press(page, 'Space'))
  await press(page, 'Digit2')
  await asks(page, 'watering asks for pour', ['pour'], () => press(page, 'Space'))
  await asks(page, 'a refused action asks for refuse', ['refuse'], () => press(page, 'Space'))
  await asks(page, 'the day end asks for night', ['night'], () => nextDay(page))
  // A dewbulb takes 3 watered days.
  for (let day = 2; day <= 3; day += 1) {
    await toPlot(page)
    await press(page, 'Digit2')
    await press(page, 'Space')
    await nextDay(page)
  }
  await toPlot(page)
  await asks(page, 'harvesting asks for pick or shine', ['pick', 'shine'], () => press(page, 'KeyE'))
  await jump(page, 21, 5, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'shipping')
  await asks(page, 'a sale asks for coin', ['coin'], () => dialog(page).getByRole('button', { name: /^Ship all \d/ }).first().click())
  await press(page, 'Escape')
  await waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'bin closed' })

  // A hit, once the clearing tools are released.
  const switches = await farm(page, 'switches')
  if (switches.clearingTools && switches.overgrowth) {
    const weed = await page.evaluate(() => window.__farm.nearestObject('weed'))
    await jump(page, weed.stand.x, weed.stand.y, weed.stand.facing)
    const hook = (await farm(page, 'player')).inventory.findIndex((s) => s?.item === 'tanglehook')
    await press(page, `Digit${hook + 1}`)
    await asks(page, 'cutting a weed asks for cut', ['cut'], () => press(page, 'Space'))
  } else console.log('SKIP: the hit sound, clearing tools are switched off')

  // Volume and mute.
  await press(page, 'Escape')
  await waitOverlay(page, 'pause')
  const slider = dialog(page).getByRole('slider', { name: 'Volume' })
  const mute = dialog(page).getByRole('switch', { name: 'Mute' })
  check('the pause sheet has Volume 5 and Mute off', (await slider.inputValue()) === '5' && (await mute.getAttribute('aria-checked')) === 'false')
  await slider.focus()
  await press(page, 'Home')
  for (let i = 0; i < 3; i += 1) await press(page, 'ArrowRight')
  await mute.focus()
  await press(page, 'Enter')
  await shot(page, 'pause-sound')
  await page.reload()
  await menuReady(page)
  check('no AudioContext after a reload until a press', (await made(page)) === 0, String(await made(page)))
  await page.getByRole('button', { name: /^Continue/ }).click()
  await inPlay(page)
  await press(page, 'Escape')
  await waitOverlay(page, 'pause')
  check('volume and mute survive a reload', (await slider.inputValue()) === '3' && (await mute.getAttribute('aria-checked')) === 'true', `${await slider.inputValue()}, ${await mute.getAttribute('aria-checked')}`)
  await mute.click() // unmuted again for the rain
  await press(page, 'Escape')
  await dialog(page).waitFor({ state: 'detached' })
  await press(page, 'Escape')
  await waitOverlay(page, 'pause')
  await dialog(page).getByRole('button', { name: 'Save and quit' }).click()
  await waitUntil(async () => (await farm(page, 'screen')) === 'menu', { what: 'menu' })
}

async function rain(page) {
  const date = await page.evaluate(async (seed) => {
    const { weatherOn } = await import('/src/farm/engine/index.ts')
    const { DAYS_PER_SEASON, DEFAULT_SETTINGS } = await import('/src/farm/engine/constants.ts')
    const seasons = ['spring', 'summer', 'autumn']
    for (let i = 1; i < seasons.length * DAYS_PER_SEASON; i += 1) {
      const kind = weatherOn(seed, i, DEFAULT_SETTINGS)
      if (kind === 'rain' || kind === 'storm') return { seed, season: seasons[Math.floor(i / DAYS_PER_SEASON)], day: (i % DAYS_PER_SEASON) + 1 }
    }
    return null
  }, SEED)
  check('the seed has a rain day before winter', date !== null)
  check('writeFarm made a farm on a rain day', (await page.evaluate((d) => window.__farm.writeFarm(d), date)) === true)
  await page.reload()
  await menuReady(page)
  await page.getByRole('button', { name: /^Continue/ }).click()
  await inPlay(page)
  await waitUntil(async () => (await loops(page)) === 1, { timeoutMs: 5000, what: 'the rain loop' }).catch(() => {})
  check('the rain loop runs on a rain day', (await loops(page)) === 1 && (await sounds(page)).includes('rain'), `${await loops(page)} loops`)
  await shot(page, 'rain')
  await press(page, 'Escape')
  await waitOverlay(page, 'pause')
  await sleep(200)
  check('the rain loop stops on the pause sheet', (await loops(page)) === 0, `${await loops(page)} loops`)
  await press(page, 'Escape')
  await sleep(300)
  check('the rain loop starts again after the pause', (await loops(page)) === 1, `${await loops(page)} loops`)
}

let vite = null
let browser = null
try {
  const vitePort = await freePort()
  vite = await startViteDev(vitePort)
  browser = (await launch()).browser
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  await context.addInitScript(spy)
  const page = await context.newPage()
  watchErrors(page, 'audio', errors)
  await play(page, `http://localhost:${vitePort}`)
  await rain(page)
} catch (error) {
  console.error(error)
  check('script ran to the end', false, String(error?.message ?? error))
} finally {
  await browser?.close().catch(() => {})
  await shutdown([vite])
}
check('0 console errors and 0 page errors', errors.length === 0, errors.join(' | '))
console.log(failed() === 0 ? `RESULT: PASS, screenshots in playtest/out/${FOLDER}/` : `RESULT: FAIL (${failed()} failed checks)`)
process.exitCode = failed() === 0 ? 0 : 1
