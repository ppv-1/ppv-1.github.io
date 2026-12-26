// Gravity Line's level editor and community levels (specs/gravity/editor.md GE-AC-4, GE-AC-5), on the Firebase emulators:
// a level is built, tested, submitted, rejected, sent again, approved and finished by someone else; then the flags on a
// production build. Run: node playtest/gravity-editor.mjs. Needs Java 21+. Exit 0 = pass.
import { rmSync } from 'node:fs'
import path from 'node:path'
import { deleteApp as deleteAdmin, initializeApp as initAdmin } from 'firebase-admin/app'
import { getAuth as adminAuth } from 'firebase-admin/auth'
import { getFirestore as adminFirestore } from 'firebase-admin/firestore'
import { startEmulators } from './farm-emulators.mjs'
import { createChecks } from './farm-helpers.mjs'
import { launch } from './gravity-helpers.mjs'
import { freePort, ROOT, shot, sleep, startAndWait, startNode, watchErrors } from './lib.mjs'

const { check, failed } = createChecks()
const VITE = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js')
const BUILT = path.join(ROOT, 'playtest', 'out', 'gravity-build')
const errors = []
const FIREBASE = { VITE_FIREBASE_API_KEY: 'demo', VITE_FIREBASE_AUTH_DOMAIN: 'localhost', VITE_FIREBASE_PROJECT_ID: 'demo-tillwick' }

// The production build runs beside the first part. Its flags are as committed.
const building = startNode([VITE, 'build', '--outDir', BUILT, '--emptyOutDir'], FIREBASE, 'build')
const emu = await startEmulators()
process.env.FIRESTORE_EMULATOR_HOST = `127.0.0.1:${emu.firestorePort}`
process.env.FIREBASE_AUTH_EMULATOR_HOST = `127.0.0.1:${emu.authPort}`
const adminApp = initAdmin({ projectId: emu.projectId })
let vite = null
let preview = null
let browser = null

/** Runs from the start to a finish straight ahead, on for longer than the shortest time a leaderboard takes. */
async function runToFinish(page) {
  await sleep(700)
  await page.keyboard.press('KeyC')
  await sleep(4_700)
  await page.keyboard.down('KeyW')
}
async function signUp(page, who, name, label) {
  await page.getByRole('button', { name: 'Create an account' }).click()
  await page.getByLabel('Email').fill(`${who}@example.test`)
  await page.getByLabel('Password').fill('password')
  await page.getByRole('button', { name: 'Create account' }).click()
  await page.getByLabel(label).fill(name)
  await page.getByRole('button', { name: 'Use this name' }).click()
}

try {
  const port = await freePort()
  vite = await startAndWait([VITE, '--port', String(port), '--strictPort'], { ...FIREBASE, VITE_FIREBASE_EMULATORS: `${emu.authPort},${emu.firestorePort}` }, 'vite', port)
  browser = await launch()
  const open = async (who, address = '') => {
    const context = await browser.newContext({ viewport: { width: 1000, height: 700 } })
    const page = await context.newPage()
    page.setDefaultTimeout(12_000)
    watchErrors(page, who, errors)
    await page.goto(`http://localhost:${port}/gravity/${address}`)
    return page
  }

  // Build: a finish on the first floor, set to its exact place.
  const ada = await open('ada')
  await ada.getByRole('button', { name: 'Build a level' }).click()
  await ada.getByRole('button', { name: 'New level' }).click()
  await ada.getByRole('button', { name: 'Fly and place' }).click()
  await sleep(500)
  const status = ada.locator('.inspector > p[role=status]')
  const click = async (page) => {
    await page.mouse.down()
    await page.mouse.up()
    await sleep(120)
  }
  await ada.keyboard.press('Digit8')
  await click(ada)
  check('a click places a part', (await status.innerText()).startsWith('2 of 400'))
  await ada.keyboard.press('Digit4')
  await click(ada)
  await ada.keyboard.press('Control+KeyZ')
  await sleep(120)
  check('undo takes the last part back', (await status.innerText()).startsWith('2 of 400'))
  await ada.keyboard.press('KeyQ')
  await click(ada)
  check('a click selects a part', (await ada.locator('legend').innerText()) === 'Selected: finish')
  await ada.keyboard.press('Tab')
  await sleep(150)
  for (const [label, value] of [['Right, m', '0'], ['Up, m', '20'], ['Back, m', '-3']]) await ada.getByLabel(label).fill(value)
  await ada.getByLabel('Name').fill('Tiny hop')
  await shot(ada, 'gravity-editor.png')
  await ada.getByRole('button', { name: 'Submit for everyone' }).click()
  await signUp(ada, 'ada', 'Ada', 'Choose your player name first')
  const send = ada.getByRole('button', { name: 'Submit this level' })
  await send.waitFor()
  check('a level that was never finished cannot be sent', await send.isDisabled())

  // Prove it, then send it.
  await ada.getByRole('button', { name: 'Test from the start' }).click()
  await runToFinish(ada)
  await ada.getByText(/^Finished in \d\.\d{3}\. The level can be finished\.$/).waitFor()
  await ada.keyboard.up('KeyW')
  await ada.reload()
  await ada.getByRole('button', { name: 'Build a level' }).click()
  await ada.getByRole('button', { name: 'Open' }).click()
  await ada.getByRole('button', { name: 'Submit for everyone' }).click()
  await send.click()
  await ada.getByText('Tiny hop: waiting for approval.').waitFor()
  check('a proven level is sent, also after a reload', true)
  await ada.getByLabel('Closed: only red blocks').check()
  check('any change needs a new proof', await send.isDisabled())
  await ada.getByLabel('Closed: only red blocks').uncheck()
  check('and the old state is proven again', await send.isEnabled())

  // Review.
  const boss = await open('boss')
  await boss.getByRole('button', { name: 'Leaderboard' }).click()
  await boss.getByRole('button', { name: 'Sign in' }).click()
  await signUp(boss, 'boss', 'Boss', 'Choose a name for the leaderboard')
  await boss.getByRole('button', { name: 'Back to menu' }).click()
  await boss.getByRole('button', { name: 'Community levels' }).click()
  await boss.getByText('No levels yet.').waitFor()
  check('no review page for a player', (await boss.getByRole('button', { name: 'Review submissions' }).count()) === 0)
  await adminFirestore(adminApp).doc(`gravityAdmins/${(await adminAuth(adminApp).getUserByEmail('boss@example.test')).uid}`).set({})
  await boss.reload()
  await boss.getByRole('button', { name: 'Community levels' }).click()
  await boss.getByRole('button', { name: 'Review submissions' }).click()
  await boss.getByLabel('Reason to reject Tiny hop').fill('Add a jump.')
  await boss.getByRole('button', { name: 'Reject' }).click()
  await boss.getByText('Tiny hop was rejected.').waitFor()
  await ada.getByRole('button', { name: 'Your levels' }).click()
  await ada.getByRole('button', { name: 'Open' }).click()
  await ada.getByRole('button', { name: 'Submit for everyone' }).click()
  await ada.getByText('Tiny hop: not approved. Add a jump.').waitFor()
  check('the creator sees why it was rejected', true)
  await send.click()
  await ada.getByText('Tiny hop: waiting for approval.').waitFor()
  await boss.getByRole('button', { name: 'Back to the levels' }).click()
  await boss.getByRole('button', { name: 'Review submissions' }).click()
  await boss.getByRole('button', { name: 'Play' }).click()
  await boss.getByRole('button', { name: 'Play in this window' }).click()
  await sleep(500)
  check('the review shows the run of the creator', /^Ghost: the creator, \d\.\d{3}$/.test(await boss.locator('.clock p').nth(1).innerText()))
  await boss.evaluate(() => document.exitPointerLock())
  await boss.getByRole('button', { name: 'Back to review' }).click()
  await boss.getByRole('button', { name: 'Approve' }).click()
  await boss.getByText('Tiny hop is published.').waitFor()
  await shot(boss, 'gravity-review.png')

  // Every open page draws all the time, so close what is done.
  await ada.context().close()
  const reviewing = boss.context()
  await boss.close()

  // Everyone else.
  const zoe = await open('zoe')
  await zoe.getByRole('button', { name: 'Community levels' }).click()
  await zoe.getByRole('button', { name: 'Play Tiny hop' }).click()
  await zoe.getByText('By Ada.').waitFor()
  const link = new URL(zoe.url()).search
  check('an open level has its link in the address', /^\?level=[a-z0-9]{12}$/.test(link), link)
  await zoe.goto(`http://localhost:${port}/gravity/${link}`)
  await zoe.getByRole('heading', { name: 'Tiny hop' }).waitFor()
  await zoe.getByRole('button', { name: 'Play in this window' }).click()
  await zoe.getByText(/^Ghost: Ada, \d\.\d{3}$/).waitFor()
  await runToFinish(zoe)
  await zoe.getByRole('button', { name: 'Sign in and save' }).click()
  await zoe.keyboard.up('KeyW')
  await signUp(zoe, 'zoe', 'Zoe', 'Choose a name to save this time')
  await zoe.getByText('Saved. This is your best time on this map.').waitFor()
  await zoe.locator('.board ol:not(.own) li').nth(1).waitFor()
  const rows = (await zoe.locator('.board ol:not(.own) li').allInnerTexts()).join(' ')
  check('the board of the level has the creator and the player', rows.includes('Ada') && rows.includes('Zoe'), rows)
  await shot(zoe, 'gravity-community-board.png')
  await zoe.getByRole('button', { name: 'Back to menu' }).click()
  await zoe.getByRole('button', { name: 'Like this level' }).click()
  await zoe.getByText('1 like.').waitFor()
  await zoe.getByRole('button', { name: 'Other levels' }).click()
  await zoe.getByRole('combobox', { name: 'Show' }).selectOption('Most liked first')
  await zoe.getByText('Open, 1 like').waitFor()
  check('a like counts, in the list too', true)
  await shot(zoe, 'gravity-community.png')

  // The reviewer takes it down again.
  const judge = await reviewing.newPage()
  watchErrors(judge, 'judge', errors)
  await judge.goto(`http://localhost:${port}/gravity/${link}`)
  await judge.getByRole('button', { name: 'Hide from everyone' }).click()
  await judge.getByRole('button', { name: 'Show to everyone again' }).waitFor()
  await judge.reload()
  await judge.getByRole('button', { name: 'Show to everyone again' }).waitFor()
  check('a reviewer still opens a hidden level by its link', true)
  await judge.close()
  const refused = errors.length
  await zoe.goto(`http://localhost:${port}/gravity/${link}`)
  await zoe.getByText('That level does not exist').waitFor()
  check('nobody else does', true)
  // The browser logs the refused request itself.
  const expected = errors.splice(refused)
  check('and only that request fails', expected.every((e) => /403/.test(e)), expected.join(' | '))
  await zoe.goto(`http://localhost:${port}/gravity/?level=aaaaaaaaaaaa`)
  await zoe.getByText('That level does not exist').waitFor()
  check('a dead link says so', true)
  check('0 console errors', errors.length === 0, errors.join(' | '))

  await zoe.context().close()

  // The flags, on the production build.
  check('the production build works', (await building.exited) === 0, building.output().slice(-400))
  const builtPort = await freePort()
  preview = await startAndWait([VITE, 'preview', '--outDir', BUILT, '--port', String(builtPort), '--strictPort'], {}, 'preview', builtPort)
  const player = await (await browser.newContext()).newPage()
  const asked = []
  player.on('request', (r) => asked.push(r.url()))
  await player.addInitScript(() => localStorage.setItem('gravity.ghost', 'off'))
  const menu = async (address) => {
    await player.goto(`http://localhost:${builtPort}/gravity/${address}`)
    await player.getByRole('button', { name: 'Leaderboard' }).waitFor()
    await sleep(300)
    return (await player.getByRole('button', { name: /Build a level|Community levels/ }).count())
  }
  check('flags off: no entries, and a link opens the normal menu', (await menu(link)) === 0 && (await player.getByRole('heading', { name: 'Gravity Line' }).count()) === 1)
  check('flags off: nothing of it is loaded or requested', !asked.some((u) => /Editor|Community|cloud|firestore|googleapis|identitytoolkit/i.test(u)), asked.join(' '))
  check('?preview=1 shows both, and stays', (await menu('?preview=1')) === 2 && (await menu('')) === 2)
  check('?preview=0 hides them again', (await menu('?preview=0')) === 0 && (await menu('')) === 0)
} catch (error) {
  console.error(error)
  check('script ran to the end', false, String(error?.message ?? error))
} finally {
  await browser?.close().catch(() => {})
  await vite?.stop()
  await preview?.stop()
  await building.stop()
  await deleteAdmin(adminApp)
  await emu.stop()
  rmSync(BUILT, { recursive: true, force: true })
}
for (const e of errors) console.error(e)
console.log(failed() === 0 ? 'RESULT: PASS' : `RESULT: FAIL (${failed()})`)
process.exit(failed() === 0 ? 0 : 1)
