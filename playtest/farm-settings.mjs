// Browser playtest of the World settings sheet (specs/farm/almanac.md rule 14: AL-AC-38, and AL-AC-45 in a real browser).
// Starts its own Vite dev server and farm server on free ports. Run: node playtest/farm-settings.mjs [--headed]. Exit 0 = pass.
import {
  createChecks,
  dialog,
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

const FOLDER = 'farm-settings'
const { check, failed } = createChecks()
const errors = []
const screenshots = []
const snap = async (page, name) => screenshots.push(await shotTo(page, FOLDER, name))
const focused = (page) => page.evaluate(() => document.activeElement?.textContent?.trim() ?? '')
const radio = (page, group, name) => dialog(page).getByRole('group', { name: group }).getByRole('radio', { name, exact: true })
/** "standard" while the Standard preset radio has the focus. */
const focusedValue = (page) => page.evaluate(() => document.activeElement?.value ?? '')

/** Tab to the control with this text, then Enter: the keyboard only. */
async function tabToAndPress(page, text) {
  for (let i = 0; i < 20 && (await focused(page)) !== text; i += 1) await page.keyboard.press('Tab')
  if ((await focused(page)) !== text) throw new Error(`Tab never reached "${text}"`)
  await press(page, 'Enter')
}
const settingsOf = async (page) => (await farm(page, 'state')).settings

const STANDARD = { dayMinutes: 8, seasonDays: 7, weather: 'full', orders: 'normal', energy: 100, recap: 'full', moveSpeed: 'normal', rarity: 'normal', overgrowth: 'light' }
const RELAXED = { dayMinutes: 12, seasonDays: 14, weather: 'gentle', orders: 'easy', energy: 150, recap: 'full', moveSpeed: 'brisk', rarity: 'lucky', overgrowth: 'light' }
const same = (a, b) => Object.keys(b).every((k) => a?.[k] === b[k])

async function openPage(browser, base, label, viewport) {
  const page = await (await browser.newContext({ viewport })).newPage()
  watchErrors(page, label, errors)
  await page.goto(`${base}/farm/?seed=1`)
  await ready(page)
  return page
}

async function ready(page) {
  await page.getByRole('heading', { name: 'Tillwick' }).waitFor({ timeout: 20_000 })
  await waitUntil(() => page.evaluate(() => window.__farm !== undefined), { what: 'dev handle' })
}

async function inPlay(page) {
  await waitUntil(async () => (await farm(page, 'screen')) === 'play' && (await farm(page, 'player')) !== null, { timeoutMs: 30_000, what: 'play screen' })
  await page.locator('canvas').first().waitFor({ timeout: 15_000 })
  await sleep(400)
}

/** Nothing sticks out sideways, the sheet is inside the window and its foot covers no focused row. */
async function layoutChecks(page, label) {
  const box = await dialog(page).evaluate((el) => {
    const r = el.getBoundingClientRect()
    const wide = [...el.querySelectorAll('*')].filter((n) => !n.matches('input') && n.scrollWidth > n.clientWidth + 1 && n.clientWidth > 0).map((n) => n.className || n.tagName)
    return { inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, sideways: el.scrollWidth > el.clientWidth, wide, scroll: el.scrollTop }
  })
  check(`${label}: the sheet fits the window with no sideways overflow`, box.inside && !box.sideways && box.wide.length === 0, JSON.stringify(box))
  check(`${label}: it opens at the top, with the presets in view`, box.scroll === 0, JSON.stringify(box))
}

async function tabThrough(page, label) {
  const hidden = []
  for (let i = 0; i < 14; i += 1) {
    await page.keyboard.press('Tab')
    const bad = await page.evaluate(() => {
      const input = document.activeElement
      if (!(input instanceof HTMLInputElement) || input.type !== 'radio') return null
      const row = input.closest('label')
      const r = row.getBoundingClientRect()
      // Neither the foot nor the scrolling card's edge may lie over the bottom of the row.
      const shown = row.contains(document.elementFromPoint(r.left + r.width / 2, r.bottom - 3))
      return !shown || r.top < 0 || getComputedStyle(row).outlineStyle === 'none' ? input.value : null
    })
    if (bad !== null) hidden.push(bad)
  }
  check(`${label}: Tab shows a ring on every row and none hides under the foot`, hidden.length === 0, hidden.join(', '))
}

async function soloPass(browser, base, size, viewport) {
  const page = await openPage(browser, base, `solo-${size}`, viewport)
  // Keyboard only. The sheet opens on Preset (clearing.md rule 10.7c), and Enter there creates the farm (almanac.md rule 14.8a).
  await page.getByRole('button', { name: 'New farm' }).focus()
  await press(page, 'Enter')
  await waitOverlay(page, 'newFarm')
  check(`${size}: the Standard preset has the focus`, (await focusedValue(page)) === 'standard', await focusedValue(page))
  check(`${size}: without a saved farm the sheet speaks of no replacement`, !/is replaced/.test(await dialog(page).innerText()))
  check(`${size}: no recap row for a solo farm`, (await dialog(page).getByRole('group', { name: 'Co-op recap' }).count()) === 0)
  await snap(page, `${size}-sheet`)
  await layoutChecks(page, size)
  await tabThrough(page, size)
  await snap(page, `${size}-focus`)
  await press(page, 'Escape')
  check(`${size}: Escape closes the sheet and gives the focus back`, (await farm(page, 'overlay')) === null && (await focused(page)) === 'New farm', await focused(page))
  await press(page, 'Enter')
  await waitOverlay(page, 'newFarm')
  await press(page, 'Space')
  check(`${size}: Space on the preset keeps it and makes no farm`, (await farm(page, 'overlay')) === 'newFarm' && (await focusedValue(page)) === 'standard')
  await tabToAndPress(page, 'Cancel')
  check(`${size}: Enter on Cancel closes the sheet and makes no farm`, (await farm(page, 'overlay')) === null && (await farm(page, 'screen')) === 'menu', String(await farm(page, 'screen')))
  // A held Enter repeats: it opens the sheet but must not go on to create the farm.
  await page.keyboard.down('Enter')
  await waitOverlay(page, 'newFarm')
  await page.keyboard.down('Enter')
  await page.keyboard.down('Enter')
  await sleep(200)
  await page.keyboard.up('Enter')
  check(`${size}: a held Enter opens the sheet and makes no farm`, (await farm(page, 'overlay')) === 'newFarm' && (await farm(page, 'screen')) === 'menu', String(await farm(page, 'screen')))
  // The quick path from the menu: New farm, Enter.
  await press(page, 'Escape')
  await press(page, 'Enter')
  await waitOverlay(page, 'newFarm')
  await press(page, 'Enter')
  await inPlay(page)
  check(`AL-AC-38 ${size}: New farm and Enter makes a Standard farm with Light overgrowth`, same(await settingsOf(page), STANDARD) && (await farm(page, 'state')).gold === 150, JSON.stringify(await settingsOf(page)))
  await press(page, 'Escape')
  await waitOverlay(page, 'pause')
  await dialog(page).getByRole('button', { name: 'Save and quit' }).click()

  // A farm exists now: the question first, then the sheet. Relaxed with the arrow keys.
  await page.getByRole('button', { name: 'New farm' }).click()
  await waitOverlay(page, 'confirmNew')
  await dialog(page).getByRole('button', { name: 'Replace farm' }).click()
  await waitOverlay(page, 'newFarm')
  check(`${size}: the Standard preset has the focus after the question too`, (await focusedValue(page)) === 'standard', await focusedValue(page))
  check(`${size}: the sheet says which farm is replaced`, (await dialog(page).innerText()).includes('The current farm (Spring 1, year 1) is replaced and kept as a backup.'), await dialog(page).innerText())
  await radio(page, 'Preset', 'Standard').focus()
  await press(page, 'ArrowRight')
  check(`${size}: Relaxed fills the rows`, (await radio(page, 'Day length', '12 min').isChecked()) && (await radio(page, 'Starting gold', '500').isChecked()))
  await snap(page, `${size}-relaxed`)
  await page.keyboard.press('Shift+Tab')
  check(`${size}: Shift+Tab from the second radio of the first row stays in the sheet`, await dialog(page).evaluate((el) => el.contains(document.activeElement)), await focused(page))
  await dialog(page).getByText('Slow', { exact: true }).click()
  check(`${size}: a changed row is Custom`, /Custom: your own mix/.test(await dialog(page).innerText()) && !(await radio(page, 'Preset', 'Relaxed').isChecked()))
  await snap(page, `${size}-custom`)
  await dialog(page).getByText('Brisk', { exact: true }).click()
  check(`${size}: changing it back is Relaxed again`, await radio(page, 'Preset', 'Relaxed').isChecked())
  // The longer path: Tab through the rest of the sheet to the button.
  await tabToAndPress(page, 'Create farm')
  await inPlay(page)

  const verify = async (when) => {
    const state = await farm(page, 'state')
    check(`AL-AC-38 ${size} ${when}: Relaxed settings, 500 gold, 150 energy`, same(state.settings, RELAXED) && state.gold === 500 && (await farm(page, 'player')).energy === 150, JSON.stringify(state.settings))
    check(`AL-AC-38 ${size} ${when}: the strip shows 150/150`, (await page.locator('.hud-status').innerText()).includes('150/150'), await page.locator('.hud-status').innerText())
    await press(page, 'Escape')
    await waitOverlay(page, 'pause')
    const text = (await dialog(page).innerText()).replace(/\s+/g, ' ')
    check(`AL-AC-38 ${size} ${when}: the pause sheet lists them`, ['Day length 12 min', 'Season length 14 days', 'Weather Gentle', 'Season orders Easy', 'Energy 150', 'Move speed Brisk', 'Rare crops Lucky', 'Overgrowth Light'].every((t) => text.includes(t)), text)
  }
  await verify('new')
  await snap(page, `${size}-pause`)
  await dialog(page).getByRole('button', { name: 'How to play' }).click()
  await openTopics(page)
  const guide = await dialog(page).innerText()
  check(`${size}: How to play uses the farm's numbers`, /wake with 150 energy/.test(guide) && /lasts 12 real minutes/.test(guide) && /lasts 14 days/.test(guide) && /with 75 energy/.test(guide))
  await press(page, 'Escape')
  await dialog(page).getByRole('button', { name: 'Save and quit' }).click()
  await page.reload()
  await ready(page)
  await page.getByRole('button', { name: /^Continue/ }).click()
  await inPlay(page)
  await verify('after a reload')
  await page.context().close()
}

/** AL-AC-45 in a real browser, with real frame times: Space held while walking a row on a fast farm. */
async function fastPass(browser, base) {
  const page = await openPage(browser, base, 'fast', { width: 1280, height: 720 })
  await page.getByRole('button', { name: 'New farm' }).click()
  await dialog(page).getByText('Fast', { exact: true }).click()
  await dialog(page).getByText('Wild', { exact: true }).click()
  await press(page, 'Enter')
  await inPlay(page)
  const made = await settingsOf(page)
  check('Enter on an Overgrowth picture makes a farm with the settings shown', made.moveSpeed === 'fast' && made.overgrowth === 'wild', JSON.stringify(made))
  await walkTo(page, 8, 8)
  await press(page, 'Digit1')
  await page.keyboard.down('ArrowRight')
  await page.keyboard.down('Space')
  await waitUntil(async () => (await farm(page, 'player')).x >= 18_000, { timeoutMs: 8000, everyMs: 10, what: 'ten tiles walked' })
  await page.keyboard.up('ArrowRight')
  await page.keyboard.up('Space')
  await sleep(300)
  const xs = Object.keys((await farm(page, 'state')).plots).map(Number).filter((i) => Math.floor(i / 96) === 8).map((i) => i % 96).sort((a, b) => a - b)
  const gaps = xs.filter((x, i) => i > 0 && x !== xs[i - 1] + 1)
  check('AL-AC-45 fast: holding Space along a row tills every tile', xs.length >= 9 && gaps.length === 0, xs.join(','))
  await snap(page, 'fast-row')
  await page.context().close()
}

async function coopPass(browser, base) {
  const viewport = { width: 800, height: 700 }
  const host = await openPage(browser, base, 'host', viewport)
  await host.getByRole('button', { name: 'Co-op' }).click()
  await host.getByLabel('Your name').fill('Ada')
  await host.getByRole('button', { name: 'Host a new farm' }).click()
  check('co-op: the sheet has the recap row and the focus on Preset', (await dialog(host).getByRole('group', { name: 'Co-op recap' }).count()) === 1 && (await focusedValue(host)) === 'standard')
  await snap(host, 'coop-sheet')
  await layoutChecks(host, 'co-op 800x700')
  check('co-op: without a saved farm the sheet speaks of no replacement', !/is replaced/.test(await dialog(host).innerText()))
  await press(host, 'Escape')
  check('co-op: Escape closes only the sheet', (await farm(host, 'screen')) === 'coop' && (await dialog(host).count()) === 0 && (await focused(host)) === 'Host a new farm', await focused(host))
  // Another tab saves while this screen is open: the press reads the store again (ui.md rule 2.7).
  await host.evaluate(() => localStorage.setItem('farm.save', 'not json {'))
  await press(host, 'Enter')
  check('co-op: the sheet says that the saved farm is replaced', (await dialog(host).innerText()).includes('The current farm (unreadable) is replaced and kept as a backup.'), await dialog(host).innerText())
  await snap(host, 'coop-replace')
  await dialog(host).getByText('Challenge', { exact: true }).click()
  await dialog(host).getByText('Top only', { exact: true }).click()
  check('co-op: the recap row leaves the preset as it is', await radio(host, 'Preset', 'Challenge').isChecked())
  await dialog(host).getByRole('button', { name: 'Create farm' }).click()
  await inPlay(host)
  const code = await waitUntil(async () => (await farm(host, 'status'))?.roomCode, { what: 'room code' })

  const guest = await openPage(browser, base, 'guest', viewport)
  await guest.getByRole('button', { name: 'Co-op' }).click()
  await guest.getByLabel('Your name').fill('Bo')
  await guest.getByLabel('Room code').fill(code)
  await guest.getByRole('button', { name: 'Join', exact: true }).click()
  await inPlay(guest)
  await press(guest, 'Escape')
  await waitOverlay(guest, 'pause')
  const text = (await dialog(guest).innerText()).replace(/\s+/g, ' ')
  check('rule 14.9: the guest sees the host\'s settings', ['Day length 6 min', 'Season orders Hard', 'Co-op recap Top only'].every((t) => text.includes(t)), text)
  await snap(guest, 'coop-guest-pause')
  await guest.context().close()
  await host.context().close()
}

const vitePort = await freePort()
const farmPort = await freePort()
let vite = null
let server = null
let browser = null
try {
  server = await startFarmServer(farmPort, 1)
  vite = await startViteDev(vitePort, { VITE_FARM_URL: `http://localhost:${farmPort}` })
  browser = await launchEdge()
  const base = `http://localhost:${vitePort}`
  await soloPass(browser, base, '1440x900', { width: 1440, height: 900 })
  await soloPass(browser, base, '800x700', { width: 800, height: 700 })
  await fastPass(browser, base)
  await coopPass(browser, base)
} catch (error) {
  console.error(error)
  check('script ran to the end', false, String(error?.message ?? error))
} finally {
  await browser?.close().catch(() => {})
  await shutdown([vite, server])
}
check('0 console errors and 0 page errors', errors.length === 0, errors.join(' | '))
console.log(`screenshots: ${screenshots.length} in playtest/out/${FOLDER}/`)
console.log(failed() === 0 ? 'RESULT: PASS' : `RESULT: FAIL (${failed()} failed checks)`)
process.exitCode = failed() === 0 ? 0 : 1
