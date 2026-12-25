// Browser playtest of year goals, stamps, house colours, coats and the year recap (specs/farm/ledger.md rules 4 to 7, 8.4 to 8.7;
// LG-AC-32, LG-AC-40): a goal counts and finishes at the turn of the year, paint the house, a coat in co-op, orders off.
// Skips while YEAR_GOALS_ON is off. Run: node playtest/farm-year.mjs [--headed]. Exit 0 = pass. Screenshots: playtest/out/farm-year/.
import { dialog, face, farm, launchEdge, press, sleep, waitOverlay, waitUntil, walkTo } from './farm-helpers.mjs'
import {
  act, check, closeSheet, inPlay, me, openMenu, place, reload, runStock, shot, state, WIDE, writeFarm, written,
} from './farm-stock-helpers.mjs'
import {
  dayStarts, flat, keyPress, noScroll, openBook, reads, sheetText, shipOne, SIZES, startButton, toSummary,
} from './farm-ledger-helpers.mjs'

async function launch() {
  try {
    return await launchEdge()
  } catch (error) {
    console.log(`Edge not available, using Playwright's Chromium (${String(error.message).split('\n')[0]})`)
    const { chromium } = await import('playwright')
    return chromium.launch({ headless: !process.argv.includes('--headed'), executablePath: process.env.PW_CHROMIUM || undefined })
  }
}

/** Goal 0 of year 1 on this seed for one player: ship `amount` of `item`. */
const shipGoal = (page) =>
  page.evaluate(async () => {
    const e = await import('/src/farm/engine/index.ts')
    return e.yearGoalsOf(1, 1, 1, e.DEFAULT_SETTINGS)[0]
  })

/** A save on winter's day `day` whose goal 0 is `short` items from done; the bag holds them. */
async function yearFarm(page, { day, short, stamps }) {
  const goal = await shipGoal(page)
  await writeFarm(page, { seed: 1, overgrowth: 'off', season: 'winter', day, bag: [{ item: goal.item, count: short }] }, (save) => {
    save.goals = { size: 1, progress: [goal.amount - short, 0, 0, 0, 0] }
    save.stamps = stamps
  })
  return goal
}

/** The Year page is the last page of the book. */
async function openYear(page) {
  await openBook(page)
  for (let i = 0; i < 16; i += 1) await press(page, 'PageDown')
  await sleep(150)
}

const tile = (page, name) => dialog(page).getByRole('radio', { name: new RegExp(`\\b${name}\\b`) })
const toggle = (page, name) => dialog(page).getByRole('button', { name, exact: true })

async function refusal(page, intent) {
  return page.evaluate(async (extra) => {
    const { validateIntent } = await import('/src/farm/engine/index.ts')
    const s = window.__farm.state
    return validateIntent(s, { t: s.time, playerId: window.__farm.player.id, ...extra })
  }, intent)
}

/** How many canvas pixels differ between two screenshots of the same view. */
async function changed(page, before) {
  const after = await page.locator('canvas').first().screenshot()
  return page.evaluate(async (images) => {
    const data = []
    for (const b64 of images) {
      const img = new Image()
      img.src = `data:image/png;base64,${b64}`
      await img.decode()
      const c = document.createElement('canvas')
      c.width = img.width
      c.height = img.height
      const ctx = c.getContext('2d')
      ctx.drawImage(img, 0, 0)
      data.push(ctx.getImageData(0, 0, img.width, img.height).data)
    }
    let n = 0
    for (let i = 0; i < data[0].length; i += 4) if (Math.abs(data[0][i] - data[1][i]) + Math.abs(data[0][i + 1] - data[1][i + 1]) + Math.abs(data[0][i + 2] - data[1][i + 2]) > 30) n += 1
    return n
  }, [before.toString('base64'), after.toString('base64')])
}
/** The house is 112 x 64 art pixels, so a repaint changes far more than this. */
const REPAINT_PIXELS = 2000
const SMALL = { width: 480, height: 360 }

async function yearPages(page, label) {
  for (const size of SIZES) {
    const at = `${size.width}x${size.height}`
    await page.setViewportSize(size)
    await sleep(300)
    await openYear(page)
    for (const [button, last] of [['House', 'Peach'], ['My coat', 'Dusk']]) {
      await keyPress(toggle(page, button), page)
      check(`${label} ${at}: "${button}" shows six tiles`, (await dialog(page).getByRole('radio').count()) === 6 && (await tile(page, last).count()) === 1)
      await noScroll(page, `${label} ${at} Year, ${button}`)
      await shot(page, `${at}-${label}-${button === 'House' ? 'house' : 'coat'}`)
    }
    await keyPress(toggle(page, 'House'), page)
    await closeSheet(page)
  }
  await page.setViewportSize(SIZES[0])
}

async function solo(browser, base, reduced) {
  const form = reduced ? 'reduced' : 'solo'
  const page = await openMenu(browser, base, form)
  if (reduced) await page.emulateMedia({ reducedMotion: 'reduce' })
  const goal = await yearFarm(page, { day: 6, short: 2, stamps: 1 })
  await page.getByRole('button', { name: /^Continue/ }).click()
  await inPlay(page)

  await shipOne(page)
  await toSummary(page)
  await dayStarts(page)
  check(`${form}: the shipped item counts toward the goal`, (await state(page)).goals.progress[0] === goal.amount - 1 && (await state(page)).stamps === 1, JSON.stringify([(await state(page)).goals, (await state(page)).stamps]))
  await openYear(page)
  // Winter day 6 has passed, and today counts: day 7 of 7 reads "Last day" (ledger.md rule 8, as on the order board).
  const want = new RegExp(`Goals of year 1.*Last day.*Ship ${goal.amount} .*${goal.amount - 1} of ${goal.amount}`)
  check(`${form}: the Year page shows "Last day" and "${goal.amount - 1} of ${goal.amount}"`, await reads(page, want), await sheetText(page))
  check(`${form}: the stamp card reads "1 stamp"`, await reads(page, /\b1 stamps?\b/))
  await shot(page, `1280x720-${form}-goals`)
  await closeSheet(page)

  await shipOne(page)
  await toSummary(page)
  await startButton(page, 'See the year')
  await waitOverlay(page, 'yearEnd')
  await sleep(700) // the same press guard as the summary
  await press(page, 'Escape')
  await sleep(200)
  check(`${form}: the year recap does not close with Escape`, (await farm(page, 'overlay')) === 'yearEnd')
  const recap = await sheetText(page)
  check(`${form}: "Year 1 is over", a finished goal and the stamps`, /Year 1 is over/.test(recap) && /Done/.test(recap) && /1 stamps? this year, 2 in all/.test(recap) && /Meadow/.test(recap), recap)
  check(`${form}: the year in numbers`, /The year in numbers/.test(recap) && /in the log/.test(recap), recap)
  for (const size of SIZES) {
    await page.setViewportSize(size)
    await sleep(300)
    await shot(page, `${size.width}x${size.height}-${form}-recap`)
  }
  await page.setViewportSize(SIZES[0])
  await startButton(page, 'Start Spring 1')
  await waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'recap closed' })
  const spring = await state(page)
  check(`${form}: spring of year 2 starts with 2 stamps and no progress`, spring.year === 2 && spring.season === 'spring' && spring.stamps === 2 && spring.goals.progress.every((n) => n === 0), JSON.stringify([spring.year, spring.season, spring.stamps, spring.goals]))
  const notice = await waitUntil(async () => /Year goal done: ship \d+ .*2 stamps now\..*New house colour: Meadow\./.test(flat(await page.locator('body').innerText())), { timeoutMs: 6000, what: 'notice' }).then(() => true, () => false)
  check(`${form}: the notice names the goal, the stamps and the new colour`, notice, flat(await page.locator('body').innerText()))

  await place(page, 5, 5, 'up')
  await sleep(6000) // let the notices go
  const plain = await page.locator('canvas').first().screenshot()
  await openYear(page)
  await keyPress(tile(page, 'Pond'), page, 'Space')
  check(`${form}: a locked colour cannot be chosen`, !(await tile(page, 'Pond').isChecked()) && /Opens at 5 stamps|At 5 stamps/.test(await sheetText(page)), await sheetText(page))
  check(`${form}: and the engine refuses it`, (await refusal(page, { type: 'paintHouse', colour: 'pond' })) === 'colourLocked')
  await keyPress(tile(page, 'Meadow'), page, 'Space')
  check(`${form}: choosing a tile paints nothing`, (await state(page)).house === 'plain')
  await keyPress(toggle(page, 'Paint the house'), page)
  check(`${form}: "Paint the house" paints it Meadow, with the same stamps`, (await state(page)).house === 'meadow' && (await state(page)).stamps === 2, JSON.stringify([(await state(page)).house, (await state(page)).stamps]))
  await keyPress(toggle(page, 'My coat'), page)
  await keyPress(tile(page, 'Rust'), page, 'Space')
  check(`${form}: a locked coat cannot be chosen`, !(await tile(page, 'Rust').isChecked()) && (await me(page)).coat === 'own')
  await closeSheet(page)
  await sleep(300)
  const pixels = await changed(page, plain)
  check(`${form}: the field shows the new house`, pixels > REPAINT_PIXELS, `${pixels} pixels changed`)
  await shot(page, `1280x720-${form}-meadow`)
  await reload(page)
  check(`${form}: a reload keeps the paint and the stamps`, (await state(page)).house === 'meadow' && (await state(page)).stamps === 2)
  await page.context().close()
}

async function ordersOff(browser, base) {
  const page = await written(browser, base, 'orders-off', { seed: 1, overgrowth: 'off' }, (save) => { save.settings.orders = 'off' })
  await openYear(page)
  const text = await sheetText(page)
  check('orders off: the Year page says so on both sides', /No goals on this farm\./.test(text) && /This farm plays without season orders, so it earns no stamps, house colours or coats\./.test(text), text)
  check('orders off: no tiles and no paint button', (await dialog(page).getByRole('radio').count()) === 0 && (await toggle(page, 'Paint the house').count()) === 0)
  await shot(page, '1280x720-orders-off')
  await noScroll(page, 'orders off')
  await page.context().close()
}

async function allOpen(browser, base) {
  const page = await written(browser, base, 'all-open', { seed: 1, overgrowth: 'off' }, (save) => { save.stamps = 20 })
  await yearPages(page, 'all-open')
  await page.context().close()
}

/** Walk to the door and go to bed. */
async function toBed(page) {
  await walkTo(page, 5, 5)
  await face(page, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'sleep')
  await dialog(page).getByRole('button', { name: 'Sleep' }).click()
}

async function coop(browser, base) {
  const A = await openMenu(browser, base, 'host')
  const goal = await yearFarm(A, { day: 7, short: 1, stamps: 3 })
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
  const ada = (await me(A)).id
  const bo = (await me(B)).id
  // Software rendering of two wide fields is so slow that a key release lands a tile late, so walks happen in small windows.
  const resize = async (size) => { for (const page of [A, B]) await page.setViewportSize(size) }
  const coats = (page) => page.evaluate(([a, b]) => [window.__farm.state.players[a]?.coat, window.__farm.state.players[b]?.coat], [ada, bo])

  await resize(SMALL)
  // Bo stands further right and goes first: an awake player blocks the row the other one walks along (game.md rule 6).
  await walkTo(B, 10, 7)
  await walkTo(A, 8, 7)
  await resize(WIDE)
  await sleep(500)
  const before = await A.locator('canvas').first().screenshot()
  await openYear(B)
  await keyPress(toggle(B, 'My coat'), B)
  await keyPress(tile(B, 'Rust'), B, 'Space')
  await keyPress(toggle(B, 'Wear this coat'), B)
  const worn = JSON.stringify(['own', 'rust'])
  await waitUntil(async () => JSON.stringify(await coats(A)) === worn, { timeoutMs: 8000, what: 'the host to see the coat' }).catch(() => {})
  check('co-op: Bo wears Rust and Ada keeps her own, on both pages', JSON.stringify(await coats(A)) === worn && JSON.stringify(await coats(B)) === worn, JSON.stringify([await coats(A), await coats(B)]))
  await closeSheet(B)
  await sleep(500)
  check('co-op: the coat shows on the host\'s field', (await changed(A, before)) > 0)
  await shot(A, 'coop-host-sees-coat')

  await resize(SMALL)
  await walkTo(B, 10, 9)
  await walkTo(A, 21, 5)
  await face(A, 'up')
  await press(A, 'KeyE')
  await waitOverlay(A, 'shipping')
  await sleep(700)
  await keyPress(dialog(A).getByRole('button', { name: 'Ship 1', exact: true }), A)
  await closeSheet(A)
  await toBed(A)
  await toBed(B)
  await resize(WIDE)
  for (const [page, who] of [[A, 'host'], [B, 'guest']]) {
    await waitOverlay(page, 'summary', 20_000)
    await sleep(700)
    await startButton(page, 'See the year')
    await waitOverlay(page, 'yearEnd')
    await sleep(700)
    const recap = await sheetText(page)
    check(`co-op ${who}: the year recap with both players and 4 stamps`, /Year 1 is over/.test(recap) && /1 stamps? this year, 4 in all/.test(recap) && /Ada/.test(recap) && /Bo/.test(recap) && new RegExp(`Ship ${goal.amount} `).test(recap), recap)
    await shot(page, `coop-${who}-recap`)
    await startButton(page, 'Start Spring 1')
    await waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'recap closed' })
  }
  await openYear(A)
  await keyPress(toggle(A, 'House'), A)
  await keyPress(tile(A, 'Meadow'), A, 'Space')
  await keyPress(toggle(A, 'Paint the house'), A)
  await waitUntil(async () => (await state(B)).house === 'meadow', { timeoutMs: 8000, what: 'the guest to see the paint' }).catch(() => {})
  check('co-op: both see the Meadow house', (await state(A)).house === 'meadow' && (await state(B)).house === 'meadow')
  const told = await waitUntil(async () => /Ada painted the house: Meadow\./.test(flat(await B.locator('body').innerText())), { timeoutMs: 6000, what: 'paint notice' }).then(() => true, () => false)
  check('co-op: the guest is told who painted', told)
  await B.context().close()
  await A.context().close()
}

async function run(browser, base) {
  await solo(browser, base, false)
  await solo(browser, base, true)
  await ordersOff(browser, base)
  await allOpen(browser, base)
  await coop(browser, base)
}

await runStock({ name: 'farm-year', feature: { name: 'yearGoals', constant: 'YEAR_GOALS_ON' }, launch, coop: true, run })
