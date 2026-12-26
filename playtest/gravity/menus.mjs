// Gravity Line's menus and HUD (specs/gravity/game.md rules 16 and 22, GL-AC-9) and the landing's footer (ST-AC-13).
// Run: node playtest/gravity/menus.mjs. Contacts nothing but its own server. Exit 0 = pass.
import path from 'node:path'
import { createChecks } from '../farm/helpers.mjs'
import { launch } from './helpers.mjs'
import { freePort, ROOT, shot, startAndWait } from '../lib.mjs'

const FOOTER = 'All three run in the browser on a computer with a keyboard. Nothing to install.'
const NEEDS = 'Gravity Line needs a keyboard and a mouse.'
const { check, failed } = createChecks()
const crashes = []

const port = await freePort()
const base = `http://localhost:${port}`
// Made-up values switch the sign-in on; every request to another host is refused below.
const vite = await startAndWait([path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), '--port', String(port), '--strictPort', '--host', 'localhost'], { VITE_FIREBASE_API_KEY: 'demo', VITE_FIREBASE_AUTH_DOMAIN: 'demo.test', VITE_FIREBASE_PROJECT_ID: 'demo-menus' }, 'vite', port)
let browser = null

async function open(options, prepare) {
  const context = await browser.newContext(options)
  if (prepare) await context.addInitScript(prepare)
  await context.route((url) => url.host !== `localhost:${port}`, (route) => route.abort())
  const page = await context.newPage()
  page.on('pageerror', (e) => crashes.push(e.message))
  await page.goto(`${base}/gravity/`)
  await page.locator('.sheet h1').waitFor()
  return page
}
const button = (page, name) => page.getByRole('button', { name, exact: true })
const press = async (page, name) => {
  await button(page, name).focus()
  await page.keyboard.press('Enter')
}
const focused = (page) => page.evaluate(() => `${document.activeElement.tagName}: ${document.activeElement === document.body ? '' : document.activeElement.textContent}`)
async function focusIs(page, what, expected) {
  const ok = await page.waitForFunction((want) => `${document.activeElement.tagName}: ${document.activeElement.textContent}` === want, expected, { timeout: 2_000 }).then(() => true, () => false)
  check(`focus after ${what}`, ok, await focused(page))
}

/** The lowest contrast between the colour of a text and any pixel drawn behind it. */
async function lowestContrast(page, selectors) {
  const texts = await page.evaluate((all) => all.map((selector) => {
    const element = document.querySelector(selector)
    const range = document.createRange()
    range.selectNodeContents(element)
    const { x, y, width, height } = range.getBoundingClientRect()
    return { selector, x, y, width, height }
  }), selectors)
  const style = await page.addStyleTag({ content: '.readout *, .clock * { color: transparent !important }' })
  const data = (await page.screenshot()).toString('base64')
  await style.evaluate((element) => element.remove())
  return page.evaluate(async ([png, all]) => {
    const image = new Image()
    image.src = `data:image/png;base64,${png}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')
    context.drawImage(image, 0, 0)
    const part = (v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)
    const light = (r, g, b) => 0.2126 * part(r) + 0.7152 * part(g) + 0.0722 * part(b)
    // The colours as the page has them, the second for "Super jump ready".
    const leap = document.querySelector('.leap')
    const colour = (ready) => {
      leap.dataset.ready = String(ready)
      return light(...getComputedStyle(leap).color.match(/\d+/g).map(Number))
    }
    const inks = { ready: colour(true), ink: colour(false) }
    return all.flatMap(({ selector, x, y, width, height }) => (selector === '.leap' ? ['ink', 'ready'] : ['ink']).map((name) => {
      const px = context.getImageData(x, y, width, height).data
      let low = 21
      for (let i = 0; i < px.length; i += 4) {
        const [a, b] = [light(px[i], px[i + 1], px[i + 2]), inks[name]]
        low = Math.min(low, (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05))
      }
      return { text: `${selector} in ${name}`, low: Number(low.toFixed(2)) }
    }))
  }, [data, texts])
}

async function menus() {
  const page = await open({ viewport: { width: 1440, height: 900 } })
  check('the first load leaves the focus alone', (await focused(page)) === 'BODY: ', await focused(page))
  await press(page, 'Settings and controls')
  await focusIs(page, 'opening the settings', 'H1: Settings')
  await press(page, 'Done')
  await focusIs(page, 'leaving the settings', 'BUTTON: Settings and controls')
  await press(page, 'Leaderboard')
  await focusIs(page, 'opening the leaderboard', 'H1: Leaderboard')
  await button(page, 'Sign in').waitFor()
  await press(page, 'Sign in')
  await focusIs(page, 'opening the sign-in form', 'BUTTON: Continue with Google')
  await press(page, 'Back to menu')
  await focusIs(page, 'leaving the leaderboard', 'BUTTON: Leaderboard')

  await page.getByRole('combobox', { name: 'Map' }).selectOption('Undercroft')
  await press(page, 'Play in this window')
  await page.locator('.sheet').waitFor({ state: 'detached' })
  await page.waitForTimeout(500)
  for (const { text, low } of await lowestContrast(page, ['.speed', '.mode', '.leap', '.time'])) check(`contrast of ${text} on a dark map is at least 4.5:1 (${low}:1)`, low >= 4.5)
  await shot(page, 'gravity-hud.png')
  await page.evaluate(() => document.exitPointerLock())
  await focusIs(page, 'pausing', 'H1: Gravity Line')
}

async function finishing() {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.on('pageerror', (e) => crashes.push(e.message))
  await page.route((url) => url.host !== `localhost:${port}`, (route) => route.abort())
  // The first map with its start just before the finish, so the run is short.
  await page.route('**/gravity/engine/maps/index.ts*', async (route) => {
    const response = await route.fetch()
    const body = await response.text()
    const near = body.replace(/MAPS\s*=\s*\[/, "MAPS = [{ ...FIRST_LINE, id: 'last-step', name: 'Last Step', spawn: { x: 0, y: 16.2, s: 415, yaw: 0 } }, ")
    if (near === body) throw new Error('the map list has changed; update this script')
    await route.fulfill({ response, body: near })
  })
  await page.goto(`${base}/gravity/`)
  await button(page, 'Play in this window').click()
  await page.locator('.sheet').waitFor({ state: 'detached' })
  await page.keyboard.down('KeyW')
  const title = page.getByRole('heading', { name: /^Finished in / })
  await title.waitFor({ timeout: 15_000 })
  await page.keyboard.up('KeyW')
  await focusIs(page, 'finishing', `H1: ${await title.innerText()}`)
}

async function short() {
  for (const [width, height] of [[1280, 600], [720, 450], [844, 390]]) {
    const page = await open({ viewport: { width, height } })
    const at = await page.evaluate(() => {
      const sheet = document.querySelector('.sheet')
      const box = sheet.getBoundingClientRect()
      sheet.scrollTop = 0
      const title = sheet.querySelector('h1').getBoundingClientRect()
      sheet.scrollTop = sheet.scrollHeight
      const last = sheet.lastElementChild.getBoundingClientRect()
      return { top: box.top, bottom: box.bottom, title: title.top, last: last.bottom }
    })
    check(`the whole menu can be reached at ${width}x${height}`, at.top >= 0 && at.bottom <= height && at.title >= 0 && at.last <= height, JSON.stringify(at))
    await page.context().close()
  }
}

async function touch() {
  const page = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  check('a touch visitor is told what the game needs', await page.getByText(NEEDS).isVisible())
  check('a touch visitor gets no play button', (await page.getByRole('button', { name: /^Play/ }).count()) === 0)
  check('a touch visitor can still open the leaderboard', await button(page, 'Leaderboard').isVisible())
  // A touch screen with a mouse. Emulated touch reports no mouse at all, so the page is told that there is one.
  const both = await open({ viewport: { width: 1280, height: 800 }, hasTouch: true }, () => {
    const ask = window.matchMedia.bind(window)
    window.matchMedia = (query) => ask(query === '(any-pointer: fine)' ? 'all' : query)
  })
  await button(both, 'Play in this window').click()
  await both.locator('.sheet').waitFor({ state: 'detached' })
  await both.touchscreen.tap(600, 400)
  check('a touch during play brings the menu back', await both.locator('.sheet').waitFor({ timeout: 2_000 }).then(() => true, () => false))
}

async function landing() {
  const page = await browser.newPage()
  await page.goto(base)
  const text = await page.locator('footer').innerText()
  check('the landing footer names the keyboard', text === FOOTER, text)
}

try {
  browser = await launch()
  await landing()
  await Promise.all([menus(), short(), touch()])
  await finishing()
  check('no page crashed', crashes.length === 0, crashes.join('; '))
} finally {
  await browser?.close()
  await vite.stop()
}
console.log(failed() === 0 ? 'ok' : `${failed()} failed`)
process.exitCode = failed() === 0 ? 0 : 1
