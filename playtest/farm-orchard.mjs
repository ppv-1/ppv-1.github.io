// Browser playtest of orchard trees (specs/farm/stock.md rule 6, limit 1.8; SK-AC-35).
// Skips while the `orchard` switch is off. Run: node playtest/farm-orchard.mjs [--headed]. Exit 0 = pass.
import { dialog, farm, launchEdge } from './farm-helpers.mjs'
import {
  act, bag, bodyText, buy, check, closeSheet, constants, hold, openShop, place, reload, rollTonight, runStock, shots, sleepNight,
  state, tileKey, total, written,
} from './farm-stock-helpers.mjs'

const SEED = 2097
const TREE = tileKey(10, 8)
const LIMIT = 24

async function launch() {
  try {
    return await launchEdge()
  } catch (error) {
    console.log(`Edge not available, using Playwright's Chromium (${String(error.message).split('\n')[0]})`)
    const { chromium } = await import('playwright')
    return chromium.launch({ headless: !process.argv.includes('--headed'), executablePath: process.env.PW_CHROMIUM || undefined })
  }
}

const tree = async (page) => (await state(page)).trees[TREE]
const front = (page) => place(page, 10, 7, 'down')

async function grow(browser, base) {
  const page = await written(browser, base, 'grow', { seed: SEED, gold: 1000 })
  const { RARITY_YIELD } = await constants(page, ['RARITY_YIELD'])
  await openShop(page)
  await buy(page, 'Orchard', 'Veilpear sapling')
  check('a sapling is bought for 300 gold', (await total(page, 'veilpearSapling')) === 1 && (await state(page)).gold === 700, JSON.stringify(await bag(page)))
  await closeSheet(page)
  await front(page)
  await hold(page, 'veilpearSapling')
  await act(page, 'Space')
  check('Use plants it', (await tree(page))?.kind === 'veilpear' && (await tree(page))?.days === 0, JSON.stringify((await state(page)).trees))
  check('the tree says how far it is', /Veilpear: grown in 7 nights/.test(await bodyText(page)), await bodyText(page))
  await shots(page, 'sapling')

  let rarity = null
  for (let night = 1; night <= 10; night += 1) {
    if (night === 10) rarity = await rollTonight(page, Number(TREE), 1)
    await sleepNight(page)
    if ((await tree(page)).days !== night) throw new Error(`after night ${night}: ${JSON.stringify(await tree(page))}`)
    if (night === 4 || night === 7) {
      await front(page)
      if (night === 7) check('grown after 7 nights, fruit in 3', /Veilpear: fruit in 3 nights/.test(await bodyText(page)), await bodyText(page))
      await shots(page, `stage-${night === 4 ? 'young' : 'grown'}`)
    }
  }
  check('ripe after 10 nights with the rolled rarity', ((await tree(page)).rarity ?? 'common') === rarity, JSON.stringify([await tree(page), rarity]))

  await reload(page)
  await front(page)
  check('ripe fruit survives a reload', (await tree(page))?.days === 10, JSON.stringify(await tree(page)))
  await shots(page, 'stage-ripe')
  await act(page, 'KeyE')
  const fruit = (await bag(page)).find((s) => s?.item === 'veilpear')
  check('E picks the fruit and the tree is grown again', fruit?.count === RARITY_YIELD[rarity] && (fruit.rarity ?? 'common') === rarity && (await tree(page)).days === 7 && (await tree(page)).rarity === undefined, JSON.stringify([fruit, await tree(page)]))
  await reload(page)
  for (let night = 1; night <= 3; night += 1) await sleepNight(page)
  await front(page)
  check('the fruit is back after 3 nights', (await tree(page)).days === 10, JSON.stringify(await tree(page)))
  await shots(page, 'ripe-again')
  await page.context().close()
}

async function limit(browser, base) {
  // 24 trees written into the save on soil of rows 8 to 10; rows 1 to 10 grow nothing.
  const probe = await written(browser, base, 'tiles', { seed: SEED })
  const soil = await probe.evaluate(async () => {
    const e = await import('/src/farm/engine/index.ts')
    const out = []
    for (const y of [8, 9, 10]) for (let x = 2; x < 30 && out.filter((t) => t.y === y).length < 8; x += 1) if (e.tileAt(x, y) === 'soil') out.push({ x, y })
    return out
  })
  await probe.context().close()
  check('24 soil tiles for the orchard', soil.length === LIMIT, JSON.stringify(soil))
  const page = await written(browser, base, 'limit', { seed: SEED, gold: 1000, bag: [{ item: 'veilpearSapling', count: 1 }] }, (save) => {
    for (const { x, y } of soil) save.trees[tileKey(x, y)] = { kind: 'veilpear', days: 0 }
  })
  const count = async () => Object.keys((await state(page)).trees).length
  const free = soil.find((t) => t.y === 8) // a top-row tree, reached from row 7
  await place(page, 16, 6, 'down') // bare soil (16,7), for a 25th
  await hold(page, 'veilpearSapling')
  await act(page, 'Space')
  check('a 25th tree is refused with limitReached', (await count()) === LIMIT && /The farm has all of these it can hold\./.test(await bodyText(page)), await bodyText(page))
  await shots(page, 'limit')

  await openShop(page)
  const gold = (await state(page)).gold
  await buy(page, 'Orchard', 'Veilpear sapling')
  const text = await dialog(page).innerText()
  check('at the limit the shop says 24 of 24 placed and sells nothing', /24 of 24 placed/.test(text) && (await state(page)).gold === gold, text.replace(/\s+/g, ' '))
  await closeSheet(page)

  await place(page, free.x, 7, 'down')
  await hold(page, 'hoe')
  await act(page, 'Space')
  check('a day-0 sapling is dug up at once', (await count()) === LIMIT - 1 && (await total(page, 'veilpearSapling')) === 2, JSON.stringify(await bag(page)))
  await hold(page, 'veilpearSapling')
  await act(page, 'Space')
  check('after lifting one the next is accepted', (await count()) === LIMIT)

  // Rule 15.5: a tree past day 0 asks once.
  await sleepNight(page)
  await place(page, free.x, 7, 'down')
  await hold(page, 'hoe')
  await act(page, 'Space')
  check('a tree past day 0 asks before it is dug up', (await farm(page, 'overlay')) === 'lift' && (await count()) === LIMIT)
  await shots(page, 'dig-up-confirm')
  await act(page, 'Escape')
  await page.context().close()
}

async function run(browser, base) {
  await grow(browser, base)
  await limit(browser, base)
}

await runStock({ name: 'farm-orchard', feature: { name: 'orchard', constant: 'ORCHARD_ON' }, launch, run })
