// Browser playtest of Tillwick, solo (specs/farm/ui.md FUX5: FU-AC-22, 29, 30, 36 to 42). Real key presses and clicks.
// Starts its own Vite dev server on a free port. Run: node playtest/farm-solo.mjs [--headed]. Exit 0 = pass.
import {
  canvasLitShare,
  createChecks,
  createWithDefaults,
  dialog,
  face,
  farm,
  freePort,
  launchEdge,
  press,
  shotTo,
  shutdown,
  sleep,
  standStill,
  startViteDev,
  tileOf,
  waitOverlay,
  waitUntil,
  walkTo,
  watchErrors,
} from './farm-helpers.mjs'

const FOLDER = 'farm-solo'
const { check, failed } = createChecks()
const errors = []
const netFailures = []
const screenshots = []

const bodyText = (page) => page.locator('body').innerText()

// Seed 2097 has no rain or storm before summer 7: the checks below count dry days.
const DRY_SEED = 2097

async function openPage(browser, base, viewport, label, url = `/farm/?seed=${DRY_SEED}`) {
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  watchErrors(page, label, errors)
  page.on('response', (r) => {
    if (r.status() >= 400) netFailures.push(`[${label}] HTTP ${r.status()} ${r.url()}`)
  })
  page.on('requestfailed', (r) => netFailures.push(`[${label}] request failed ${r.url()}`))
  await page.goto(`${base}${url}`)
  await page.getByRole('heading', { name: 'Tillwick' }).waitFor({ timeout: 20_000 })
  await waitUntil(() => page.evaluate(() => window.__farm !== undefined), { what: 'dev handle' })
  return page
}

async function snap(page, size, name) {
  screenshots.push(await shotTo(page, FOLDER, `${size}-${name}`))
}

/** Layout checks of the single-row status strip (.hud-status) at spawn. */
async function stripChecks(page, size, maxHeight) {
  const info = await page.evaluate(() => {
    const el = document.querySelector('.hud-status')
    if (!el) return null
    const r = el.getBoundingClientRect()
    const cam = window.__farm.camera
    const p = window.__farm.player
    const dpr = devicePixelRatio
    const sx = ((p.x * 16) / 1000 * cam.zoom - cam.offsetX) / dpr
    const sy = ((p.y * 16) / 1000 * cam.zoom - cam.offsetY) / dpr
    const half = (8 * cam.zoom) / dpr
    const tall = (32 * cam.zoom) / dpr
    const box = { l: sx - half, r: sx + half, t: sy - tall, b: sy }
    const overlap = !(box.r <= r.left || box.l >= r.right || box.b <= r.top || box.t >= r.bottom)
    return { rect: { l: r.left, t: r.top, w: r.width, h: r.height }, player: box, overlap }
  })
  check(`FU-AC-41 ${size}: status strip exists`, info !== null)
  if (info === null) return
  check(`FU-AC-41 ${size}: status strip is one row under ${maxHeight} px`, info.rect.h < maxHeight, JSON.stringify(info.rect))
  check(`FU-AC-41 ${size}: status strip does not overlap the player at spawn`, !info.overlap, JSON.stringify(info))
}

async function newFarm(page) {
  await page.getByRole('button', { name: 'New farm' }).click()
  await createWithDefaults(page)
  await waitUntil(async () => (await farm(page, 'screen')) === 'play' && (await farm(page, 'player')) !== null, { what: 'play screen' })
  await page.locator('canvas').first().waitFor({ timeout: 15_000 })
  await sleep(500)
}

const slotCount = (state, player, item) => player.inventory.reduce((n, s) => n + (s && s.item === item ? s.count : 0), 0)
const plotKey = (x, y) => String(y * 96 + x)

/** Raise the time scale until `pred(clock)` holds, then put it back to 1. */
async function runClockUntil(page, pred, what) {
  await page.evaluate(() => window.__farm.setTimeScale(100))
  try {
    await waitUntil(async () => pred(await farm(page, 'clock')), { timeoutMs: 20_000, everyMs: 20, what })
  } finally {
    await page.evaluate(() => window.__farm.setTimeScale(1))
  }
}

/** End the day by passing out at 02:00 (time scale 1000), read the summary, press the Start button. Returns the summary text. */
async function endDayByPassingOut(page) {
  await page.evaluate(() => window.__farm.setTimeScale(1000))
  await waitOverlay(page, 'summary', 30_000)
  const text = await dialog(page).innerText()
  return text
}

async function startNextDay(page) {
  await sleep(700) // the summary button ignores input for 600 ms after opening
  await dialog(page).getByRole('button', { name: /^Start (Spring|Summer|Autumn|Winter) \d+$/ }).click()
  await waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'summary closed' })
  await page.evaluate(() => window.__farm.setTimeScale(1))
  await sleep(150)
}

async function sleepAtDoor(page) {
  await walkTo(page, 5, 5)
  await face(page, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'sleep')
  await dialog(page).getByRole('button', { name: 'Sleep' }).click()
  await waitOverlay(page, 'summary', 15_000)
  if (!earlySpaceDone) {
    earlySpaceDone = true
    const opened = Date.now()
    await page.keyboard.press('Space')
    await page.keyboard.press('Enter')
    const early = Date.now() - opened
    await sleep(100)
    check('summary ignores Space and Enter within 300 ms of opening', early < 300 && (await farm(page, 'overlay')) === 'summary', `${early} ms, overlay ${await farm(page, 'overlay')}`)
  }
  return dialog(page).innerText()
}
let earlySpaceDone = false

/** FU-AC-40 for one open overlay: first control focused, Tab trapped, Escape closes, focus on body. */
async function focusCycle(page, name, openKey, closeWithEscape = true, dialogFocus = false) {
  const inDialog = () => page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))
  const firstFocused = await page.evaluate((dialogFocus) => {
    const d = document.querySelector('[role="dialog"]')
    const a = document.activeElement
    if (!d || !a) return false
    if (a === d) return dialogFocus
    return d.contains(a) && /^(BUTTON|INPUT|A|SELECT|TEXTAREA)$/.test(a.tagName)
  }, dialogFocus)
  check(`FU-AC-40 ${name}: focus moves to a control inside on open`, firstFocused)
  let trapped = true
  for (let i = 0; i < 40; i += 1) {
    await page.keyboard.press('Tab')
    if (!(await inDialog())) trapped = false
  }
  for (let i = 0; i < 5; i += 1) {
    await page.keyboard.press('Shift+Tab')
    if (!(await inDialog())) trapped = false
  }
  check(`FU-AC-40 ${name}: Tab stays inside the dialog`, trapped)
  const labelled = await page.evaluate(() => {
    const d = document.querySelector('[role="dialog"]')
    return d?.getAttribute('aria-modal') === 'true' && !!d.getAttribute('aria-labelledby')
  })
  check(`FU-AC-40 ${name}: dialog is modal and labelled`, labelled)
  if (closeWithEscape) {
    await page.keyboard.press('Escape')
    await waitUntil(async () => (await farm(page, 'overlay')) === null, { timeoutMs: 5000, what: `${name} closed by Escape` })
    check(`FU-AC-40 ${name}: Escape closes, focus on body`, await page.evaluate(() => document.activeElement === document.body))
  }
}

// ---------------------------------------------------------------------------------------------------------------
async function corePass(browser, base) {
  const SIZE = '1440x900'
  const page = await openPage(browser, base, { width: 1440, height: 900 }, 'solo-1440')

  // Menu (FU-AC-37 first half, FU-AC-22 handle shape).
  check('menu: no Continue without a save', (await page.getByRole('button', { name: /^Continue/ }).count()) === 0)
  check('menu: New farm, Co-op and Controls buttons', (await page.getByRole('button', { name: 'New farm' }).count()) === 1 && (await page.getByRole('button', { name: 'Co-op' }).count()) === 1 && (await page.getByRole('button', { name: 'Controls' }).count()) === 1)
  const allGames = page.getByRole('link', { name: 'All games' })
  check('menu: "All games" link to ../', (await allGames.count()) === 1 && (await allGames.getAttribute('href')) === '../')
  await snap(page, SIZE, 'menu')
  await page.getByRole('button', { name: 'Controls' }).click()
  await waitOverlay(page, 'controls')
  await snap(page, SIZE, 'controls')
  await focusCycle(page, 'controls', null)

  const handle = await page.evaluate(() => {
    const keys = ['screen', 'overlay', 'mode', 'status', 'state', 'player', 'clock', 'camera', 'target', 'timeScale', 'backend', 'renderCounts', 'hudCommits']
    const out = { keys: keys.filter((k) => !(k in window.__farm)), frozen: Object.isFrozen(window.__farm) }
    const before = window.__farm
    try { window.__farm = 1 } catch { /* strict mode throws, sloppy ignores */ }
    out.sameObject = window.__farm === before
    out.deletable = delete window.__farm === true || window.__farm === undefined
    const errs = []
    for (const bad of [0, 1001, 1.5, NaN]) {
      try { window.__farm.setTimeScale(bad); errs.push('no throw ' + bad) } catch (e) { if (!(e instanceof RangeError)) errs.push('wrong error ' + bad) }
    }
    out.badValues = errs
    out.noSession = window.__farm?.setTimeScale?.(5)
    return out
  })
  check('FU-AC-22 handle has every rule 12 getter, is frozen and cannot be replaced or deleted', handle.keys.length === 0 && handle.frozen && handle.sameObject && !handle.deletable, JSON.stringify(handle))
  check('FU-AC-22 setTimeScale throws RangeError for 0, 1001, 1.5, NaN', handle.badValues.length === 0, JSON.stringify(handle.badValues))
  check('FU-AC-22 setTimeScale returns false with no session', handle.noSession === false, String(handle.noSession))

  // Play screen.
  await newFarm(page)
  check('solo: mode solo, screen play', (await farm(page, 'mode')) === 'solo' && (await farm(page, 'screen')) === 'play')
  const st0 = await farm(page, 'state')
  check('the seed from ?seed=', st0.seed === DRY_SEED, String(st0.seed))
  check('FU-AC-29 backend is webgl', (await farm(page, 'backend')) === 'webgl', String(await farm(page, 'backend')))
  check('one canvas', (await page.locator('canvas').count()) === 1)
  const lit = await canvasLitShare(page)
  check('FU-AC-29 canvas is not blank', lit.lit > 0.05 && lit.colours > 4, JSON.stringify(lit))
  await snap(page, SIZE, 'play')

  // FU-AC-22: returned state is a copy; time scale 100 runs the clock ~100x.
  const copyOk = await page.evaluate(() => {
    const s = window.__farm.state
    s.gold = -5
    return window.__farm.state.gold === 150
  })
  check('FU-AC-22 changing a returned state changes nothing', copyOk)
  const t0 = (await farm(page, 'state')).time
  const w0 = Date.now()
  check('FU-AC-22 setTimeScale(100) returns true in solo', (await page.evaluate(() => window.__farm.setTimeScale(100))) === true)
  await sleep(600)
  const t1 = (await farm(page, 'state')).time
  const w1 = Date.now()
  await page.evaluate(() => window.__farm.setTimeScale(1))
  const ratio = (t1 - t0) / (w1 - w0)
  check('FU-AC-22 game clock runs about 100 times faster', ratio > 60 && ratio < 140, `ratio ${ratio.toFixed(1)}`)
  check('timeScale getter reads 1 after reset', (await farm(page, 'timeScale')) === 1)

  // FU-AC-41 layout and HUD content at 1440x900.
  const layout = await page.evaluate(() => {
    const c = document.querySelector('canvas').getBoundingClientRect()
    const de = document.documentElement
    return { c: { w: c.width, h: c.height, x: c.x, y: c.y }, noScroll: de.scrollWidth <= innerWidth && de.scrollHeight <= innerHeight, pressed: document.querySelectorAll('[aria-pressed]').length }
  })
  check('FU-AC-41 canvas fills the 1440x900 play screen', layout.c.w >= 1438 && layout.c.h >= 898 && layout.c.x <= 1 && layout.c.y <= 1, JSON.stringify(layout.c))
  check('FU-AC-41 page does not scroll', layout.noScroll)
  const cam = await farm(page, 'camera')
  check('FU-AC-10 zoom is 3 at 1440x900', cam?.zoom === 3, JSON.stringify(cam))
  const body = await bodyText(page)
  check('FU-AC-41 HUD shows date, gold and energy', /Spring 3?|Spring 1|Spr 1/.test(body) && /Gold/.test(body) && /Energy/.test(body) && /\b100\/100\b/.test(body), body.slice(0, 200).replace(/\n/g, ' | '))
  await stripChecks(page, '1440x900', 60)
  check('FU-AC-41 hotbar has 8 slots', layout.pressed >= 8, String(layout.pressed))
  check('FU-AC-41 action line names a key', /Space|E:/.test(body))

  // FU-AC-36: walk 3 s at scale 1.
  const clockNode = page.getByText(/^\d\d:\d\d$/).first()
  const clk0 = await clockNode.innerText()
  const hc0 = await farm(page, 'hudCommits')
  await page.keyboard.down('ArrowRight')
  const seen = new Set([clk0])
  const walkEnd = Date.now() + 3000
  while (Date.now() < walkEnd) {
    seen.add(await clockNode.innerText())
    await sleep(100)
  }
  await page.keyboard.up('ArrowRight')
  const hc1 = await farm(page, 'hudCommits')
  const moved = (await farm(page, 'player')).x
  check('FU-AC-36 walking 3 s commits the HUD at most 30 times', hc1 - hc0 <= 30, `${hc1 - hc0} commits`)
  check('FU-AC-36 the clock text changes with the game minute', seen.size >= 3, JSON.stringify([...seen]))
  check('walking right with real keys moved the player', moved > 4500 + 3000, String(moved))
  // FU-AC-64: Shift with a direction runs, at about 7 tiles per second of game time against 4 walking.
  const pace = async (keys) => {
    for (const k of keys) await page.keyboard.down(k)
    await sleep(400) // turned and under way
    const read = () => page.evaluate(() => { const s = window.__farm.state; const p = Object.values(s.players)[0]; return { t: s.time, x: p.x, run: p.run } })
    const p0 = await read()
    await sleep(700)
    const p1 = await read()
    for (const k of [...keys].reverse()) await page.keyboard.up(k)
    await standStill(page)
    return { run: p1.run, tilesPerS: Math.abs(p1.x - p0.x) / (p1.t - p0.t) }
  }
  await standStill(page)
  const ran = await pace(['Shift', 'ArrowLeft'])
  const walked = await pace(['ArrowRight'])
  check('FU-AC-64 holding Shift runs at about 7 tiles/s', ran.run && ran.tilesPerS > 6.4 && ran.tilesPerS < 7.8, JSON.stringify(ran))
  check('FU-AC-64 without Shift the farmer walks at 4 tiles/s', !walked.run && walked.tilesPerS > 3.5 && walked.tilesPerS < 4.5, JSON.stringify(walked))
  // One task for both reads: a farm minute is 0.4 s, so it can pass between two round trips. The HUD writes the text in the frame that moves the clock.
  const shown = await page.evaluate(() => {
    const c = window.__farm.clock
    const text = [...document.querySelectorAll('.hud-status *')].map((n) => n.textContent).find((t) => /^\d\d:\d\d$/.test(t))
    return { text, want: [c.hour, c.minute].map((n) => String(n).padStart(2, '0')).join(':') }
  })
  check('clock text equals the state clock', shown.text === shown.want, JSON.stringify(shown))

  // Inventory (FU-AC-40, screenshot).
  await walkTo(page, 5, 5)
  await press(page, 'KeyI')
  await waitOverlay(page, 'inventory')
  await snap(page, SIZE, 'inventory')
  const invCount = await page.evaluate(() => document.querySelectorAll('[role="dialog"] [aria-pressed]').length)
  check('inventory shows 24 slots', invCount === 24, String(invCount))
  await focusCycle(page, 'inventory', 'KeyI')
  await press(page, 'Space')
  check('FU-AC-40 Space during play presses no button (no overlay opened)', (await farm(page, 'overlay')) === null && (await page.evaluate(() => document.activeElement === document.body)))

  // FU-AC-54: Space and ArrowRight held for 1.5 s from row 8 till a run of plots, one per newly faced tile.
  await walkTo(page, 2, 8)
  await face(page, 'right')
  await press(page, 'Digit1')
  await page.keyboard.down('Space')
  await page.keyboard.down('ArrowRight')
  await sleep(1500)
  await page.keyboard.up('ArrowRight')
  await page.keyboard.up('Space')
  await standStill(page)
  const rowPlots = Object.keys((await farm(page, 'state')).plots).map(Number).filter((k) => Math.floor(k / 96) === 8).map((k) => k % 96).sort((m, n) => m - n)
  let run = 0
  for (let i = 0, cur = 0; i < rowPlots.length; i += 1) {
    cur = i > 0 && rowPlots[i] === rowPlots[i - 1] + 1 ? cur + 1 : 1
    run = Math.max(run, cur)
  }
  check('FU-AC-54 holding Space and ArrowRight 1.5 s tills at least 4 plots in a row', run >= 4, JSON.stringify(rowPlots))

  // Till, plant, water at (5,6) standing on (5,5).
  await walkTo(page, 5, 5)
  await face(page, 'down')
  const tgt = await farm(page, 'target')
  check('target tile is the faced tile (5,6)', tgt && tgt.x === 5 && tgt.y === 6, JSON.stringify(tgt))
  const e0 = (await farm(page, 'player')).energy
  await press(page, 'Digit1')
  await press(page, 'Space')
  let state = await farm(page, 'state')
  check('hoe on soil: plot created', state.plots[plotKey(5, 6)] !== undefined)
  check('hoe costs 4 energy', (await farm(page, 'player')).energy === e0 - 4, String((await farm(page, 'player')).energy))
  await press(page, 'Digit3')
  await press(page, 'Space')
  state = await farm(page, 'state')
  check('seed on plot: dewbulb planted, one seed used', state.plots[plotKey(5, 6)]?.crop?.kind === 'dewbulb' && slotCount(state, (await farm(page, 'player')), 'dewbulbSeed') === 8)
  await press(page, 'Digit2')
  await press(page, 'Space')
  state = await farm(page, 'state')
  check('can on plot: watered', state.plots[plotKey(5, 6)]?.watered === true)
  await press(page, 'Space')
  await sleep(100)
  check('watering twice is refused with a message', /Already watered today/.test(await bodyText(page)))
  await snap(page, SIZE, 'planted')

  // Shipping panel (empty), then sleep.
  await walkTo(page, 21, 5)
  await face(page, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'shipping')
  check('shipping panel opens at the bin', /bin/i.test(await dialog(page).innerText()))
  await focusCycle(page, 'shipping', 'KeyE')

  // FU-AC-54: Space held beside the bin opens nothing.
  await face(page, 'up')
  await page.keyboard.down('Space')
  await sleep(500)
  await page.keyboard.up('Space')
  check('FU-AC-54 holding Space next to the bin leaves no overlay open', (await farm(page, 'overlay')) === null, String(await farm(page, 'overlay')))

  const sleepPrompt = (async () => {
    await walkTo(page, 5, 5)
    await face(page, 'up')
    await press(page, 'KeyE')
    await waitOverlay(page, 'sleep')
  })()
  await sleepPrompt
  check('sleep prompt text', /Go to sleep\?/.test(await dialog(page).innerText()))
  await focusCycle(page, 'sleep', 'KeyE')
  const s1 = await sleepAtDoor(page)
  check('day 1 summary after sleeping (date and Start day button)', /Start Spring 2/.test(s1) && /Summer|Spring 2|spring 2/i.test(s1), s1.replace(/\n/g, ' | ').slice(0, 200))
  await snap(page, SIZE, 'summary')
  await focusCycle(page, 'summary', null, false, true)
  await page.keyboard.press('Escape')
  await sleep(150)
  check('FU-AC-40 Escape does not close the summary', (await farm(page, 'overlay')) === 'summary')
  const sleepClock = await farm(page, 'clock')
  await startNextDay(page)
  check('day 2 begins at 06:00 of spring day 2', (await farm(page, 'clock')).day === 2 && sleepClock.day === 2, JSON.stringify(await farm(page, 'clock')))
  check('FU-AC-40 summary closes only by its button, focus goes to body', await page.evaluate(() => document.activeElement === document.body))

  // Days 2 and 3: water each morning; day 2 sleeps, day 3 passes out.
  const waterMorning = async () => {
    await walkTo(page, 5, 5)
    await face(page, 'down')
    await press(page, 'Digit2')
    await press(page, 'Space')
    const s = await farm(page, 'state')
    return s.plots[plotKey(5, 6)]
  }
  // Shop closed at 06:00 (FU-AC-40, shop rules). On the morning of day 2: by now day 1 is long past 09:00.
  check('the shop check starts before opening time', (await farm(page, 'clock')).dayMinute < 540, JSON.stringify(await farm(page, 'clock')))
  await walkTo(page, 14, 4)
  await face(page, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'shop')
  const shopClosedText = await dialog(page).innerText()
  check('shop at 06:00 shows the opening hours and the closed reason', /09:00/.test(shopClosedText) && /18:00|closed|open from/i.test(shopClosedText), shopClosedText.replace(/\n/g, ' | ').slice(0, 200))
  await focusCycle(page, 'shop', 'KeyE')

  // Advance to 09:00 (time scale), buy a seed.
  await runClockUntil(page, (c) => c && c.dayMinute >= 541, 'shop hours')
  await press(page, 'KeyE')
  await waitOverlay(page, 'shop')
  const goldBefore = (await farm(page, 'state')).gold
  await dialog(page).getByRole('button', { name: 'Buy 1 for 20' }).click()
  await sleep(200)
  const afterBuy = await farm(page, 'state')
  check('buy 1 dewbulb seed during shop hours', afterBuy.gold === goldBefore - 20 && slotCount(afterBuy, afterBuy.players[Object.keys(afterBuy.players)[0]], 'dewbulbSeed') === 9, `gold ${goldBefore} -> ${afterBuy.gold}`)
  check('shop result line names the purchase', /Bought 1 .*for 20 gold/.test(await dialog(page).innerText()), (await dialog(page).innerText()).replace(/\n/g, ' | ').slice(-120))
  await snap(page, SIZE, 'shop')
  await press(page, 'Escape')
  await waitOverlay(page, 'inventory').catch(() => {})
  await waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'shop closed' })

  let plot = await waterMorning()
  check('day 2: crop grew one day and is watered again', plot?.crop?.days === 1 && plot.watered === true, JSON.stringify(plot))
  const s2 = await sleepAtDoor(page)
  check('day 2 summary', /Start Spring 3/.test(s2))
  await startNextDay(page)
  plot = await waterMorning()
  check('day 3: crop at 2 days and watered', plot?.crop?.days === 2 && plot.watered === true, JSON.stringify(plot))
  const s3 = await endDayByPassingOut(page)
  check('passing out at 02:00 shows the passed-out line', /passed out|too late/i.test(s3), s3.replace(/\n/g, ' | ').slice(0, 200))
  await snap(page, SIZE, 'summary-passout')
  await startNextDay(page)
  const energyMorning = (await farm(page, 'player')).energy
  check('after passing out the next morning starts at 50 energy', energyMorning === 50, String(energyMorning))

  // Day 4: ripe. Harvest with E, ship at the bin, end the day, gold above 150.
  await walkTo(page, 5, 5)
  await face(page, 'down')
  state = await farm(page, 'state')
  check('day 4 morning: the crop is ripe (3 growth days)', state.plots[plotKey(5, 6)]?.crop?.days === 3, JSON.stringify(state.plots[plotKey(5, 6)]))
  await press(page, 'KeyE')
  state = await farm(page, 'state')
  const player = await farm(page, 'player')
  const produce = slotCount(state, player, 'dewbulb')
  check('E harvests the ripe dewbulb', produce >= 1 && state.plots[plotKey(5, 6)]?.crop === null, String(produce))
  await snap(page, SIZE, 'harvested')
  await walkTo(page, 21, 5)
  await face(page, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'shipping')
  await dialog(page).getByRole('button', { name: /Ship all/ }).first().click()
  await sleep(200)
  state = await farm(page, 'state')
  check('Ship all puts the produce in the bin', state.bin.reduce((n, s) => n + s.count, 0) === produce, JSON.stringify(state.bin))
  await snap(page, SIZE, 'shipping')
  await press(page, 'Escape')
  await waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'shipping closed' })
  const s4 = await sleepAtDoor(page)
  // clearing.md rule 1.9: the rarity roll is keyed by the map size. This seed's tile (5,6) now rolls rare: 150% of 50 gold.
  const earned = produce * 75
  check('day 4 summary lists the shipped Dewbulb and the earnings', new RegExp(`Rare Dewbulb x ${produce}`).test(s4) && new RegExp(`${earned}\\s*gold`).test(s4), s4.replace(/\n/g, ' | ').slice(0, 260))
  await startNextDay(page)
  const gold5 = (await farm(page, 'state')).gold
  check('FU-AC-38 gold is above 150 after the day', gold5 > 150, String(gold5))
  check('FU-AC-38 the HUD shows that gold', new RegExp(`\\b${gold5}\\b`).test(await bodyText(page)), String(gold5))

  // Save written; FU-AC-39: pagehide then reload, Continue restores.
  const snapshotBefore = await page.evaluate(() => {
    const s = window.__farm.state
    return { day: s.day, season: s.season, gold: s.gold, inv: s.players[Object.keys(s.players)[0]].inventory }
  })
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  const saveText = await page.evaluate(() => localStorage.getItem('farm.save'))
  check('FU-AC-39 farm.save was written to localStorage', typeof saveText === 'string' && saveText.length > 50)
  const keys = await page.evaluate(() => Object.keys(localStorage))
  check('every storage key starts with farm.', keys.length > 0 && keys.every((k) => k.startsWith('farm.')), JSON.stringify(keys))
  await page.reload()
  await page.getByRole('heading', { name: 'Tillwick' }).waitFor({ timeout: 15_000 })
  await waitUntil(() => page.evaluate(() => window.__farm !== undefined), { what: 'dev handle' })
  const cont = page.getByRole('button', { name: /^Continue/ })
  check('menu with a save lists Continue first, then New farm, Co-op, Controls', JSON.stringify(await page.getByRole('button').allInnerTexts()).replace(/\\n/g, ' ').match(/Continue.*New farm.*Co-op.*Controls/) !== null)
  check('FU-AC-37 menu with a save shows Continue with the date', (await cont.count()) === 1 && /Spring 5, year 1/.test(await cont.innerText()), (await cont.count()) ? await cont.innerText() : 'none')
  await snap(page, SIZE, 'menu-with-save')
  await cont.click()
  await waitUntil(async () => (await farm(page, 'screen')) === 'play' && (await farm(page, 'player')) !== null, { what: 'continued' })
  const restored = await page.evaluate(() => {
    const s = window.__farm.state
    return { day: s.day, season: s.season, gold: s.gold, inv: s.players[Object.keys(s.players)[0]].inventory }
  })
  check('FU-AC-39 Continue restores date, gold and inventory', JSON.stringify(restored) === JSON.stringify(snapshotBefore), `${JSON.stringify(restored).slice(0, 120)} vs ${JSON.stringify(snapshotBefore).slice(0, 120)}`)

  // Pause, controls from pause, Save and quit (FU-AC-40).
  await sleep(1200)
  const counts1 = await farm(page, 'renderCounts')
  await press(page, 'Escape')
  await waitOverlay(page, 'pause')
  await snap(page, SIZE, 'pause')
  const t2 = (await farm(page, 'state')).time
  await sleep(500)
  check('pause stops the solo clock', (await farm(page, 'state')).time === t2)
  await dialog(page).getByRole('button', { name: 'Controls' }).click()
  await waitOverlay(page, 'controls')
  await press(page, 'Escape')
  await waitOverlay(page, 'pause')
  check('Escape in Controls returns to the pause sheet', true)
  await focusCycle(page, 'pause', null)
  await sleep(100)

  // FU-AC-30: counts unchanged after crossing a season change; bitmap size and integer zoom.
  const startSeason = (await farm(page, 'clock')).season
  for (let i = 0; i < 3 && (await farm(page, 'clock')).season === startSeason; i += 1) {
    await endDayByPassingOut(page)
    if ((await farm(page, 'clock')).season === startSeason) await startNextDay(page)
  }
  const sumText = await dialog(page).innerText()
  check('the day ending a season mentions the new season', /Summer begins/.test(sumText), sumText.replace(/\n/g, ' | ').slice(0, 220))
  await snap(page, SIZE, 'summary-season')
  await startNextDay(page)
  await sleep(1200)
  const counts2 = await farm(page, 'renderCounts')
  // clearing.md rule 2.3 replaces ui.md rule 5.8: field sprites follow what shows (weeds regrow), within CL-AC-10. All else is as before.
  const fixed = (c) => JSON.stringify([c.displayObjects - c.fieldSprites, c.textures])
  const plotCount = Object.keys((await farm(page, 'state')).plots).length
  check('FU-AC-30 after a season change only the field sprites differ, within their bound', fixed(counts1) === fixed(counts2) && counts2.fieldSprites <= 256 * counts2.liveChunks + 2 * plotCount, `${JSON.stringify(counts1)} vs ${JSON.stringify(counts2)}`)
  const bmp = await page.evaluate(() => {
    const c = document.querySelector('canvas')
    const r = c.getBoundingClientRect()
    return { w: c.width, h: c.height, ew: Math.round(r.width * devicePixelRatio), eh: Math.round(r.height * devicePixelRatio) }
  })
  check('FU-AC-30 canvas bitmap equals round(css * dpr)', bmp.w === bmp.ew && bmp.h === bmp.eh, JSON.stringify(bmp))
  check('FU-AC-30 camera zoom is an integer', Number.isInteger((await farm(page, 'camera')).zoom))
  await snap(page, SIZE, 'summer')

  // FU-AC-29: five menu <-> play round trips leave one canvas.
  let canvasMax = 0
  for (let i = 0; i < 5; i += 1) {
    await press(page, 'Escape')
    await waitOverlay(page, 'pause')
    await dialog(page).getByRole('button', { name: 'Save and quit' }).click()
    await waitUntil(async () => (await farm(page, 'screen')) === 'menu', { what: 'menu' })
    await page.getByRole('button', { name: /^Continue/ }).click()
    await waitUntil(async () => (await farm(page, 'screen')) === 'play' && (await farm(page, 'player')) !== null, { what: 'play again' })
    await sleep(300)
    canvasMax = Math.max(canvasMax, await page.locator('canvas').count())
  }
  check('FU-AC-29 five menu/play round trips leave one canvas', canvasMax === 1 && (await page.locator('canvas').count()) === 1, String(canvasMax))
  check('FU-AC-29 the renderer is back after the round trips', (await farm(page, 'backend')) === 'webgl')

  // FU-AC-37: corrupt save. Leave play first: a live session would save over it on pagehide.
  await press(page, 'Escape')
  await waitOverlay(page, 'pause')
  await dialog(page).getByRole('button', { name: 'Save and quit' }).click()
  await waitUntil(async () => (await farm(page, 'screen')) === 'menu', { what: 'menu before corrupting the save' })
  await page.evaluate(() => localStorage.setItem('farm.save', 'not json {'))
  await page.reload()
  await page.getByRole('heading', { name: 'Tillwick' }).waitFor({ timeout: 15_000 })
  const menuText = await bodyText(page)
  check('FU-AC-37 corrupt save: notice shown and no Continue', /Your saved farm could not be read\. It will be kept as a backup if you start a new farm\./.test(menuText) && (await page.getByRole('button', { name: /^Continue/ }).count()) === 0, menuText.replace(/\n/g, ' | ').slice(0, 250))
  await snap(page, SIZE, 'menu-corrupt')
  await page.getByRole('button', { name: 'New farm' }).click()
  await waitOverlay(page, 'confirmNew')
  const cancelFocused = await page.evaluate(() => document.activeElement?.textContent?.trim() === 'Cancel')
  check('FU-AC-37 confirmNew: Cancel is focused', cancelFocused)
  check('FU-AC-37 confirmNew text names the farm as unreadable', /unreadable/.test(await dialog(page).innerText()))
  await snap(page, SIZE, 'confirm-new')
  await dialog(page).getByRole('button', { name: 'Replace farm' }).click()
  await waitOverlay(page, 'newFarm')
  check('FU-AC-37 nothing is replaced before the settings are chosen', (await page.evaluate(() => localStorage.getItem('farm.save'))) === 'not json {')
  await createWithDefaults(page)
  await waitUntil(async () => (await farm(page, 'screen')) === 'play', { what: 'new farm after replace' })
  const backup = await page.evaluate(() => localStorage.getItem('farm.save.backup'))
  check('FU-AC-37 after Replace farm the backup holds the old text', backup === 'not json {', String(backup))
  check('FU-AC-37 and the new save replaced the corrupt one', await page.evaluate(() => { try { JSON.parse(localStorage.getItem('farm.save')); return true } catch { return false } }))

  await page.context().close()
}

// ---------------------------------------------------------------------------------------------------------------
async function narrowPass(browser, base) {
  const SIZE = '800x700'
  const page = await openPage(browser, base, { width: 800, height: 700 }, 'solo-800')
  await snap(page, SIZE, 'menu')
  await newFarm(page)
  check('800x700: backend webgl and a lit canvas', (await farm(page, 'backend')) === 'webgl' && (await canvasLitShare(page)).lit > 0.05)
  const cam = await farm(page, 'camera')
  check('FU-AC-10 zoom is 2 at 800x700', cam?.zoom === 2, JSON.stringify(cam))
  const layout = await page.evaluate(() => {
    const c = document.querySelector('canvas').getBoundingClientRect()
    const de = document.documentElement
    return { w: c.width, h: c.height, noScroll: de.scrollWidth <= innerWidth && de.scrollHeight <= innerHeight, pressed: document.querySelectorAll('[aria-pressed]').length }
  })
  check('FU-AC-41 800x700: canvas fills the screen and the page does not scroll', layout.w >= 798 && layout.h >= 698 && layout.noScroll, JSON.stringify(layout))
  const body = await bodyText(page)
  check('FU-AC-41 800x700: top strip shows short date, gold and energy n/100', /Spr 1, Y1/.test(body) && /\b100\/100\b/.test(body) && layout.pressed >= 8, body.slice(0, 160).replace(/\n/g, ' | '))
  await stripChecks(page, '800x700', 48)
  check('800x700: no in-hand card', !/In hand/.test(body))
  await snap(page, SIZE, 'play')
  await walkTo(page, 5, 5)
  await press(page, 'KeyI')
  await waitOverlay(page, 'inventory')
  await snap(page, SIZE, 'inventory')
  const fits = await page.evaluate(() => { const d = document.querySelector('[role="dialog"]').getBoundingClientRect(); return d.bottom <= innerHeight + 1 && d.right <= innerWidth + 1 && d.left >= -1 && d.top >= -1 })
  check('800x700: inventory sheet fits the viewport', fits)
  await press(page, 'Escape')
  await waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'closed' })
  await press(page, 'Escape')
  await waitOverlay(page, 'pause')
  await snap(page, SIZE, 'pause')
  await press(page, 'Escape')
  await waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'resumed' })
  await walkTo(page, 14, 4)
  await face(page, 'up')
  await runClockUntil(page, (c) => c && c.dayMinute >= 541, 'shop hours')
  await press(page, 'KeyE')
  await waitOverlay(page, 'shop')
  await snap(page, SIZE, 'shop')
  const shopFits = await page.evaluate(() => { const d = document.querySelector('[role="dialog"]').getBoundingClientRect(); return d.bottom <= innerHeight + 1 && d.right <= innerWidth + 1 })
  check('800x700: shop sheet fits the viewport', shopFits)
  await press(page, 'Escape')
  await waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'shop closed' })
  await endDayByPassingOut(page)
  await snap(page, SIZE, 'summary')
  const sumFits = await page.evaluate(() => { const d = document.querySelector('[role="dialog"]').getBoundingClientRect(); return d.bottom <= innerHeight + 1 && d.right <= innerWidth + 1 })
  check('800x700: summary sheet fits the viewport', sumFits)
  await startNextDay(page)
  check('800x700: next day started', (await farm(page, 'clock')).day === 2)
  await page.context().close()
}

// ---------------------------------------------------------------------------------------------------------------
// Guidance (ui.md rule 17; FU-AC-62): first-steps card, How to play, crop facts, planted-tile hints. Screenshots go to playtest/out/.
async function guidancePass(browser, base, width, height, tag) {
  const page = await openPage(browser, base, { width, height }, `guide-${tag}`)
  const card = page.locator('.hud-tips')
  const shotRoot = async (name) => screenshots.push(await shotTo(page, '.', name))
  const tips = () => page.evaluate(() => JSON.parse(localStorage.getItem('farm.tips') ?? '{}'))

  // Guide from the menu.
  await page.getByRole('button', { name: 'How to play' }).click()
  await waitOverlay(page, 'guide')
  check(`FU-AC-62 ${tag}: guide opens from the menu with a 6-row crops table`, (await dialog(page).getByRole('heading', { name: 'How to play' }).count()) === 1 && (await dialog(page).locator('section', { has: page.getByRole('heading', { name: 'Crops', exact: true }) }).locator(':scope > table:first-of-type tbody tr').count()) === 6)
  await shotRoot(`farm-guide-sheet-${tag}`)
  await page.keyboard.press('Escape')
  await waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'guide closed' })

  await newFarm(page)
  check(`FU-AC-62 ${tag}: new farm shows "First steps 1 of 6"`, /First steps\s*1\s*of\s*6/.test(await card.innerText().catch(() => '')))
  await shotRoot(`farm-guide-card-${tag}`)
  await walkTo(page, 5, 5)
  await face(page, 'down')
  await press(page, 'Digit1')
  await press(page, 'Space')
  await waitUntil(async () => /First steps\s*2\s*of\s*6/.test(await card.innerText().catch(() => '')), { what: 'card at step 2' })
  check(`FU-AC-62 ${tag}: tilling moves the card to 2 of 6`, true)

  // Hints on a planted, unwatered tile.
  await press(page, 'Digit3')
  await press(page, 'Space')
  await waitUntil(async () => /Dewbulb: needs water, 3 days to ripe/.test(await bodyText(page)), { what: 'needs-water hint' })
  check(`FU-AC-62 ${tag}: planted dry tile hint`, true)
  await press(page, 'Digit2')
  await waitUntil(async () => /Water Dewbulb, 3 days to ripe/.test(await bodyText(page)), { what: 'water hint' })
  check(`FU-AC-62 ${tag}: Watering can hint names the crop and days`, true)

  // Shop facts (after 09:00).
  await walkTo(page, 14, 4)
  await face(page, 'up')
  await runClockUntil(page, (c) => c && c.dayMinute >= 541, 'shop hours')
  await press(page, 'KeyE')
  await waitOverlay(page, 'shop')
  check(`FU-AC-62 ${tag}: shop rows show "Ripe in 3 days"`, /Ripe in 3 days/.test(await dialog(page).innerText()))
  await press(page, 'Escape')
  await waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'shop closed' })

  // Guide from pause; Escape returns to pause.
  await press(page, 'Escape')
  await waitOverlay(page, 'pause')
  await dialog(page).getByRole('button', { name: 'How to play' }).click()
  await waitOverlay(page, 'guide')
  await press(page, 'Escape')
  await waitOverlay(page, 'pause')
  check(`FU-AC-62 ${tag}: guide opens from pause and Escape returns to pause`, true)
  await press(page, 'Escape')
  await waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'resumed' })

  // Hide tips survives a reload + Continue.
  await card.getByRole('button', { name: 'Hide tips' }).click()
  await waitUntil(async () => (await card.count()) === 0, { what: 'card hidden' })
  check(`FU-AC-62 ${tag}: Hide tips stores hidden: true`, (await tips()).hidden === true)
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await page.reload()
  await page.getByRole('heading', { name: 'Tillwick' }).waitFor({ timeout: 15_000 })
  await page.getByRole('button', { name: /^Continue/ }).click()
  await waitUntil(async () => (await farm(page, 'screen')) === 'play' && (await farm(page, 'player')) !== null, { what: 'continued' })
  await sleep(500)
  check(`FU-AC-62 ${tag}: the card stays hidden after reload and Continue`, (await card.count()) === 0 && (await tips()).hidden === true)
  await page.context().close()
}

// ---------------------------------------------------------------------------------------------------------------
const vitePort = await freePort()
let vite = null
let browser = null
let crashed = false
try {
  vite = await startViteDev(vitePort)
  browser = await launchEdge()
  const base = `http://localhost:${vitePort}`
  await corePass(browser, base)
  await narrowPass(browser, base)
  await guidancePass(browser, base, 1280, 672, '1280')
  await guidancePass(browser, base, 800, 700, '800')
} catch (error) {
  crashed = true
  console.error(error)
  check('script ran to the end', false, String(error?.message ?? error))
} finally {
  await browser?.close().catch(() => {})
  await shutdown([vite])
}
check('0 console errors and 0 page errors', errors.length === 0, errors.join(' | '))
check('no failed or 4xx/5xx requests', netFailures.length === 0, netFailures.join(' | '))
console.log(`screenshots: ${screenshots.length} in playtest/out/${FOLDER}/`)
const bad = failed()
console.log(bad === 0 && !crashed ? 'RESULT: PASS' : `RESULT: FAIL (${bad} failed checks)`)
process.exitCode = bad === 0 && !crashed ? 0 : 1
