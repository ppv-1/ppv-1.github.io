// Gravity Line's accounts and leaderboard on the official Firebase emulators (specs/gravity/game.md rule 17, GL-AC-6): the rules, then a
// finished run signed in and saved from the real page. Run: node playtest/gravity-board.mjs. Needs Java 21+. Exit 0 = pass.
import { deleteApp, initializeApp, setLogLevel } from 'firebase/app'
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth, signOut } from 'firebase/auth'
import { addDoc, collection, connectFirestoreEmulator, deleteDoc, doc, getDoc, getDocs, getFirestore, limit, orderBy, query, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore/lite'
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
  const auth = getAuth(app)
  connectAuthEmulator(auth, `http://127.0.0.1:${emu.authPort}`, { disableWarnings: true })
  const board = 'gravityMaps/some-map-2'
  const player = (uid, at = board) => doc(db, `${at}/gravityPlayers/${uid}`)
  const ghost = doc(db, `${board}/gravityGhosts/best`)
  const recording = (uid, over = {}) => ({ uid, data: 'AAAA', ms: 30_000, at: serverTimestamp(), ...over })
  const record = (over = {}) => ({ name: 'Ada', best: 30_000, times: [30_000, 41_000], at: serverTimestamp(), ...over })
  const top = (n) => getDocs(query(collection(db, `${board}/gravityPlayers`), orderBy('best'), limit(n)))

  const profile = (uid) => doc(db, `gravityProfiles/${uid}`)
  const nameDoc = (key) => doc(db, `gravityNames/${key}`)
  const claim = (uid, name, freed) => {
    const batch = writeBatch(db).set(profile(uid), { name, at: serverTimestamp() }).set(nameDoc(name.toLowerCase()), { uid })
    return (freed ? batch.delete(nameDoc(freed)) : batch).commit()
  }

  await denied('a time without an account', setDoc(player('nobody'), record()))
  await denied('a name without an account', claim('nobody', 'Ada'))
  const other = (await createUserWithEmailAndPassword(auth, 'zoe@example.test', 'password')).user.uid
  await denied('a time without a name', setDoc(player(other), record()))
  await allowed('a name with a space', claim(other, 'Zoe R.'))
  await allowed('a time under that name', setDoc(player(other), record({ name: 'Zoe R.' })))
  const uid = (await createUserWithEmailAndPassword(auth, 'ada@example.test', 'password')).user.uid
  await denied('a taken name in another case', claim(uid, 'ZOE r.'))
  await denied('a taken name without its claim', setDoc(profile(uid), { name: 'Zoe R.', at: serverTimestamp() }))
  await denied('a claim without the name', setDoc(nameDoc('ada'), { uid }))
  await denied('a claim for another player', writeBatch(db).set(profile(uid), { name: 'Ada', at: serverTimestamp() }).set(nameDoc('ada'), { uid: other }).commit())
  for (const name of [' Ada', 'Ada ', 'A  da', 'x'.repeat(17), 'Zoë', 'Аda', 'a\nb', '.ada']) await denied(`the name ${JSON.stringify(name)}`, claim(uid, name))
  await allowed('a free name', claim(uid, 'Bea'))
  await denied('a new name that keeps the old one', claim(uid, 'Ada'))
  await denied('a name in use, given up', deleteDoc(nameDoc('bea')))
  await denied("another player's name, freed", deleteDoc(nameDoc('zoe r.')))
  await allowed('a new name that frees the old one', claim(uid, 'Ada', 'bea'))
  await denied("another player's times, read", getDoc(player(other)))
  await denied("another player's times, written", setDoc(player(other), record({ name: 'Zoe R.', best: 20_000, times: [20_000] })))
  await denied("another player's recording", setDoc(ghost, recording(other)))
  await denied('a time under another name', setDoc(player(uid), record({ name: 'Zoe R.' })))
  for (const [name, over] of Object.entries({
    'a best below 5 s': { best: 4_999, times: [4_999] },
    'a best above 1 h': { best: 3_600_001, times: [3_600_001] },
    'a fractional best': { best: 30_000.5, times: [30_000.5] },
    'a best that is not the first time': { best: 20_000 },
    'no times': { times: [] },
    'eleven times': { times: Array(11).fill(30_000) },
    'a client-made date': { at: new Date(0) },
    'an extra field': { extra: 1 },
  })) await denied(name, setDoc(player(uid), record(over)))
  await denied('a board with a bad name', setDoc(player(uid, 'gravityMaps/Some Map'), record()))
  await denied('a recording without times', setDoc(ghost, recording(uid)))
  const both = (over = {}) => writeBatch(db).set(player(uid), record()).set(ghost, recording(uid, over)).commit()
  await denied('a larger recording', both({ data: 'A'.repeat(64_004) }))
  await denied('a recording that is not base64', both({ data: 'a b' }))
  await denied('a recording of another time', both({ ms: 41_000 }))
  await denied('a recording with an extra field', both({ extra: 1 }))
  await allowed('ten times and a recording at the largest size', writeBatch(db).set(player(uid), record({ times: Array(10).fill(30_000) })).set(ghost, recording(uid, { data: 'A'.repeat(64_000) })).commit())
  await allowed('own times, read', getDoc(player(uid)))
  await denied('a slower best than before', setDoc(player(uid), record({ best: 31_000, times: [31_000] })))
  await allowed('a faster best', setDoc(player(uid), record({ best: 29_000, times: [29_000, 30_000] })))
  await allowed('a faster recording over the old one', setDoc(ghost, recording(uid, { data: 'BBBB', ms: 29_000 })))
  await denied('a recording as fast as the old one', setDoc(ghost, recording(uid, { ms: 29_000 })))
  await denied('a second recording on the board', setDoc(doc(db, `${board}/gravityGhosts/${uid}`), recording(uid, { ms: 29_000 })))
  await denied('the recording, deleted', deleteDoc(ghost))
  // A board whose recording nobody beats below.
  const held = doc(db, 'gravityMaps/held-1/gravityGhosts/best')
  await writeBatch(db).set(player(uid, 'gravityMaps/held-1'), record({ best: 10_000, times: [10_000] })).set(held, recording(uid, { data: 'HELD', ms: 10_000 })).commit()
  await allowed('a best of exactly 5 s', setDoc(player(uid), record({ best: 5_000, times: [5_000, 29_000] })))
  await denied('own times, deleted', deleteDoc(player(uid)))
  await signOut(auth)
  await allowed('the top ten without an account', top(10))
  await allowed('a recording without an account', getDoc(ghost))
  await denied('a longer list', top(11))
  await denied('a list without a limit', getDocs(collection(db, `${board}/gravityPlayers`)))
  await denied('a name without an account, read', getDoc(nameDoc('ada')))
  await denied('the list of recordings', getDocs(query(collection(db, `${board}/gravityGhosts`), limit(1))))
  await denied('the board from before accounts', addDoc(collection(db, 'gravityRuns'), { name: 'Ada', ms: 30_000, at: serverTimestamp() }))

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
  await page.mouse.move(700, 420)
  await page.mouse.move(640, 400)
  await sleep(300)
  check('looking around does not start the clock', (await page.locator('.time').innerText()) === '0:00.000')
  await page.keyboard.press('KeyC')
  await sleep(300)
  check('a slide key alone starts it', (await page.locator('.time').innerText()) !== '0:00.000')
  await page.keyboard.press('Space')
  await sleep(120)
  let tapSeen = false
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(0, -100)
    await sleep(40)
    tapSeen ||= (await page.locator('.mode').innerText()) === 'Tap strafe'
  }
  check('scrolling up in the air is a tap strafe', tapSeen)
  await sleep(3_000)
  check('playing with the ghost off contacts no Firestore', contacted === 0, String(contacted))
  await page.keyboard.down('KeyW')
  await page.getByRole('heading', { name: /^Finished in 0:0\d\.\d{3}$/ }).waitFor({ timeout: 10_000 })
  await page.keyboard.up('KeyW')
  check('the finish frees the mouse', await page.evaluate(() => document.pointerLockElement === null))
  check('a signed-out player cannot save', (await page.getByRole('button', { name: 'Save my time' }).count()) === 0)
  await page.getByRole('button', { name: 'Sign in and save' }).click()
  await page.getByRole('button', { name: 'Create an account' }).click()
  await page.getByLabel('Email').fill('wade@example.test')
  await shot(page, 'gravity-signin.png')
  await page.getByLabel('Password').fill('password')
  await page.getByRole('button', { name: 'Create account' }).click()
  // The finished run is still there. Letters that are also game keys must reach the name field.
  await page.getByLabel('Choose a name to save this time').pressSequentially('ada')
  await page.getByRole('button', { name: 'Use this name' }).click()
  await page.getByText('Another player has that name.').waitFor({ timeout: 10_000 })
  await shot(page, 'gravity-name.png')
  await page.locator('#runner').fill('Wade')
  await page.getByRole('button', { name: 'Use this name' }).click()
  await page.getByText('Saved. This is your best time on this map.').waitFor({ timeout: 10_000 })
  check('the run is saved by itself once there is a name', true)
  const rows = async (list) => (await page.locator(list).allInnerTexts()).map((t) => t.replace(/\s+/g, ' '))
  await page.locator('.board .own li').first().waitFor({ timeout: 10_000 })
  const first = await rows('.board ol:not(.own) li')
  check('the board lists only this map', first.length === 1 && first[0].startsWith('Wade '), JSON.stringify(first))

  // More runs by the same account, through the page's own module: ten are kept, one row is shown.
  const places = await page.evaluate(async () => {
    const cloud = await import('/src/gravity/leaderboard.ts')
    const uid = await new Promise((done) => cloud.onUser((u) => u && done(u.uid)))
    const out = []
    for (const ms of [60_000, 50_000, 61_000, 62_000, 63_000, 64_000, 65_000, 66_000, 67_000, 70_000, 55_000]) out.push(await cloud.saveRun('last-step-1', uid, ms, null))
    return out
  })
  const kept = await page.evaluate(async () => {
    const cloud = await import('/src/gravity/leaderboard.ts')
    const uid = await new Promise((done) => cloud.onUser((u) => u && done(u.uid)))
    for (const [ms, data] of [[30_000, 'AAAA'], [20_000, 'BBBB'], [25_000, 'CCCC']]) await cloud.saveRun('other-1', uid, ms, data)
    await cloud.saveRun('held-1', uid, 20_000, 'DDDD')
    return [await cloud.bestGhost('other-1'), await cloud.bestGhost('held-1')].map((g) => `${g.data} ${g.entry.ms}`)
  })
  check('only the best recording of a map is kept, whoever ran it', JSON.stringify(kept) === JSON.stringify(['BBBB 20000', 'HELD 10000']), JSON.stringify(kept))
  check('each run gets its place, and an eleventh slower one is not kept', JSON.stringify(places) === JSON.stringify([2, 2, 4, 5, 6, 7, 8, 9, 10, null, 3]), JSON.stringify(places))
  await page.getByRole('button', { name: 'Back to menu' }).click()
  await page.getByRole('button', { name: 'Leaderboard' }).click()
  await page.locator('.board .own li').nth(9).waitFor({ timeout: 10_000 })
  const own = await rows('.board .own li')
  check('the ten best are kept, fastest first', own.length === 10 && own[0].startsWith('0:0') && own[1] === '0:50.000' && own[9] === '1:06.000', JSON.stringify(own))
  check('the player has one row on the board', (await rows('.board ol:not(.own) li')).length === 1)
  await page.getByRole('button', { name: 'Change name' }).click()
  await page.getByLabel('Your new name').fill('Wade R')
  await page.getByRole('button', { name: 'Use this name' }).click()
  await page.locator('.board ol:not(.own) li', { hasText: 'Wade R' }).waitFor({ timeout: 10_000 })
  check('a new name shows on the board', (await rows('.board ol:not(.own) li')).length === 1)
  await shot(page, 'gravity-board.png')
  await page.getByRole('button', { name: 'Back to menu' }).click()
  await page.getByRole('button', { name: 'Play in this window' }).click()
  await sleep(500)
  check('a new run starts a fresh clock', (await page.locator('.time').innerText()) === '0:00.000' && (await page.locator('.sheet').count()) === 0)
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
  check('the ghost is the fastest recorded run of this map', /^Ghost: Wade R, 0:0\d\.\d{3}$/.test(await page.locator('.clock p').nth(1).innerText()))
  await page.keyboard.press('KeyA')
  await sleep(12_000)
  await shot(page, 'gravity-ghost.png')
  await page.keyboard.down('KeyW')
  await page.getByText(/^Saved/).waitFor({ timeout: 10_000 })
  await page.keyboard.up('KeyW')
  check('a later run is saved without a click', (await rows('.board .own li')).filter((t) => /^0:[01]/.test(t)).length === 2, JSON.stringify(await rows('.board .own li')))
  await page.getByRole('button', { name: 'Back to menu' }).click()
  await page.getByRole('button', { name: 'Leaderboard' }).click()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.getByRole('button', { name: 'Sign in', exact: true }).waitFor({ timeout: 10_000 })
  check('signed out, the board stays and the own times go', (await rows('.board ol:not(.own) li')).length === 1 && (await page.locator('.board .own').count()) === 0)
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
