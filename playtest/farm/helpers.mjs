// Shared helpers of the Tillwick playtest scripts: own servers on free ports, a check recorder, shots, DEV handle reads.
// Builds on playtest/lib.mjs. Nothing here is imported by src/.
import { mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import path from 'node:path'
import { freePort, launchEdge, ROOT, sleep, startAndWait, waitForPort, waitUntil, watchErrors } from '../lib.mjs'

export { freePort, launchEdge, ROOT, sleep, waitForPort, waitUntil, watchErrors }

/** Records PASS/FAIL lines. `failed()` is the count of failures. */
export function createChecks() {
  const list = []
  return {
    list,
    check(name, ok, detail = '') {
      list.push({ name, ok: Boolean(ok), detail })
      console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}${detail && !ok ? ` (${detail})` : ''}`)
      return Boolean(ok)
    },
    failed: () => list.filter((c) => !c.ok).length,
  }
}

/** Vite dev server on a free port; `env` may carry VITE_FARM_URL. */
export function startViteDev(port, env = {}) {
  const vite = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js')
  return startAndWait([vite, '--port', String(port), '--strictPort', '--host', 'localhost'], env, 'vite', port)
}

/** The farm server (Colyseus) on a port; `timeScale` becomes FARM_TIME_SCALE. */
export function startFarmServer(port, timeScale) {
  const env = { PORT: String(port) }
  if (timeScale !== undefined) env.FARM_TIME_SCALE = String(timeScale)
  return startAndWait([path.join(ROOT, 'farm-server', 'src', 'index.ts')], env, 'farm-server', port)
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.woff': 'font/woff' }

/** Static server for a folder (the built docs/), the way GitHub Pages serves it: directory URLs get index.html. */
export function serveStatic(dir, port) {
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    let file = path.join(dir, decodeURIComponent(url.pathname))
    if (!file.startsWith(dir)) {
      res.writeHead(403).end()
      return
    }
    try {
      if (statSync(file).isDirectory()) file = path.join(file, 'index.html')
      const body = readFileSync(file)
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream' }).end(body)
    } catch {
      res.writeHead(404).end('not found')
    }
  })
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve({ stop: () => new Promise((r) => server.close(() => r())) })))
}

export function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    return statSync(full).isDirectory() ? walk(full) : [full]
  })
}

/** Screenshot into playtest/out/<folder>/<name>.png; returns the repo-relative path. */
export async function shotTo(page, folder, name) {
  const dir = path.join(ROOT, 'playtest', 'out', folder)
  mkdirSync(dir, { recursive: true })
  const file = path.join(dir, `${name}.png`)
  await page.screenshot({ path: file })
  return path.relative(ROOT, file).split(path.sep).join('/')
}

/** Read one getter of window.__farm. */
export const farm = (page, key) => page.evaluate((k) => window.__farm?.[k] ?? null, key)

/** Share of non-near-black pixels of the first canvas, read through a 2D copy (WebGL needs a fresh frame to be readable via screenshot). */
export async function canvasLitShare(page) {
  const png = await page.locator('canvas').first().screenshot()
  return page.evaluate(async (b64) => {
    const img = new Image()
    img.src = `data:image/png;base64,${b64}`
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.width
    c.height = img.height
    const ctx = c.getContext('2d')
    ctx.drawImage(img, 0, 0)
    const { data } = ctx.getImageData(0, 0, img.width, img.height)
    let lit = 0
    const seen = new Set()
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] + data[i + 1] + data[i + 2] > 120) lit += 1
      if (seen.size < 64) seen.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2])
    }
    return { lit: lit / (data.length / 4), colours: seen.size }
  }, png.toString('base64'))
}

/** Close everything; never throws. */
export async function shutdown(things) {
  for (const t of things) {
    try {
      await (t?.close ? t.close() : t?.stop?.())
    } catch {
      // best effort
    }
  }
}

// ---- Driving the game with real keys (shared by the solo and co-op scripts) ----
export const tileOf = (p) => ({ x: Math.floor(p.x / 1000), y: Math.floor(p.y / 1000) })

const STEP = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }
const ARROW = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }

/** The tile a player stands on, or is stepping to (game.md rule 6.2). */
export function claimedTile(p) {
  const t = tileOf(p)
  const [dx, dy] = STEP[p.facing]
  const past = (p.x - t.x * 1000 - 500) * dx + (p.y - t.y * 1000 - 500) * dy
  return past > 0 ? { x: t.x + dx, y: t.y + dy } : t
}

/** Wait until the local player stands still on a tile centre. */
export async function standStill(page) {
  await waitUntil(async () => {
    const p = await farm(page, 'player')
    return p !== null && p.moveX === 0 && p.moveY === 0 && p.x % 1000 === 500 && p.y % 1000 === 500
  }, { timeoutMs: 5000, everyMs: 10, what: 'the player to stand on a tile centre' })
}

/** Walk with real arrow keys to tile (tx, ty), letting go during the last step of each leg. */
export async function walkTo(page, tx, ty) {
  const goal = { x: tx, y: ty }
  const leg = async (axis, plus, minus) => {
    const at = (await farm(page, 'player'))[axis]
    const from = Math.floor(at / 1000)
    if (from === goal[axis]) return
    const key = ARROW[goal[axis] > from ? plus : minus]
    await page.keyboard.down(key)
    try {
      await waitUntil(async () => claimedTile(await farm(page, 'player'))[axis] === goal[axis], { timeoutMs: 12_000, everyMs: 10, what: `${axis} of tile (${tx},${ty})` })
    } finally {
      await page.keyboard.up(key)
    }
    await standStill(page)
  }
  await standStill(page)
  // Going down, leave row 4 first (the door, house wall and bin at (21,4) block it); going up, reach the column along row 5 first.
  const down = (await farm(page, 'player')).y < ty * 1000
  if (down) await leg('y', 'down', 'up')
  await leg('x', 'right', 'left')
  await leg('y', 'down', 'up')
  const t = tileOf(await farm(page, 'player'))
  if (t.x !== tx || t.y !== ty) throw new Error(`walkTo(${tx},${ty}) ended on tile (${t.x},${t.y})`)
}

/** Along the row to tile x in single taps: with two pages on one machine a held key can be let go a step late. */
export async function stepTo(page, x) {
  for (let i = 0; i < 30; i += 1) {
    await standStill(page)
    const at = tileOf(await farm(page, 'player')).x
    if (at === x) return
    const key = at < x ? 'ArrowRight' : 'ArrowLeft'
    await page.keyboard.down(key)
    await sleep(35)
    await page.keyboard.up(key)
  }
  throw new Error(`stepTo(${x}) did not arrive`)
}

/** Face a direction with a short real tap: from standing it only turns. A tap in the faced direction would walk. */
export async function face(page, dir) {
  await standStill(page)
  if ((await farm(page, 'player')).facing === dir) return
  const before = tileOf(await farm(page, 'player'))
  await page.keyboard.down(ARROW[dir])
  await sleep(35)
  await page.keyboard.up(ARROW[dir])
  await waitUntil(async () => (await farm(page, 'player'))?.facing === dir, { timeoutMs: 3000, what: `facing ${dir}` })
  await sleep(60)
  const after = tileOf(await farm(page, 'player'))
  if (after.x !== before.x || after.y !== before.y) throw new Error(`a tap to face ${dir} moved the player`)
}

export const press = async (page, code) => {
  await page.keyboard.press(code)
  await sleep(60)
}
export const dialog = (page) => page.getByRole('dialog')
/** How to play: opens every topic, so that `innerText` holds them all. */
export const openTopics = (page) => dialog(page).locator('details').evaluateAll((all) => all.forEach((topic) => { topic.open = true }))
export const waitOverlay = (page, id, timeoutMs = 10_000) => waitUntil(async () => (await farm(page, 'overlay')) === id, { timeoutMs, what: `overlay ${id}` })

/** The World settings sheet is open: press its create button, which makes a Standard farm. */
export async function createWithDefaults(page, label = 'Create farm') {
  await dialog(page).getByRole('button', { name: label }).click()
}
