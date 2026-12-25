// Browser playtest of fences, gates and paving (specs/farm/stock.md rules 1.12 and 8; SK-AC-37).
// Skips while the `decor` switch is off. Run: node playtest/farm-decor.mjs [--headed]. Exit 0 = pass.
// The field is the one tile (10,8). The joined drawing and the open gate are judged by eye on the screenshots.
import { face, launchEdge, sleep, standStill, walkTo } from './farm-helpers.mjs'
import {
  act, bag, bodyText, buy, check, closeSheet, hold, me, openShop, place, runStock, sectionRows, shots, state, tileKey, total, written,
} from './farm-stock-helpers.mjs'

const SEED = 2097
/** Where each goes, and the tile and facing to set it from. */
const NORTH = { x: 10, y: 7, from: [10, 6, 'down'] }
const WEST = { x: 9, y: 8, from: [8, 8, 'right'] }
const EAST = { x: 11, y: 8, from: [12, 8, 'left'] }
const SOUTH = { x: 10, y: 9, from: [10, 10, 'up'] }
const SLABS = [12, 13, 14].map((x) => ({ x, y: 6, from: [x, 5, 'down'] }))

async function launch() {
  try {
    return await launchEdge()
  } catch (error) {
    console.log(`Edge not available, using Playwright's Chromium (${String(error.message).split('\n')[0]})`)
    const { chromium } = await import('playwright')
    return chromium.launch({ headless: !process.argv.includes('--headed'), executablePath: process.env.PW_CHROMIUM || undefined })
  }
}

const decor = async (page, t) => (await state(page)).decor[tileKey(t.x, t.y)]
const tile = async (page) => {
  const p = await me(page)
  return [Math.floor(p.x / 1000), Math.floor(p.y / 1000)]
}

async function set(page, item, t) {
  await place(page, ...t.from)
  await hold(page, item)
  await act(page, 'Space')
}

async function push(page, key) {
  await page.keyboard.down(key)
  await sleep(900)
  await page.keyboard.up(key)
  await standStill(page)
}

async function run(browser, base) {
  const page = await written(browser, base, 'decor', { seed: SEED, gold: 500, bag: [{ item: 'wood', count: 12 }, { item: 'stone', count: 6 }] })
  await openShop(page)
  const rows = await sectionRows(page, 'Yard')
  check('Yard lists fence, gate and slab', ['Rail fence', 'Field gate', 'Paving slab'].every((n) => rows.some((r) => r.startsWith(n))), JSON.stringify(rows))
  await buy(page, 'Yard', 'Rail fence', 4)
  await buy(page, 'Yard', 'Field gate')
  await buy(page, 'Yard', 'Paving slab', 3)
  check('4 fences, a gate and 3 slabs are bought with gold and materials', (await total(page, 'railFence')) === 4 && (await total(page, 'fieldGate')) === 1 && (await total(page, 'paver')) === 3 && (await state(page)).gold === 445 && (await total(page, 'wood')) === 0 && (await total(page, 'stone')) === 0, JSON.stringify([(await state(page)).gold, await bag(page)]))
  await closeSheet(page)

  for (const t of [NORTH, WEST, EAST]) await set(page, 'railFence', t)
  check('three fences stand', (await Promise.all([NORTH, WEST, EAST].map((t) => decor(page, t)))).every((d) => d === 'railFence'), JSON.stringify((await state(page)).decor))
  await set(page, 'railFence', SOUTH)
  check('the last fence of the ring is refused with its message', (await decor(page, SOUTH)) === undefined && (await total(page, 'railFence')) === 1 && /That would close off part of the farm\. Leave a gap or use a gate\./.test(await bodyText(page)), await bodyText(page))
  await shots(page, 'ring-refused')
  await set(page, 'fieldGate', SOUTH)
  check('a gate there is accepted', (await decor(page, SOUTH)) === 'fieldGate', JSON.stringify((await state(page)).decor))
  for (const t of SLABS) await set(page, 'paver', t)
  check('three slabs lie', (await Promise.all(SLABS.map((t) => decor(page, t)))).every((d) => d === 'paver'), JSON.stringify((await state(page)).decor))

  await place(page, 10, 6, 'down')
  await push(page, 'ArrowDown')
  check('pushing against the fence, the farmer stays', JSON.stringify(await tile(page)) === '[10,6]', JSON.stringify(await tile(page)))
  await place(page, 10, 10, 'up')
  await shots(page, 'gate-closed')
  await walkTo(page, 10, 9)
  await shots(page, 'gate-open')
  await walkTo(page, 10, 8)
  check('the farmer walks through the gate into the field', JSON.stringify(await tile(page)) === '[10,8]', JSON.stringify(await tile(page)))
  await walkTo(page, 10, 10)
  await shots(page, 'gate-closed-again')
  await place(page, 11, 6, 'right')
  await walkTo(page, 15, 6)
  check('the farmer walks over the slabs', JSON.stringify(await tile(page)) === '[15,6]', JSON.stringify(await tile(page)))

  for (const [t, item] of [[NORTH, 'railFence'], [SOUTH, 'fieldGate'], [SLABS[0], 'paver']]) {
    const before = await total(page, item)
    await place(page, ...t.from)
    await face(page, t.from[2])
    await hold(page, 'hoe')
    await act(page, 'Space')
    check(`the hoe lifts the ${item}, back into the bag, the soil untilled`, (await decor(page, t)) === undefined && (await total(page, item)) === before + 1 && (await state(page)).plots[tileKey(t.x, t.y)] === undefined, JSON.stringify(await bag(page)))
  }
  await shots(page, 'lifted')
}

await runStock({ name: 'farm-decor', feature: { name: 'decor', constant: 'DECOR_ON' }, launch, run })
