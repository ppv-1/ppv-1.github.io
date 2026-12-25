// Browser playtest of fishing (specs/farm/pantry.md rules 1 to 4, 7.1, 7.9, 7.12; PP-AC-30): rod, cast, ticket, ripples, both forms,
// refusals and co-op. Skips while FISHING_ON is off. Run: node playtest/farm-fishing.mjs [--headed]. Exit 0 = pass.
// shortcut: the ticket is the `.tw-card` that holds its texts; give it a class to look for if that moves. That no ring is drawn on the pond is checked by eye (screenshot).
import { dialog, face, farm, launchEdge, press, sleep, waitUntil, walkTo } from './farm-helpers.mjs'
import {
  act, bag, check, closeSheet, constants, focused, hold, inPlay, me, NARROW, openMenu, openShop, place, reload, runStock, shot, state,
  total, WIDE, writeFarm, written,
} from './farm-stock-helpers.mjs'

const POND = { x: 32, y: 5 } // on the path, facing up into the home pond
const RIPPLE_MS = 1000
const LEAD_MS = 20
const ROD = { item: 'withyRod', count: 1 }
const SMALL = { width: 480, height: 360 }

async function launch() {
  try {
    return await launchEdge()
  } catch (error) {
    console.log(`Edge not available, using Playwright's Chromium (${String(error.message).split('\n')[0]})`)
    const { chromium } = await import('playwright')
    return chromium.launch({ headless: !process.argv.includes('--headed'), executablePath: process.env.PW_CHROMIUM || undefined })
  }
}

const record = (save) => Object.values(save.players)[0]

/** Box and text of the smallest visible card that matches, or null. */
const card = (page, pattern) =>
  page.evaluate((source) => {
    const found = [...document.querySelectorAll('.tw-card')]
      .filter((e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && new RegExp(source).test(e.innerText.replace(/\s+/g, ' ')))
      .map((e) => ({ text: e.innerText.replace(/\s+/g, ' '), r: e.getBoundingClientRect() }))
      .sort((a, b) => a.r.width * a.r.height - b.r.width * b.r.height)[0]
    return found === undefined ? null : { text: found.text, width: found.r.width, height: found.r.height, top: found.r.top, bottom: found.r.bottom }
  }, pattern.source)
const ticket = (page) => card(page, /of 3/)
const result = (page) => card(page, /You caught|got away/)
const text = (page) => page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '))
const says = (page, pattern) => waitUntil(async () => pattern.test(await text(page)), { timeoutMs: 4000, what: String(pattern) }).then(() => true, () => false)

async function cast(page) {
  await page.keyboard.press('Space')
  await waitUntil(async () => (await me(page)).line !== null, { timeoutMs: 3000, what: 'the line to go out' })
}

/** Waits for the game to open. Solo jumps to the bite (DEV `biteNow`); in co-op the fish takes its own time. */
async function bite(page) {
  if ((await farm(page, 'mode')) === 'solo') await page.evaluate(() => window.__farm.biteNow())
  await page.waitForFunction(() => window.__farm.fishing?.phase === 'play', null, { polling: 'raf', timeout: 20_000 })
}

/** Presses Space as each of the three rings touches (20 ms early); returns what the ticket read at each press. */
async function meet(page) {
  const seen = []
  for (let i = 1; i <= 3; i += 1) {
    await page.waitForFunction((ms) => window.__farm.fishing?.sinceBiteMs >= ms, i * RIPPLE_MS - LEAD_MS, { polling: 'raf' })
    seen.push((await ticket(page))?.text ?? '')
    await page.keyboard.press('Space')
  }
  return seen
}

/** Casts until a perfect play lands as "Clean catch!", at most 3 times (a slow frame can cost a ring). */
async function perfect(page, label) {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    await cast(page)
    await bite(page)
    const seen = await meet(page)
    await waitUntil(async () => (await me(page)).line === null, { timeoutMs: 6000, what: 'the reel' })
    await sleep(200)
    const stub = await result(page)
    if (/Clean catch!/.test(stub?.text ?? '')) return { stub, seen, attempt }
    console.log(`${label}: attempt ${attempt} gave "${stub?.text}"`)
  }
  return { stub: await result(page), seen: [], attempt: 3 }
}

async function fishCount(page) {
  const { FISH } = await constants(page, ['FISH'])
  return (await bag(page)).reduce((n, s) => n + (s !== null && s.item in FISH ? s.count : 0), 0)
}

async function buyRod(browser, base) {
  const page = await written(browser, base, 'shop', { seed: 1, overgrowth: 'off', gold: 1000 })
  for (const size of [NARROW, WIDE]) {
    await page.setViewportSize(size)
    await openShop(page)
    const onTabs = () => page.evaluate(() => document.activeElement?.closest('[role="tablist"]')?.getAttribute('aria-label') === 'Goods')
    for (let i = 0; i < 20 && !(await onTabs()); i += 1) await press(page, 'Shift+Tab')
    await press(page, 'Home')
    for (let i = 0; i < 8 && (await focused(page)).text !== 'Pond and pantry'; i += 1) await press(page, 'ArrowRight')
    check(`${size.width}: the shop has the tab "Pond and pantry"`, (await focused(page)).text === 'Pond and pantry', (await focused(page)).text)
    await press(page, 'Tab')
    check(`${size.width}: the first row is the Withy rod`, (await focused(page)).text.startsWith('Withy rod'), (await focused(page)).text)
    check(`${size.width}: the rod's facts are on the ticket`, await says(page, /Catches ?Fish in any pond/))
    await shot(page, `${size.width}x${size.height}-shop-rod`)
    if (size === NARROW) {
      await closeSheet(page)
      continue
    }
    await press(page, 'Enter')
    await sleep(700) // the shop's press guard
    await act(page, 'Enter')
    check('the rod is bought for 400 gold by keyboard', (await total(page, 'withyRod')) === 1 && (await state(page)).gold === 600, JSON.stringify([(await state(page)).gold, await bag(page)]))
    await sleep(700)
    await act(page, 'Enter')
    check('a second rod is refused: "You already have one."', (await total(page, 'withyRod')) === 1 && (await state(page)).gold === 600 && /You already have one\./.test(await dialog(page).innerText()), await dialog(page).innerText())
  }
  await page.context().close()
}

async function fishing(browser, base, reduced) {
  const form = reduced ? 'calm' : 'rings'
  const page = await written(browser, base, form, { seed: 1, overgrowth: 'off', bag: [ROD] })
  if (reduced) {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await reload(page)
  }
  await place(page, POND.x, POND.y, 'up')
  await hold(page, 'withyRod')
  check(`${form}: the hint reads "Space: Cast"`, await says(page, /Space:? ?Cast/))

  const before = await me(page)
  await cast(page)
  const after = await me(page)
  check(`${form}: the line is on the pond tile and the cast costs 6 energy`, after.line.tx === POND.x && after.line.ty === POND.y - 1 && after.energy === before.energy - 6, JSON.stringify([after.line, before.energy, after.energy]))
  check(`${form}: the hint says to wait for a tug`, await says(page, /Wait for a tug\. Walk away to pull in the line\./))
  await press(page, 'Space')
  check(`${form}: a press before the bite does nothing`, (await me(page)).line?.biteAt === after.line.biteAt)
  await bite(page)
  await sleep(150)
  const open = await ticket(page)
  const phrase = reduced ? /when a lamp says Now/ : /as the ring meets the float/
  check(`${form}: the ticket counts "1 of 3" and says how`, open !== null && /1 of 3/.test(open.text) && phrase.test(open.text), JSON.stringify(open))
  const hotbarTop = await page.evaluate(() => document.querySelector('.hud-slots').getBoundingClientRect().top)
  check(`${form}: the ticket is above the hotbar, 556 x 132`, open !== null && open.bottom <= hotbarTop && Math.abs(open.width - 556) <= 4 && Math.abs(open.height - 132) <= 4, `${JSON.stringify(open)} hotbar ${hotbarTop}`)
  await shot(page, `1280x720-ticket-${form}`)
  // Let this one get away.
  await waitUntil(async () => (await me(page)).line === null, { timeoutMs: 12_000, what: 'the missed line to come in' })
  await sleep(200)
  check(`${form}: with no press it gets away`, /It got away\..*No fish/.test((await result(page))?.text ?? '') && (await fishCount(page)) === 0, `${(await result(page))?.text}`)
  await shot(page, `1280x720-got-away-${form}`)

  const casts = (await farm(page, 'sounds')).filter((id) => id === 'pour').length
  const { stub, seen, attempt } = await perfect(page, form)
  check(`${form}: three presses give "Clean catch!" (attempt ${attempt})`, /Clean catch!.*You caught .*Sells for \d+ gold/.test(stub?.text ?? ''), stub?.text)
  if (reduced) check('calm: "Now" shows at each of the three presses', seen.length === 3 && seen.every((s) => /\bNow\b/.test(s)), JSON.stringify(seen))
  check(`${form}: the fish is in the bag`, (await fishCount(page)) === 1, JSON.stringify(await bag(page)))
  const sounds = await farm(page, 'sounds')
  check(`${form}: sounds of the cast, the bite and the catch`, sounds.filter((id) => id === 'pour').length > casts && sounds.includes('tug') && sounds.some((id) => id === 'pick' || id === 'shine'), JSON.stringify(sounds.slice(-10)))
  await shot(page, `1280x720-result-${form}`)
  await sleep(4300)
  check(`${form}: the result closes by itself`, (await result(page)) === null)

  await page.setViewportSize(NARROW)
  await sleep(300)
  await cast(page)
  await bite(page)
  await sleep(150)
  const narrow = await ticket(page)
  check(`${form}: at 800x700 the ticket is 548 x 124`, narrow !== null && Math.abs(narrow.width - 548) <= 4 && Math.abs(narrow.height - 124) <= 4, JSON.stringify(narrow))
  await shot(page, `800x700-ticket-${form}`)
  await waitUntil(async () => (await me(page)).line === null, { timeoutMs: 12_000, what: 'the line to come in' })
  await sleep(200)
  await shot(page, `800x700-result-${form}`)
  await page.setViewportSize(WIDE)
  await sleep(300)

  const fish = await fishCount(page)
  await cast(page)
  await press(page, 'ArrowLeft') // turning brings the line in
  await sleep(300)
  check(`${form}: walking away pulls the line in, with no catch`, (await me(page)).line === null && (await ticket(page)) === null && (await fishCount(page)) === fish)
  await page.context().close()
}

async function refused(browser, base) {
  for (const [name, edit, message] of [
    ['no energy', (save) => { record(save).energy = 5 }, /Too tired\./],
    ['a full bag', (save) => { const inv = record(save).inventory; inv.forEach((s, i) => { inv[i] = s ?? { item: 'wood', count: 99 } }) }, /Your bag is full\./],
  ]) {
    const page = await written(browser, base, name, { seed: 1, overgrowth: 'off', bag: [ROD] }, edit)
    await place(page, POND.x, POND.y, 'up')
    await hold(page, 'withyRod')
    const energy = (await me(page)).energy
    await press(page, 'Space')
    check(`a cast with ${name} is refused and costs nothing`, (await says(page, message)) && (await me(page)).line === null && (await me(page)).energy === energy, await text(page))
    await page.context().close()
  }
}

async function coop(browser, base) {
  const A = await openMenu(browser, base, 'host')
  await writeFarm(A, { seed: 1, overgrowth: 'off', bag: [ROD] })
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
  for (const page of [A, B]) await page.setViewportSize(SMALL)
  await walkTo(B, POND.x + 1, POND.y) // the guest first: players block each other on row 5
  await walkTo(A, POND.x - 1, POND.y)
  await face(A, 'up')
  await face(B, 'up')
  const id = (await me(A)).id
  await hold(A, 'withyRod')
  await cast(A)
  const lineSeen = () => B.evaluate((a) => window.__farm.state.players[a]?.line ?? null, id)
  await waitUntil(async () => (await lineSeen()) !== null, { timeoutMs: 8000, what: 'the guest to see the line' })
  check('co-op: the guest sees the line', (await lineSeen()).tx === POND.x - 1)
  await bite(A)
  await sleep(300)
  check('co-op: the fisher has the ticket, the other has none', (await ticket(A)) !== null && (await ticket(B)) === null)
  await shot(B, 'coop-guest-sees-rod')
  await waitUntil(async () => (await lineSeen()) === null, { timeoutMs: 20_000, what: 'the line to come in for the guest' })
  await face(B, 'up')
  await B.context().close()
  await A.context().close()
}

async function run(browser, base) {
  await buyRod(browser, base)
  await fishing(browser, base, false)
  await fishing(browser, base, true)
  await refused(browser, base)
  await coop(browser, base)
}

await runStock({ name: 'farm-fishing', feature: { name: 'fishing', constant: 'FISHING_ON' }, launch, coop: true, run })
