// Browser playtest of the BUILT bundle (ui.md U-AC-43). Run after `npm run build`.
// Serves docs/ with the project's own `vite preview`. Run: node playtest/production.mjs [--headed]. Exit 0 = pass.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { finish, fontState, freePort, launchEdge, litShare, ROOT, shot, outPath, sleep, startPreview, waitUntil, watchErrors, watchHosts } from './lib.mjs'

const errors = []
const checks = []
const check = (name, ok, detail = '') => {
  checks.push({ name, ok, detail })
  if (!ok) console.error(`FAILED: ${name} ${detail}`)
}

const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    return statSync(full).isDirectory() ? walk(full) : [full]
  })

const port = await freePort()
let preview = null
let browser = null
const screenshots = []
let summary = {}
let ok = false
try {
  const hits = walk(path.join(ROOT, 'docs')).filter((f) => /\.(js|html|css)$/.test(f) && readFileSync(f, 'utf8').includes('__tet'))
  check('docs/ has no __tet text', hits.length === 0, hits.join(', '))
  preview = await startPreview(port)
  browser = await launchEdge()
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  const page = await context.newPage()
  watchErrors(page, 'production', errors)
  const hosts = new Set()
  watchHosts(page, hosts)
  await page.goto(`http://localhost:${port}/tet/?seed=1`)
  await page.getByRole('button', { name: /40-Line Sprint/ }).waitFor({ timeout: 15_000 })
  // U-AC-56 on the built bundle: the font files ship with it; only the own host and the relay may be contacted.
  const fonts = await fontState(page)
  check('U-AC-56 Chakra Petch loaded and used', fonts.check && fonts.loadedWeights.length > 0 && fonts.buttonFamily.startsWith('"Chakra Petch"'), JSON.stringify(fonts))
  const relayLine = readFileSync(path.join(ROOT, '.env.production'), 'utf8').match(/^VITE_WS_URL=(.+)$/m)
  const allowedHosts = new Set([`localhost:${port}`, ...(relayLine ? [new URL(relayLine[1].trim()).host] : [])])
  check('window.__tet is undefined', (await page.evaluate(() => typeof window.__tet)) === 'undefined')
  await page.getByRole('button', { name: /40-Line Sprint/ }).click()
  await page.locator('canvas').first().waitFor({ timeout: 15_000 })
  check('one canvas', (await page.locator('canvas').count()) === 1)
  // Wait out the countdown, then move a piece with real keys so the playfield has content.
  await page.locator('.stat-value.is-timer').first().waitFor()
  await waitUntil(async () => /^0:0[1-9]|^0:[1-5]\d|^[1-9]/.test(await page.locator('.stat-value.is-timer').first().innerText()), { timeoutMs: 10_000, what: 'timer running' })
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Space')
  await sleep(500)
  const canvasFile = outPath('production-canvas.png')
  await page.locator('canvas').first().screenshot({ path: canvasFile })
  screenshots.push(await shot(page, 'production-sprint.png'))
  check('U-AC-56 requests only the own host and the relay', hosts.size > 0 && [...hosts].every((h) => allowedHosts.has(h)), JSON.stringify([...hosts]))
  const lit = await litShare(page, 'playtest/out/production-canvas.png')
  check('canvas screenshot is not black', lit > 0.005, `lit share ${lit.toFixed(4)}`)
  summary = { screenshots, litShare: Number(lit.toFixed(4)), failedChecks: checks.filter((c) => !c.ok) }
  ok = checks.every((c) => c.ok)
} catch (error) {
  console.error(error)
  summary = { error: String(error?.message ?? error), screenshots, failedChecks: checks.filter((c) => !c.ok) }
} finally {
  await browser?.close()
  await preview?.stop()
}
finish(ok, summary, errors)
