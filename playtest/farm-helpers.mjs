// Shared helpers of the Tillwick playtest scripts: own servers on free ports, a check recorder, shots, DEV handle reads.
// Builds on playtest/lib.mjs. Nothing here is imported by src/.
import { spawn } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import path from 'node:path'
import { freePort, launchEdge, ROOT, sleep, waitForPort, waitUntil, watchErrors } from './lib.mjs'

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

function startNode(args, env, name) {
  const child = spawn(process.execPath, args, { cwd: ROOT, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
  const log = []
  const keep = (chunk) => {
    log.push(String(chunk))
    if (log.length > 200) log.shift()
  }
  child.stdout.on('data', keep)
  child.stderr.on('data', keep)
  const exited = new Promise((resolve) => child.once('exit', resolve))
  return {
    name,
    output: () => log.join(''),
    /** Stops only the process this handle started. */
    async stop() {
      if (child.exitCode === null && child.signalCode === null) child.kill()
      await Promise.race([exited, sleep(5000)])
    },
  }
}

/** Vite dev server on a free port; `env` may carry VITE_FARM_URL. */
export async function startViteDev(port, env = {}) {
  const vite = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js')
  const handle = startNode([vite, '--port', String(port), '--strictPort', '--host', 'localhost'], env, 'vite')
  await waitForPort(port)
  return handle
}

/** The farm server (Colyseus) on a port; `timeScale` becomes FARM_TIME_SCALE. */
export async function startFarmServer(port, timeScale) {
  const env = { PORT: String(port) }
  if (timeScale !== undefined) env.FARM_TIME_SCALE = String(timeScale)
  const handle = startNode([path.join(ROOT, 'farm-server', 'src', 'index.ts')], env, 'farm-server')
  await waitForPort(port)
  return handle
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

/** Hold `key` until `done()` is true, then release it. */
export async function holdUntil(page, key, done, what) {
  await page.keyboard.down(key)
  try {
    await waitUntil(done, { timeoutMs: 10_000, everyMs: 10, what })
  } finally {
    await page.keyboard.up(key)
  }
}

/** Walk with real arrow keys until the feet are near the centre of tile (tx, ty). */
export async function walkTo(page, tx, ty) {
  const cx = tx * 1000 + 500
  const cy = ty * 1000 + 500
  const axis = async (name, centre, plusKey, minusKey) => {
    const p = await farm(page, 'player')
    if (Math.abs(p[name] - centre) <= 150) return
    const plus = p[name] < centre
    await holdUntil(page, plus ? plusKey : minusKey, async () => {
      const q = await farm(page, 'player')
      return plus ? q[name] >= centre - 80 : q[name] <= centre + 80
    }, `${name} of tile (${tx},${ty})`)
  }
  for (let pass = 0; pass < 3; pass += 1) {
    // Going down, leave row 4 first (the door, house wall and bin at (21,4) block it); going up, reach the column along row 5 first.
    const p = await farm(page, 'player')
    if (p.y < cy) {
      await axis('y', cy, 'ArrowDown', 'ArrowUp')
      await axis('x', cx, 'ArrowRight', 'ArrowLeft')
    } else {
      await axis('x', cx, 'ArrowRight', 'ArrowLeft')
      await axis('y', cy, 'ArrowDown', 'ArrowUp')
    }
  }
  await sleep(30)
  const t = tileOf(await farm(page, 'player'))
  if (t.x !== tx || t.y !== ty) throw new Error(`walkTo(${tx},${ty}) ended on tile (${t.x},${t.y})`)
}

/** Face a direction with a short real tap, then read back the facing. */
export async function face(page, dir) {
  const key = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }[dir]
  await page.keyboard.down(key)
  await sleep(35)
  await page.keyboard.up(key)
  await waitUntil(async () => (await farm(page, 'player'))?.facing === dir, { timeoutMs: 3000, what: `facing ${dir}` })
  await sleep(60)
}

export const press = async (page, code) => {
  await page.keyboard.press(code)
  await sleep(60)
}
export const dialog = (page) => page.getByRole('dialog')
export const waitOverlay = (page, id, timeoutMs = 10_000) => waitUntil(async () => (await farm(page, 'overlay')) === id, { timeoutMs, what: `overlay ${id}` })

