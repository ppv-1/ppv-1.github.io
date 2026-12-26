// Browser playtest: Settings screen (ui.md U-AC-32, U-AC-33). Real clicks and key presses; state read through __tet.
// Run: node playtest/tet/settings.mjs [--headed]. Exit 0 = pass.
import { finish, freePort, launchEdge, shot, sleep, startVite, tet, waitUntil, watchErrors } from '../lib.mjs'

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
  const url = `http://localhost:${vitePort}/tet/`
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
  // Effect canvases outside the playfield, how many have pixels drawn, and running CSS animations or transitions.
  const effects = () =>
    page.evaluate(() => {
      const canvases = [...document.querySelectorAll('canvas')].filter((c) => !c.closest('.playfield-canvas'))
      let drawn = 0
      for (const c of canvases) {
        const ctx = c.width > 0 && c.height > 0 ? c.getContext('2d') : null
        if (!ctx) continue
        const px = ctx.getImageData(0, 0, c.width, c.height).data
        for (let i = 3; i < px.length; i += 4) {
          if (px[i] !== 0) {
            drawn += 1
            break
          }
        }
      }
      return { canvases: canvases.length, drawn, running: document.getAnimations().filter((a) => a.playState === 'running').length }
    })
  const sprintButton = page.getByRole('button', { name: /40-Line Sprint/ })

  // U-AC-57, control run: with motion allowed, hovering a mode button draws its pixel shimmer.
  await sprintButton.hover()
  await sleep(500)
  const motionOn = await effects()
  check('motion on: the mode button shimmer draws (control for U-AC-57)', motionOn.drawn > 0, JSON.stringify(motionOn))
  screenshots.push(await shot(page, 'menu-hover-shimmer.png'))
  await page.mouse.move(0, 0)

  // U-AC-57: Reduce motion on, then hover and focus the menu controls.
  await openSettings()
  await page.locator('#reduce-motion').check()
  await page.keyboard.press('Escape')
  await waitUntil(async () => (await tet(page, 'screen')) === 'menu', { timeoutMs: 3000, what: 'menu with reduce motion' })
  await sprintButton.hover()
  const atHover = await effects()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  const atFocus = await effects()
  await sleep(500)
  const settled = await effects()
  const still = [atHover, atFocus, settled]
  check('U-AC-57 no running CSS animation with Reduce motion', still.every((e) => e.running === 0), JSON.stringify(still))
  check('U-AC-57 no effect canvas outside the playfield with Reduce motion', still.every((e) => e.canvases === 0 && e.drawn === 0), JSON.stringify(still))
  screenshots.push(await shot(page, 'menu-reduce-motion-focus.png'))
  await page.mouse.move(0, 0)

  const row = (label) => page.locator('.setting-row').filter({ has: page.locator(`span:text-is("${label}")`) })
  const keyText = (label) => row(label).locator('.setting-key').innerText()

  await openSettings()
  await page.locator('#reduce-motion').uncheck()
  const hints = await page.locator('.slider-hint').allInnerTexts()
  check('handling hints shown', hints.length === 3 && hints[0].startsWith('Delay before'), JSON.stringify(hints))
  check('two Back buttons', (await page.getByRole('button', { name: 'Back', exact: true }).count()) === 2)
  await page.evaluate(() => window.scrollTo(0, 0)) // uncheck() above scrolled the checkbox into view
  screenshots.push(await shot(page, 'settings.png'))
  await page.setViewportSize({ width: 1280, height: 1100 })
  screenshots.push(await shot(page, 'settings-full.png'))
  await page.setViewportSize({ width: 1440, height: 900 })
  screenshots.push(await shot(page, 'settings-1440x900.png'))
  await page.setViewportSize({ width: 1280, height: 720 })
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

  // ui.md 10.5: Reset handling also resets the factor that unticking Instant soft drop restores.
  await page.locator('#sdf').fill('5')
  await page.getByRole('button', { name: 'Reset handling' }).click()
  await page.locator('#sdf-instant').check()
  await page.locator('#sdf-instant').uncheck()
  const sdfAfterReset = await page.locator('output[for="sdf"]').innerText()
  check('Reset handling forgets the old soft drop factor', sdfAfterReset === '20x', sdfAfterReset)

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
