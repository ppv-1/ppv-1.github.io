// Browser playtest: Settings screen (ui.md U-AC-32, U-AC-33). Real clicks and key presses; state read through __tet.
// Run: node playtest/settings.mjs [--headed]. Exit 0 = pass.
import { finish, freePort, launchEdge, shot, sleep, startVite, tet, waitUntil, watchErrors } from './lib.mjs'

const errors = []
const checks = []
const check = (name, ok, detail = '') => {
  checks.push({ name, ok, detail })
  if (!ok) console.error(`FAILED: ${name} ${detail}`)
}

const vitePort = await freePort()
const relayPort = await freePort() // never started
let vite = null
let browser = null
const screenshots = []
let summary = {}
let ok = false
try {
  vite = await startVite(vitePort, relayPort)
  browser = await launchEdge()
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  const page = await context.newPage()
  watchErrors(page, 'settings', errors)
  const url = `http://localhost:${vitePort}/`
  const ready = async () => {
    await waitUntil(() => page.evaluate(() => window.__tet !== undefined), { what: 'dev handle' })
  }
  await page.goto(url)
  await ready()
  await page.evaluate(() => localStorage.clear()) // repeatable run
  await page.reload()
  await ready()

  const openSettings = async () => {
    await page.getByRole('button', { name: 'Settings' }).click()
    await page.getByRole('heading', { name: 'Settings' }).waitFor()
  }
  const row = (label) => page.locator('.setting-row').filter({ has: page.locator(`span:text-is("${label}")`) })
  const keyText = (label) => row(label).locator('.setting-key').innerText()

  await openSettings()
  const hints = await page.locator('.slider-hint').allInnerTexts()
  check('handling hints shown', hints.length === 3 && hints[0].startsWith('Delay before'), JSON.stringify(hints))
  check('two Back buttons', (await page.getByRole('button', { name: 'Back', exact: true }).count()) === 2)
  await shot(page, 'settings.png')
  check('Hold starts on C', (await keyText('Hold')) === 'C', await keyText('Hold'))
  await page.getByRole('button', { name: 'Hold Rebind' }).click()
  await page.keyboard.press('KeyX')
  await waitUntil(async () => (await keyText('Hold')) === 'X', { timeoutMs: 3000, what: 'Hold row shows X' })
  check('Hold rebound to X', (await keyText('Hold')) === 'X')

  // Conflict: Move left armed, press X (used by Hold).
  await page.getByRole('button', { name: /Move left Rebind/ }).click()
  await page.keyboard.press('KeyX')
  const note = page.locator('.setting-note')
  await note.waitFor({ timeout: 3000 })
  const noteText = await note.innerText()
  check('conflict message names the other action', /X is used by Hold/.test(noteText), noteText.replace(/\n/g, ' | '))
  check('Swap and Cancel offered', (await note.getByRole('button', { name: 'Swap' }).count()) === 1 && (await note.getByRole('button', { name: 'Cancel' }).count()) === 1)
  screenshots.push(await shot(page, 'settings-conflict.png'))
  await note.getByRole('button', { name: 'Cancel' }).click()
  await waitUntil(async () => (await page.locator('.setting-note').count()) === 0, { timeoutMs: 3000, what: 'note closed' })
  check('Cancel keeps both rows', (await keyText('Hold')) === 'X' && (await keyText('Move left')) === 'Left', `${await keyText('Hold')} / ${await keyText('Move left')}`)

  // Handling: DAS 200, ARR 0, soft drop Instant.
  await page.locator('#das').fill('200')
  await page.locator('#arr').fill('0')
  await page.locator('#sdf-instant').check()
  const readouts = async () => ({
    das: await page.locator('output[for="das"]').innerText(),
    arr: await page.locator('output[for="arr"]').innerText(),
    sdf: await page.locator('output[for="sdf"]').innerText(),
  })
  const r1 = await readouts()
  check('readouts after editing', r1.das === '200 ms' && /^0 ms/.test(r1.arr) && r1.sdf === 'Instant', JSON.stringify(r1))

  await page.reload()
  await ready()
  await openSettings()
  const r2 = await readouts()
  check('readouts after reload', r2.das === '200 ms' && /^0 ms/.test(r2.arr) && r2.sdf === 'Instant', JSON.stringify(r2))
  check('controls after reload', (await page.locator('#das').inputValue()) === '200' && (await page.locator('#arr').inputValue()) === '0' && (await page.locator('#sdf-instant').isChecked()))
  check('Hold still X after reload', (await keyText('Hold')) === 'X')

  // Sprint: the stored settings must reach the engine and the new binding must work.
  await page.keyboard.press('Escape')
  await waitUntil(async () => (await tet(page, 'screen')) === 'menu', { timeoutMs: 3000, what: 'menu' })
  await page.getByRole('button', { name: /40-Line Sprint/ }).click()
  await waitUntil(async () => (await tet(page, 'phase')) === 'playing', { timeoutMs: 8000, what: 'playing' })
  const handling = await page.evaluate(() => window.__tet.state.config.handling)
  check('config.handling equals the settings', handling.das === 200 && handling.arr === 0 && handling.sdf === 'instant', JSON.stringify(handling))
  const holdOf = () => page.evaluate(() => window.__tet.state.hold)
  await sleep(200)
  await page.keyboard.press('KeyC')
  await sleep(300)
  check('C no longer holds', (await holdOf()) === null, String(await holdOf()))
  await page.keyboard.press('KeyX')
  await waitUntil(async () => (await holdOf()) !== null, { timeoutMs: 3000, what: 'X holds' })
  check('X holds', (await holdOf()) !== null, String(await holdOf()))

  summary = { screenshots, handling, checks: checks.filter((c) => !c.ok) }
  ok = checks.every((c) => c.ok)
} catch (error) {
  console.error(error)
  summary = { error: String(error?.message ?? error), screenshots, failedChecks: checks.filter((c) => !c.ok) }
} finally {
  await browser?.close()
  await vite?.stop()
}
finish(ok, summary, errors)
