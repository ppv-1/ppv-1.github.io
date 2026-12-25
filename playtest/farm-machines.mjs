// Browser playtest of the machines (specs/farm/pantry.md rules 6, 7.2, 7.5, 7.7; PP-AC-31, 40): buy, place, load, time, take out,
// full bag, lifting with its question, the limit, the cut-off rule, the shop tab and co-op. Skips while MACHINES_ON is off.
// Run: node playtest/farm-machines.mjs [--headed]. Exit 0 = pass.
// shortcut: the machine card is the `.tw-card` that holds its texts; give it a class to look for if that moves. That every machine
// and done tag can be seen is checked by eye (screenshots).
import { dialog, face, farm, launchEdge, press, sleep, waitOverlay, waitUntil, walkTo } from './farm-helpers.mjs'
import {
  act, bag, check, closeSheet, focused, hold, inPlay, me, NARROW, openMenu, openShop, place, reload, runStock, shot, shots, sleepNight,
  state, tileKey, total, WIDE, writeFarm, written,
} from './farm-stock-helpers.mjs'

const AT = tileKey(10, 10) // used from (10,9) facing down
const SMALL = { width: 480, height: 360 }
const DEWBULB = { item: 'dewbulb', count: 3 }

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
const fill = (save) => { const inv = record(save).inventory; inv.forEach((s, i) => { inv[i] = s ?? { item: 'wood', count: 99 } }) }
/** Puts machines in a save: [x, y, kind, readyAt or nothing]. The farm minute of a new farm is 0, so readyAt 0 is done. */
const machines = (list) => (save) => {
  for (const [x, y, kind, readyAt] of list) save.machines[tileKey(x, y)] = { kind, load: readyAt === undefined ? null : { item: 'dewbulb', readyAt } }
}
const farmAt = (browser, base, label, list, options = {}, edit) =>
  written(browser, base, label, { seed: 1, overgrowth: 'off', ...options }, (save) => { machines(list)(save); edit?.(save) })

const card = (page, pattern = /Pulp press|Sun rack|cordial/) =>
  page.evaluate((source) => {
    const found = [...document.querySelectorAll('.tw-card')]
      .filter((e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && new RegExp(source).test(e.innerText.replace(/\s+/g, ' ')))
      .map((e) => ({ text: e.innerText.replace(/\s+/g, ' '), r: e.getBoundingClientRect() }))
      .sort((a, b) => a.r.width * a.r.height - b.r.width * b.r.height)[0]
    return found === undefined ? null : { text: found.text, width: found.r.width, left: found.r.left, top: found.r.top, right: found.r.right, bottom: found.r.bottom }
  }, pattern.source)
const cardText = async (page) => (await card(page))?.text ?? ''
const text = (page) => page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '))
const says = (page, pattern) => waitUntil(async () => pattern.test(await text(page)), { timeoutMs: 4000, what: String(pattern) }).then(() => true, () => false)
const machine = async (page, key = AT) => (await state(page)).machines[key]

/** Nothing in the sheet scrolls sideways or cuts its text. */
const clipped = (page) =>
  page.evaluate(() => [...document.querySelectorAll('[role="dialog"], [role="dialog"] *')]
    .filter((e) => e.clientWidth > 1 && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible')
    .map((e) => `${e.className} ${e.scrollWidth}>${e.clientWidth}`))

/** From the open shop to the row `name` of the tab "Pond and pantry", keys only. */
async function toRow(page, name) {
  const onTabs = () => page.evaluate(() => document.activeElement?.closest('[role="tablist"]')?.getAttribute('aria-label') === 'Goods')
  for (let i = 0; i < 20 && !(await onTabs()); i += 1) await press(page, 'Shift+Tab')
  await press(page, 'Home')
  for (let i = 0; i < 8 && (await focused(page)).text !== 'Pond and pantry'; i += 1) await press(page, 'ArrowRight')
  await press(page, 'Tab')
  await press(page, 'Home')
  for (let i = 0; i < 6 && !(await focused(page)).text.startsWith(name); i += 1) await press(page, 'ArrowDown')
  if (!(await focused(page)).text.startsWith(name)) throw new Error(`no row ${name}: ${(await focused(page)).text}`)
}

async function buyRow(page, name) {
  await toRow(page, name)
  await press(page, 'Enter') // the focus goes to the button
  await sleep(700) // the shop's press guard
  await act(page, 'Enter')
}

async function loop(browser, base, switches) {
  // The clearing tools fill two more hotbar slots (clearing.md), so the starter seeds go: the bought press must reach the hotbar.
  const noSeeds = (save) => { const inv = record(save).inventory; inv[inv.findIndex((s) => s?.item === 'dewbulbSeed')] = null }
  const page = await written(browser, base, 'loop', { seed: 1, overgrowth: switches.overgrowth ? 'light' : 'off', gold: 3000, bag: [{ item: 'wood', count: 40 }, { item: 'stone', count: 20 }, DEWBULB] }, noSeeds)
  await openShop(page)
  await buyRow(page, 'Pulp press')
  const left = [await total(page, 'wood'), await total(page, 'stone')]
  check('a press is bought by keyboard with gold and materials', (await total(page, 'pulpPress')) === 1 && (await state(page)).gold === 1800 && JSON.stringify(left) === (switches.overgrowth ? '[10,10]' : '[40,20]'), JSON.stringify([(await state(page)).gold, await bag(page)]))
  await closeSheet(page)

  await place(page, 10, 9, 'down')
  await hold(page, 'pulpPress')
  await act(page, 'Space')
  check('Use places an empty press', (await machine(page))?.kind === 'pulpPress' && (await machine(page)).load === null && (await total(page, 'pulpPress')) === 0, JSON.stringify((await state(page)).machines))
  await hold(page, 'hoe')
  check('the card with the hoe: "Space: Lift"', /Pulp press.*Space:? ?Lift/.test(await cardText(page)), await cardText(page))
  await act(page, 'Space')
  check('the hoe lifts an empty press, without a question', (await machine(page)) === undefined && (await total(page, 'pulpPress')) === 1 && (await farm(page, 'overlay')) === null)
  await hold(page, 'pulpPress')
  await act(page, 'Space')

  await hold(page, 'wateringCan')
  check('the card of an empty press says what it takes', /Takes any crop or fruit/.test(await cardText(page)), await cardText(page))
  await hold(page, 'dewbulb')
  check('the card with a crop in hand', /Space:? ?Press 1, ready at \d\d:\d\d/.test(await cardText(page)), await cardText(page))
  await shots(page, 'card-empty')
  const energy = (await me(page)).energy
  await act(page, 'Space')
  check('one dewbulb is loaded, for no energy', (await machine(page))?.load?.item === 'dewbulb' && (await total(page, 'dewbulb')) === 2 && (await me(page)).energy === energy, JSON.stringify(await machine(page)))
  check('the loading sounds', (await farm(page, 'sounds')).includes('thud'))
  check('the card of a busy press: "Ready at"', /Ready at \d\d:\d\d/.test(await cardText(page)), await cardText(page))
  check('the live region says it as one sentence', await page.evaluate(() => [...document.querySelectorAll('[aria-live]')].some((e) => /Pulp press: Ready at \d\d:\d\d/.test(e.textContent))))
  await shots(page, 'card-busy')

  const load = JSON.stringify(await machine(page))
  await reload(page)
  check('a reload keeps the running load', JSON.stringify(await machine(page)) === load, JSON.stringify(await machine(page)))

  check('the summary says the machine is done', /In the machines\s+1 machine is done\./.test(await sleepNight(page)))
  await place(page, 10, 9, 'down')
  check('the card of a done press: name and "E: Take"', /Dewbulb cordial.*E:? ?Take/.test(await cardText(page)), await cardText(page))
  await shots(page, 'card-done')
  await act(page, 'KeyE')
  check('E takes the cordial', (await total(page, 'dewbulbCordial')) === 1 && (await machine(page))?.load === null, JSON.stringify(await bag(page)))

  await place(page, 21, 5, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'shipping')
  const row = dialog(page).getByRole('listitem').filter({ hasText: 'Dewbulb cordial' })
  await row.getByRole('button', { name: /^Ship all/ }).click()
  await sleep(300)
  const value = await page.evaluate(async () => (await import('/src/farm/engine/index.ts')).binValue(window.__farm.state))
  await closeSheet(page)
  const gold = (await state(page)).gold
  await sleepNight(page)
  check('the cordial is paid 70 gold', value === 70 && (await state(page)).gold === gold + 70, `${value}: ${gold} -> ${(await state(page)).gold}`)
  await page.context().close()
}

async function fullBag(browser, base) {
  const page = await farmAt(browser, base, 'full', [[10, 10, 'pulpPress', 0]], {}, fill)
  await place(page, 10, 9, 'down')
  check('a full bag: the card says the cordial stays', /Your bag is full\. The cordial stays here\./.test(await cardText(page)), await cardText(page))
  await act(page, 'KeyE')
  check('a full bag leaves the product in the machine', (await machine(page))?.load?.item === 'dewbulb' && (await total(page, 'dewbulbCordial')) === 0)
  await shots(page, 'full-bag')
  await page.context().close()
}

async function lift(browser, base) {
  const page = await farmAt(browser, base, 'lift', [[10, 10, 'sunRack', 720]])
  await place(page, 10, 9, 'down')
  await hold(page, 'hoe')
  await page.keyboard.down('Space')
  await waitOverlay(page, 'liftMachine')
  await sleep(700)
  await page.keyboard.down('Space') // Playwright sends this one as a repeat
  await page.keyboard.up('Space')
  await sleep(200)
  check('the press that opened the question does not answer it', (await farm(page, 'overlay')) === 'liftMachine' && (await machine(page))?.load !== null)
  check('the question, with the focus on "Leave it"', /Lift the busy rack\?.*The Dewbulb comes too\. Only time is lost\./.test((await text(page))) && (await focused(page)).text === 'Leave it', (await focused(page)).text)
  await press(page, 'Tab')
  const second = (await focused(page)).text
  await press(page, 'Tab')
  check('Tab stays between the two buttons', second === 'Lift it' && (await focused(page)).text === 'Leave it', `${second}, ${(await focused(page)).text}`)
  await shots(page, 'lift-question')
  await press(page, 'Escape')
  await sleep(200)
  check('Escape keeps the rack', (await farm(page, 'overlay')) === null && (await machine(page))?.kind === 'sunRack' && (await machine(page)).load !== null)
  await act(page, 'Space')
  await waitOverlay(page, 'liftMachine')
  await press(page, 'Tab')
  await sleep(700)
  await act(page, 'Enter')
  check('"Lift it" gives the rack and the crop back', (await machine(page)) === undefined && (await total(page, 'sunRack')) === 1 && (await total(page, 'dewbulb')) === 1, JSON.stringify(await bag(page)))
  await page.context().close()
}

async function refusedPlacing(browser, base) {
  const four = [[6, 9], [8, 9], [12, 9], [14, 9]].map(([x, y]) => [x, y, 'pulpPress'])
  // A pocket at (10,18): closed on three sides, the fourth is the target (10,19).
  const pocket = [[9, 18, 'sunRack'], [11, 18, 'paddleChurn'], [10, 17, 'emberBox']]
  for (const [name, list, stand, facing, message] of [
    ['the fifth press', four, { x: 10, y: 9 }, 'down', /The farm has all of these it can hold\./],
    ['a press that would cut off a tile', pocket, { x: 10, y: 20 }, 'up', /That would close off part of the farm\./],
  ]) {
    const page = await farmAt(browser, base, name, list, { bag: [{ item: 'pulpPress', count: 1 }] })
    await place(page, stand.x, stand.y, facing)
    await hold(page, 'pulpPress')
    await press(page, 'Space')
    check(`${name} is refused`, (await says(page, message)) && (await total(page, 'pulpPress')) === 1 && Object.keys((await state(page)).machines).length === list.length, await text(page))
    await page.context().close()
  }
}

async function crowd(browser, base) {
  const seven = [[8, 18], [9, 18], [10, 18], [11, 18], [8, 19], [9, 19], [10, 19]].map(([x, y], i) => [x, y, 'pulpPress', i % 2 === 0 ? 0 : 360])
  const page = await farmAt(browser, base, 'crowd', seven, { gold: 3000 }, (save) => { save.mostPlayers = 4 })
  for (const size of [WIDE, NARROW]) {
    const at = `${size.width}x${size.height}`
    const [min, max] = size.width < 900 ? [168, 212] : [184, 244]
    await page.setViewportSize(size)
    for (const [side, y, facing] of [['above', 20, 'up'], ['below', 17, 'down']]) {
      await place(page, 9, y, facing)
      await sleep(300)
      const box = await card(page)
      const inside = box !== null && box.left >= 12 && box.top >= 12 && box.right <= size.width - 12 && box.bottom <= size.height - 12
      const onSide = box !== null && (side === 'above' ? box.bottom <= size.height / 2 : box.top >= size.height / 2)
      check(`${at}: the card opens ${side} the machine, ${min} to ${max} wide`, inside && onSide && box.width >= min - 1 && box.width <= max + 1, JSON.stringify(box))
      await shot(page, `${at}-seven-presses-card-${side}`)
    }
  }
  await openShop(page)
  for (const size of [WIDE, NARROW]) {
    const at = `${size.width}x${size.height}`
    await page.setViewportSize(size)
    await sleep(300)
    await toRow(page, 'Pulp press')
    const sheet = await dialog(page).innerText()
    check(`${at}: 7 of 7 presses, and the reason`, /7 of 7/.test(sheet) && /The farm has all it can use\./.test(sheet), sheet)
    check(`${at}: no sideways scroll and no cut text`, (await clipped(page)).length === 0, JSON.stringify(await clipped(page)))
    await shot(page, `${at}-shop-machines`)
  }
  await buyRow(page, 'Sun rack')
  check('a rack is bought by keyboard only', (await total(page, 'sunRack')) === 1 && (await state(page)).gold === 1500, JSON.stringify([(await state(page)).gold, await bag(page)]))
  await page.context().close()
}

async function coop(browser, base) {
  const A = await openMenu(browser, base, 'host')
  await writeFarm(A, { seed: 1, overgrowth: 'off', bag: [DEWBULB] }, machines([[10, 9, 'pulpPress']]))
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
  await walkTo(A, 10, 8)
  await face(A, 'down')
  await hold(A, 'dewbulb')
  await act(A, 'Space')
  const key = tileKey(10, 9)
  await waitUntil(async () => (await machine(B, key))?.load?.item === 'dewbulb', { timeoutMs: 8000, what: 'the guest to see the load' })
  check('co-op: the guest sees the loaded machine', true)
  await walkTo(B, 9, 9)
  await face(B, 'right')
  await B.setViewportSize(WIDE)
  await sleep(500)
  // pantry.md rule 7.2a: with the hoe in hand a busy press offers "Space: Lift"; any other item shows its time.
  await hold(B, 'hoe')
  check('co-op: the guest with the hoe is offered the lift', /Pulp press.*Space:? ?Lift/.test(await cardText(B)), await cardText(B))
  await hold(B, 'wateringCan')
  check('co-op: the guest reads the card of the busy press', /Ready at \d\d:\d\d/.test(await cardText(B)), await cardText(B))
  await shot(B, 'coop-guest-card')
  await B.context().close()
  await A.context().close()
}

async function run(browser, base, switches) {
  await loop(browser, base, switches)
  await fullBag(browser, base)
  await lift(browser, base)
  await refusedPlacing(browser, base)
  await crowd(browser, base)
  await coop(browser, base)
}

await runStock({ name: 'farm-machines', feature: { name: 'machines', constant: 'MACHINES_ON' }, launch, coop: true, run })
