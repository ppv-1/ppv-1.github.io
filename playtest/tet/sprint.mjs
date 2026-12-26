// Browser playtest: a 40-line Sprint through the real menu, with real key presses (specs/tet/sprint.md S-AC-19..21).
// Run: node playtest/tet/sprint.mjs [--headed]. Exit 0 = pass.
import { autoplay, dropUntilTopOut } from './autoplay.mjs'
import { finish, fontState, freePort, launchEdge, litShare, shot, sleep, startVite, tet, waitUntil, watchErrors, watchHosts } from '../lib.mjs'

const SEED = 12345
const errors = []
const checks = []
const check = (name, ok, detail = '') => {
  checks.push({ name, ok, detail })
  if (!ok) console.error(`FAILED: ${name} ${detail}`)
}

const vitePort = await freePort()
const relayPort = await freePort() // never started: Sprint needs no server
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
  watchErrors(page, 'sprint', errors)
  const hosts = new Set()
  watchHosts(page, hosts)
  await page.goto(`http://localhost:${vitePort}/tet/?seed=${SEED}`)
  await waitUntil(() => page.evaluate(() => window.__tet !== undefined), { what: 'dev handle' })
  check('menu screen', (await tet(page, 'screen')) === 'menu')
  // U-AC-56: the bundled font is loaded, and no request leaves the page's own host (the relay is not used here).
  const fonts = await fontState(page)
  check('U-AC-56 Chakra Petch loaded and used', fonts.check && fonts.loadedWeights.length > 0 && fonts.buttonFamily.startsWith('"Chakra Petch"'), JSON.stringify(fonts))
  const allowedHosts = new Set([`localhost:${vitePort}`, `localhost:${relayPort}`])
  check('U-AC-56 menu requests only the own host', [...hosts].every((h) => allowedHosts.has(h)) && hosts.size > 0, JSON.stringify([...hosts]))
  screenshots.push(await shot(page, 'sprint-menu.png'))
  await page.setViewportSize({ width: 1440, height: 900 })
  screenshots.push(await shot(page, 'sprint-menu-1440x900.png'))
  await page.setViewportSize({ width: 800, height: 700 })
  screenshots.push(await shot(page, 'sprint-menu-800x700.png'))
  await page.setViewportSize({ width: 1280, height: 720 })
  // U-AC-51 (in the browser): the menu shows the controls hint for the default keys.
  const hintText = await page.locator('.controls-hint').textContent()
  check(
    'menu controls hint',
    hintText === 'Move \u2190 \u2192  \u00b7  Soft drop \u2193  \u00b7  Hard drop Space  \u00b7  Rotate \u2191 Z A  \u00b7  Hold C  \u00b7  Restart R',
    hintText,
  )

  await page.getByRole('button', { name: /40-Line Sprint/ }).click()
  await waitUntil(async () => (await tet(page, 'phase')) === 'countdown', { what: 'countdown' })
  await waitUntil(() => page.evaluate(() => window.__tet.backend !== null), { what: 'playfield' })
  check('one canvas (StrictMode)', (await page.locator('canvas').count()) === 1)
  check('webgl backend', (await tet(page, 'backend')) === 'webgl')
  // U-AC-22 (cheap form): frame rate over 2 s of the countdown at 1280x720.
  const fps = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const stamps = []
        const tick = (t) => {
          stamps.push(t)
          if (t - stamps[0] < 2000) requestAnimationFrame(tick)
          else {
            const gaps = stamps.slice(2).map((v, i) => v - stamps[i + 1])
            resolve({ fps: ((stamps.length - 1) * 1000) / (stamps[stamps.length - 1] - stamps[0]), maxGap: Math.max(...gaps) })
          }
        }
        requestAnimationFrame(tick)
      }),
  )
  check('frame rate sample', fps.fps >= 55 && fps.maxGap <= 50, JSON.stringify(fps))
  screenshots.push(await shot(page, 'sprint-countdown.png'))
  const lit = await litShare(page, screenshots[screenshots.length - 1])
  check('screenshot is not black', lit > 0.02, `lit share ${lit.toFixed(3)}`)
  const seedUsed = await page.evaluate(() => window.__tet.state.config.seed)
  check('dev seed used', seedUsed === SEED, `seed ${seedUsed}`)

  await waitUntil(async () => (await tet(page, 'phase')) === 'playing', { timeoutMs: 6000, what: 'playing' })
  const timerText = () => page.locator('.stat-value.is-timer').first().innerText()
  const t1 = await timerText()
  await sleep(300)
  const t2 = await timerText()
  check('timer advances with ms digits', /^\d+:\d\d\.\d{3}$/.test(t2) && t1 !== t2, `${t1} -> ${t2}`)
  await page.keyboard.press('ArrowUp')
  await sleep(100)
  screenshots.push(await shot(page, 'sprint-play.png'))
  const counts1 = await tet(page, 'renderCounts')
  // U-AC-53: at 1280x720 the stats column sits inside the canvas, under the hold box; no panel left of the canvas.
  const layout = await page.evaluate(() => {
    const c = document.querySelector('canvas').getBoundingClientRect()
    const col = document.querySelector('.stats-column')?.getBoundingClientRect() ?? null
    return { canvas: { l: c.left, t: c.top, r: c.right, b: c.bottom, cell: c.width / 22 }, col: col && { l: col.left, t: col.top, r: col.right, b: col.bottom }, panels: document.querySelectorAll('.stats-panel').length }
  })
  const cl = layout.canvas
  check(
    'stats column inside the canvas, under the hold box',
    layout.col !== null &&
      layout.col.l >= cl.l - 1 &&
      layout.col.r <= cl.l + cl.cell * 5 + 1 &&
      layout.col.t >= cl.t + cl.cell * 6 &&
      layout.col.b <= cl.b + 1,
    JSON.stringify(layout),
  )
  check('no stats panel left of the canvas at 1280x720', layout.panels === 0, JSON.stringify(layout))
  const canvasInfo = () =>
    page.evaluate(() => {
      const c = document.querySelector('canvas')
      return { css: Math.round(c.getBoundingClientRect().width), buffer: c.width, cell: c.width / 22 / (window.devicePixelRatio || 1) }
    })
  const wide = await canvasInfo()

  await page.setViewportSize({ width: 1440, height: 900 })
  await sleep(500)
  screenshots.push(await shot(page, 'sprint-play-1440x900.png'))
  await page.setViewportSize({ width: 1280, height: 720 })
  await sleep(500)

  // sprint.md 3.3: the timer node is replaced when the layout flips at 900 px; it must keep running.
  await page.setViewportSize({ width: 800, height: 700 })
  await sleep(500)
  const n1 = await timerText()
  await sleep(300)
  const n2 = await timerText()
  check('timer keeps running after the layout switches to narrow', n1 !== n2 && n2 !== '0:00.000', `${n1} -> ${n2}`)
  await page.setViewportSize({ width: 1280, height: 720 })
  await sleep(500)

  const last = await autoplay(page, { well: false, deadlineMs: 240_000 })
  await waitUntil(async () => (await tet(page, 'phase')) === 'finished', { timeoutMs: 10_000, what: 'finished phase' })
  await page.getByRole('heading', { name: 'Finished' }).waitFor({ timeout: 5000 })
  await sleep(300)
  screenshots.push(await shot(page, 'sprint-finish.png'))
  const state = await tet(page, 'state')
  check('state.finished', state.finished === true)
  check('lines >= 40', state.stats.linesCleared >= 40, `lines ${state.stats.linesCleared}`)
  check('U-AC-56 no request left the own host during the run', [...hosts].every((h) => allowedHosts.has(h)), JSON.stringify([...hosts]))
  const counts2 = await tet(page, 'renderCounts')
  check('render counts stable', JSON.stringify(counts1) === JSON.stringify(counts2), `${JSON.stringify(counts1)} vs ${JSON.stringify(counts2)}`)
  const f1 = await timerText()
  await sleep(400)
  const f2 = await timerText()
  check('timer frozen after finish', f1 === f2 && f1 !== '0:00.000', `${f1} / ${f2}`)
  const panelText = await page.locator('.panel').first().innerText()
  for (const word of ['Finished', 'Pieces', 'Lines', 'Finesse']) check(`finish panel shows ${word}`, panelText.includes(word), panelText.replace(/\n/g, ' | '))
  void last

  // Restart (S-AC-21) and best run (S-AC-22), cheaply.
  await page.keyboard.press('KeyR')
  await waitUntil(async () => (await tet(page, 'phase')) === 'countdown', { timeoutMs: 3000, what: 'restart countdown' })
  const fresh = await tet(page, 'state')
  check('restart gives an empty board', fresh.time === 0 && fresh.stats.piecesPlaced === 0 && fresh.config.seed === SEED)
  await page.keyboard.press('Escape')
  await waitUntil(async () => (await tet(page, 'screen')) === 'menu', { timeoutMs: 3000, what: 'menu' })
  const menuText = await page.locator('main').first().innerText()
  check('menu shows the stored best', /Best \d+:\d\d\.\d{3}/.test(menuText), menuText.replace(/\n/g, ' | '))

  // Top-out (S-AC-23): restart with the restart key from a fresh run, then only hard drops.
  const storedBest = () => page.evaluate(() => localStorage.getItem('tet.sprint.best'))
  const bestBefore = await storedBest()
  await page.getByRole('button', { name: /40-Line Sprint/ }).click()
  await waitUntil(async () => (await tet(page, 'phase')) === 'countdown', { what: 'second run countdown' })
  await page.keyboard.press('KeyR')
  await waitUntil(async () => (await tet(page, 'phase')) === 'countdown', { what: 'restart countdown' })
  await waitUntil(async () => (await tet(page, 'phase')) === 'playing', { timeoutMs: 6000, what: 'playing again' })
  await dropUntilTopOut(page)
  await waitUntil(async () => (await tet(page, 'state')).toppedOut === true, { what: 'state.toppedOut' })
  await page.getByRole('heading', { name: 'Topped out' }).waitFor({ timeout: 5000 })
  await sleep(400)
  screenshots.push(await shot(page, 'sprint-topout.png'))
  check('topped-out phase', (await tet(page, 'phase')) === 'toppedOut')
  check('stored best unchanged by a top-out', (await storedBest()) === bestBefore && bestBefore !== null, `${bestBefore} / ${await storedBest()}`)

  // U-AC-49: narrow window, the playfield must grow beyond the minimum cell size.
  await page.keyboard.press('Escape')
  await waitUntil(async () => (await tet(page, 'screen')) === 'menu', { timeoutMs: 3000, what: 'menu before narrow check' })
  await page.setViewportSize({ width: 800, height: 700 })
  await page.getByRole('button', { name: /40-Line Sprint/ }).click()
  await waitUntil(() => page.evaluate(() => window.__tet.backend !== null), { what: 'playfield at 800x700' })
  await sleep(600)
  const narrow = await canvasInfo()
  const strip = await page.evaluate(() => ({ panels: document.querySelectorAll('.stats-panel').length, columns: document.querySelectorAll('.stats-column').length }))
  check('800x700 shows the compact strip only', strip.panels === 1 && strip.columns === 0, JSON.stringify(strip))
  check('800x700 canvas wider than 264 CSS px', narrow.css > 264, JSON.stringify(narrow))
  check('800x700 cell above the minimum 12', narrow.cell > 12, JSON.stringify(narrow))
  const fit = await page.evaluate(() => {
    const c = document.querySelector('canvas')
    return { bottom: c.getBoundingClientRect().bottom, innerHeight: window.innerHeight, scrollHeight: document.documentElement.scrollHeight, cellBacking: c.width / 22 }
  })
  check('800x700 canvas bottom inside the viewport', fit.bottom <= fit.innerHeight, JSON.stringify(fit))
  check('800x700 page does not scroll vertically', fit.scrollHeight <= fit.innerHeight + 1, JSON.stringify(fit))
  check('800x700 cellPx above 12', fit.cellBacking > 12, JSON.stringify(fit))
  narrow.fit = fit
  screenshots.push(await shot(page, 'sprint-800x700.png'))
  await page.setViewportSize({ width: 1280, height: 720 })
  await sleep(600)
  const restored = await canvasInfo()
  check('1280x720 layout unchanged after restoring', restored.css === wide.css && restored.cell === wide.cell, `${JSON.stringify(wide)} / ${JSON.stringify(restored)}`)

  summary = {
    timeMs: state.finishTime,
    time: `${Math.floor(state.finishTime / 60000)}:${String(Math.floor(state.finishTime / 1000) % 60).padStart(2, '0')}.${String(state.finishTime % 1000).padStart(3, '0')}`,
    pieces: state.stats.piecesPlaced,
    pps: Number(((state.stats.piecesPlaced * 1000) / state.finishTime).toFixed(2)),
    lines: state.stats.linesCleared,
    screenshots,
    fps: Number(fps.fps.toFixed(1)),
    canvas: { wide, narrow, restored },
    checks: checks.filter((c) => !c.ok),
  }
  ok = checks.every((c) => c.ok)
} catch (error) {
  console.error(error)
  summary = { error: String(error?.message ?? error), screenshots, failedChecks: checks.filter((c) => !c.ok) }
} finally {
  await browser?.close()
  await vite?.stop()
}
finish(ok, summary, errors)
