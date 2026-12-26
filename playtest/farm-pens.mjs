// Browser playtest of pens and animals (specs/farm/stock.md rules 1 to 5 and 15; SK-AC-34, 47, and the Stock tab of 45).
// Skips while the `pens` switch is off. Run: node playtest/farm-pens.mjs [--headed]. Exit 0 = pass.
// Seed 1, spring 3, pen at (8,8): the vector of rule 4.7, so the first egg is rare.
import { dialog, face, farm, launchEdge, press, sleep, waitOverlay } from './farm-helpers.mjs'
import {
  act, bag, bodyText, buy, check, closeSheet, constants, focused, hold, insideWindow, me, NARROW, openShop, place, reload, rollTonight,
  runStock, sectionRows, shot, shots, sleepNight, state, tileKey, toIndex, total, WIDE, written,
} from './farm-stock-helpers.mjs'

const SEED = 1
const PEN = tileKey(8, 8)
const STAND = { x: 9, y: 7 } // facing down, the pen covers 8..10 by 8..10
const CARD_SIZES = [WIDE, { width: 1000, height: 720 }, NARROW, { width: 700, height: 700 }]

async function launch() {
  try {
    return await launchEdge()
  } catch (error) {
    console.log(`Edge not available, using Playwright's Chromium (${String(error.message).split('\n')[0]})`)
    const { chromium } = await import('playwright')
    return chromium.launch({ headless: !process.argv.includes('--headed'), executablePath: process.env.PW_CHROMIUM || undefined })
  }
}

const pen = async (page) => (await state(page)).pens[PEN]
const energy = async (page) => (await me(page)).energy

/** The stock card's box and text, or null when it is not on screen. */
const card = (page) =>
  page.evaluate(() => {
    const found = document.querySelector('.hud-stock')
    if (found === null || found.getClientRects().length === 0) return null
    const r = found.getBoundingClientRect()
    return { text: found.innerText.replace(/\s+/g, ' '), left: r.left, top: r.top, right: r.right, bottom: r.bottom }
  })

/** The HUD parts the card covers (rule 15.4h), by name. */
const covered = (page, box) =>
  page.evaluate((c) => {
    const hits = ['.hud-status', '.hud-strip', '.hud-slots', '.hud-action'].filter((selector) =>
      [...document.querySelectorAll(selector)].some((e) => {
        const r = e.getBoundingClientRect()
        return r.width > 0 && r.height > 0 && r.left < c.right && r.right > c.left && r.top < c.bottom && r.bottom > c.top
      }),
    )
    if (c.left < 0 || c.top < 0 || c.right > innerWidth || c.bottom > innerHeight) hits.push('the window edge')
    return hits
  }, box)

async function shopByKeys(page) {
  await openShop(page)
  const tabs = (await dialog(page).getByRole('tablist', { name: 'Goods' }).getByRole('tab').allInnerTexts()).map((t) => t.trim())
  // stock.md rule 15.1a: Stock before Upgrades; pantry.md rule 7.5 puts "Pond and pantry" between them.
  check('the Stock tab stands after Storage, then Pond and pantry, then Upgrades', tabs.join('|').endsWith('Storage|Stock|Pond and pantry|Upgrades'), JSON.stringify(tabs))
  for (const size of [WIDE, NARROW]) {
    const at = `${size.width}x${size.height}`
    await page.setViewportSize(size)
    await sleep(250)
    await toIndex(page)
    await press(page, 'Home')
    const first = (await focused(page)).text
    await press(page, 'End')
    const last = (await focused(page)).text
    await press(page, 'Home')
    check(`${at}: the index is one Tab stop after the tabs, Home and End move in it`, first === 'Animals' && ['Animals', 'Orchard', 'Yard'].includes(last), JSON.stringify([first, last]))
    const rows = await sectionRows(page, 'Animals')
    const names = ['Pen', 'Quibbin', 'Fennock', 'Lumbrel', 'Feed mix']
    check(`${at}: Animals lists its five rows, picked by Down`, rows.length === 5 && names.every((n, i) => rows[i].startsWith(n)), JSON.stringify(rows))
    check(`${at}: the shop is inside the window`, await insideWindow(page))
    for (let i = 0; i < 4; i += 1) await press(page, 'ArrowUp') // back to the pen's row
    check(`${at}: the pen's points are on the ticket`, /Holds ?3 animals of one kind/.test(await bodyText(page)), await bodyText(page))
    await shot(page, `${at}-shop-animals`)
  }
  await page.setViewportSize(WIDE)
  await sleep(250)
}

/** Rule 1.10: with overgrowth off the price is gold alone. */
async function goldOnly(browser, base) {
  const page = await written(browser, base, 'off', { seed: SEED, overgrowth: 'off', gold: 500 })
  await openShop(page)
  await buy(page, 'Animals', 'Pen')
  check('overgrowth off: a pen is bought for gold alone', (await total(page, 'pen')) === 1 && (await state(page)).gold === 100, JSON.stringify([(await state(page)).gold, await bag(page)]))
  await page.context().close()
}

async function loop(browser, base, switches) {
  const page = await written(browser, base, 'loop', { seed: SEED, day: 3, gold: 2000, bag: [{ item: 'wood', count: 40 }, { item: 'stone', count: 20 }] })
  const { RARITY_YIELD } = await constants(page, ['RARITY_YIELD'])
  await shopByKeys(page)

  const gold0 = (await state(page)).gold
  await buy(page, 'Animals', 'Pen')
  const materialsLeft = [await total(page, 'wood'), await total(page, 'stone')]
  check('a pen is bought by keyboard with gold and materials', (await total(page, 'pen')) === 1 && (await state(page)).gold === gold0 - 400 && JSON.stringify(materialsLeft) === (switches.overgrowth ? '[0,0]' : '[40,20]'), JSON.stringify([(await state(page)).gold, await bag(page)]))
  await buy(page, 'Animals', 'Quibbin')
  await buy(page, 'Animals', 'Feed mix')
  check('a crate and one feed mix are bought', (await total(page, 'quibbinCrate')) === 1 && (await total(page, 'feedMix')) === 1 && (await state(page)).gold === gold0 - 562, JSON.stringify(await bag(page)))
  await closeSheet(page)

  await place(page, STAND.x, STAND.y, 'down')
  await hold(page, 'pen')
  await act(page, 'Space')
  check('Use places an empty pen', (await pen(page))?.species === null && (await pen(page))?.trough === 0 && (await total(page, 'pen')) === 0, JSON.stringify((await state(page)).pens))
  check('the card of an empty pen', /Empty pen Move in an animal from the shop\./.test((await card(page))?.text ?? ''), (await card(page))?.text)
  await shots(page, 'empty-pen')

  await hold(page, 'quibbinCrate')
  await act(page, 'Space')
  const moved = await pen(page)
  check('the quibbin moves in at happiness 22', moved?.species === 'quibbin' && moved.animals.length === 1 && moved.animals[0].happiness === 22 && !moved.animals[0].tended, JSON.stringify(moved))

  await hold(page, 'feedMix')
  check('the action line shows E then Space', /E:? Tend the Quibbin.*Space:? Add 1 feed mix/.test(await bodyText(page)), await bodyText(page))
  const e0 = await energy(page)
  await act(page, 'Space')
  check('one serving goes into the trough for 1 energy', (await pen(page)).trough === 1 && (await total(page, 'feedMix')) === 0 && (await energy(page)) === e0 - 1, JSON.stringify(await pen(page)))
  const text = (await card(page))?.text ?? ''
  check('the card: name, happiness, to tend, trough and likes', ['Quibbin pen', 'Restless 22', 'To tend', 'Trough 1 of 15, 1 night', 'Likes snowknot, brindlehusk'].every((t) => text.includes(t)), text)
  await hold(page, 'hoe')
  await act(page, 'Space')
  check('the hoe on a pen with an animal asks before crating it', (await farm(page, 'overlay')) === 'lift' && (await pen(page)).animals.length === 1, String(await farm(page, 'overlay')))
  await closeSheet(page)
  await act(page, 'KeyE')
  check('E tends it for 1 energy', (await pen(page)).animals[0].tended === true && (await energy(page)) === e0 - 2, JSON.stringify(await pen(page)))
  check('the card says Tended', /Tended/.test((await card(page))?.text ?? ''), (await card(page))?.text)

  for (const size of CARD_SIZES) {
    const at = `${size.width}x${size.height}`
    await page.setViewportSize(size)
    await sleep(350)
    const box = await card(page)
    const hits = box === null ? ['no card'] : await covered(page, box)
    check(`${at}: the card covers neither the hotbar, the action line nor the status strip`, hits.length === 0, `${hits} ${JSON.stringify(box)}`)
    await shot(page, `${at}-stock-card`)
    await face(page, 'up')
    await sleep(150)
    check(`${at}: the card goes when the player turns away`, (await card(page)) === null)
    await place(page, STAND.x, STAND.y, 'down')
  }
  await page.setViewportSize(WIDE)

  await hold(page, 'hoe')
  check('no lift is offered for an animal tended today', !/Crate the Quibbin/.test(await bodyText(page)), await bodyText(page))
  await act(page, 'Space')
  check('the hoe leaves a tended animal in its pen and says why', (await farm(page, 'overlay')) !== 'lift' && (await pen(page)).animals.length === 1 && /Tended today\. It can be crated tomorrow\./.test(await bodyText(page)), await bodyText(page))

  const rarity = await rollTonight(page, Number(PEN), 1)
  check('the vector of rule 4.7: the first egg is rare', rarity === 'rare', rarity)
  const first = await sleepNight(page)
  const fed = await pen(page)
  check('a fed and tended night: 30, one rare product, trough empty', fed.animals[0].happiness === 30 && fed.animals[0].product === rarity && fed.trough === 0 && !fed.animals[0].tended, JSON.stringify(fed))
  check('no hungry line on a fed night', !/went hungry/.test(first), first)

  await place(page, STAND.x, STAND.y, 'down')
  check('the card shows the rare product waiting', /Rare|Ready/.test((await card(page))?.text ?? '') && /feeds 0 of 1 tonight/.test((await card(page))?.text ?? ''), (await card(page))?.text)
  await shots(page, 'product-waiting')
  await act(page, 'KeyE')
  const eggs = (await bag(page)).find((s) => s?.item === 'quibbinEgg')
  check('E collects the egg with its rarity', eggs?.rarity === rarity && eggs.count === RARITY_YIELD[rarity] && (await pen(page)).animals[0].product === null, JSON.stringify(await bag(page)))

  await place(page, 21, 5, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'shipping')
  const button = dialog(page).getByRole('button', { name: /^Ship all (produce|\d)/ }).first()
  await button.focus()
  await act(page, 'Enter')
  check('the egg is in the bin', (await state(page)).bin.some((b) => b.item === 'quibbinEgg' && b.rarity === rarity), JSON.stringify((await state(page)).bin))
  await closeSheet(page)
  const gold1 = (await state(page)).gold
  const value = await page.evaluate(async () => (await import('/src/farm/engine/index.ts')).binValue(window.__farm.state))
  const second = await sleepNight(page) // the trough is empty: this is the skipped feed
  check('the egg is paid and listed', value > 0 && (await state(page)).gold === gold1 + value && /Quibbin egg/.test(second), `${gold1} + ${value} -> ${(await state(page)).gold}`)
  const hungry = second.search(/1 animals? went hungry\. Fill the trough\./)
  check('the hungry line is the first line of the summary', hungry >= 0 && hungry < second.indexOf('Shipped'), second)
  check('an unfed night costs 20 happiness and gives nothing', (await pen(page)).animals[0].happiness === 10 && (await pen(page)).animals[0].product === null, JSON.stringify(await pen(page)))

  const kept = JSON.stringify((await state(page)).pens)
  await reload(page)
  check('a reload keeps the pen', JSON.stringify((await state(page)).pens) === kept, JSON.stringify((await state(page)).pens))
  await place(page, STAND.x, STAND.y, 'down')
  await shots(page, 'reloaded')
}

async function run(browser, base, switches) {
  await loop(browser, base, switches)
  await goldOnly(browser, base)
}

await runStock({ name: 'farm-pens', feature: { name: 'pens', constant: 'PENS_ON' }, launch, run })
