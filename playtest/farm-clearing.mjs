// Browser playtest of Tillwick's clearing tools, solo and co-op (specs/farm/clearing.md rules 3 to 5; CL-AC-29).
// Starts its own servers on free ports. Run: node playtest/farm-clearing.mjs [--headed]. Exit 0 = pass.
// Farms come from the DEV `writeFarm`; hits, drops and upgrades come from real key presses (`place` only moves the farmer in solo).
// Skips while the `clearingTools` or `overgrowth` switch is off.
import {
  createChecks,
  dialog,
  face,
  farm,
  freePort,
  launchEdge,
  press,
  shotTo,
  shutdown,
  sleep,
  startFarmServer,
  startViteDev,
  tileOf,
  waitOverlay,
  waitUntil,
  walkTo,
  watchErrors,
} from './farm-helpers.mjs'

const FOLDER = 'farm-clearing'
const WIDE = { width: 1440, height: 900 }
const NARROW = { width: 800, height: 700 }
const GOLD = 1000
const KEY = { hoe: 'Digit1', hook: 'Digit4', maul: 'Digit5' }
const HOOK_PRICE = 250
const MAUL_PRICE = 250
// Rule 3.1: tool, hits at level 1 (one tile), drop.
const LEVEL_1 = [
  { kind: 'weed', key: KEY.hook, hp: 1, drop: 'fibre', amount: 1 },
  { kind: 'log', key: KEY.hook, hp: 3, drop: 'wood', amount: 2 },
  { kind: 'rock', key: KEY.maul, hp: 2, drop: 'stone', amount: 1 },
]
const { check, failed } = createChecks()
const errors = []
const shot = (page, name) => shotTo(page, FOLDER, name)

async function launch() {
  try {
    return await launchEdge()
  } catch (error) {
    console.log(`Edge not available, using Playwright's Chromium (${String(error.message).split('\n')[0]})`)
    const { chromium } = await import('playwright')
    return chromium.launch({ headless: !process.argv.includes('--headed'), executablePath: process.env.PW_CHROMIUM || undefined })
  }
}

async function menuReady(page) {
  await page.getByRole('heading', { name: 'Tillwick' }).waitFor({ timeout: 30_000 })
  await waitUntil(() => page.evaluate(() => window.__farm !== undefined), { what: 'dev handle' })
}

async function inPlay(page) {
  await waitUntil(async () => (await farm(page, 'screen')) === 'play' && (await farm(page, 'player')) !== null, { timeoutMs: 60_000, what: 'play screen' })
  await page.locator('canvas').first().waitFor({ timeout: 15_000 })
  await sleep(500)
}

async function openMenu(browser, base, label) {
  const context = await browser.newContext({ viewport: WIDE })
  const page = await context.newPage()
  watchErrors(page, label, errors)
  await page.goto(`${base}/farm/?seed=1`)
  await menuReady(page)
  return page
}

async function writeFarm(page, options) {
  if (!(await page.evaluate((o) => window.__farm.writeFarm(o), options))) throw new Error(`writeFarm refused ${JSON.stringify(options)}`)
  await page.reload()
  await menuReady(page)
}

async function continueFarm(page) {
  await page.getByRole('button', { name: /^Continue/ }).click()
  await inPlay(page)
}

const me = async (page) => farm(page, 'player')
const have = async (page, item) => (await me(page)).inventory.reduce((n, s) => n + (s?.item === item ? s.count : 0), 0)
/** null when cleared, undefined while the seed still decides, else { kind, hp }. */
const mark = async (page, at) => (await farm(page, 'state')).objects[String(at.y * 96 + at.x)]

async function nearest(page, kind) {
  const found = await page.evaluate((k) => window.__farm.nearestObject(k), kind)
  if (found?.stand == null) throw new Error(`no ${kind} with a free side: ${JSON.stringify(found)}`)
  return found
}

const goTo = async (page, { x, y, facing }) => {
  if (!(await page.evaluate((s) => window.__farm.place(s.x, s.y, s.facing), { x, y, facing }))) throw new Error(`place(${x},${y}) refused`)
  await sleep(150)
}

/** One press of Space, then wait for the hit points to move. */
async function hit(page, at) {
  const before = JSON.stringify(await mark(page, at))
  await press(page, 'Space')
  await waitUntil(async () => JSON.stringify(await mark(page, at)) !== before, { timeoutMs: 3000, what: `a hit on (${at.x},${at.y})` })
  await sleep(200)
}

async function refused(page, key, message) {
  await press(page, key)
  const before = JSON.stringify([(await farm(page, 'state')).objects, (await me(page)).energy])
  await press(page, 'Space')
  await page.getByText(message).first().waitFor({ timeout: 5000 })
  check(`refused "${message}" and nothing changed`, JSON.stringify([(await farm(page, 'state')).objects, (await me(page)).energy]) === before)
}

/** Buy the next level of a clearing line by keyboard, in today's sheet or in the tabbed shop. */
async function upgrade(page, switches, name) {
  await goTo(page, { x: 14, y: 4, facing: 'up' })
  await press(page, 'KeyE')
  await waitOverlay(page, 'shop')
  if (switches.storage) {
    // Rule 10.6g: tiles three in a row, Hoe, Can, Basket / Sluice, Tanglehook, Rubblemaul.
    await dialog(page).getByRole('tab', { name: 'Upgrades' }).focus()
    await press(page, 'Enter')
    await press(page, 'Tab')
    await press(page, 'ArrowDown')
    for (let i = 0; i < (name === 'Tanglehook' ? 1 : 2); i += 1) await press(page, 'ArrowRight')
    await shot(page, `1440x900-shop-${name}`)
    await press(page, 'Enter')
  } else {
    const label = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? '')
    for (let i = 0; i < 60 && !(await label()).startsWith(`Upgrade ${name}`); i += 1) await page.keyboard.press('Tab')
    check(`Tab reaches the ${name} upgrade`, (await label()).startsWith(`Upgrade ${name}`), await label())
    await shot(page, `1440x900-shop-${name}`)
  }
  await press(page, 'Enter')
  await sleep(700)
}

async function closeSheet(page) {
  await press(page, 'Escape')
  await waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'sheet closed' })
}

async function openHours(page) {
  await page.evaluate(() => window.__farm.setTimeScale(100))
  await waitUntil(async () => (await farm(page, 'clock')).dayMinute >= 541, { timeoutMs: 20_000, everyMs: 20, what: 'shop hours' })
  await page.evaluate(() => window.__farm.setTimeScale(1))
}

/** Three weeds or logs side by side with free ground before them. */
const findStrip = (page) => page.evaluate(async () => {
  const e = await import('/src/farm/engine/index.ts')
  const state = window.__farm.state
  const object = (x, y) => e.objectAt(state, y * e.MAP_W + x)
  const cut = (x, y) => ['weed', 'log'].includes(object(x, y)?.kind)
  for (let y = e.CLEAR_ROWS + 1; y < e.MAP_H - 1; y += 1) {
    for (let x = 2; x < e.MAP_W - 4; x += 1) {
      if (e.tileAt(x - 1, y) === 'soil' && object(x - 1, y) === null && cut(x, y) && cut(x + 1, y) && cut(x + 2, y)) return { x: x - 1, y }
    }
  }
  return null
})

async function solo(browser, base, switches) {
  const page = await openMenu(browser, base, 'solo')
  await writeFarm(page, { seed: 1, overgrowth: 'wild', gold: GOLD, bag: [{ item: 'wood', count: 30 }, { item: 'fibre', count: 10 }, { item: 'stone', count: 10 }] })
  await continueFarm(page)
  const bag = (await me(page)).inventory
  check('the starter bag has the hook in slot 4 and the maul in slot 5', bag[3]?.item === 'tanglehook' && bag[4]?.item === 'rubblemaul', JSON.stringify(bag.slice(0, 5)))

  // Level 1: each tool on what it should clear, with the hits, drops and energy of rules 3.1 and 4.7.
  for (const want of LEVEL_1) {
    const at = await nearest(page, want.kind)
    await goTo(page, at.stand)
    await press(page, want.key)
    const before = { energy: (await me(page)).energy, drop: await have(page, want.drop) }
    if (want.kind === 'log') check('the hint counts the hits left', /Hit log \(3 left\)/.test(await page.locator('body').innerText()))
    for (let i = 0; i < want.hp; i += 1) await hit(page, at)
    const got = { energy: before.energy - (await me(page)).energy, drop: (await have(page, want.drop)) - before.drop, mark: await mark(page, at) }
    check(`${want.kind}: ${want.hp} hits, ${2 * want.hp} energy, ${want.amount} ${want.drop}`, got.mark === null && got.energy === 2 * want.hp && got.drop === want.amount, JSON.stringify(got))
    if (want.kind === 'log') {
      await press(page, KEY.hoe)
      await press(page, 'Space')
      await waitUntil(async () => (await farm(page, 'state')).plots[String(at.y * 96 + at.x)] !== undefined, { timeoutMs: 3000, what: 'the tilled tile' })
      check('the cleared tile can be tilled', true)
      await press(page, KEY.hook)
      await refused(page, KEY.hook, 'There is nothing to clear here.')
    }
  }
  await shot(page, '1440x900-cleared')

  // Refusals.
  await goTo(page, (await nearest(page, 'rock')).stand)
  await refused(page, KEY.hook, 'That needs the other clearing tool.')
  await goTo(page, (await nearest(page, 'stump')).stand)
  await refused(page, KEY.hook, 'That needs a better tool. Upgrade it at the shop.')
  await goTo(page, (await nearest(page, 'boulder')).stand)
  await refused(page, KEY.maul, 'That needs a better tool. Upgrade it at the shop.')

  // Holding the key clears a strip, one tile after another.
  const strip = await findStrip(page)
  if (strip === null) throw new Error('no strip of three on this seed')
  await goTo(page, { ...strip, facing: 'right' })
  await press(page, KEY.hook)
  const ahead = [1, 2, 3].map((dx) => ({ x: strip.x + dx, y: strip.y }))
  await page.keyboard.down('Space')
  await page.keyboard.down('ArrowRight')
  await waitUntil(async () => (await mark(page, ahead[0])) === null && (await mark(page, ahead[1])) === null && (await mark(page, ahead[2])) === null, { timeoutMs: 15_000, what: 'the strip cleared' })
  await page.keyboard.up('ArrowRight')
  await page.keyboard.up('Space')
  check('holding the key clears a strip of 3 tiles', true)
  await shot(page, '1440x900-strip')

  // Both upgrade lines, with gold and materials.
  await openHours(page)
  for (const [name, line, price, cost] of [
    ['Tanglehook', 'tanglehook', HOOK_PRICE, { wood: 10, fibre: 10 }],
    ['Rubblemaul', 'rubblemaul', MAUL_PRICE, { wood: 10, stone: 10 }],
  ]) {
    const items = Object.keys(cost)
    const before = { gold: (await farm(page, 'state')).gold, bag: await Promise.all(items.map((i) => have(page, i))) }
    await upgrade(page, switches, name)
    const state = await farm(page, 'state')
    const paid = await Promise.all(items.map(async (item, i) => before.bag[i] - (await have(page, item))))
    check(`${name} level 2 for ${price} gold and materials`, state.upgrades[line] === 2 && before.gold - state.gold === price && items.every((item, i) => paid[i] === cost[item]), JSON.stringify([state.upgrades[line], before.gold - state.gold, paid]))
    await closeSheet(page)
  }

  // Level 2 opens stumps and boulders. A 3-wide swath may hit the sides too, at most 4 energy a press.
  for (const want of [
    { kind: 'stump', key: KEY.hook, hp: 5, drop: 'wood' },
    { kind: 'boulder', key: KEY.maul, hp: 6, drop: 'stone' },
  ]) {
    const at = await nearest(page, want.kind)
    await goTo(page, at.stand)
    await press(page, want.key)
    const before = { energy: (await me(page)).energy, drop: await have(page, want.drop) }
    if (want.kind === 'boulder') {
      await page.keyboard.down('Space')
      await waitUntil(async () => (await mark(page, at)) === null, { timeoutMs: 15_000, what: 'the held key to break the boulder' })
      await page.keyboard.up('Space')
    } else {
      for (let i = 0; i < want.hp; i += 1) await hit(page, at)
    }
    const spent = before.energy - (await me(page)).energy
    const got = (await have(page, want.drop)) - before.drop
    check(`level 2 removes a ${want.kind} in ${want.hp} hits and it drops at least 4 ${want.drop}`, (await mark(page, at)) === null && got >= 4 && spent >= 2 * want.hp && spent <= 4 * want.hp, JSON.stringify({ spent, got }))
  }
  await shot(page, '1440x900-level2')

  await press(page, 'KeyI')
  await waitOverlay(page, 'inventory')
  const slots = await dialog(page).locator('[aria-label*="Wood"], [aria-label*="Stone"], [aria-label*="Fibre"]').count()
  check('the materials are in the bag', slots >= 3, String(slots))
  await shot(page, '1440x900-bag')
  await page.setViewportSize(NARROW)
  await sleep(300)
  await shot(page, '800x700-bag')
  await closeSheet(page)
  await page.setViewportSize(WIDE)

  const kept = async () => {
    const state = await farm(page, 'state')
    return JSON.stringify([state.upgrades, state.objects, state.gold, (await me(page)).inventory])
  }
  const want = await kept()
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await page.reload()
  await menuReady(page)
  await continueFarm(page)
  check('a reload keeps the upgrades, the cleared tiles, the gold and the bag', (await kept()) === want)
  await page.context().close()
}

/** Rule 5.4: an `off` farm pays gold only. */
async function goldOnly(browser, base, switches) {
  const page = await openMenu(browser, base, 'off')
  await writeFarm(page, { seed: 1, overgrowth: 'off', gold: GOLD })
  await continueFarm(page)
  await openHours(page)
  await upgrade(page, switches, 'Tanglehook')
  await shot(page, '1440x900-shop-off')
  await closeSheet(page)
  await upgrade(page, switches, 'Rubblemaul')
  await closeSheet(page)
  const state = await farm(page, 'state')
  check('an off farm buys both lines with gold only', state.upgrades.tanglehook === 2 && state.upgrades.rubblemaul === 2 && state.gold === GOLD - HOOK_PRICE - MAUL_PRICE, JSON.stringify([state.upgrades, state.gold]))
  await page.context().close()
}

/** Walk by arrow keys round whatever blocks: a shortest path over open tiles, walked leg by leg. */
async function walkPath(page, goal) {
  const corners = await page.evaluate(async ({ goal }) => {
    const e = await import('/src/farm/engine/index.ts')
    const state = window.__farm.state
    const self = window.__farm.player
    const index = (x, y) => y * e.MAP_W + x
    const others = new Set(Object.values(state.players).filter((p) => p.x !== self.x || p.y !== self.y).map((p) => index(Math.floor(p.x / 1000), Math.floor(p.y / 1000))))
    const open = (x, y) => e.isWalkable(e.tileAt(x, y) ?? 'wall') && !e.objectAt(state, index(x, y)) && !state.chests[index(x, y)] && !others.has(index(x, y))
    const start = index(Math.floor(self.x / 1000), Math.floor(self.y / 1000))
    const end = index(goal.x, goal.y)
    const from = new Map([[start, start]])
    const queue = [start]
    for (let i = 0; i < queue.length && !from.has(end); i += 1) {
      const x = queue[i] % e.MAP_W
      const y = Math.floor(queue[i] / e.MAP_W)
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (open(nx, ny) && !from.has(index(nx, ny))) {
          from.set(index(nx, ny), queue[i])
          queue.push(index(nx, ny))
        }
      }
    }
    if (!from.has(end)) return null
    const path = [end]
    while (path[0] !== start) path.unshift(from.get(path[0]))
    const out = []
    let run = 0
    for (let i = 1; i < path.length; i += 1) {
      run += 1
      // A corner, the goal, or a leg long enough for one walkTo.
      if (i === path.length - 1 || path[i + 1] - path[i] !== path[i] - path[i - 1] || run === 30) {
        out.push([path[i] % e.MAP_W, Math.floor(path[i] / e.MAP_W)])
        run = 0
      }
    }
    return out
  }, { goal })
  if (corners === null) throw new Error(`no open path to (${goal.x},${goal.y})`)
  for (const [x, y] of corners) await walkTo(page, x, y)
}

async function coop(browser, base) {
  const A = await openMenu(browser, base, 'host')
  await writeFarm(A, { seed: 1, overgrowth: 'light' })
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

  const rock = await nearest(A, 'rock')
  await walkPath(A, rock.stand)
  await face(A, rock.stand.facing)
  await press(A, KEY.maul)
  await hit(A, rock)
  await hit(A, rock)
  check('the host removed the rock', (await mark(A, rock)) === null)
  await waitUntil(async () => (await mark(B, rock)) === null, { timeoutMs: 5000, what: 'the guest to see the rock gone' })
  check('the guest sees the rock gone', true)
  await shot(B, 'coop-guest-rock')
  // With two software canvases at 1440x900 a frame takes about 60 ms, the key release lands late and the walker goes a tile
  // too far. Small windows for the walks keep the frame rate up (as in farm-stock-orders).
  for (const page of [A, B]) await page.setViewportSize({ width: 480, height: 360 })
  await sleep(300)
  // Step the host out of the way, back where it came from.
  await walkPath(A, { x: 4, y: 5 })
  await walkPath(B, rock)
  check('the second player walks over the tile', JSON.stringify(tileOf(await me(B))) === JSON.stringify({ x: rock.x, y: rock.y }))
  await A.setViewportSize(WIDE)
  await sleep(300)
  await shot(A, 'coop-host-after')
  await A.context().close()
  await B.context().close()
}

async function run(browser, base) {
  const probe = await openMenu(browser, base, 'probe')
  // The fallback covers a build whose DEV handle has no `switches` yet.
  const switches = await probe.evaluate(async () => {
    if (window.__farm.switches) return window.__farm.switches
    const c = await import('/src/farm/engine/constants.ts')
    return { overgrowth: c.OVERGROWTH_ON, clearingTools: c.CLEARING_TOOLS_ON, storage: c.STORAGE_ON }
  })
  await probe.context().close()
  if (!switches.clearingTools || !switches.overgrowth) return false
  await solo(browser, base, switches)
  await goldOnly(browser, base, switches)
  await coop(browser, base)
  return true
}

let vite = null
let server = null
let browser = null
let ran = true
try {
  const farmPort = await freePort()
  const vitePort = await freePort()
  server = await startFarmServer(farmPort, 1)
  vite = await startViteDev(vitePort, { VITE_FARM_URL: `http://localhost:${farmPort}` })
  browser = await launch()
  ran = await run(browser, `http://localhost:${vitePort}`)
} catch (error) {
  console.error(error)
  check('script ran to the end', false, String(error?.message ?? error))
} finally {
  await browser?.close().catch(() => {})
  await shutdown([vite, server])
}
check('0 console errors and 0 page errors', errors.length === 0, errors.join(' | '))
if (!ran) console.log('SKIP: clearing tools is switched off')
console.log(failed() === 0 ? `RESULT: PASS${ran ? `, screenshots in playtest/out/${FOLDER}/` : ' (skipped)'}` : `RESULT: FAIL (${failed()} failed checks)`)
process.exitCode = failed() === 0 ? 0 : 1
