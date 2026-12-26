// W-AC-17: Tillwick accounts in a real browser (installed Edge) against the Firebase emulators.
// Run: node playtest/farm-accounts.mjs [--headed]. Starts the emulators, two Vite dev servers (one with the provider's
// ports closed) and a farm server with accounts. Throwaway accounts exist only in the emulator.
//   S1  guest farm -> sign up -> copy to account -> play, plant, spend gold -> new context: same date, gold, plots, bag;
//       farm.save and farm.playerKey of the first browser unchanged.
//   S2  two accounts in one co-op world, both change their bags, both leave, the farm server restarts, the non-owner reopens.
//   S3  two members press "Open <world>" at the same moment: one room.
//   S4  two contexts of one account play one solo world: the second write shows the conflict dialog; picking works.
//   S5  provider ports closed: a guest still plays; signed-out pages make no provider request before "Sign in".
//       Then the owner leaves the world: it goes on for the member, and the owner can still make a new one.
//   S7  the answer to "Create world" is lost and the player presses it again: one world, not two.
//   S6  delete one world: document gone, other world kept. Delete the account: signed out, documents and user gone.
// Screenshots of S1-S4: playtest/out/farm-accounts/.
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import path from 'node:path'
import { initializeApp as initAdmin, deleteApp as deleteAdmin } from 'firebase-admin/app'
import { getAuth as getAdminAuth } from 'firebase-admin/auth'
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore'
import { startEmulators } from './farm-emulators.mjs'
import { createChecks, createWithDefaults, dialog, face, farm, freePort, launchEdge, press, ROOT, shotTo, shutdown, sleep, startViteDev, waitOverlay, waitUntil, walkTo } from './farm-helpers.mjs'
import { startAndWait } from './lib.mjs'

const FOLDER = 'farm-accounts'
const { check, failed } = createChecks()
const errors = []
const shots = []
const shot = async (page, name) => shots.push(await shotTo(page, FOLDER, name))
const plotKey = (x, y) => String(y * 96 + x)
const creds = (label) => ({ email: `${label}-${randomBytes(4).toString('hex')}@example.test`, password: randomBytes(10).toString('hex') })
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const PROVIDER_REQUEST = /firebase|identitytoolkit|securetoken|firestore|googleapis|gstatic\.com\/firebasejs/i

// ---- Page helpers ----
async function openPage(browser, base, label, { requests = null } = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  const page = await context.newPage()
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`[${label}] console.error: ${msg.text()}`)
  })
  page.on('pageerror', (error) => errors.push(`[${label}] pageerror: ${error.message}`))
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`[${label}] HTTP ${r.status()} ${r.request().method()} ${r.url()}`) })
  if (requests !== null) page.on('request', (r) => requests.push(r.url()))
  await page.goto(`${base}/farm/`)
  await page.getByRole('heading', { name: 'Tillwick' }).waitFor({ timeout: 20_000 })
  await waitUntil(() => page.evaluate(() => window.__farm !== undefined), { what: `dev handle ${label}` })
  return { context, page }
}

const accountButton = (page) => page.getByRole('button', { name: /^Account: / })
const uploadDialog = (page) => page.getByRole('dialog', { name: 'Copy this farm to your account?' })

/** Sign up or sign in through the dialog; resolves when the signed-in menu shows. */
async function signIn(page, account, { create }) {
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  const sheet = page.getByRole('dialog')
  await sheet.waitFor({ timeout: 20_000 })
  if (create) await sheet.getByRole('button', { name: 'Create an account' }).click()
  await sheet.getByLabel('Email').fill(account.email)
  await sheet.getByLabel('Password', { exact: true }).fill(account.password)
  await sheet.locator('form').getByRole('button', { name: create ? 'Create account' : 'Sign in', exact: true }).click()
  await accountButton(page).waitFor({ timeout: 30_000 })
}

const worldButton = (page, verb, name) => page.getByRole('button', { name: `${verb} ${name}`, exact: true })

/** Wait for a world button of the list; "Try again" and a reload are the player's own fallbacks. */
async function waitWorld(page, verb, name) {
  const btn = worldButton(page, verb, name)
  try {
    await btn.waitFor({ timeout: 20_000 })
  } catch {
    await page.reload()
    await accountButton(page).waitFor({ timeout: 30_000 })
    await btn.waitFor({ timeout: 20_000 })
  }
  return btn
}

/** Pick Relaxed in the open World settings sheet (almanac.md rule 14.8b). */
const pickRelaxed = (page) => dialog(page).getByText('Relaxed', { exact: true }).click()
async function checkRelaxed(page, what) {
  const s = await farm(page, 'state')
  const want = { dayMinutes: 12, seasonDays: 14, weather: 'gentle', orders: 'easy', energy: 150, recap: 'full', moveSpeed: 'brisk', rarity: 'lucky' }
  check(`AL-AC-38 ${what}: the new world has the Relaxed settings and 500 gold`, Object.keys(want).every((k) => s.settings[k] === want[k]) && s.gold === 500, JSON.stringify({ gold: s.gold, ...s.settings }))
}

const toPlay = (page, what) => waitUntil(async () => (await farm(page, 'screen')) === 'play' && (await farm(page, 'player')) !== null, { timeoutMs: 45_000, what })
const localId = async (page) => (await farm(page, 'status'))?.players.find((p) => p.isLocal)?.id ?? (await farm(page, 'player'))?.id

async function snapshot(page, playerId) {
  const s = await farm(page, 'state')
  return JSON.parse(JSON.stringify({ year: s.year, season: s.season, day: s.day, gold: s.gold, plots: s.plots, bag: s.players[playerId]?.inventory ?? null }))
}

// A key lands a slow frame late on a loaded machine: a co-op walk can run one tile past (the server applies a stop when it
// arrives, sync.md rule 13.1) and a tap to turn can step. Then walk back, as a player would: a one-tile walk has a whole step.
async function standAt(page, tx, ty, dir) {
  for (let tries = 1; ; tries += 1) {
    try {
      await walkTo(page, tx, ty)
      return await face(page, dir)
    } catch (error) {
      if (tries === 3 || !/ended on tile|moved the player/.test(error.message)) throw error
      console.log(`info: ${error.message}; walking back`)
    }
  }
}

async function plantAt(page, tx, ty) {
  await standAt(page, tx, ty, 'down')
  await press(page, 'Digit1')
  await press(page, 'Space')
  await press(page, 'Digit3')
  await press(page, 'Space')
  await press(page, 'Digit2')
  await press(page, 'Space')
}

async function buySeed(page) {
  const clock = await farm(page, 'clock')
  if (clock.dayMinute < 541) {
    await page.evaluate(() => window.__farm.setTimeScale(100))
    try {
      await waitUntil(async () => (await farm(page, 'clock')).dayMinute >= 541, { timeoutMs: 20_000, everyMs: 20, what: 'shop hours' })
    } finally {
      await page.evaluate(() => window.__farm.setTimeScale(1))
    }
  }
  await standAt(page, 14, 4, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'shop')
  const before = (await farm(page, 'state')).gold
  // The shop is "Farm supplies" (clearing.md rule 10.6): it opens on the first seed, and its ticket has the one button.
  await dialog(page).getByRole('button', { name: /^Buy 1 for \d+$/ }).click()
  await waitUntil(async () => (await farm(page, 'state')).gold < before, { timeoutMs: 5000, what: 'gold spent' })
  await press(page, 'Escape')
  await waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'shop closed' })
}

async function sleepDay(page) {
  await standAt(page, 5, 5, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'sleep')
  await dialog(page).getByRole('button', { name: 'Sleep' }).click()
  await waitOverlay(page, 'summary', 20_000)
  await sleep(700)
  await dialog(page).getByRole('button', { name: /^Start (Spring|Summer|Autumn|Winter) \d+$/ }).click()
  await waitUntil(async () => (await farm(page, 'overlay')) === null, { what: 'summary closed' })
}

/** Pause and read what the sheet says; the caller then presses the quit button. */
async function pause(page) {
  await press(page, 'Escape')
  await waitOverlay(page, 'pause')
}
async function saveAndQuit(page) {
  await dialog(page).getByRole('button', { name: 'Save and quit' }).click()
  await waitUntil(async () => (await farm(page, 'screen')) === 'menu', { timeoutMs: 20_000, what: 'back at the menu' })
}
async function leaveCoop(page) {
  await pause(page)
  await dialog(page).getByRole('button', { name: 'Leave farm' }).click()
  await waitUntil(async () => (await farm(page, 'screen')) === 'menu', { timeoutMs: 20_000, what: 'back at the menu' })
}
const ls = (page, key) => page.evaluate((k) => localStorage.getItem(k), key)

// ---- Servers ----
const emu = await startEmulators()
const farmPort = await freePort()
const vitePort = await freePort()
const closedVitePort = await freePort()
const closedA = await freePort() // nothing ever listens on these two
const closedB = await freePort()
const startServer = () => startAndWait([path.join(ROOT, 'farm-server', 'src', 'index.ts')], { PORT: String(farmPort), ...emu.env }, 'farm-server', farmPort)
const firebaseEnv = (auth, store) => ({
  VITE_FARM_URL: `http://localhost:${farmPort}`,
  VITE_FIREBASE_API_KEY: 'demo',
  VITE_FIREBASE_AUTH_DOMAIN: 'localhost',
  VITE_FIREBASE_PROJECT_ID: emu.projectId,
  VITE_FIREBASE_EMULATORS: `${auth},${store}`,
})
let vite = null
let viteClosed = null
let server = null
let browser = null
let adminApp = null
let crashed = false
try {
  process.env.FIRESTORE_EMULATOR_HOST = emu.env.FIRESTORE_EMULATOR_HOST
  process.env.FIREBASE_AUTH_EMULATOR_HOST = emu.env.FIREBASE_AUTH_EMULATOR_HOST
  adminApp = initAdmin({ projectId: emu.projectId }, 'play-admin')
  const adminDb = getAdminFirestore(adminApp)
  const adminAuth = getAdminAuth(adminApp)
  const uidOf = async (email) => (await adminAuth.getUserByEmail(email)).uid
  const worldsOf = async (uid) => (await adminDb.collection('worlds').where('memberUids', 'array-contains', uid).get()).docs

  server = await startServer()
  vite = await startViteDev(vitePort, firebaseEnv(emu.authPort, emu.firestorePort))
  browser = await launchEdge()
  const base = `http://localhost:${vitePort}`

  // Warm-up: the first press on Sign in makes Vite optimise the provider SDK; do it once before the real runs.
  {
    const warm = await openPage(browser, base, 'warm-up')
    await warm.page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await warm.page.getByRole('dialog').waitFor({ timeout: 60_000 })
    await sleep(1500)
    await warm.context.close()
  }

  // ======================= S1 =======================
  async function s1() {
    const account = creds('alice')
    const requests = []
    const guest = await openPage(browser, base, 'S1-guest', { requests })
    const g = guest.page
    await sleep(1500)
    check('S5/S1: a signed-out page made no provider request before "Sign in" was pressed', !requests.some((u) => PROVIDER_REQUEST.test(u)), requests.filter((u) => PROVIDER_REQUEST.test(u)).slice(0, 3).join(' | '))
    await g.getByRole('button', { name: 'New farm' }).click()
    await createWithDefaults(g)
    await toPlay(g, 'S1 guest in play')
    const guestId = await localId(g)
    await plantAt(g, 5, 5)
    await buySeed(g)
    await pause(g)
    const guestSnap = await snapshot(g, guestId)
    check('S1: the guest farm has progress (a planted plot, gold spent)', Object.keys(guestSnap.plots).length > 0 && guestSnap.gold < 150, `gold ${guestSnap.gold}`)
    await saveAndQuit(g)
    const keyBefore = await ls(g, 'farm.playerKey')
    const saveBefore = await ls(g, 'farm.save')
    check('S1: the guest browser holds farm.save and farm.playerKey', Boolean(keyBefore) && Boolean(saveBefore))
    await shot(g, 's1-guest-menu')

    await signIn(g, account, { create: true })
    await uploadDialog(g).waitFor({ timeout: 15_000 })
    check('S1: the "Copy this farm to your account?" dialog opens by itself after sign-up', true)
    await shot(g, 's1-upload-dialog')
    await uploadDialog(g).getByRole('button', { name: 'Copy to my account' }).click()
    await uploadDialog(g).waitFor({ state: 'hidden', timeout: 30_000 })
    const playBtn = g.getByRole('button', { name: /^Play / }).first()
    await playBtn.waitFor({ timeout: 30_000 })
    const worldName = (await playBtn.getAttribute('aria-label')).replace(/^Play /, '')
    check('S1: the copy is a new solo world in "My worlds"', worldName.length > 0, worldName)
    check('S1: farm.save and farm.playerKey are unchanged by the upload', (await ls(g, 'farm.playerKey')) === keyBefore && (await ls(g, 'farm.save')) === saveBefore)
    await shot(g, 's1-worlds-after-copy')

    await playBtn.click()
    await toPlay(g, 'S1 account world in play')
    const accId = await localId(g)
    const opened = await snapshot(g, accId)
    check('S1: the copied world opens with the guest date, gold, plots and bag', opened.day === guestSnap.day && opened.season === guestSnap.season && opened.gold === guestSnap.gold && same(opened.plots, guestSnap.plots) && same(opened.bag, guestSnap.bag), `${JSON.stringify(opened).slice(0, 150)} VS ${JSON.stringify(guestSnap).slice(0, 150)}`)
    check('S1: the account player id differs from the browser key', accId !== guestId)
    await plantAt(g, 8, 5)
    await buySeed(g)
    await sleepDay(g)
    await pause(g)
    const before = await snapshot(g, accId)
    check('S1: after play the date moved on and gold was spent', before.day === guestSnap.day + 1 && before.gold < guestSnap.gold, `day ${before.day}, gold ${before.gold}`)
    const cloudLine = await dialog(g).innerText()
    await saveAndQuit(g)
    check('S1: the pause sheet spoke of the cloud', /cloud/i.test(cloudLine), cloudLine.replace(/\n/g, ' | ').slice(-120))
    check('S1: farm.save and farm.playerKey are still unchanged after account play', (await ls(g, 'farm.playerKey')) === keyBefore && (await ls(g, 'farm.save')) === saveBefore)
    const uid = await uidOf(account.email)
    const docs = await worldsOf(uid)
    check('S1: the world is in the cloud (one solo world of this account)', docs.length === 1 && docs[0].data().kind === 'solo', `${docs.length} docs`)
    await guest.context.close()

    const fresh = await openPage(browser, base, 'S1-new-context')
    const f = fresh.page
    await signIn(f, account, { create: false })
    check('S1: a fresh browser context has no farm.save', (await ls(f, 'farm.save')) === null)
    await shot(f, 's1-new-context-menu')
    await (await waitWorld(f, 'Play', worldName)).click()
    await toPlay(f, 'S1 new context in play')
    const accId2 = await localId(f)
    const after = await snapshot(f, accId2)
    check('S1: the account keeps its player id in a new browser', accId2 === accId)
    check('S1: a new context shows the same date, gold, plots and bag', same(before, after), `${JSON.stringify(before).slice(0, 160)} VS ${JSON.stringify(after).slice(0, 160)}`)
    await shot(f, 's1-new-context-play')
    await fresh.context.close()
  }

  // ======================= S2 + S3 =======================
  async function s23() {
    const accA = creds('dora')
    const accB = creds('eli')
    const A = await openPage(browser, base, 'S2-owner')
    const B = await openPage(browser, base, 'S2-member')
    const a = A.page
    const b = B.page
    await signIn(a, accA, { create: true })
    await signIn(b, accB, { create: true })
    await a.getByRole('button', { name: 'Co-op' }).click()
    await a.getByLabel('Your name').fill('Ada')
    await a.getByLabel('World name').fill('Shared')
    await a.getByLabel('World name').press('Enter')
    await dialog(a).waitFor({ timeout: 5000 }).catch(() => {})
    await sleep(500)
    const unseen = (await dialog(a).count()) === 0
    check('S2: Enter in "World name" opens the sheet and does not also press Create world', !unseen, `screen ${await farm(a, 'screen')}`)
    if (!unseen) {
      await pickRelaxed(a)
      await createWithDefaults(a, 'Create world')
    }
    await toPlay(a, 'S2 owner in play')
    await checkRelaxed(a, 'Host a new world')
    const code = await waitUntil(async () => (await farm(a, 'status'))?.roomCode, { what: 'S2 room code' })
    await b.getByRole('button', { name: 'Co-op' }).click()
    await b.getByLabel('Your name').fill('Bo')
    await b.getByLabel('Room code').fill(code)
    await b.getByRole('button', { name: 'Join', exact: true }).click()
    await toPlay(b, 'S2 member in play')
    await waitUntil(async () => (await farm(a, 'status')).players.length === 2 && (await farm(b, 'status')).players.length === 2, { what: 'S2 both see two players' })
    const idOwner = await localId(a)
    const idMember = await localId(b)
    check('S2: two account player ids, tagged', idOwner !== idMember && /^.{12}a.{3}f/.test(idOwner) && /^.{12}a.{3}f/.test(idMember), `${idOwner} / ${idMember}`)
    const bagOwner0 = (await snapshot(a, idOwner)).bag
    const bagMember0 = (await snapshot(b, idMember)).bag
    await plantAt(a, 5, 5)
    await plantAt(b, 9, 5)
    await waitUntil(async () => {
      const s = await farm(a, 'state')
      return !same(s.players[idOwner]?.inventory, bagOwner0) && !same(s.players[idMember]?.inventory, bagMember0)
    }, { timeoutMs: 10_000, what: 'S2 both bags changed on the host page' })
    await sleep(500)
    const world = await snapshot(a, idOwner)
    const bagOwner = world.bag
    const bagMember = (await farm(a, 'state')).players[idMember].inventory
    check('S2: both players changed their bags (seed used)', !same(bagOwner, bagOwner0) && !same(bagMember, bagMember0))
    await shot(a, 's2-owner-playing')
    await shot(b, 's2-member-playing')
    await leaveCoop(b)
    await leaveCoop(a)
    await shot(a, 's2-owner-menu')
    // The closing room writes its last save and ends its lease; wait for that in the cloud, then restart the server.
    const uidA = await uidOf(accA.email)
    const uidB = await uidOf(accB.email)
    const settled = await waitUntil(async () => {
      const docs = await worldsOf(uidA)
      const d = docs[0]?.data()
      return d !== undefined && d.live === null && d.memberUids.length === 2 ? d : null
    }, { timeoutMs: 20_000, everyMs: 300, what: 'S2 room closed and saved' })
    check('S2: the world is a co-op world with both members after the room closed', settled.kind === 'coop' && settled.memberUids.includes(uidB))
    await server.stop()
    server = await startServer()
    check('S2: the farm server process was restarted', true)

    // Non-owner reopens (S2). The owner's page stays at the menu.
    await (await waitWorld(b, 'Open', 'Shared')).click()
    await toPlay(b, 'S2 non-owner reopened')
    const idMember2 = await localId(b)
    const again = await snapshot(b, idMember2)
    const ownerBagSeen = (await farm(b, 'state')).players[idOwner]?.inventory ?? null
    check('S2: the non-owner reopens the world on the restarted server', (await farm(b, 'mode')) === 'coop' && idMember2 === idMember)
    check('S2: date, gold and plots are intact', again.day === world.day && again.season === world.season && again.gold === world.gold && same(again.plots, world.plots))
    check('S2: the non-owner bag is intact', same(again.bag, bagMember))
    check('S2: the owner is absent, so the reopened state has no live record of them yet (their bag is checked in S3)', ownerBagSeen === null)
    await shot(b, 's2-member-reopened')

    // S3: both open at the same moment.
    await leaveCoop(b)
    const openA = await waitWorld(a, 'Open', 'Shared')
    const openB = await waitWorld(b, 'Open', 'Shared')
    await Promise.all([openA.click(), openB.click()])
    await Promise.all([toPlay(a, 'S3 owner in play'), toPlay(b, 'S3 member in play')])
    await waitUntil(async () => (await farm(a, 'status'))?.roomCode && (await farm(b, 'status'))?.roomCode, { what: 'S3 room codes' })
    const codeA = (await farm(a, 'status')).roomCode
    const codeB = (await farm(b, 'status')).roomCode
    check('S3: both members opened at once and share one room code', codeA === codeB, `${codeA} / ${codeB}`)
    await waitUntil(async () => (await farm(a, 'status')).players.length === 2 && (await farm(b, 'status')).players.length === 2, { timeoutMs: 20_000, what: 'S3 two players in the room' })
    check('S3: both see two players in that room', true)
    const ownerBagS3 = (await farm(a, 'state')).players[idOwner]?.inventory ?? null
    const memberBagS3 = (await farm(a, 'state')).players[idMember]?.inventory ?? null
    check('S3: after the restart and the owner rejoining, the owner bag is intact', same(ownerBagS3, bagOwner), `${JSON.stringify(ownerBagS3)?.slice(0, 200)} VS ${JSON.stringify(bagOwner)?.slice(0, 200)}`)
    check('S3: and the member bag is still intact', same(memberBagS3, bagMember))
    await shot(a, 's3-owner')
    await shot(b, 's3-member')

    // The owner leaves the shared world while the member plays it; its slot stays taken but unreadable for the owner.
    await leaveCoop(a)
    const leave = await waitWorld(a, 'Leave', 'Shared')
    await shot(a, 's3-menu-with-leave')
    await leave.click()
    await shot(a, 's3-leave-sheet')
    await dialog(a).getByRole('button', { name: 'Leave world' }).click()
    await a.getByText('You left Shared.').waitFor({ timeout: 30_000 })
    check('S3: the world left the owner\'s list', (await worldButton(a, 'Open', 'Shared').count()) === 0)
    const left = (await worldsOf(uidB))[0]?.data()
    check('S3: the member now owns the world alone and plays on', left?.ownerUid === uidB && left.memberUids.length === 1 && (await farm(b, 'screen')) === 'play')
    await a.getByRole('button', { name: 'New world' }).click()
    await a.getByLabel('World name').fill('After')
    await a.getByRole('button', { name: 'Create world' }).click()
    await toPlay(a, 'S3 former owner in a new world')
    // Expected (accounts.md, Known limits): the rules refuse the former owner a look at the slot of the world they left.
    const refused = errors.filter((e) => e.startsWith('[S2-owner]') && / 403 /.test(e))
    check('S3: the only refusal is the one read of the left world\'s slot', refused.length === 2 && refused.some((e) => /documents:batchGet/.test(e)), refused.join(' | '))
    for (const e of refused) errors.splice(errors.indexOf(e), 1)
    check('S3: the former owner can still make a world', (await worldsOf(uidA)).length === 1)
    await A.context.close()
    await B.context.close()
  }

  await Promise.all([s1(), s23()])

  // ======================= S4 =======================
  async function s4() {
    const account = creds('cleo')
    const setup = await openPage(browser, base, 'S4-setup')
    await signIn(setup.page, account, { create: true })
    await setup.page.getByRole('button', { name: 'New world' }).click()
    await setup.page.getByLabel('World name').fill('Duel')
    await setup.page.getByRole('button', { name: 'Create world' }).click()
    await toPlay(setup.page, 'S4 setup in play')
    await pause(setup.page)
    await saveAndQuit(setup.page)
    await setup.context.close()

    const X = await openPage(browser, base, 'S4-X')
    const Y = await openPage(browser, base, 'S4-Y')
    await Promise.all([signIn(X.page, account, { create: false }), signIn(Y.page, account, { create: false })])
    await (await waitWorld(X.page, 'Play', 'Duel')).click()
    await (await waitWorld(Y.page, 'Play', 'Duel')).click()
    await Promise.all([toPlay(X.page, 'S4 X in play'), toPlay(Y.page, 'S4 Y in play')])
    await plantAt(X.page, 8, 5)
    await sleepDay(X.page)
    await pause(X.page)
    const xSnap = await snapshot(X.page, await localId(X.page))
    await saveAndQuit(X.page)
    check('S4: X moved the cloud copy on (day 2, a planted plot)', xSnap.day === 2 && xSnap.plots[plotKey(8, 6)] !== undefined)
    await plantAt(Y.page, 5, 5)
    await pause(Y.page)
    const sheet = Y.page.getByRole('dialog', { name: 'Two copies of this world' })
    // The conflict sheet may replace the pause sheet at any moment, also under this click; then there is nothing to press.
    await dialog(Y.page)
      .getByRole('button', { name: 'Save and quit' })
      .click({ timeout: 5_000 })
      .catch(async (err) => {
        if ((await sheet.count()) === 0) throw err
      })
    // The dialog may come over play, or at the next open of the world; both are the spec (ui.md rule 16.5).
    const outcome = await waitUntil(async () => {
      if ((await sheet.count()) > 0) return 'dialog'
      if ((await farm(Y.page, 'screen')) === 'menu') return 'menu'
      return null
    }, { timeoutMs: 30_000, what: 'S4 conflict dialog or menu' })
    if (outcome === 'menu') {
      await worldButton(Y.page, 'Play', 'Duel').click()
      await sheet.waitFor({ timeout: 30_000 })
    }
    const text = await sheet.innerText()
    check('S4: the conflict dialog shows both copies with their dates', /This device/.test(text) && /Cloud/.test(text) && /Spring 1/.test(text) && /Spring 2/.test(text), text.replace(/\n/g, ' | ').slice(0, 220))
    check('S4: it offers both picks', (await sheet.getByRole('button', { name: "Keep this device's copy" }).count()) === 1 && (await sheet.getByRole('button', { name: 'Use the cloud copy' }).count()) === 1)
    await shot(Y.page, 's4-conflict-dialog')
    await sleep(900) // clicks are ignored for the first 600 ms over play
    await sheet.getByRole('button', { name: 'Use the cloud copy' }).click()
    await sheet.waitFor({ state: 'hidden', timeout: 30_000 })
    await toPlay(Y.page, 'S4 Y plays on after picking')
    const ySnap = await snapshot(Y.page, await localId(Y.page))
    check('S4: after "Use the cloud copy" Y has the cloud state (day 2, X plot, not its own)', ySnap.day === 2 && ySnap.plots[plotKey(8, 6)] !== undefined && ySnap.plots[plotKey(5, 6)] === undefined, JSON.stringify({ day: ySnap.day, plots: Object.keys(ySnap.plots) }))
    const keys = await Y.page.evaluate(() => Object.keys(localStorage).filter((k) => k.endsWith('.backup') && k.startsWith('farm.world.')))
    check('S4: the other copy is kept as a backup in this browser', keys.length === 1, keys.join(','))
    await shot(Y.page, 's4-after-pick')
    await X.context.close()
    await Y.context.close()
  }

  // ======================= S7 =======================
  async function s7() {
    const account = creds('gus')
    const { context, page } = await openPage(browser, base, 'S7-lost')
    await signIn(page, account, { create: true })
    const uid = await uidOf(account.email)
    const store = new RegExp(`:${emu.firestorePort}/`)
    let landed = false
    await page.route(store, async (route) => {
      // The create reaches the cloud; its answer, and everything after it, does not come back.
      if (!landed && /:commit/.test(route.request().url())) {
        landed = true
        await route.fetch()
      } else if (!landed) return route.continue()
      await route.abort()
    })
    await page.getByRole('button', { name: 'New world' }).click()
    await page.getByLabel('World name').fill('Once')
    await page.getByRole('button', { name: 'Create world' }).click()
    await dialog(page).getByRole('alert').waitFor({ timeout: 40_000 })
    check('S7: the world was made although its answer was lost', landed && (await worldsOf(uid)).length === 1, `landed ${landed}`)
    await page.unroute(store)
    await page.getByRole('button', { name: 'Create world' }).click()
    await toPlay(page, 'S7 in play after the retry')
    check('S7: pressing Create world again opens that world and makes no second one', (await worldsOf(uid)).length === 1, `${(await worldsOf(uid)).length} worlds`)
    await context.close()
    // The aborted requests are logged by the browser; anything else still counts.
    for (const e of errors.filter((t) => t.startsWith('[S7-lost]') && /net::ERR_FAILED|RPC_ERROR HTTP error has no status/.test(t))) errors.splice(errors.indexOf(e), 1)
  }

  // ======================= S6 =======================
  async function s6() {
    const account = creds('fay')
    const { context, page } = await openPage(browser, base, 'S6')
    await signIn(page, account, { create: true })
    const key = await ls(page, 'farm.playerKey')
    await page.getByRole('button', { name: 'New world' }).click()
    await page.getByLabel('World name').fill('Gone')
    await pickRelaxed(page)
    await page.getByRole('button', { name: 'Create world' }).click()
    await toPlay(page, 'S6 in play')
    await checkRelaxed(page, 'New world')
    await pause(page)
    await saveAndQuit(page)
    const uid = await uidOf(account.email)
    check('S6: the account owns a world document before deletion', (await worldsOf(uid)).length === 1)
    await page.getByRole('button', { name: 'New world' }).click()
    await page.getByLabel('World name').fill('Mistake')
    await page.getByRole('button', { name: 'Create world' }).click()
    await toPlay(page, 'S6 second world in play')
    await pause(page)
    await saveAndQuit(page)
    await (await waitWorld(page, 'Delete', 'Mistake')).click()
    await shot(page, 's6-delete-sheet')
    check('S6: the delete sheet opens with focus on Cancel', (await page.evaluate(() => document.activeElement?.textContent)) === 'Cancel')
    await dialog(page).getByRole('button', { name: 'Delete world' }).click()
    await page.getByText('Mistake was deleted.').waitFor({ timeout: 30_000 })
    const kept = await worldsOf(uid)
    check('S6: only that world is gone, in the cloud and in the browser', kept.length === 1 && kept[0].data().name === 'Gone' && (await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('farm.world.')))).length === 1)
    await page.setViewportSize({ width: 700, height: 700 })
    await shot(page, 's6-after-world-delete-narrow')
    await accountButton(page).click()
    await dialog(page).getByRole('button', { name: 'Delete account' }).click()
    await dialog(page).getByRole('button', { name: 'Delete my account' }).click()
    await page.getByRole('button', { name: 'Sign in', exact: true }).waitFor({ timeout: 60_000 })
    check('S6: after deletion the menu is signed out', (await accountButton(page).count()) === 0)
    check('S6: the world documents are gone', (await worldsOf(uid)).length === 0)
    const userGone = await adminAuth.getUser(uid).then(() => false, (e) => e.code === 'auth/user-not-found')
    check('S6: the user is gone from the provider', userGone)
    check('S6: farm.world.* of the account removed, farm.playerKey kept', (await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('farm.world.')))).length === 0 && (await ls(page, 'farm.playerKey')) === key)
    await shot(page, 's6-after-delete')
    await context.close()
  }

  await Promise.all([s4(), s6(), s7()])

  // ======================= S5 =======================
  viteClosed = await startViteDev(closedVitePort, firebaseEnv(closedA, closedB))
  {
    const requests = []
    const { context, page } = await openPage(browser, `http://localhost:${closedVitePort}`, 'S5', { requests })
    // A fresh Vite server may optimise dependencies and reload the page once; let that settle before playing.
    await sleep(4000)
    await page.getByRole('heading', { name: 'Tillwick' }).waitFor({ timeout: 20_000 })
    await waitUntil(() => page.evaluate(() => window.__farm !== undefined), { what: 'S5 dev handle' })
    check('S5: with the provider ports closed the menu still shows', (await page.getByRole('button', { name: 'New farm' }).count()) === 1)
    check('S5: no provider request before "Sign in" (closed ports and SDK hosts)', !requests.some((u) => PROVIDER_REQUEST.test(u) || u.includes(`:${closedA}`) || u.includes(`:${closedB}`)), requests.filter((u) => PROVIDER_REQUEST.test(u)).slice(0, 3).join(' | '))
    await page.getByRole('button', { name: 'New farm' }).click()
    await createWithDefaults(page)
    await toPlay(page, 'S5 guest in play')
    await plantAt(page, 5, 5)
    const s = await farm(page, 'state')
    check('S5: a guest plays and plants with the provider down', Object.keys(s.plots).length > 0)
    await context.close()
  }
} catch (error) {
  crashed = true
  console.error(error)
  check('script ran to the end', false, String(error?.message ?? error))
} finally {
  await browser?.close().catch(() => {})
  await shutdown([vite, viteClosed, server])
  if (adminApp) await deleteAdmin(adminApp).catch(() => {})
  await emu.stop()
  // On Linux stop() signals only npx; end the CLI and Java emulators of this run by their config folder.
  spawnSync('pkill', ['-f', `emulators-${emu.authPort}/`])
}
if (errors.some((e) => / 5\d\d /.test(e)) && server) console.log(`--- farm server output ---\n${server.output().slice(-2500)}`)
if (errors.some((e) => /matchmake\/create/.test(e))) console.log('info: the 500 above is the farm server answering the loser of two simultaneous opens with ERR.worldOpen (4109, the room code as message), as accounts.md rule 5.3 says; the browser logs every 500 as a console error')
check('0 console errors and 0 page errors on all pages', errors.length === 0, errors.slice(0, 5).join(' | '))
console.log(`screenshots: ${shots.length} in playtest/out/${FOLDER}/`)
const bad = failed()
console.log(bad === 0 && !crashed ? 'RESULT: PASS' : `RESULT: FAIL (${bad} failed checks)`)
process.exit(bad === 0 && !crashed ? 0 : 1)
