// Shared helpers of the playtest scripts: child processes (Vite dev server, relay), installed Edge through
// Playwright, console collection and screenshots. Plain Node ESM. Nothing here is imported by src/.
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
export const ROOT = path.resolve(here, '..')
export const OUT_DIR = path.join(here, 'out')

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** Pick a free TCP port: listen on 0, read it, close. */
export function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
}

/** Poll until something accepts a TCP connection on `port` (tries both loopback families). */
export async function waitForPort(port, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    for (const host of ['127.0.0.1', '::1']) {
      const ok = await new Promise((resolve) => {
        const socket = net.connect({ port, host })
        socket.once('connect', () => {
          socket.destroy()
          resolve(true)
        })
        socket.once('error', () => resolve(false))
      })
      if (ok) return
    }
    await sleep(200)
  }
  throw new Error(`nothing listening on port ${port} after ${timeoutMs} ms`)
}

/** Start a Node child process without a shell. Output is kept for the failure report. */
export function startNode(args, env, name) {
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
    child,
    exited,
    output: () => log.join(''),
    /** Stops only the process this handle started. */
    async stop() {
      if (child.exitCode === null && child.signalCode === null) child.kill()
      await Promise.race([exited, sleep(5000)])
    },
  }
}

/**
 * Start a Node child and wait until it listens. If it exits first or never listens, stop it and throw with its own
 * output, so the failure names the real cause and nothing is left running.
 */
export async function startAndWait(args, env, name, port, timeoutMs = 60_000) {
  const handle = startNode(args, env, name)
  try {
    const early = handle.exited.then(() => {
      throw new Error(`${name} exited before listening`)
    })
    early.catch(() => {}) // the race below may already be settled when this rejects
    await Promise.race([waitForPort(port, timeoutMs), early])
  } catch (error) {
    await handle.stop()
    throw new Error(`${name} on port ${port} failed to start: ${error.message}\n${handle.output()}`)
  }
  return handle
}

export function startVite(port, relayPort) {
  const vite = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js')
  return startAndWait([vite, '--port', String(port), '--strictPort'], { VITE_WS_URL: `ws://localhost:${relayPort}` }, 'vite', port)
}

/** The project's own `vite preview` of the built docs/ folder (base path is the default `/`). */
export function startPreview(port) {
  const vite = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js')
  return startAndWait([vite, 'preview', '--port', String(port), '--strictPort'], {}, 'preview', port)
}

export function startRelay(port) {
  return startAndWait([path.join(ROOT, 'server', 'src', 'index.ts')], { PORT: String(port) }, 'relay', port)
}

/** Installed Edge only; no browser is ever downloaded. `--headed` switches headless off. */
export async function launchEdge() {
  const { chromium } = await import('playwright')
  const headless = !process.argv.includes('--headed')
  return chromium.launch({ channel: 'msedge', headless })
}

/** Collect console errors and page errors of a page into `sink` (an array of strings). */
export function watchErrors(page, label, sink) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') sink.push(`[${label}] console.error: ${msg.text()}`)
  })
  page.on('pageerror', (error) => sink.push(`[${label}] pageerror: ${error.message}`))
}

export function outPath(name) {
  mkdirSync(OUT_DIR, { recursive: true })
  return path.join(OUT_DIR, name)
}

export async function shot(page, name) {
  const file = outPath(name)
  await page.screenshot({ path: file })
  return path.relative(ROOT, file).split(path.sep).join('/')
}

/** Poll `fn` in the page until it returns a truthy value. */
export async function waitUntil(fn, { timeoutMs = 30_000, everyMs = 50, what = 'condition' } = {}) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const value = await fn()
    if (value) return value
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`)
    await sleep(everyMs)
  }
}

/** Read one value from the dev handle. */
export function tet(page, key) {
  return page.evaluate((k) => window.__tet?.[k] ?? null, key)
}

/**
 * Pixel check: the screenshot is not black. Returns the share of pixels that are not near-black,
 * read from a decoded copy of the screenshot made in the page.
 */
export async function litShare(page, file) {
  const { readFileSync } = await import('node:fs')
  const base64 = readFileSync(path.join(ROOT, file)).toString('base64')
  return page.evaluate(async (data) => {
    const img = new Image()
    img.src = `data:image/png;base64,${data}`
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = img.width
    canvas.height = img.height
    const ctx = canvas.getContext('2d')
    ctx.drawImage(img, 0, 0)
    const { data: px } = ctx.getImageData(0, 0, img.width, img.height)
    let lit = 0
    for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] > 120) lit += 1
    return lit / (px.length / 4)
  }, base64)
}

/** Record the host of every http(s) and WebSocket request the page makes (U-AC-56). Data URIs are skipped. */
export function watchHosts(page, sink) {
  const add = (url) => {
    const u = new URL(url)
    if (/^(https?|wss?):$/.test(u.protocol)) sink.add(u.host)
  }
  page.on('request', (request) => add(request.url()))
  page.on('websocket', (socket) => add(socket.url()))
}

/**
 * U-AC-56: the bundled Chakra Petch is loaded and used by the shell. `document.fonts.check` alone is true when
 * no face of the family exists at all, so a loaded face and the computed family are checked as well.
 */
export async function fontState(page) {
  await waitUntil(
    () => page.evaluate(() => [...document.fonts].some((f) => f.family.replace(/["']/g, '') === 'Chakra Petch' && f.status === 'loaded')),
    { timeoutMs: 10_000, what: 'a loaded Chakra Petch face' },
  )
  return page.evaluate(async () => {
    await document.fonts.ready
    return {
      check: document.fonts.check('16px "Chakra Petch"'),
      loadedWeights: [...document.fonts].filter((f) => f.family.replace(/["']/g, '') === 'Chakra Petch' && f.status === 'loaded').map((f) => f.weight),
      buttonFamily: getComputedStyle(document.querySelector('button')).fontFamily,
    }
  })
}

/** Print the final JSON line and exit with the right code. */
export function finish(ok, summary, errors) {
  if (errors.length > 0) {
    console.error('Console errors:')
    for (const e of errors) console.error(`  ${e}`)
  }
  console.log(JSON.stringify({ ok: ok && errors.length === 0, ...summary, consoleErrors: errors.length }))
  process.exitCode = ok && errors.length === 0 ? 0 : 1
}
