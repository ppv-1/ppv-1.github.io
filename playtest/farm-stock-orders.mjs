// Browser playtest of the sixth order (specs/farm/stock.md rule 10; SK-AC-38), solo then co-op.
// Skips while the `stockOrders` switch is off. Run: node playtest/farm-stock-orders.mjs [--headed]. Exit 0 = pass.
// Seed 1: spring and summer draw "Tend animals"; 3 animals, 7-day seasons and normal give 15 times for 75 gold (rule 10.5).
import { dialog, face, launchEdge, press, sleep, waitOverlay, waitUntil, walkTo, farm } from './farm-helpers.mjs'
import {
  act, check, closeSheet, inPlay, openMenu, place, runStock, shots, sleepNight, startDay, state, tileKey, writeFarm, written,
} from './farm-stock-helpers.mjs'

const SEED = 1
const SMALL = { width: 480, height: 360 }
const PEN = tileKey(9, 8) // used from (10,7) facing down
const AMOUNT = 15
const REWARD = 75

async function launch() {
  try {
    return await launchEdge()
  } catch (error) {
    console.log(`Edge not available, using Playwright's Chromium (${String(error.message).split('\n')[0]})`)
    const { chromium } = await import('playwright')
    return chromium.launch({ headless: !process.argv.includes('--headed'), executablePath: process.env.PW_CHROMIUM || undefined })
  }
}

const animal = () => ({ happiness: 50, tended: false, product: null })
const withAnimals = (save) => {
  save.pens[PEN] = { species: 'quibbin', trough: 15, animals: [animal(), animal(), animal()] }
}
// pantry.md rule 7.13: the board is an index with one open order.
const cards = (page) => dialog(page).locator('.pnl-order-split .pnl-index-row').count()

async function board(page, walk) {
  if (walk) {
    await walkTo(page, 16, 5)
    await face(page, 'up')
  } else await place(page, 16, 5, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'board')
  await sleep(150)
}

async function solo(browser, base) {
  // Animals bought during the season: still five cards until the next one.
  const page = await written(browser, base, 'solo', { seed: SEED, day: 7 }, withAnimals)
  await board(page, false)
  check('animals bought in mid-season leave five cards', (await cards(page)) === 5, String(await cards(page)))
  await closeSheet(page)
  await sleepNight(page)
  await board(page, false)
  await dialog(page).locator('.pnl-index-row', { hasText: 'Tend animals' }).click()
  const text = (await dialog(page).locator('.pnl-order-open').innerText()).replace(/\s+/g, ' ')
  check('the next season has a sixth card for the tending', (await cards(page)) === 6 && text.includes(`Tend animals ${AMOUNT} times`) && text.includes(`Pays ${REWARD} gold`), text)
  await shots(page, 'solo-six-cards')
  await closeSheet(page)
  await place(page, 10, 7, 'down')
  await act(page, 'KeyE') // the night was fed, so E collects first (rule 15.3)
  await act(page, 'KeyE')
  check('one tend counts once', (await state(page)).orders.progress[5] === 1, JSON.stringify((await state(page)).orders))
  await page.context().close()

  const bare = await written(browser, base, 'no-animals', { seed: SEED, day: 7 })
  await sleepNight(bare)
  await board(bare, false)
  check('a farm without animals keeps five cards', (await cards(bare)) === 5, String(await cards(bare)))
  await bare.context().close()
}

async function sleepAtDoor(page) {
  await walkTo(page, 5, 5)
  await face(page, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'sleep')
  await dialog(page).getByRole('button', { name: 'Sleep' }).click()
}

async function coop(browser, base) {
  const A = await openMenu(browser, base, 'host')
  await writeFarm(A, { seed: SEED, day: 3 }, (save) => {
    withAnimals(save)
    save.orders.animals = 3
    save.orders.progress = [0, 0, 0, 0, 0, AMOUNT - 3]
  })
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
  // With two slow software canvases the walking player's own picture lags for many seconds; a small window keeps the frame rate up.
  const shrink = async () => {
    for (const page of [A, B]) await page.setViewportSize(SMALL)
    await sleep(300)
  }
  await shrink()

  // Players block each other and both start on row 5, so the guest, further along it, goes first.
  for (const [page, who, rest] of [[B, 'guest', [18, 6]], [A, 'host', [16, 6]]]) {
    await board(page, true)
    check(`co-op: the ${who} sees six cards`, (await cards(page)) === 6, String(await cards(page)))
    await shots(page, `coop-${who}-board`)
    await shrink()
    await closeSheet(page)
    await walkTo(page, ...rest)
  }

  const gold = (await state(A)).gold
  await walkTo(A, 10, 7)
  await face(A, 'down')
  await act(A, 'KeyE')
  await act(A, 'KeyE')
  await walkTo(A, 7, 6) // off row 7, which the guest walks twice
  await walkTo(B, 10, 7)
  await face(B, 'down')
  await act(B, 'KeyE')
  await waitUntil(async () => (await state(A)).orders.progress[5] === AMOUNT, { timeoutMs: 8000, what: 'the sixth order full' })
  check('two players finish the sixth order together, and it pays once', (await state(A)).gold === gold + REWARD && (await state(B)).gold === gold + REWARD, `${gold} -> ${(await state(A)).gold}, ${(await state(B)).gold}`)

  await sleepAtDoor(B)
  await sleepAtDoor(A)
  for (const [page, who] of [[A, 'host'], [B, 'guest']]) {
    await waitOverlay(page, 'summary', 20_000)
    const text = (await dialog(page).innerText()).replace(/\s+/g, ' ')
    check(`co-op: the ${who}'s recap credits the tending`, /Ada.{0,40}?Tended 6[67] % of the animals/.test(text) && /Bo.{0,40}?Tended 33 % of the animals/.test(text), text)
    await shots(page, `coop-${who}-recap`)
    await startDay(page)
  }
}

async function run(browser, base) {
  await solo(browser, base)
  await coop(browser, base)
}

await runStock({ name: 'farm-stock-orders', feature: { name: 'stockOrders', constant: 'STOCK_ORDERS_ON' }, launch, coop: true, run })
