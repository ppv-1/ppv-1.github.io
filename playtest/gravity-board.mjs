// Gravity Line's leaderboard on the official Firestore emulator (specs/gravity/game.md rule 17, GL-AC-6): the rules, then a
// finished run saved from the real page. Run: node playtest/gravity-board.mjs. Needs Java 21+. Exit 0 = pass.
import { deleteApp, initializeApp, setLogLevel } from 'firebase/app'
import { addDoc, collection, connectFirestoreEmulator, deleteDoc, doc, getDoc, getDocs, getFirestore, limit, orderBy, query, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore/lite'
import path from 'node:path'
import { startEmulators } from './farm-emulators.mjs'
import { createChecks } from './farm-helpers.mjs'
import { freePort, launchEdge, ROOT, shot, sleep, startAndWait, watchErrors } from './lib.mjs'

const { check, failed } = createChecks()
setLogLevel('silent')

async function launch() {
  try {
    return await launchEdge()
  } catch {
    const { chromium } = await import('playwright')
    return chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined })
  }
}

const emu = await startEmulators()
const app = initializeApp({ apiKey: 'demo', projectId: emu.projectId })
let vite = null
let browser = null
try {
  const db = getFirestore(app)
  connectFirestoreEmulator(db, '127.0.0.1', emu.firestorePort)
  const allowed = async (name, work) => {
    const error = await work.then(() => null, (e) => e)
    check(`allow: ${name}`, error === null, String(error?.code))
  }
  const denied = async (name, work) => {
    const error = await work.then(() => null, (e) => e)
    check(`deny: ${name}`, error?.code === 'permission-denied', String(error?.code ?? 'was allowed'))
  }
  // The first map's board and a board by map id have the same rules.
  for (const parent of ['', 'gravityMaps/some-map-2/']) {
    const runs = collection(db, `${parent}gravityRuns`)
    const run = (over = {}) => ({ name: 'Ada', ms: 30_000, at: serverTimestamp(), ...over })
    const own = await addDoc(runs, run())
    await allowed('a name with spaces, accents and emoji', addDoc(runs, run({ name: 'Zoë R 🏃', ms: 45_000 })))
    await allowed('a one-letter name at the lowest time', addDoc(runs, run({ name: 'B', ms: 10_000 })))
    await allowed('the top ten', getDocs(query(runs, orderBy('ms'), limit(10))))
    await denied('a longer list', getDocs(query(runs, orderBy('ms'), limit(11))))
    await denied('a list without a limit', getDocs(runs))
    for (const [name, over] of Object.entries({
      'an empty name': { name: '' },
      'a blank name': { name: '   ' },
      'a name with a line break': { name: 'a\nb' },
      'a name of 17': { name: 'x'.repeat(17) },
      'a name that is no text': { name: 5 },
      'a time below 10 s': { ms: 9_999 },
      'a time above 1 h': { ms: 3_600_001 },
      'a fractional time': { ms: 30_000.5 },
      'a time as text': { ms: '30000' },
      'a client-made date': { at: new Date(0) },
      'an extra field': { extra: 1 },
    })) await denied(name, addDoc(runs, run(over)))
    await denied('a run without a date', addDoc(runs, { name: 'Ada', ms: 30_000 }))
    await denied('a changed run', updateDoc(own, { ms: 11_000 }))
    await denied('a deleted run', deleteDoc(own))
    const ghosts = collection(db, `${parent}gravityGhosts`)
    const withGhost = (over = {}) => {
      const ref = doc(runs)
      return writeBatch(db).set(ref, run({ ms: 50_000 })).set(doc(ghosts, ref.id), { data: 'AAAA', at: serverTimestamp(), ...over }).commit()
    }
    await allowed('a run with its recording, at the largest size', withGhost({ data: 'A'.repeat(64_000) }))
    await allowed('one recording', getDoc(doc(ghosts, own.id)))
    await denied('a larger recording', withGhost({ data: 'A'.repeat(64_004) }))
    await denied('a recording that is not base64', withGhost({ data: 'a b' }))
    await denied('a recording with an extra field', withGhost({ extra: 1 }))
    await denied('a recording without a run', setDoc(doc(ghosts, 'nobody'), { data: 'AAAA', at: serverTimestamp() }))
    await denied('a recording added to an older run', setDoc(doc(ghosts, own.id), { data: 'AAAA', at: serverTimestamp() }))
    await denied('the list of recordings', getDocs(query(ghosts, limit(1))))
  }
  await denied('a run on a board with a bad name', addDoc(collection(db, 'gravityMaps/Some Map/gravityRuns'), { name: 'Ada', ms: 30_000, at: serverTimestamp() }))

  const port = await freePort()
  vite = await startAndWait([path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), '--port', String(port), '--strictPort'], {
    VITE_FIREBASE_API_KEY: 'demo', VITE_FIREBASE_AUTH_DOMAIN: 'localhost', VITE_FIREBASE_PROJECT_ID: emu.projectId, VITE_FIREBASE_EMULATORS: `${emu.authPort},${emu.firestorePort}`,
  }, 'vite', port)
  browser = await launch()
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  const errors = []
  watchErrors(page, 'gravity', errors)
  let contacted = 0
  await page.addInitScript(() => localStorage.getItem('gravity.ghost') ?? localStorage.setItem('gravity.ghost', 'off'))
  page.on('request', (r) => { if (r.url().includes(`:${emu.firestorePort}`)) contacted++ })
  // A second map, added as rule 19 says: the first one with its start just before the finish, so the run is short.
  await page.route('**/gravity/engine/maps/index.ts*', async (route) => {
    const response = await route.fetch()
    const body = await response.text()
    const near = body.replace(/MAPS\s*=\s*\[/, "MAPS = [{ ...FIRST_LINE, id: 'last-step', name: 'Last Step', spawn: { x: 0, y: 16.2, s: 415, yaw: 0 } }, ")
    if (near === body) throw new Error('the map list has changed; update this script')
    await route.fulfill({ response, body: near })
  })
  await page.goto(`http://localhost:${port}/gravity/`)

  const picker = page.getByRole('combobox', { name: 'Map' })
  await picker.selectOption('First Line')
  await page.reload()
  check('the chosen map survives a reload', (await picker.inputValue()) === 'first-line')
  await shot(page, 'gravity-maps.png')
  await picker.selectOption('Last Step')
  await page.getByRole('button', { name: 'Settings and controls' }).click()
  await page.getByRole('slider', { name: 'Mouse sensitivity' }).fill('2')
  await shot(page, 'gravity-settings.png')
  await page.reload()
  await page.getByRole('button', { name: 'Settings and controls' }).click()
  check('the sensitivity survives a reload', (await page.getByRole('slider').inputValue()) === '2')
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('button', { name: 'Play in this window' }).click()
  await sleep(500)
  await page.keyboard.press('KeyD')
  await sleep(10_500)
  check('playing with the ghost off contacts no Firestore', contacted === 0, String(contacted))
  await page.keyboard.down('KeyW')
  await page.getByRole('heading', { name: /^Finished in 0:1\d\.\d\d$/ }).waitFor({ timeout: 10_000 })
  await page.keyboard.up('KeyW')
  check('the finish frees the mouse', await page.evaluate(() => document.pointerLockElement === null))
  // Letters that are also game keys must reach the name field.
  await page.getByLabel('Your name').pressSequentially('Wade R')
  await page.getByRole('button', { name: 'Save my time' }).click()
  await page.getByText('Saved. You are in the top ten.').waitFor({ timeout: 10_000 })
  const rows = await page.locator('.board li').allInnerTexts()
  check('the board lists only the runs of this map', rows.length === 1 && rows[0].includes('Wade R'), JSON.stringify(rows))
  check('the new run is marked', (await page.locator('.board li[data-own=true]').innerText()).startsWith('Wade R'))
  await shot(page, 'gravity-board.png')
  await page.getByRole('button', { name: 'Run again' }).click()
  await sleep(500)
  check('run again starts a fresh clock', (await page.locator('.time').innerText()) === '0:00.00' && (await page.locator('.sheet').count()) === 0)
  check('no ghost while it is off', (await page.getByText(/^Ghost:/).count()) === 0)

  // The ghost: race the run just saved.
  await page.reload()
  await page.getByRole('button', { name: 'Settings and controls' }).click()
  await page.getByRole('checkbox', { name: 'Race the ghost of the best run' }).check()
  await page.locator('.settings').getByText(/^Ghost: /).waitFor({ timeout: 10_000 })
  await shot(page, 'gravity-ghost-setting.png')
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('button', { name: 'Play in this window' }).click()
  await sleep(500)
  // Other boards hold faster runs, which are not raced here.
  check('the ghost is the fastest recorded run of this map', /^Ghost: Wade R, 0:1\d\.\d\d$/.test(await page.locator('.clock p').nth(1).innerText()))
  await page.keyboard.press('KeyA')
  await sleep(11_300)
  await shot(page, 'gravity-ghost.png')
  check('0 console errors', errors.length === 0, errors.join(' | '))
} catch (error) {
  console.error(error)
  check('script ran to the end', false, String(error?.message ?? error))
} finally {
  await browser?.close().catch(() => {})
  await vite?.stop()
  await deleteApp(app)
  await emu.stop()
}
console.log(failed() === 0 ? 'RESULT: PASS' : `RESULT: FAIL (${failed()})`)
process.exit(failed() === 0 ? 0 : 1)
