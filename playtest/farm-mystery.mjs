// Browser playtest of mystery seed packs (specs/farm/almanac.md rule 17, AL-AC-55). Real key presses; only gold, the hour
// and the age of some crops are prepared by editing the save between two visits. Starts its own servers on free ports.
// Run: node playtest/farm-mystery.mjs [--headed]. Exit 0 = pass. Screenshots: playtest/out/farm-mystery/.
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

const FOLDER = 'farm-mystery'
const WIDE = { width: 1280, height: 720 }
const NARROW = { width: 800, height: 700 }
const TEN_O_CLOCK = 4 * 60 * 400 // game ms after 06:00 on a farm with 8-minute days
/** Seed 1: the start of bag 0 (rule 17.12), as names. */
const BAG = ['Hastebloom', 'Mistcup', 'Charmwort', 'Gildplum', 'Echopod', 'Charmwort', 'Zestroot', 'Mistcup', 'Zestroot', 'Charmwort', 'Gildplum', 'Echopod', 'Hastebloom', 'Hastebloom', 'Mistcup', 'Hastebloom', 'Echopod', 'Mistcup']
const CROPS = ['mistcup', 'zestroot', 'hastebloom', 'charmwort', 'echopod', 'gildplum']
const GROWTH = { mistcup: 5, zestroot: 3, hastebloom: 3, charmwort: 6, echopod: 4, gildplum: 8 }
const FULL = 'Left in this bag: 4 Mistcup, 4 Zestroot, 4 Hastebloom, 3 Charmwort, 3 Echopod, 2 Gildplum.'
const { check, failed } = createChecks()
const errors = []
const plotKey = (x, y) => String(y * 96 + x)
const shot = (page, name) => shotTo(page, FOLDER, name)
const oneLine = (text) => text.replace(/\s+/g, ' ')
const text = async (page) => oneLine(await dialog(page).innerText())
const crop = (kind, days, more = {}) => ({ watered: true, crop: { kind, days, withered: false, ...more } })

async function ready(page) {
  await page.getByRole('heading', { name: 'Tillwick' }).waitFor({ timeout: 20_000 })
  await waitUntil(() => page.evaluate(() => window.__farm !== undefined), { what: 'dev handle' })
}

async function inPlay(page) {
  await waitUntil(async () => (await farm(page, 'screen')) === 'play' && (await farm(page, 'player')) !== null, { timeoutMs: 60_000, what: 'play screen' })
  await page.locator('canvas').first().waitFor({ timeout: 15_000 })
  await sleep(500)
}

async function openPage(browser, base, label) {
  const context = await browser.newContext({ viewport: WIDE })
  const page = await context.newPage()
  watchErrors(page, label, errors)
  await page.goto(`${base}/farm/?seed=1`)
  await ready(page)
  return page
}

async function newFarm(page) {
  await page.getByRole('button', { name: 'New farm' }).click()
  await createWithDefaults(page)
  await inPlay(page)
}

/** Save and quit, then change the save; the page is back on the menu. */
async function editSave(page, edit) {
  await press(page, 'Escape')
  await waitOverlay(page, 'pause')
  await dialog(page).getByRole('button', { name: 'Save and quit' }).click()
  await waitUntil(async () => (await farm(page, 'screen')) === 'menu', { what: 'menu' })
  const save = JSON.parse(await page.evaluate(() => localStorage.getItem('farm.save')))
  edit(save)
  await page.evaluate((json) => localStorage.setItem('farm.save', json), JSON.stringify(save))
  await page.reload()
  await ready(page)
}

async function prepare(page, edit) {
  await editSave(page, edit)
  await page.getByRole('button', { name: /^Continue/ }).click()
  await inPlay(page)
}

const closed = (page) => waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'overlay closed' })

async function close(page) {
  while ((await farm(page, 'overlay')) !== null) {
    await press(page, 'Escape')
    await sleep(120)
  }
}

async function openShop(page) {
  await walkTo(page, 14, 5)
  await walkTo(page, 14, 4)
  await face(page, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'shop')
  await sleep(150)
}

/** clearing.md rule 10.6b: the packs are the three tiles of the Packs tab; the one button is on the ticket. */
async function openPacks(page) {
  await openShop(page)
  await dialog(page).getByRole('tab', { name: 'Packs' }).click()
}

async function nextDay(page) {
  await walkTo(page, 14, 5)
  await walkTo(page, 5, 5)
  await face(page, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'sleep')
  await dialog(page).getByRole('button', { name: 'Sleep' }).click()
  await waitOverlay(page, 'summary', 15_000)
  await sleep(700)
  await dialog(page).getByRole('button', { name: /^Start / }).click()
  await closed(page)
}

const buyButton = (page) => dialog(page).locator('.pnl-ticket-act')
/** Pick the tile of a pack; its button is then on the ticket. */
const pick = async (page, size) => {
  await dialog(page).getByRole('button', { name: new RegExp(`^Pack of ${size} seeds`) }).click()
  return buyButton(page)
}
const openCount = (page) => page.locator('.pnl-packet-open').count()
const names = (page) => page.locator('.pnl-packet-open .pnl-strong').allInnerTexts()
const drawn = (from, size) => BAG.slice(from, from + size).map((name) => `${name} seeds`)
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const seedsHeld = async (page) => (await farm(page, 'player')).inventory.reduce((n, s) => (s !== null && CROPS.some((c) => s.item === `${c}Seed`) ? n + s.count : n), 0)

const focused = (page) => page.evaluate(() => `${document.activeElement?.getAttribute('role') ?? ''}|${document.activeElement?.textContent ?? ''}`)

/** Reach the button of a pack with keys only: back to the tabs, the Packs tab, its tile, Enter puts the focus on the ticket. */
async function tabTo(page, size) {
  for (let i = 0; i < 40 && !(await focused(page)).startsWith('tab|'); i++) await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowRight') // Seeds, Packs
  for (let i = 0; i < 10 && !(await focused(page)).includes('Pack of'); i++) await page.keyboard.press('Tab')
  for (let i = 0; i < [3, 5, 10].indexOf(size); i++) await page.keyboard.press('ArrowRight')
  await press(page, 'Enter')
  const at = await focused(page)
  if (at !== `|Buy for ${size * 50}`) throw new Error(`the keys never reached the pack of ${size}: ${at}`)
}

/** Record how many packets are open, with the time, every 10 ms. */
const record = (page) =>
  page.evaluate(() => {
    window.__turns = []
    window.__said = []
    const from = performance.now()
    let last = -1
    let said = ''
    window.__timer = setInterval(() => {
      const n = document.querySelectorAll('.pnl-packet-open').length
      if (n !== last && document.querySelector('.pnl-packet') !== null) window.__turns.push([n, Math.round(performance.now() - from)])
      if (document.querySelector('.pnl-packet') !== null) last = n
      const result = document.querySelector('.pnl-ticket-result')?.textContent ?? ''
      if (result !== said && result !== '') window.__said.push([n, result])
      said = result
    }, 10)
  })
const recorded = (page) =>
  page.evaluate(() => {
    clearInterval(window.__timer)
    return { turns: window.__turns, said: window.__said }
  })

const fits = (page) =>
  page.evaluate(() => {
    const sheet = document.querySelector('[role=dialog]')
    const r = sheet.getBoundingClientRect()
    const cut = [...sheet.querySelectorAll('.pnl-packet, .pnl-packet .pnl-name')].filter((el) => el.scrollWidth > el.clientWidth + 1).length
    return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && sheet.scrollWidth <= sheet.clientWidth && cut === 0
  })

const tileShot = async (page, tx, ty) => {
  const { zoom, offsetX, offsetY } = await farm(page, 'camera')
  const size = 16 * zoom
  return (await page.screenshot({ clip: { x: tx * size - offsetX, y: ty * size - offsetY, width: size, height: size } })).toString('base64')
}

async function shopPass(page) {
  // ---- Not enough gold ----
  await prepare(page, (save) => {
    save.gold = 200
    save.clockMs = TEN_O_CLOCK
  })
  await openPacks(page)
  const poor = await text(page)
  check('the Packs tab has its name, the warning and the full bag', (await dialog(page).getByRole('tab', { name: 'Packs' }).getAttribute('aria-selected')) === 'true' && poor.includes('Can sell for less than it costs.') && poor.includes(FULL), poor)
  check('three packs with their prices', /Pack of 3 seeds 150 gold.*Pack of 5 seeds 250 gold.*Pack of 10 seeds 500 gold/.test(poor), poor)
  check('no warning mark on the pack that can be bought', (await dialog(page).locator('.pnl-tile .tw-warn').count()) === 2 && (await dialog(page).locator('.pnl-tile').first().locator('.tw-warn').count()) === 0)
  /** Each pack's button, and what the ticket says about it. */
  const tickets = async () => {
    const out = []
    for (const n of [3, 5, 10]) {
      const button = await pick(page, n)
      out.push({ label: await button.innerText(), disabled: await button.getAttribute('aria-disabled'), says: await dialog(page).locator('.pnl-ticket-result').innerText() })
    }
    return out
  }
  const states = async () => (await tickets()).map((t) => t.disabled)
  const broke = await tickets()
  check('with 200 gold only the small pack can be bought', same(broke.map((t) => t.disabled), ['false', 'true', 'true']) && same(broke.map((t) => t.label), ['Buy for 150', 'Buy for 250', 'Buy for 500']), JSON.stringify(broke))
  check('the two others say why', broke.slice(1).every((t) => /not enough gold/i.test(t.says)) && broke[0].says === '', JSON.stringify(broke))
  await shot(page, 'shop-not-enough-gold')
  await (await pick(page, 5)).click({ force: true })
  await sleep(200)
  check('a disabled pack does nothing', (await farm(page, 'state')).gold === 200 && (await openCount(page)) === 0)
  await close(page)
  await walkTo(page, 14, 5)

  // ---- Day 1: pack of 3, keyboard only, with Enter held ----
  await prepare(page, (save) => {
    save.gold = 1000
  })
  await openShop(page)
  await tabTo(page, 3)
  await shot(page, 'shop-before')
  await record(page)
  await page.keyboard.down('Enter')
  await waitUntil(async () => (await page.locator('.pnl-packet').count()) === 3, { everyMs: 10, what: 'three packets' })
  const early = await text(page)
  check('closed packets do not tell: the bag line still shows the full bag', early.includes(FULL), early)
  for (let i = 0; i < 12; i++) {
    await page.keyboard.down('Enter') // a held key repeats
    await sleep(30)
  }
  await shot(page, 'reveal-running')
  await waitUntil(async () => (await openCount(page)) === 3, { what: 'the last packet' })
  await page.keyboard.up('Enter')
  await sleep(300)
  const run = await recorded(page)
  const times = run.turns.map(([, t]) => t)
  check('the packets turn one by one, about 250 ms apart, with Enter held', same(run.turns.map(([n]) => n), [0, 1, 2, 3]) && times.slice(1).every((t, i) => t - times[i] > 180 && t - times[i] < 600), JSON.stringify(run.turns))
  check('the result is said once, after the last packet', run.said.length === 1 && run.said[0][0] === 3 && run.said[0][1] === 'You opened a mystery pack: 1 Mistcup, 1 Hastebloom, 1 Charmwort.', JSON.stringify(run.said))
  check('the packets are the first three of the bag, in order', same(await names(page), drawn(0, 3)), JSON.stringify(await names(page)))
  check('the focus stayed on the pressed button', (await focused(page)) === '|Buy for 150', await focused(page))
  const after = await text(page)
  check('sold out until tomorrow', after.includes('Sold out until tomorrow') && same(await states(), ['true', 'true', 'true']), after)
  check('the bag line counts down by three', after.includes('Left in this bag: 3 Mistcup, 4 Zestroot, 3 Hastebloom, 2 Charmwort, 3 Echopod, 2 Gildplum.'), after)
  check('gold and seeds changed once', (await farm(page, 'state')).gold === 850 && (await seedsHeld(page)) === 3)
  check('1280x720: the sheet fits', await fits(page))
  await shot(page, 'reveal-3-done')
  await close(page)
  await openPacks(page)
  check('opening the shop again: still sold out, no old packets', (await text(page)).includes('Sold out until tomorrow') && (await page.locator('.pnl-packet').count()) === 0)
  await close(page)
  await nextDay(page)

  // ---- Day 2: pack of 5 at 800x700; a key turns them all and does nothing else ----
  await prepare(page, (save) => {
    save.clockMs = TEN_O_CLOCK
  })
  await page.setViewportSize(NARROW)
  await openShop(page)
  await tabTo(page, 5)
  await press(page, 'Enter')
  await waitUntil(async () => (await openCount(page)) >= 1, { everyMs: 10, what: 'the first packet' })
  const before = await openCount(page)
  await page.keyboard.press('KeyE')
  await waitUntil(async () => (await openCount(page)) === 5, { timeoutMs: 200, everyMs: 10, what: 'all packets at once' })
  check('a key turns all packets at once', before < 4, `${before} open before the key`)
  await sleep(300)
  check('that key did not also close the shop', (await farm(page, 'overlay')) === 'shop')
  check('pack of 5: names in draw order, the gildplum on a bright card', same(await names(page), drawn(3, 5)) && (await page.locator('.pnl-packet-jackpot').count()) === 1, JSON.stringify(await names(page)))
  check('800x700: the sheet fits', await fits(page))
  await shot(page, 'reveal-5-800x700')
  await close(page)
  await page.setViewportSize(WIDE)
  await nextDay(page)

  // ---- Day 3: pack of 10 with reduced motion ----
  await prepare(page, (save) => {
    save.clockMs = TEN_O_CLOCK
  })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openPacks(page)
  await pick(page, 10)
  await record(page)
  await buyButton(page).click()
  await waitUntil(async () => (await page.locator('.pnl-packet').count()) === 10, { everyMs: 10, what: 'ten packets' })
  await sleep(300)
  const still = await recorded(page)
  check('reduced motion: open from the start', same(still.turns.map(([n]) => n), [10]), JSON.stringify(still.turns))
  check('pack of 10: names in draw order', same(await names(page), drawn(8, 10)), JSON.stringify(await names(page)))
  check('the bag line shows the last two', (await text(page)).includes('Left in this bag: 2 Zestroot.'))
  await shot(page, 'reveal-10-reduced')
  await page.setViewportSize(NARROW)
  await sleep(200)
  check('800x700: the sheet fits with ten packets', await fits(page))
  await shot(page, 'reveal-10-800x700')
  await page.setViewportSize(WIDE)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await close(page)
  check('every seed of the three packs is in the bag', (await seedsHeld(page)) === 18)
  await walkTo(page, 14, 5)
}

async function fieldPass(page) {
  // Row 6: each crop young, row 8: each crop ripe, with every marker; a mistcup and a watered charmwort stand apart.
  await prepare(page, (save) => {
    const rarities = ['common', 'rare', 'epic', 'legendary', 'mythic', 'common']
    CROPS.forEach((kind, i) => {
      save.plots[plotKey(3 + i, 8)] = crop(kind, 1)
      save.plots[plotKey(3 + i, 9)] = crop(kind, GROWTH[kind] - 1)
      save.plots[plotKey(3 + i, 10)] = crop(kind, GROWTH[kind], rarities[i] === 'common' ? {} : { rarity: rarities[i] })
    })
    save.plots[plotKey(12, 8)] = crop('mistcup', 2)
    save.plots[plotKey(16, 8)] = crop('charmwort', 2)
    save.plots[plotKey(16, 10)] = { ...crop('charmwort', 2), watered: false }
    for (const x of [11, 13]) save.plots[plotKey(x, 8)] = crop('dewbulb', 1)
    save.plots[plotKey(10, 6)] = { watered: false, crop: null }
    save.settings.weather = 'off' // falling rain would change the compared pixels
    save.players[0].energy = 60
    // The ninth kind of item lies outside the hotbar: swap it in.
    const bag = save.players[0].inventory
    const at = bag.findIndex((s) => s?.item === 'zestrootSeed')
    ;[bag[3], bag[at]] = [bag[at], bag[3]]
  })
  await page.mouse.move(5, 715)
  await walkTo(page, 12, 7)
  await face(page, 'up')
  await sleep(150)
  const plain = await tileShot(page, 11, 9)
  await face(page, 'down')
  await sleep(150)
  check('facing a growing mistcup rings the tiles it waters', (await tileShot(page, 11, 9)) !== plain)
  await shot(page, 'field-mistcup-ring')
  await walkTo(page, 16, 7)
  await face(page, 'up')
  await sleep(150)
  const dull = await tileShot(page, 15, 9)
  await face(page, 'down')
  await sleep(150)
  check('facing a growing, watered charmwort rings its 8 tiles', (await tileShot(page, 15, 9)) !== dull)
  await shot(page, 'field-charmwort-ring')
  await page.setViewportSize(NARROW)
  await sleep(250)
  await shot(page, 'field-800x700')
  await page.setViewportSize(WIDE)
  await walkTo(page, 17, 10)
  await face(page, 'up')
  await sleep(150)
  const bare = await tileShot(page, 15, 11)
  await face(page, 'left')
  await sleep(150)
  check('an unwatered charmwort rings nothing', (await tileShot(page, 15, 11)) === bare)

  // ---- Plant a zestroot from a pack, let it ripen, harvest it ----
  const slot = (await farm(page, 'player')).inventory.findIndex((s) => s?.item === 'zestrootSeed')
  await walkTo(page, 10, 5)
  await face(page, 'down')
  await press(page, `Digit${slot + 1}`)
  await sleep(200)
  check('the hint names the seeds', (await page.locator('.hud-action').innerText()).includes('Plant Zestroot seeds'), await page.locator('.hud-action').innerText())
  await press(page, 'Space')
  await waitUntil(async () => (await farm(page, 'state')).plots[plotKey(10, 6)]?.crop?.kind === 'zestroot', { what: 'the planted zestroot' })
  await press(page, 'Digit2')
  await press(page, 'Space')
  await waitUntil(async () => (await farm(page, 'state')).plots[plotKey(10, 6)].watered, { what: 'the watered zestroot' })
  await press(page, 'KeyI')
  await waitOverlay(page, 'inventory')
  await dialog(page).locator(`button[aria-label^="Slot ${slot + 1}:"]`).focus()
  await sleep(100)
  const facts = await dialog(page).locator('.pnl-result').innerText()
  check('the bag says when it grows and what it does', facts.includes('Every season. Sells for 45 gold. Gives 20 energy at harvest.'), facts)
  await shot(page, 'bag')
  await close(page)
  await prepare(page, (save) => {
    save.plots[plotKey(10, 6)].crop.days = 2
  })
  await nextDay(page)
  const plot = (await farm(page, 'state')).plots[plotKey(10, 6)]
  check('the planted zestroot is ripe after the night', plot.crop.days === 3, JSON.stringify(plot))
  await press(page, 'Digit1')
  for (const x of [11, 12, 13, 14, 15, 16]) {
    await walkTo(page, x, 5)
    await face(page, 'down')
    await press(page, 'Space')
    await sleep(80)
  }
  await walkTo(page, 10, 5)
  await face(page, 'down')
  await sleep(150)
  const tired = (await farm(page, 'player')).energy
  await press(page, 'KeyE')
  await sleep(250)
  const fresh = (await farm(page, 'player')).energy
  check('harvesting the zestroot gives 20 energy for 1', tired <= 131 && fresh === tired + 19, `${tired} -> ${fresh}`)
  await shot(page, 'zestroot-harvested')

  // ---- Bin, summary ----
  await walkTo(page, 21, 5)
  await face(page, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'shipping')
  await dialog(page).getByRole('button', { name: /^Ship all/ }).first().click()
  await sleep(250)
  check('the bin takes a zestroot', /Zestroot x \d/.test(await text(page)), await text(page))
  await shot(page, 'shipping')
  await close(page)
}

async function guidePass(page) {
  const open = async () => {
    await press(page, 'Escape')
    await waitOverlay(page, 'pause')
    await dialog(page).getByRole('button', { name: 'How to play' }).click()
    await waitOverlay(page, 'guide')
    await openTopics(page)
    await dialog(page).getByRole('heading', { name: 'Mystery seeds' }).evaluate((el) => el.scrollIntoView())
    await sleep(150)
    return text(page)
  }
  const normal = await open()
  check('How to play has a row for each of the six', (await page.locator('.pnl-pack-table tbody tr').count()) === 6 && normal.includes('2 times as likely to be rare'), normal.slice(-900))
  await shot(page, 'guide')
  await page.setViewportSize(NARROW)
  await sleep(200)
  await dialog(page).getByRole('heading', { name: 'Mystery seeds' }).evaluate((el) => el.scrollIntoView())
  check('800x700: the guide has no sideways scroll', await fits(page))
  await shot(page, 'guide-800x700')
  await page.setViewportSize(WIDE)
  await close(page)
  await prepare(page, (save) => {
    save.settings.rarity = 'off'
  })
  const off = await open()
  check('rarity off: the charmwort row says it has no effect', off.includes('Has no effect on this farm, because rare crops are off.') && !off.includes('times as likely'), off.slice(-900))
  await close(page)
}

async function coopPass(browser, base) {
  const A = await openPage(browser, base, 'A')
  await newFarm(A)
  await editSave(A, (save) => {
    save.gold = 1000
    save.clockMs = TEN_O_CLOCK
  })
  await A.getByRole('button', { name: 'Co-op' }).click()
  await A.getByLabel('Your name').fill('Ada')
  await A.getByRole('button', { name: /^Host my farm/ }).click()
  await inPlay(A)
  await waitUntil(async () => (await farm(A, 'status'))?.roomCode, { what: 'room code' })
  const B = await openPage(browser, base, 'B')
  await B.setViewportSize(NARROW)
  await B.getByRole('button', { name: 'Co-op' }).click()
  await B.getByLabel('Your name').fill('Bo')
  await B.getByLabel('Room code').fill((await farm(A, 'status')).roomCode)
  await B.getByRole('button', { name: 'Join', exact: true }).click()
  await inPlay(B)
  for (const page of [A, B]) {
    await page.evaluate(() => {
      window.__toasts = []
      let last = ''
      setInterval(() => {
        const now = document.querySelector('.hud-action')?.textContent ?? ''
        if (now !== last && now.includes('mystery pack')) window.__toasts.push(now)
        last = now
      }, 10)
    })
  }
  await walkTo(B, 10, 7) // out of Ada's way: farmers block each other
  await openPacks(A)
  await (await pick(A, 10)).dblclick()
  await waitUntil(async () => (await A.locator('.pnl-packet').count()) === 10, { everyMs: 10, what: "Ada's packets" })
  check('a double click on Buy does not skip the reveal', (await openCount(A)) < 10, String(await openCount(A)))
  await waitUntil(async () => (await openCount(A)) >= 2, { everyMs: 10, what: 'two packets' })
  await A.locator('.pnl-packets').click()
  await waitUntil(async () => (await openCount(A)) === 10, { timeoutMs: 250, everyMs: 10, what: 'all packets after a click' })
  check('a click turns all packets at once', true)
  await sleep(300)
  const told = 'Ada opened a mystery pack: 2 Mistcup, 2 Zestroot, 1 Hastebloom, 3 Charmwort, 1 Echopod, 1 Gildplum.'
  await shot(B, 'coop-b-toast-800x700')
  await shot(A, 'coop-a-opened')
  const onB = await B.evaluate(() => window.__toasts)
  check('Bo is told once what Ada opened', onB.length === 1 && onB[0].includes(told), JSON.stringify(onB))
  check('the toast is inside the view', await B.locator('.hud-action').evaluate((el) => el.getBoundingClientRect().left >= 0 && el.getBoundingClientRect().right <= innerWidth && el.scrollWidth <= el.clientWidth))
  await close(A)
  await sleep(300)
  check('Ada gets no toast about her own pack', (await A.evaluate(() => window.__toasts)).length === 0)
  check('the seeds are in her bag only', (await seedsHeld(A)) === 10 && (await seedsHeld(B)) === 0)
  await walkTo(A, 14, 5)
  await walkTo(A, 17, 5)
  await openPacks(B)
  check('the pack is sold out for Bo too', (await text(B)).includes('Sold out until tomorrow'))
  await close(B)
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
  const page = await openPage(browser, base, 'solo')
  await newFarm(page)
  await shopPass(page)
  await fieldPass(page)
  await guidePass(page)
  await page.context().close()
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
console.log(failed() === 0 ? 'RESULT: PASS' : `RESULT: FAIL (${failed()} failed checks)`)
process.exitCode = failed() === 0 ? 0 : 1
