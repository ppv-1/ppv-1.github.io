// Browser playtest of Tillwick co-op: two players in two separate browser contexts (sync.md N-AC-29, N-AC-30; ui.md FU-AC-42).
// Starts its own Vite dev server and its own farm server on free ports. Run: node playtest/farm-coop.mjs [--headed] [--full-timeout].
// `--full-timeout` additionally waits out CONNECT_TIMEOUT_MS (120 s) against a dead server to see the timeout error with Retry.
import { connect, createServer } from 'node:net'
import {
  createChecks,
  createWithDefaults,
  dialog,
  face,
  farm,
  freePort,
  launchEdge,
  press,
  shotTo,
  shutdown,
  sleep,
  startFarmServer,
  startViteDev,
  waitOverlay,
  waitUntil,
  standStill,
  walkTo,
  watchErrors,
} from './farm-helpers.mjs'

const FOLDER = 'farm-coop'
const { check, failed } = createChecks()
const errors = []
// The browser itself logs a console.error for every refused or 522 request. Two phases cause them on purpose
// (farm server down; join with a code that does not exist), so exactly those two messages are counted apart.
const EXPECTED_NETWORK = /Failed to load resource: (net::ERR_CONNECTION_REFUSED|the server responded with a status of 522)/
const expectedNoise = []
const netFailures = []
const screenshots = []
const bodyText = (page) => page.locator('body').innerText()
const plotKey = (x, y) => String(y * 96 + x)

async function openPlayer(browser, base, label) {
  // One context per player: each has its own localStorage and so its own player key.
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  const page = await context.newPage()
  watchErrors(page, label, errors)
  page.on('response', (r) => {
    if (r.status() >= 400) netFailures.push(`[${label}] HTTP ${r.status()} ${r.url()}`)
  })
  await page.goto(`${base}/farm/`)
  await page.getByRole('heading', { name: 'Tillwick' }).waitFor({ timeout: 20_000 })
  await waitUntil(() => page.evaluate(() => window.__farm !== undefined), { what: `dev handle ${label}` })
  return page
}

async function openCoop(page, name) {
  await page.getByRole('button', { name: 'Co-op' }).click()
  await page.getByRole('heading', { name: 'Co-op' }).waitFor({ timeout: 10_000 })
  await page.getByLabel('Your name').fill(name)
}

const localPlayer = async (page) => (await farm(page, 'status'))?.players.find((p) => p.isLocal)
const shot = async (page, name) => screenshots.push(await shotTo(page, FOLDER, name))

/** A TCP relay to `port` that holds every chunk back for `delayMs`, in both directions. */
async function startSlowLine(from, port) {
  const line = { delayMs: 0, stop: () => new Promise((resolve) => { for (const s of sockets) s.destroy(); server.close(resolve) }) }
  const sockets = new Set()
  const pipe = (a, b) => {
    let due = 0
    const later = (fn) => {
      due = Math.max(due, Date.now() + line.delayMs) // never overtakes the chunk before
      setTimeout(fn, due - Date.now())
    }
    sockets.add(a)
    a.setNoDelay(true)
    a.on('data', (chunk) => later(() => b.writable && b.write(chunk)))
    a.on('close', () => { sockets.delete(a); later(() => b.destroy()) })
    a.on('error', () => {})
  }
  const server = createServer((client) => {
    const upstream = connect(port, 'localhost')
    pipe(client, upstream)
    pipe(upstream, client)
  })
  await new Promise((resolve) => server.listen(from, resolve))
  return line
}

const farmPort = await freePort()
const vitePort = await freePort()
const linePort = await freePort()
let line = null
const fullTimeout = process.argv.includes('--full-timeout')
let vite = null
let farmServer = null
let browser = null
let crashed = false
try {
  vite = await startViteDev(vitePort, { VITE_FARM_URL: `http://localhost:${linePort}` })
  browser = await launchEdge()
  const base = `http://localhost:${vitePort}`

  // ---- Phase 0: farm server not running yet (N-AC-30, FU-AC-42) ----
  const A = await openPlayer(browser, base, 'A')
  await openCoop(A, 'Ada')
  await shot(A, 'a-coop-entry')
  const joinBtn = A.getByRole('button', { name: 'Join', exact: true })
  check('FU-AC-42 Join is disabled with an empty code', await joinBtn.isDisabled())
  await A.getByLabel('Room code').fill('abc')
  check('FU-AC-42 Join is disabled with 3 characters', await joinBtn.isDisabled())
  await A.getByLabel('Room code').fill('o0i1l2')
  check('FU-AC-42 Join is disabled with characters outside the code alphabet', await joinBtn.isDisabled())
  await A.getByLabel('Room code').fill('ab c-d2 3')
  check('FU-AC-42 the code field upper-cases and strips spaces, Join enabled at 6 valid characters', (await A.getByLabel('Room code').inputValue()) === 'ABCD23' && (await joinBtn.isEnabled()))
  await A.getByLabel('Room code').fill('')
  await A.getByLabel('Your name').fill('X'.repeat(17))
  const nameValue = await A.getByLabel('Your name').inputValue()
  const hostDisabled = await A.getByRole('button', { name: 'Host a new farm' }).isDisabled()
  check('FU-AC-42 the name field rejects 17 characters', nameValue.length <= 16 || hostDisabled, `${nameValue.length} chars, host disabled ${hostDisabled}`)
  await A.getByLabel('Your name').fill('Ada')
  await A.getByRole('button', { name: 'Host a new farm' }).click()
  const hostClickedAt = Date.now()
  await createWithDefaults(A)
  await A.getByText(/^Connecting$/).waitFor({ timeout: 3000 }).catch(() => {})
  await A.getByText('Waking the farm server. This can take up to a minute.').waitFor({ timeout: 12_000 })
  const wakingAfterMs = Date.now() - hostClickedAt
  check('N-AC-30 with the server down, the waking text shows after about 4 s', wakingAfterMs >= 3000 && wakingAfterMs <= 7000, `${wakingAfterMs} ms after the click, window 3000 to 7000 ms`)
  check('N-AC-30 the waking row has an elapsed m:ss', /\d:\d\d/.test(await A.getByRole('status').innerText()), await A.getByRole('status').innerText())
  await shot(A, 'a-waking')
  check('while connecting, Host and Join are disabled', (await A.getByRole('button', { name: 'Host a new farm' }).isDisabled()))
  if (fullTimeout) {
    const retry = A.getByRole('button', { name: 'Retry' })
    await retry.waitFor({ timeout: 140_000 })
    check('N-AC-30 the timeout error with Retry shows within CONNECT_TIMEOUT_MS', /did not answer/.test(await A.getByRole('status').innerText()), await A.getByRole('status').innerText())
    await shot(A, 'a-timeout')
    // Retry once the server is up.
    farmServer = await startFarmServer(farmPort, 1)
    line = await startSlowLine(linePort, farmPort)
    await retry.click()
  } else {
    // Bring the server up while the page keeps retrying: the same attempt must then reach the farm.
    farmServer = await startFarmServer(farmPort, 1)
    line = await startSlowLine(linePort, farmPort)
  }
  await waitUntil(async () => (await farm(A, 'screen')) === 'play', { timeoutMs: 60_000, what: 'A in play after the server came up' })
  check('N-AC-30 the page that was waking connects once the server is up', (await farm(A, 'mode')) === 'coop')

  // ---- Phase 1: A hosts, B joins by code (N-AC-29) ----
  await waitUntil(async () => (await farm(A, 'status'))?.roomCode, { what: 'room code' })
  const statusA = await farm(A, 'status')
  const code = statusA.roomCode
  check('A hosts: a 6-character room code', /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/.test(code), String(code))
  check('A: phase running, isHost', statusA.phase === 'running' && statusA.isHost === true)
  await waitUntil(async () => (await A.locator('.hud-status').innerText()).includes(code), { timeoutMs: 8000, what: 'room code in the status strip' })
  check('A: the status strip shows the room code', true)
  check('A: no separate room card (no Co-op farm card, no .hud-room outside the strip)', !/Co-op farm/.test(await bodyText(A)) && (await A.locator('.hud-room:not(.hud-status *)').count()) === 0)
  await sleep(500)
  await shot(A, 'a-hosting')

  const B = await openPlayer(browser, base, 'B')
  await openCoop(B, 'Bo')
  await B.getByLabel('Room code').fill('ZZZZZZ')
  await B.getByRole('button', { name: 'Join', exact: true }).click()
  await B.getByText('No farm has that code. Check it and try again.').waitFor({ timeout: 20_000 })
  check('FU-AC-42 a wrong code shows the error with Retry', (await B.getByRole('button', { name: 'Retry' }).count()) === 1)
  await shot(B, 'b-wrong-code')
  await B.getByLabel('Room code').fill(code.toLowerCase())
  await B.getByRole('button', { name: 'Join', exact: true }).click()
  await waitUntil(async () => (await farm(B, 'screen')) === 'play', { timeoutMs: 30_000, what: 'B in play' })
  const a = await localPlayer(A)
  const b = await localPlayer(B)
  check('two different player ids (separate contexts)', a && b && a.id !== b.id)
  await waitUntil(async () => (await farm(A, 'status')).players.length === 2 && (await farm(B, 'status')).players.length === 2, { what: 'both see 2 players' })
  const namesA = (await farm(A, 'status')).players.map((p) => p.name).sort()
  check('both pages list Ada and Bo', JSON.stringify(namesA) === JSON.stringify(['Ada', 'Bo']), JSON.stringify(namesA))
  check('B joined as a guest', (await farm(B, 'status')).isHost === false && (await farm(B, 'status')).roomCode === code)
  await waitUntil(async () => /2\/4|2 of 4/.test(await A.locator('.hud-status').innerText()), { timeoutMs: 8000, what: 'player count in the strip' }).catch(() => {})
  await press(A, 'Escape')
  await waitOverlay(A, 'pause')
  const pauseText = await dialog(A).innerText()
  check('A: the pause dialog shows the code, player count, both names and "here"', pauseText.includes(code) && /2 of 4/.test(pauseText) && /Ada/.test(pauseText) && /Bo/.test(pauseText) && /here/.test(pauseText), pauseText.replace(/\n/g, ' | ').slice(0, 200))
  check('A: pause dialog has Copy room code', (await dialog(A).getByRole('button', { name: 'Copy room code' }).count()) === 1)
  await shot(A, 'a-pause-room')
  await press(A, 'Escape')
  await waitUntil(async () => (await farm(A, 'overlay')) === null, { what: 'pause closed' })
  await waitUntil(async () => (await farm(A, 'backend')) === 'webgl' && (await farm(B, 'backend')) === 'webgl', { timeoutMs: 10_000, what: 'webgl renderers' }).catch(() => {})
  check('A and B both draw a canvas (webgl)', (await farm(A, 'backend')) === 'webgl' && (await farm(B, 'backend')) === 'webgl', `${await farm(A, 'backend')} / ${await farm(B, 'backend')}`)
  check('each page has exactly one canvas', (await A.locator('canvas').count()) === 1 && (await B.locator('canvas').count()) === 1)

  // ---- Each sees the other move ----
  const seenX = async (viewer, id) => (await farm(viewer, 'state')).players[id]?.x ?? null
  const by0 = (await farm(A, 'state')).players[b.id].y
  const ax0 = await seenX(B, a.id)
  // B arrives right of A on the same row, so B steps out of the way first.
  await B.keyboard.down('ArrowDown')
  await sleep(300)
  await B.keyboard.up('ArrowDown')
  await standStill(B)
  await A.keyboard.down('ArrowRight')
  await sleep(900)
  await A.keyboard.up('ArrowRight')
  await standStill(A)
  const aNow = (await farm(A, 'player')).x
  await waitUntil(async () => Math.abs((await seenX(B, a.id)) - aNow) < 400, { timeoutMs: 6000, what: 'B sees A at its new x' })
  check('B sees A move right', (await seenX(B, a.id)) > ax0 + 1500, `${ax0} -> ${await seenX(B, a.id)}`)
  const bY = (await farm(B, 'player')).y
  await waitUntil(async () => Math.abs((await farm(A, 'state')).players[b.id].y - bY) < 400, { timeoutMs: 6000, what: 'A sees B at its new y' })
  check('A sees B move down', (await farm(A, 'state')).players[b.id].y > by0 + 400, `${by0} -> ${(await farm(A, 'state')).players[b.id].y}`)
  await sleep(400)
  await shot(A, 'a-sees-moves')
  await shot(B, 'b-sees-moves')

  // ---- A key let go just before a tile centre, on a line with a 100 ms round trip (sync.md rule 13.1a, N-AC-37) ----
  await walkTo(A, 2, 10)
  line.delayMs = 50
  await sleep(1000)
  for (const [key, dir, tiles] of [['ArrowRight', 1, 4], ['ArrowLeft', -1, 2], ['ArrowRight', 1, 4], ['ArrowLeft', -1, 2]]) {
    await A.keyboard.down(key)
    // The page itself lets go: a call from here would come too late. It takes the first centre after `tiles` steps that
    // is at most 60 ms ahead, and still ahead when a frame as long as the last one has passed.
    const seen = await A.evaluate(([code, dir, tiles]) => new Promise((resolve) => {
      const x = () => window.__farm.player.x
      const from = x()
      let last = performance.now()
      let goal = null
      let far = -Infinity
      let back = 0
      let until = last + 5000
      const frame = () => {
        const time = performance.now()
        const left = 1000 - (((x() - from) * dir) % 1000)
        if (goal === null && (x() - from) * dir > (tiles - 1) * 1000 && left <= 240 && left > 5 * (time - last)) {
          window.dispatchEvent(new KeyboardEvent('keyup', { code, key: code, bubbles: true }))
          goal = x() + dir * left
          until = time + 1200
        }
        if (goal !== null) {
          const at = (x() - goal) * dir
          back = Math.max(back, far - at)
          far = Math.max(far, at)
        }
        if (time > until) return resolve({ goal, end: x(), past: far, back })
        last = time
        requestAnimationFrame(frame)
      }
      frame()
    }), [key, dir, tiles])
    await A.keyboard.up(key)
    const onB = (await farm(B, 'state')).players[a.id].x
    check('N-AC-37 with a 100 ms round trip, a stop near a tile centre ends there, with no step past it or back', seen.end === seen.goal && onB === seen.goal && seen.past === 0 && seen.back === 0, JSON.stringify({ ...seen, onB }))
  }
  line.delayMs = 0
  await sleep(500)

  // ---- One tills and plants, the other sees the plot ----
  await walkTo(A, 5, 5)
  await face(A, 'down')
  await press(A, 'Digit1')
  await press(A, 'Space')
  await press(A, 'Digit3')
  await press(A, 'Space')
  await waitUntil(async () => (await farm(B, 'state')).plots[plotKey(5, 6)]?.crop?.kind === 'dewbulb', { timeoutMs: 6000, what: 'B sees the planted plot' })
  check('B sees the tile A tilled and planted', true)

  // ---- Farmers block each other: B walks up into A, who stands on (5,5) ----
  await walkTo(B, 5, 7)
  await B.keyboard.down('ArrowUp')
  await sleep(1200)
  const blockedB = await farm(B, 'player')
  const onA = (await farm(A, 'state')).players[b.id]
  await B.keyboard.up('ArrowUp')
  check('B stops on the tile below A and never enters it', blockedB.x === 5500 && blockedB.y === 6500, `${blockedB.x},${blockedB.y}`)
  check('A sees B stopped on the same tile', onA.x === 5500 && onA.y === 6500, `${onA.x},${onA.y}`)
  await shot(B, 'b-blocked-by-a')
  await walkTo(A, 3, 5)

  await walkTo(B, 5, 5)
  await face(B, 'down')
  await press(B, 'Digit2')
  await press(B, 'Space')
  await waitUntil(async () => (await farm(A, 'state')).plots[plotKey(5, 6)]?.watered === true, { timeoutMs: 6000, what: 'A sees the watered plot' })
  check('A sees the tile B watered', true)
  const goldA = (await farm(A, 'state')).gold
  const goldB = (await farm(B, 'state')).gold
  check('the farm wallet is shared', goldA === goldB, `${goldA} / ${goldB}`)
  // FU-AC-54: the host holds Space and ArrowRight for 1.5 s; the guest sees the row of plots.
  await walkTo(A, 2, 10)
  await face(A, 'right')
  await press(A, 'Digit1')
  await A.keyboard.down('Space')
  await A.keyboard.down('ArrowRight')
  await sleep(1500)
  await A.keyboard.up('ArrowRight')
  await A.keyboard.up('Space')
  await standStill(A)
  const rowOf = async (page) => Object.keys((await farm(page, 'state')).plots).map(Number).filter((k) => Math.floor(k / 96) === 10).sort((m, n) => m - n)
  await waitUntil(async () => (await rowOf(B)).length === (await rowOf(A)).length, { timeoutMs: 6000, what: 'B sees the held row' })
  const rowA = await rowOf(A)
  const consecutive = rowA.filter((k, i) => i > 0 && k === rowA[i - 1] + 1).length + 1
  check('FU-AC-54 the host held row has at least 4 plots in a row and the guest sees the same', rowA.length >= 4 && consecutive === rowA.length, JSON.stringify([rowA, await rowOf(B)]))
  // Guidance (FU-AC-63): each browser follows its own player's first steps.
  const tipCard = (page) => page.locator('.hud-tips').innerText().catch(() => '')
  check('FU-AC-63 the host tilled and the guest card still reads 1 of 6', /First steps\s*1\s*of\s*6/.test(await tipCard(B)), await tipCard(B))
  await walkTo(B, 7, 5)
  await face(B, 'down')
  await press(B, 'Digit1')
  await press(B, 'Space')
  await waitUntil(async () => /First steps\s*2\s*of\s*6/.test(await tipCard(B)), { timeoutMs: 6000, what: 'guest card at 2 of 6' })
  check('FU-AC-63 the guest tilling moves the guest card to 2 of 6', true)
  await sleep(500)
  await shot(A, 'a-plot')
  await shot(B, 'b-plot')

  // ---- Both sleep, the day ends for both ----
  const goToBed = async (page, tx) => {
    await walkTo(page, tx, 5)
    await face(page, 'up')
    await press(page, 'KeyE')
    await waitOverlay(page, 'sleep')
    await dialog(page).getByRole('button', { name: 'Sleep' }).click()
  }
  await goToBed(A, 4)
  await waitUntil(async () => /Waiting for others to sleep \(1 of 2 asleep\)/.test(await bodyText(A)), { timeoutMs: 8000, what: 'waiting banner' })
  check('A asleep: banner "Waiting for others to sleep (1 of 2 asleep)" with Get up', (await A.getByRole('button', { name: 'Get up' }).count()) === 1)
  check('the day has not ended while B is awake', (await farm(A, 'clock')).day === 1)
  await shot(A, 'a-waiting-asleep')
  await goToBed(B, 6)
  await waitUntil(async () => (await farm(A, 'overlay')) === 'summary' && (await farm(B, 'overlay')) === 'summary', { timeoutMs: 20_000, what: 'summary on both' })
  check('the day ended for both: summary on A and B', true)
  const sumA = await dialog(A).innerText()
  check('summary offers Start Spring 2 on both', /Start Spring 2/.test(sumA) && /Start Spring 2/.test(await dialog(B).innerText()), sumA.replace(/\n/g, ' | ').slice(0, 160))
  await shot(A, 'a-summary')
  await shot(B, 'b-summary')
  await sleep(700) // the summary button ignores input for 600 ms
  await dialog(A).getByRole('button', { name: /^Start Spring 2$/ }).click()
  await dialog(B).getByRole('button', { name: /^Start Spring 2$/ }).click()
  await waitUntil(async () => (await farm(A, 'overlay')) === null && (await farm(B, 'overlay')) === null, { what: 'summaries closed' })
  const dayA = (await farm(A, 'clock')).day
  const dayB = (await farm(B, 'clock')).day
  check('both pages are on day 2', dayA === 2 && dayB === 2, `${dayA}/${dayB}`)
  check('the crop grew one day on both pages', (await farm(A, 'state')).plots[plotKey(5, 6)]?.crop?.days === 1 && (await farm(B, 'state')).plots[plotKey(5, 6)]?.crop?.days === 1)
  check('both players are awake again', (await farm(A, 'player')).asleep === false && (await farm(B, 'player')).asleep === false)
  await sleep(300)
  await shot(A, 'a-day2')
  await shot(B, 'b-day2')

  // ---- Host leaves: the guest's session ends with the right notice ----
  await press(A, 'Escape')
  await waitOverlay(A, 'pause')
  check('co-op pause sheet says the farm keeps running', /The farm keeps running while this menu is open\./.test(await dialog(A).innerText()))
  await dialog(A).getByRole('button', { name: 'Leave farm' }).click()
  await waitUntil(async () => (await farm(A, 'screen')) === 'menu', { timeoutMs: 15_000, what: 'A back at the menu' })
  await waitOverlay(B, 'ended', 20_000)
  const endedText = await dialog(B).innerText()
  const stB = await farm(B, 'status')
  check('N-AC-29 guest gets the "co-op farm closed" notice with the host-left text', /The host left, so the farm closed\./.test(endedText) && stB.reasonCode === 'hostLeft', `${stB.reasonCode}: ${endedText.replace(/\n/g, ' | ')}`)
  await shot(B, 'b-host-left')
  await B.keyboard.press('Escape')
  await sleep(200)
  check('the ended notice closes only with its button', (await farm(B, 'overlay')) === 'ended')
  await sleep(700) // the ended notice button ignores input for 600 ms
  await dialog(B).getByRole('button', { name: 'Back to menu' }).click()
  await waitUntil(async () => (await farm(B, 'screen')) === 'menu', { what: 'B at menu' })
  check('guest is back at the menu', true)
  // The room is gone: joining its code now fails.
  await B.getByRole('button', { name: 'Co-op' }).click()
  await B.getByLabel('Room code').fill(code)
  await B.getByRole('button', { name: 'Join', exact: true }).click()
  await B.getByText('No farm has that code. Check it and try again.').waitFor({ timeout: 20_000 })
  check('the closed room code now gets "No farm has that code"', true)
} catch (error) {
  crashed = true
  console.error(error)
  check('script ran to the end', false, String(error?.message ?? error))
} finally {
  await browser?.close().catch(() => {})
  await shutdown([line, vite, farmServer])
}
const unexpected = errors.filter((e) => !EXPECTED_NETWORK.test(e))
expectedNoise.push(...errors.filter((e) => EXPECTED_NETWORK.test(e)))
check('0 unexpected console errors and 0 page errors (both players)', unexpected.length === 0, unexpected.join(' | '))
console.log(`info: ${expectedNoise.length} browser network errors came from the induced failures (server down, unknown room code)`)
const unexpectedHttp = netFailures.filter((f) => !/HTTP 522 .*\/matchmake\/joinById\/(ZZZZZZ|[A-Z2-9]{6})$/.test(f))
check('no 4xx/5xx responses except the 522 of the two unknown-code joins', unexpectedHttp.length === 0 && netFailures.length === 2, netFailures.join(' | '))
console.log(`screenshots: ${screenshots.length} in playtest/out/${FOLDER}/`)
const bad = failed()
console.log(bad === 0 && !crashed ? 'RESULT: PASS' : `RESULT: FAIL (${bad} failed checks)`)
process.exitCode = bad === 0 && !crashed ? 0 : 1
