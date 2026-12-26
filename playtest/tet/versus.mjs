// Browser playtest: two separate pages in one room, garbage both ways, top-out, rematch (specs/tet/versus.md).
// Run: node playtest/tet/versus.mjs [--headed]. Exit 0 = pass.
import { autoplay, dropUntilTopOut } from './autoplay.mjs'
import { finish, freePort, launchEdge, shot, sleep, startRelay, startVite, tet, waitUntil, watchErrors } from '../lib.mjs'

const errors = []
const serverDownErrors = []
const checks = []
const check = (name, ok, detail = '') => {
  checks.push({ name, ok, detail })
  if (!ok) console.error(`FAILED: ${name} ${detail}`)
}

const relayPort = await freePort()
const vitePort = await freePort()
let relay = null
let vite = null
let browser = null
const screenshots = []
let summary = {}
let ok = false

const phaseIs = (page, phase) => async () => (await tet(page, 'phase')) === phase
const queueOf = async (page) => (await tet(page, 'state')).queue.slice(0, 5)
const stats = (page) =>
  page.evaluate(() => {
    const s = window.__tet.state
    if (!s) return null
    return {
      atk: s.stats.attackSent,
      rec: s.stats.garbageReceived,
      pend: s.pendingGarbage.reduce((n, b) => n + b.rows, 0),
      hasG: s.board.cells.includes('G'),
      topped: s.toppedOut,
    }
  })
const bodyText = (page) => page.locator('body').innerText()

try {
  relay = await startRelay(relayPort)
  vite = await startVite(vitePort, relayPort)
  browser = await launchEdge()
  const url = `http://localhost:${vitePort}/tet/`
  const open = async (label) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } })
    const page = await context.newPage()
    watchErrors(page, label, errors)
    await page.goto(url)
    await waitUntil(() => page.evaluate(() => window.__tet !== undefined), { what: `dev handle ${label}` })
    return page
  }
  const A = await open('A')
  const B = await open('B')

  // Create and join (V-AC-24).
  await A.getByRole('button', { name: 'Versus' }).click()
  await A.getByRole('button', { name: 'Create room' }).waitFor({ timeout: 15_000 })
  await A.getByText('Connected').waitFor({ timeout: 15_000 })
  screenshots.push(await shot(A, 'versus-entry.png'))
  await A.getByRole('button', { name: 'Create room' }).click({ timeout: 15_000 })
  await waitUntil(async () => (await tet(A, 'roomCode')) !== null, { what: 'room code' })
  // Waiting room (rule 15.6) and disabled Ready with its reason (U-AC-54).
  await A.getByText('Send this code to your opponent. They choose Versus, then Join.').waitFor({ timeout: 5000 })
  const readyWaiting = A.getByRole('button', { name: 'Ready', exact: true })
  check('waiting: Ready disabled', await readyWaiting.isDisabled())
  check('waiting: reason line shown', (await A.getByText('Ready unlocks when your opponent joins').count()) === 1)
  screenshots.push(await shot(A, 'versus-waiting.png'))
  const code = await tet(A, 'roomCode')
  check('room code format', /^[A-HJ-NP-Z2-9]{6}$/.test(code), String(code))
  await B.getByRole('button', { name: 'Versus' }).click()
  // U-AC-55: the error replaces the status row, so "Create room" does not move.
  await B.getByText('Connected').waitFor({ timeout: 15_000 })
  const createTop = () => B.getByRole('button', { name: 'Create room' }).evaluate((el) => el.getBoundingClientRect().top)
  const topBefore = await createTop()
  // A real paste of the spaced code shown in the room (fill() ignores maxlength, so it would miss the bug).
  await B.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await B.evaluate(() => navigator.clipboard.writeText(' abc def'))
  await B.getByLabel('Room code').focus()
  await B.keyboard.press('Control+V')
  check('entry: pasted "abc def" gives ABCDEF', (await B.getByLabel('Room code').inputValue()) === 'ABCDEF')
  check('entry: Join enabled after the paste', await B.getByRole('button', { name: 'Join', exact: true }).isEnabled())
  await B.getByLabel('Room code').fill('')
  await B.getByLabel('Room code').fill('ZZZZZZ')
  await B.getByRole('button', { name: 'Join', exact: true }).click({ timeout: 15_000 })
  await B.getByText('No room with that code').waitFor({ timeout: 15_000 })
  const topAfter = await createTop()
  check('entry: Create room does not move when the error shows', topBefore === topAfter, `${topBefore} / ${topAfter}`)
  screenshots.push(await shot(B, 'versus-entry-error.png'))
  await B.getByLabel('Room code').fill(code.toLowerCase())
  await B.getByRole('button', { name: 'Join', exact: true }).click({ timeout: 15_000 })
  await waitUntil(async () => (await tet(B, 'roomCode')) === code, { what: 'B joined' })
  await waitUntil(() => A.getByText('Lobby').count(), { what: 'A lobby' })
  const seatsA = await A.locator('.seat').count()
  const seatsB = await B.locator('.seat').count()
  check('two seats on both pages', seatsA === 2 && seatsB === 2, `${seatsA}/${seatsB}`)
  check('same code on both pages', (await A.locator('.room-code').innerText()).replace(' ', '') === code && (await B.locator('.room-code').innerText()).replace(' ', '') === code)
  screenshots.push(await shot(A, 'versus-lobby-A.png'))
  await A.setViewportSize({ width: 1440, height: 900 })
  screenshots.push(await shot(A, 'versus-lobby-A-1440x900.png'))
  await A.setViewportSize({ width: 1280, height: 720 })

  // Ready, countdown, same first five pieces (V-AC-25).
  check('lobby: Ready enabled with an opponent', await A.getByRole('button', { name: 'Ready', exact: true }).isEnabled())
  await A.getByRole('button', { name: 'Ready', exact: true }).click()
  const pressedA = A.getByRole('button', { name: 'Ready', exact: true })
  await waitUntil(async () => (await pressedA.getAttribute('aria-pressed')) === 'true', { timeoutMs: 5000, what: 'A Ready pressed' })
  check('lobby: Ready keeps its label and is aria-pressed', (await pressedA.innerText()).replace('\u2713', '').trim() === 'Ready')
  screenshots.push(await shot(A, 'versus-lobby-one-ready-A.png'))
  await B.getByRole('button', { name: 'Ready', exact: true }).click()
  await waitUntil(phaseIs(A, 'countdown'), { what: 'A countdown' })
  await waitUntil(phaseIs(B, 'countdown'), { what: 'B countdown' })
  await waitUntil(async () => (await tet(A, 'backend')) !== null && (await tet(B, 'backend')) !== null, { what: 'playfields' })
  check('one canvas per page', (await A.locator('canvas').count()) === 1 && (await B.locator('canvas').count()) === 1)
  check('webgl backend', (await tet(A, 'backend')) === 'webgl' && (await tet(B, 'backend')) === 'webgl')
  const firstA = await queueOf(A)
  const firstB = await queueOf(B)
  check('first five queue entries equal', JSON.stringify(firstA) === JSON.stringify(firstB), `${firstA} / ${firstB}`)
  await waitUntil(phaseIs(A, 'playing'), { timeoutMs: 8000, what: 'A playing' })
  await waitUntil(phaseIs(B, 'playing'), { timeoutMs: 8000, what: 'B playing' })

  // U-AC-50: narrow window during play on page A (before the garbage proof, so it does not disturb it).
  const geom = (page) =>
    page.evaluate(() => {
      const c = document.querySelector('canvas')
      const r = c.getBoundingClientRect()
      return {
        css: Math.round(r.width),
        cssH: Math.round(r.height),
        bottom: r.bottom,
        innerHeight: window.innerHeight,
        scrollHeight: document.documentElement.scrollHeight,
        cellBacking: c.width / 28,
        cell: c.width / 28 / (window.devicePixelRatio || 1),
      }
    })
  await A.keyboard.press('Space')
  await sleep(150)
  await A.keyboard.press('Space')
  await sleep(150)
  const wideGeom = await geom(A)
  // U-AC-53: stats column inside the canvas, under the hold box; no panel left of the canvas.
  const lay = await A.evaluate(() => {
    const c = document.querySelector('canvas').getBoundingClientRect()
    const col = document.querySelector('.stats-column')?.getBoundingClientRect() ?? null
    return { c: { l: c.left, t: c.top, b: c.bottom, cell: c.width / 28 }, col: col && { l: col.left, r: col.right, t: col.top, b: col.bottom }, panels: document.querySelectorAll('.stats-panel').length }
  })
  check(
    'versus: stats column inside the canvas, under the hold box',
    lay.col !== null && lay.col.l >= lay.c.l - 1 && lay.col.r <= lay.c.l + lay.c.cell * 5 + 1 && lay.col.t >= lay.c.t + lay.c.cell * 6 && lay.col.b <= lay.c.b + 1 && lay.panels === 0,
    JSON.stringify(lay),
  )
  screenshots.push(await shot(A, 'versus-play.png'))
  // Leave dialog (rule 15.10): the confirming button is focused and uses the warning colour.
  await A.keyboard.press('Escape')
  await A.getByRole('alertdialog').waitFor({ timeout: 5000 })
  const leaveBg = await A.getByRole('alertdialog').getByRole('button', { name: 'Leave' }).evaluate((el) => getComputedStyle(el).backgroundColor)
  // The warning and accent tokens resolved in the page (rule 16.2 keeps every colour in tokens).
  const tokenRgb = await A.evaluate(() => {
    const probe = document.createElement('div')
    document.body.appendChild(probe)
    probe.style.backgroundColor = 'var(--warning)'
    const warning = getComputedStyle(probe).backgroundColor
    probe.style.backgroundColor = 'var(--accent)'
    const accent = getComputedStyle(probe).backgroundColor
    probe.remove()
    return { warning, accent }
  })
  check('leave dialog: Leave uses the warning colour', leaveBg === tokenRgb.warning && leaveBg !== tokenRgb.accent && leaveBg !== 'rgba(0, 0, 0, 0)', `${leaveBg} ${JSON.stringify(tokenRgb)}`)
  screenshots.push(await shot(A, 'versus-leave-dialog.png'))
  await A.keyboard.press('Escape')
  await A.getByRole('alertdialog').waitFor({ state: 'detached', timeout: 5000 })
  const before = await A.evaluate(() => ({ time: window.__tet.state.time, placed: window.__tet.state.stats.piecesPlaced }))
  check('versus: pieces placed before the resize', before.placed > 0, JSON.stringify(before))
  await A.setViewportSize({ width: 800, height: 700 })
  await sleep(700)
  const narrowGeom = await geom(A)
  const stripCounts = await A.evaluate(() => ({ panels: document.querySelectorAll('.stats-panel').length, columns: document.querySelectorAll('.stats-column').length }))
  check('800x700 versus shows the compact strip only', stripCounts.panels === 1 && stripCounts.columns === 0, JSON.stringify(stripCounts))
  check('800x700 versus canvas bottom inside the viewport', narrowGeom.bottom <= narrowGeom.innerHeight, JSON.stringify(narrowGeom))
  check('800x700 versus page does not scroll vertically', narrowGeom.scrollHeight <= narrowGeom.innerHeight + 1, JSON.stringify(narrowGeom))
  check('800x700 versus cellPx above 12', narrowGeom.cellBacking > 12, JSON.stringify(narrowGeom))
  screenshots.push(await shot(A, 'versus-800x700.png'))
  await A.setViewportSize({ width: 1280, height: 720 })
  await sleep(700)
  const restoredGeom = await geom(A)
  const after = await A.evaluate(() => ({ time: window.__tet.state.time, placed: window.__tet.state.stats.piecesPlaced }))
  check('versus: 1280x720 canvas restored', restoredGeom.css === wideGeom.css && restoredGeom.cssH === wideGeom.cssH && restoredGeom.cell === wideGeom.cell, `${JSON.stringify(wideGeom)} / ${JSON.stringify(restoredGeom)}`)
  check('versus: game state kept across the resize', after.time > before.time && after.placed >= before.placed, `${JSON.stringify(before)} -> ${JSON.stringify(after)}`)
  console.log('versus geometry', JSON.stringify({ wideGeom, narrowGeom, restoredGeom }))

  // Both autoplay until EACH page's own board holds garbage cells and each page has sent and received garbage.
  // Both autoplayers stop at the same moment; the pages are then screenshotted and read again afterwards,
  // so the pictures are known to show the garbage. A page that topped out ends the match: rematch, up to 3 matches.
  const full = (page) =>
    page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              const s = window.__tet.state
              resolve({
                atk: s.stats.attackSent,
                rec: s.stats.garbageReceived,
                pend: s.pendingGarbage.reduce((n, b) => n + b.rows, 0),
                garbageCells: s.board.cells.filter((c) => c === 'G').length,
                topped: s.toppedOut,
                placed: s.stats.piecesPlaced,
              })
            }),
          ),
        ),
    )
  const proves = (x) => x.garbageCells > 0 && x.rec > 0 && x.atk > 0
  const MAX_MATCHES = 3
  const MATCH_BUDGET_MS = 120_000
  let proof = null
  let matchesUsed = 0
  let monitorNote = ''
  for (let match = 1; match <= MAX_MATCHES && proof === null; match++) {
    matchesUsed = match
    if (match > 1) {
      await A.getByRole('button', { name: 'Ready for rematch' }).click({ timeout: 15_000 })
      await B.getByRole('button', { name: 'Ready for rematch' }).click({ timeout: 15_000 })
      await waitUntil(phaseIs(A, 'playing'), { timeoutMs: 15_000, what: 'A playing again' })
      await waitUntil(phaseIs(B, 'playing'), { timeoutMs: 15_000, what: 'B playing again' })
    }
    const matchStart = Date.now()
    while (proof === null && Date.now() - matchStart < MATCH_BUDGET_MS) {
      const ready = { A: false, B: false }
      const stopFor = (key) => (snap) => {
        ready[key] = snap.board.cells.includes('G') && snap.stats.garbageReceived > 0 && snap.stats.attackSent > 0
        return ready.A && ready.B
      }
      await Promise.all([
        autoplay(A, { well: false, deadlineMs: MATCH_BUDGET_MS, shouldStop: stopFor('A') }),
        autoplay(B, { well: false, deadlineMs: MATCH_BUDGET_MS, shouldStop: stopFor('B') }),
      ])
      const [a, b] = await Promise.all([full(A), full(B)])
      if (a.topped || b.topped) {
        monitorNote = `match ${match}: a page topped out before the garbage condition held on both`
        break
      }
      if (!(proves(a) && proves(b))) continue
      const [fa, fb] = await Promise.all([shot(A, 'versus-garbage-A.png'), shot(B, 'versus-garbage-B.png')])
      const [a2, b2] = await Promise.all([full(A), full(B)])
      if (proves(a2) && proves(b2)) proof = { before: { a, b }, after: { a: a2, b: b2 }, shots: [fa, fb] }
    }
    if (proof === null && match < MAX_MATCHES) {
      // A rematch is only offered after a result; top A out so the match ends, then play the next one.
      const s = await full(A)
      if (!s.topped && !(await full(B)).topped) await dropUntilTopOut(A)
      await waitUntil(async () => (await bodyText(A)).includes('Ready for rematch'), { timeoutMs: 15_000, what: 'result screen' })
    }
  }
  check('garbage on BOTH own boards at the screenshots', proof !== null, monitorNote)
  if (proof !== null) screenshots.push(...proof.shots)
  else screenshots.push(await shot(A, 'versus-garbage-A.png'), await shot(B, 'versus-garbage-B.png'))
  const sa = proof?.after.a ?? (await full(A))
  const sb = proof?.after.b ?? (await full(B))
  check('A sent garbage', sa.atk > 0, JSON.stringify(sa))
  check('B received garbage', sb.rec > 0, JSON.stringify(sb))
  check('B sent garbage', sb.atk > 0, JSON.stringify(sb))
  check('A received garbage', sa.rec > 0, JSON.stringify(sa))
  check('mini view present', (await tet(A, 'opponent')) !== null && (await tet(B, 'opponent')) !== null)

  // Idle: B's mini view equals A's board (V-AC-27), polled because a lock may still be due.
  const boards = async () => {
    const [own, other] = await Promise.all([tet(A, 'state'), tet(B, 'opponent')])
    return { own, other, same: JSON.stringify(own.board.cells) === JSON.stringify(other.board.cells) }
  }
  let sync = await boards()
  for (let i = 0; i < 80 && !sync.same; i++) {
    await sleep(100)
    sync = await boards()
  }
  check("B's mini view equals A's board", sync.same)

  // Top out page A: it must lose, B must win (V-AC-29), texts of versus.md 7.3.
  await dropUntilTopOut(A)
  await waitUntil(phaseIs(A, 'result'), { timeoutMs: 15_000, what: 'A result' }).catch(() => undefined)
  await waitUntil(async () => (await bodyText(A)).includes('You lose'), { timeoutMs: 15_000, what: 'A lose text' })
  await waitUntil(async () => (await bodyText(B)).includes('You win'), { timeoutMs: 15_000, what: 'B win text' })
  const textA = await bodyText(A)
  const textB = await bodyText(B)
  check('loser text', textA.includes('You lose') && /You topped out/i.test(textA), textA.replace(/\n/g, ' | ').slice(0, 200))
  check('winner text', textB.includes('You win') && /Opponent topped out/i.test(textB), textB.replace(/\n/g, ' | ').slice(0, 200))
  await sleep(500)
  screenshots.push(await shot(A, 'versus-result-A.png'), await shot(B, 'versus-result-B.png'))
  // Escape on the result card is ignored (versus.md 7.7): A stays in the room and B is not told A left.
  await A.keyboard.press('Escape')
  await sleep(700)
  check('Escape on the result card keeps A in the room', (await bodyText(A)).includes('Ready for rematch'))
  check('Escape on the result card does not empty the room for B', !/Opponent left|Empty/i.test(await bodyText(B)))
  // U-AC-52: the card is wholly inside the viewport and keeps its left edge and width when Ready is pressed.
  const cardRect = (page) =>
    page.evaluate(() => {
      const r = document.querySelector('.result-card').getBoundingClientRect()
      return { l: r.left, w: r.width, t: r.top, b: r.bottom, vh: window.innerHeight }
    })
  const cardBefore = await cardRect(A)
  check('result card inside the viewport', cardBefore.t >= 0 && cardBefore.b <= cardBefore.vh, JSON.stringify(cardBefore))
  const rematchA = A.getByRole('button', { name: 'Ready for rematch' })
  await rematchA.click()
  await waitUntil(async () => (await rematchA.getAttribute('aria-pressed')) === 'true', { timeoutMs: 5000, what: 'rematch pressed' })
  const cardAfter = await cardRect(A)
  check('result card keeps left edge and width after Ready', cardBefore.l === cardAfter.l && cardBefore.w === cardAfter.w, `${JSON.stringify(cardBefore)} / ${JSON.stringify(cardAfter)}`)
  check('rematch button keeps its label', (await rematchA.innerText()).replace('\u2713', '').trim() === 'Ready for rematch')
  const finalA = await tet(A, 'state')
  check('loser board is topped out', finalA.toppedOut === true)

  // Rematch (V-AC-31): both ready, a new seed gives a different queue.
  await B.getByRole('button', { name: 'Ready for rematch' }).click()
  await waitUntil(phaseIs(A, 'countdown'), { timeoutMs: 10_000, what: 'rematch countdown A' })
  await waitUntil(phaseIs(B, 'countdown'), { timeoutMs: 10_000, what: 'rematch countdown B' })
  const second = await queueOf(A)
  check('rematch has a different first-five queue', JSON.stringify(second) !== JSON.stringify(firstA), `${second} vs ${firstA}`)
  check('rematch queues equal on both pages', JSON.stringify(second) === JSON.stringify(await queueOf(B)))

  // Server down (V-AC-32): stop the relay we started and open the entry screen on a fresh page.
  await relay.stop()
  const C = await (async () => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } })
    const page = await context.newPage()
    watchErrors(page, 'C', serverDownErrors)
    await page.goto(url)
    await waitUntil(() => page.evaluate(() => window.__tet !== undefined), { what: 'dev handle C' })
    return page
  })()
  await C.getByRole('button', { name: 'Versus' }).click()
  await C.getByText(/Cannot reach the server/).waitFor({ timeout: 15_000 })
  check('server-down text', true)
  await C.getByRole('button', { name: 'Back' }).click()
  await waitUntil(async () => (await tet(C, 'screen')) === 'menu', { what: 'menu after Back' })
  check('server-down errors are only socket failures', serverDownErrors.every((e) => /WebSocket|ERR_CONNECTION/i.test(e)), serverDownErrors.join(' | '))

  summary = { codeLength: code.length, matchesUsed, garbageProof: proof, statsA: sa, statsB: sb, screenshots, failedChecks: checks.filter((c) => !c.ok), notes: monitorNote }
  ok = checks.every((c) => c.ok)
} catch (error) {
  console.error(error)
  summary = { error: String(error?.message ?? error), screenshots, failedChecks: checks.filter((c) => !c.ok) }
} finally {
  await browser?.close()
  await vite?.stop()
  await relay?.stop()
}
finish(ok, summary, errors)
