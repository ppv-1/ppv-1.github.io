// Browser playtest of Tillwick's weather (specs/farm/almanac.md rules 2, 9.3, 9.5d, 9.8, 14.2). Real key presses.
// Starts its own Vite dev server and farm server on free ports. Run: node playtest/farm-weather.mjs [--headed]. Exit 0 = pass.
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
  walkTo,
  watchErrors,
} from './farm-helpers.mjs'

const FOLDER = 'farm-weather'
// Seed 296, by day index: 0 clear, 1 rain, 2 bright, 3 storm, 18 frost (autumn 5), 21 rain in winter.
const SEED = 296
const SHOT_DAYS = { 1: 'rain', 2: 'bright', 3: 'storm', 18: 'frost', 21: 'snow' }
const WET = ['rain', 'storm', 'snow']
const NOTE = {
  clear: 'Clear today. Dry plots need the Watering can.',
  rain: 'Rain today. Every plot is watered.',
  snow: 'Snow today. Every plot is watered.',
  storm: 'Storm today. Every plot is watered, and crops grow 2 days tonight.',
  bright: 'Bright today. Each harvest has a 30 % chance of one extra item.',
  frost: 'Frost today. Channels are frozen and water nothing. Dry plots need the Watering can.',
}
const { check, failed } = createChecks()
const errors = []

async function openPage(browser, base, label) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  watchErrors(page, label, errors)
  await page.goto(`${base}/farm/?seed=${SEED}`)
  await page.getByRole('heading', { name: 'Tillwick' }).waitFor({ timeout: 20_000 })
  await waitUntil(() => page.evaluate(() => window.__farm !== undefined), { what: 'dev handle' })
  return page
}

const inPlay = (page) => waitUntil(async () => (await farm(page, 'screen')) === 'play' && (await farm(page, 'player')) !== null, { timeoutMs: 60_000, what: 'play screen' })
const shot = (page, name) => shotTo(page, FOLDER, name)
/** A piece of the field with no HUD over it (its clock would differ). */
const fieldPng = async (page) => (await page.screenshot({ clip: { x: 900, y: 150, width: 400, height: 450 } })).toString('base64')

/** Today and tomorrow as the strip says them, lower case. */
async function strip(page) {
  const text = (await page.locator('.hud-weather').textContent()).toLowerCase()
  const match = /^(\w+?)tomorrow: (\w+)$/.exec(text)
  return match === null ? { today: text, tomorrow: '' } : { today: match[1], tomorrow: match[2] }
}

/** One row, nothing cut off, inside the window, with the widest content. `words` says if the weather words are drawn. */
async function stripFits(page, label, width, height, words) {
  await page.setViewportSize({ width, height })
  await sleep(250)
  // Written, measured and put back in one go, so neither React nor the clock writer sees it.
  const info = await page.evaluate(() => {
    const el = document.querySelector('.hud-status')
    const undo = []
    const put = (selector, text) => {
      const node = el.querySelector(selector).firstChild
      const old = node.nodeValue
      node.nodeValue = text
      undo.push(() => { node.nodeValue = old })
    }
    const add = (parent, html) => {
      parent.insertAdjacentHTML('beforeend', html)
      const added = parent.lastElementChild
      undo.push(() => added.remove())
    }
    put('.hud-gold .hud-num', '999999')
    put('.hud-date', 'Autumn 14, year 1')
    put('.hud-short-date', 'Aut 14, Y1')
    put('.hud-sky-word', 'Bright')
    // The widest room code: W is the widest of its letters.
    if (el.querySelector('.hud-room') !== null) for (const at of ['.hud-room-wide .hud-num', '.hud-room-narrow']) put(at, 'WWWWWW')
    if (el.querySelector('.hud-tired') === null) add(el.querySelector('.hud-energy'), '<span class="tw-warn hud-tired">Tired</span>')
    add(el, '<span class="tw-warn hud-chip">Not saved</span>')
    const r = el.getBoundingClientRect()
    const centre = r.top + r.height / 2
    const kids = [...el.querySelectorAll('span, button')].map((k) => k.getBoundingClientRect()).filter((b) => b.width > 1)
    const result = {
      right: r.right, h: r.height, over: el.scrollWidth - el.clientWidth,
      oneRow: kids.every((b) => b.top <= centre && b.bottom >= centre),
      words: document.querySelector('.hud-sky-word').getBoundingClientRect().width > 1,
    }
    for (const back of undo.reverse()) back()
    return result
  })
  check(`${label} ${width}x${height}: the strip is one row and fits`, info.right <= width - 8 && info.over <= 0 && info.h <= 52 && info.oneRow, JSON.stringify(info))
  check(`${label} ${width}x${height}: ${words ? 'icon and words' : 'two icons, words only as names'}`, info.words === words)
}

async function soloPass(browser, base) {
  const page = await openPage(browser, base, 'solo')
  await page.getByRole('button', { name: 'New farm' }).click()
  await createWithDefaults(page)
  await inPlay(page)
  await page.locator('.hud-weather').waitFor()
  await walkTo(page, 5, 5)
  await face(page, 'down')
  await press(page, 'Digit1')
  await press(page, 'Space')
  await press(page, 'Digit3')
  await press(page, 'Space')
  await walkTo(page, 6, 5)
  await face(page, 'down')
  await press(page, 'Digit1')
  await press(page, 'Space')

  let now = await strip(page)
  check('day 1 is clear and the forecast is rain', now.today === 'clear' && now.tomorrow === 'rain', JSON.stringify(now))
  const wrong = []
  for (let day = 1; day <= 21; day += 1) {
    await page.evaluate(() => window.__farm.setTimeScale(1000))
    await waitOverlay(page, 'summary', 30_000)
    await page.evaluate(() => window.__farm.setTimeScale(1))
    const summary = await dialog(page).innerText()
    if (day === 1 || day === 3) await shot(page, `summary-${SHOT_DAYS[day]}`)
    await sleep(650) // the summary button ignores input for 600 ms
    await dialog(page).getByRole('button', { name: /^Start / }).click()
    await waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'summary closed' })
    await sleep(200)
    const next = await strip(page)
    if (next.today !== now.tomorrow) wrong.push(`day index ${day}: forecast ${now.tomorrow}, came ${next.today}`)
    if (!summary.includes(NOTE[next.today])) wrong.push(`day index ${day}: summary does not say "${NOTE[next.today]}"`)
    now = next
    const plots = Object.values((await farm(page, 'state')).plots)
    const wet = WET.includes(now.today)
    if (plots.length === 0 || !plots.every((p) => p.watered === wet)) wrong.push(`day index ${day}: ${now.today}, plots ${JSON.stringify(plots)}`)
    const kind = SHOT_DAYS[day]
    if (kind !== undefined) {
      check(`day index ${day} is ${kind}`, now.today === kind, now.today)
      await sleep(400)
      await shot(page, kind)
    }
    if (day === 1) {
      check('after a rainy night all plots are watered without the can', plots.length === 2 && plots.every((p) => p.watered), JSON.stringify(plots))
      check('the first-steps card does not ask for the can in the rain', /Rain today, so every plot is watered already\. When you are done, go to your front door and press E to sleep\./.test(await page.locator('.hud-tips').innerText()))
      await walkTo(page, 5, 5)
      await face(page, 'down')
      await press(page, 'Digit2')
      // On a busy computer the midnight notice of the fast night can still cover the hint.
      await waitUntil(async () => !/Midnight/.test(await page.locator('.hud-action').innerText()), { what: 'the midnight notice gone' })
      await sleep(200)
      check('the hint says the crop is watered', /Dewbulb: watered, 3 days to ripe/.test(await page.locator('.hud-action').innerText()), await page.locator('.hud-action').innerText())
      const moving = await fieldPng(page)
      await sleep(200)
      check('rain falls: two frames differ', moving !== (await fieldPng(page)))
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await sleep(400)
      const a = await fieldPng(page)
      await sleep(400)
      check('reduced motion: nothing falls, two frames are the same', a === (await fieldPng(page)))
      await shot(page, 'rain-reduced-motion')
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await stripFits(page, 'solo', 800, 700, false)
      check('800x700: the words are still there for a screen reader', (await strip(page)).today === 'rain')
      await shot(page, 'rain-800x700')
      await stripFits(page, 'solo', 900, 700, false)
      await stripFits(page, 'solo', 940, 700, false)
      await stripFits(page, 'solo', 1100, 700, true)
      await stripFits(page, 'solo', 1440, 900, true)
      await press(page, 'Escape')
      await waitOverlay(page, 'pause')
      await dialog(page).getByRole('button', { name: 'How to play' }).click()
      await openTopics(page)
      const heading = dialog(page).getByRole('heading', { name: 'Weather' })
      await heading.evaluate((el) => el.scrollIntoView())
      await shot(page, 'guide')
      await press(page, 'Escape')
      await press(page, 'Escape')
      await waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'resumed' })
    }
  }
  check('21 days: each forecast came true, each summary names the day, rain and nothing else waters', wrong.length === 0, wrong.join(' | '))

  // Weather off: the same farm with its setting changed in the save.
  await press(page, 'Escape')
  await waitOverlay(page, 'pause')
  await dialog(page).getByRole('button', { name: 'Save and quit' }).click()
  await waitUntil(async () => (await farm(page, 'screen')) === 'menu', { what: 'menu' })
  await page.evaluate(() => {
    const save = JSON.parse(localStorage.getItem('farm.save'))
    save.settings.weather = 'off'
    localStorage.setItem('farm.save', JSON.stringify(save))
  })
  await page.getByRole('button', { name: /^Continue/ }).click()
  await inPlay(page)
  await page.locator('.hud-status').waitFor()
  check('weather off: no weather and no forecast in the strip', (await page.locator('.hud-weather').count()) === 0)
  await page.evaluate(() => window.__farm.setTimeScale(1000))
  await waitOverlay(page, 'summary', 30_000)
  check('weather off: none in the day summary', !/ today\. /.test(await dialog(page).innerText()))
  await shot(page, 'off-summary')
  await page.context().close()
}

async function coopPass(browser, base) {
  const page = await openPage(browser, base, 'coop')
  await page.getByRole('button', { name: 'Co-op' }).click()
  await page.getByLabel('Your name').fill('Ada')
  await page.getByRole('button', { name: 'Host a new farm' }).click()
  await createWithDefaults(page)
  await inPlay(page)
  await page.locator('.hud-room').waitFor()
  // The server picks the seed here, so only day 1 is known.
  const now = await strip(page)
  check('co-op: the strip shows today and the forecast', now.today === 'clear' && now.tomorrow in NOTE, JSON.stringify(now))
  await stripFits(page, 'co-op', 1440, 900, true)
  await shot(page, 'coop-1440x900')
  await stripFits(page, 'co-op', 1410, 700, true)
  await stripFits(page, 'co-op', 1260, 700, false)
  await stripFits(page, 'co-op', 980, 700, false)
  await stripFits(page, 'co-op', 940, 700, false)
  await stripFits(page, 'co-op', 900, 700, false)
  await shot(page, 'coop-900x700')
  await stripFits(page, 'co-op', 800, 700, false)
  await shot(page, 'coop-800x700')
  await page.context().close()
}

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
  await soloPass(browser, base)
  await coopPass(browser, base)
} catch (error) {
  console.error(error)
  check('script ran to the end', false, String(error?.message ?? error))
} finally {
  await browser?.close().catch(() => {})
  await shutdown([vite, farmServer])
}
check('0 console errors and 0 page errors', errors.length === 0, errors.join(' | '))
console.log(`screenshots: playtest/out/${FOLDER}/`)
const bad = failed()
console.log(bad === 0 ? 'RESULT: PASS' : `RESULT: FAIL (${bad} failed checks)`)
process.exitCode = bad === 0 ? 0 : 1
