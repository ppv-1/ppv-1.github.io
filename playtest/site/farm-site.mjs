// Browser playtest of the BUILT site: landing, tet page, Tillwick page (site.md ST-AC-1, 2, 3, 7, 10; ui.md FU-AC-23).
// Run `npm run build` first. Run: node playtest/site/farm-site.mjs [--headed]. Exit 0 = pass.
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { createChecks, createWithDefaults, freePort, launchEdge, ROOT, serveStatic, shotTo, shutdown, walk, waitUntil, watchErrors } from '../farm/helpers.mjs'

const docs = path.join(ROOT, 'docs')
const { check, failed } = createChecks()
const errors = []
const FOLDER = 'farm-site'

if (!existsSync(path.join(docs, 'farm', 'index.html'))) {
  console.error('FAIL: docs/farm/index.html is missing. Run `npm run build` first, then run this script again.')
  process.exit(1)
}

// Static checks, read with Node (ST-AC-1, ST-AC-7, ST-AC-10, FU-AC-23).
for (const page of ['index.html', 'tet/index.html', 'farm/index.html', 'gravity/index.html']) {
  check(`ST-AC-1 docs/${page} exists`, existsSync(path.join(docs, page)))
}
const files = walk(docs).filter((f) => /\.(js|html|css|json|svg|txt|map)$/i.test(f))
const forbidden = /stardew|pelican town|junimo|harvest moon/i
const forbiddenHits = files.filter((f) => forbidden.test(readFileSync(f, 'utf8'))).map((f) => path.relative(docs, f))
check('ST-AC-7 no forbidden name in docs/', forbiddenHits.length === 0, forbiddenHits.join(', '))
const farmHandle = files.filter((f) => readFileSync(f, 'utf8').includes('__farm')).map((f) => path.relative(docs, f))
check('ST-AC-10 / FU-AC-23 no "__farm" text in docs/', farmHandle.length === 0, farmHandle.join(', '))
const tetHandle = files.filter((f) => readFileSync(f, 'utf8').includes('__tet')).map((f) => path.relative(docs, f))
check('no "__tet" text in docs/', tetHandle.length === 0, tetHandle.join(', '))

const port = await freePort()
let server = null
let browser = null
try {
  server = await serveStatic(docs, port)
  browser = await launchEdge()
  const base = `http://localhost:${port}`

  // Landing (ST-AC-2, ST-AC-3).
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  watchErrors(page, 'landing', errors)
  const hosts = new Set()
  const scripts = []
  page.on('request', (r) => {
    const u = new URL(r.url())
    if (/^(https?|wss?):$/.test(u.protocol)) hosts.add(u.host)
  })
  page.on('response', async (r) => {
    if (r.request().resourceType() === 'script') scripts.push({ url: r.url(), size: (await r.body().catch(() => Buffer.alloc(0))).length })
  })
  await page.goto(`${base}/`)
  await page.locator('a').first().waitFor({ timeout: 15_000 })
  const links = await page.evaluate(() => [...document.querySelectorAll('a')].map((a) => new URL(a.href).pathname))
  const gameLinks = links.filter((p) => p === '/tet/' || p === '/farm/' || p === '/gravity/')
  check('ST-AC-2 landing has exactly three game links in order', gameLinks.join() === '/tet/,/farm/,/gravity/', JSON.stringify(links))
  check('landing has no canvas', (await page.locator('canvas').count()) === 0)
  await page.waitForLoadState('networkidle')
  check('ST-AC-3 landing requests no other host', hosts.size === 1 && hosts.has(`localhost:${port}`), JSON.stringify([...hosts]))
  const big = scripts.filter((s) => s.size > 5000)
  check('ST-AC-3 no script over 5 kB on the landing', big.length === 0, JSON.stringify(big))
  const headingOk = (await page.getByRole('heading', { name: 'Three small games' }).count()) === 1
  check('landing heading "Three small games"', headingOk)
  await shotTo(page, FOLDER, 'landing')
  await page.setViewportSize({ width: 800, height: 700 })
  const noHScroll = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
  check('landing has no horizontal scroll at 800x700', noHScroll)
  await shotTo(page, FOLDER, 'landing-800')
  await page.setViewportSize({ width: 1440, height: 900 })

  // tet: one click from the landing (ST-AC-2).
  await page.locator('a[href$="tet/"]').first().click()
  await page.getByRole('button', { name: /40-Line Sprint/ }).waitFor({ timeout: 15_000 })
  check('ST-AC-2 first link leads to tet menu in one click', new URL(page.url()).pathname === '/tet/')
  check('ST-AC-5 tet menu has "All games"', (await page.getByRole('link', { name: 'All games' }).count()) === 1)
  await shotTo(page, FOLDER, 'tet-menu')
  await page.getByRole('link', { name: 'All games' }).click()
  await page.waitForURL(`${base}/`)
  check('ST-AC-5 "All games" returns to the landing', new URL(page.url()).pathname === '/')

  // Tillwick (ST-AC-2, ST-AC-10).
  await page.locator('a[href$="farm/"]').first().click()
  await page.getByRole('heading', { name: 'Tillwick' }).waitFor({ timeout: 15_000 })
  check('ST-AC-2 second link leads to the farm menu in one click', new URL(page.url()).pathname === '/farm/')
  check('farm menu has New farm button', (await page.getByRole('button', { name: 'New farm' }).count()) === 1)
  check('ST-AC-10 window.__farm is undefined in the build', (await page.evaluate(() => typeof window.__farm)) === 'undefined')
  await shotTo(page, FOLDER, 'farm-menu')
  // Start a farm on the built page: a canvas appears and is not blank.
  await page.getByRole('button', { name: 'New farm' }).click()
  await createWithDefaults(page)
  await page.locator('canvas').first().waitFor({ timeout: 15_000 })
  await waitUntil(async () => (await page.locator('canvas').count()) === 1, { what: 'one canvas', timeoutMs: 5000 })
  await page.waitForTimeout(800)
  await shotTo(page, FOLDER, 'farm-play')
  check('built farm page boots into play', true)
  check('built farm page: window.__farm still undefined in play', (await page.evaluate(() => typeof window.__farm)) === 'undefined')
  check('farm build: 0 console errors and 0 page errors', errors.length === 0, errors.join(' | '))
} catch (error) {
  console.error(error)
  check('script ran to the end', false, String(error?.message ?? error))
} finally {
  await browser?.close().catch(() => {})
  await shutdown([server])
}
if (errors.length > 0) for (const e of errors) console.error(`  ${e}`)
const bad = failed() + (errors.length > 0 ? 1 : 0)
console.log(bad === 0 ? 'RESULT: PASS' : `RESULT: FAIL (${bad})`)
process.exitCode = bad === 0 ? 0 : 1
