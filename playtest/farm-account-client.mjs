// Emulator test of src/farm/account/firebase.ts (the client AccountProvider of accounts.md) under Node.
// Run: node playtest/farm-account-client.mjs. Starts the Auth and Firestore emulators, imports the provider directly
// (Node type stripping) and checks sign-up/in, tokens, solo worlds, conflicts and offline mapping. Exit 0 only if all pass.
// Not covered here (needs a browser): the Google popup, and sign-in persistence across a page reload.
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import path from 'node:path'
import { startEmulators } from './farm-emulators.mjs'
import { createChecks, ROOT, sleep, waitUntil } from './farm-helpers.mjs'

const { check, failed, list } = createChecks()
const emu = await startEmulators()
let crashed = false
let stopped = false
// On Linux emu.stop() signals only npx: the Firebase CLI and its Java emulators live on and keep answering. Their command
// lines name this run's config folder. Windows has no pkill, and stop() already kills the tree there.
async function stopEmulators() {
  await emu.stop()
  spawnSync('pkill', ['-f', `emulators-${emu.authPort}/`])
  const down = (port) => fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(1000) }).then(() => false, (e) => e.cause?.code === 'ECONNREFUSED')
  await waitUntil(async () => (await down(emu.authPort)) && (await down(emu.firestorePort)), { timeoutMs: 20_000, what: 'emulators gone' })
  await sleep(500)
}
const url = (rel) => pathToFileURL(path.join(ROOT, rel)).href
const kindOf = async (fn) => {
  try {
    await fn()
    return 'no error'
  } catch (e) {
    return e?.kind ?? `other:${e?.message}`
  }
}

try {
  const { createFirebaseProvider } = await import(url('src/farm/account/firebase.ts'))
  const { createFarm, toSave } = await import(url('src/farm/engine/index.ts'))
  const saveText = (gold) => JSON.stringify({ ...toSave(createFarm(1)), gold })
  const email = `a${Date.now()}@example.test`
  const p = createFirebaseProvider({
    apiKey: 'fake-key',
    authDomain: 'localhost',
    projectId: emu.projectId,
    emulators: { authPort: emu.authPort, firestorePort: emu.firestorePort },
  })
  const seen = []
  p.onUser((u) => seen.push(u?.uid ?? null))
  check('ready: no stored session', (await p.ready()) === null)

  check('sign-in with an unknown account is badCredentials', (await kindOf(() => p.signInEmail(email, 'secret1'))) === 'badCredentials')
  check('a weak password is weakPassword', (await kindOf(() => p.signUpEmail(email, '123'))) === 'weakPassword')
  check('a bad email is badEmail', (await kindOf(() => p.signUpEmail('nope', 'secret1'))) === 'badEmail')
  await p.signUpEmail(email, 'secret1')
  const uid = seen.at(-1)
  check('sign-up signs in and the listener hears the uid', typeof uid === 'string' && uid.length > 5)
  check('signing up again is emailInUse', (await kindOf(() => p.signUpEmail(email, 'secret1'))) === 'emailInUse')
  const token = await p.token()
  check('token is a JWT', typeof token === 'string' && token.split('.').length === 3)
  await p.signOut()
  check('sign-out empties the user', seen.at(-1) === null)
  check('a wrong password is badCredentials', (await kindOf(() => p.signInEmail(email, 'wrong-one'))) === 'badCredentials')
  await p.signInEmail(email, 'secret1')
  check('sign-in with the right password', seen.at(-1) === uid)
  await p.sendReset(email)
  check('sendReset resolves', true)

  const base = { playerId: 'c'.repeat(32), memberName: 'Ada' }
  const w1 = await p.createSolo({ ...base, name: 'First', writer: 'writer-1', save: saveText(1) })
  const w2 = await p.createSolo({ ...base, name: 'Second', writer: 'writer-2', save: saveText(2) })
  check('two creates take slots 0 and 1', w1.id === `${uid}-0` && w2.id === `${uid}-1`, `${w1.id} ${w2.id}`)
  check('a new world is rev 1, solo, with its member', w1.rev === 1 && w1.kind === 'solo' && w1.memberUids[0] === uid && w1.updatedAt > 1e12)
  const again = await p.createSolo({ ...base, name: 'First', writer: 'writer-1', save: saveText(1) })
  check('a retried create with the same writer returns the same world', again.id === w1.id)
  check('and no third world exists', (await p.listWorlds()).length === 2)

  const ok = await p.saveSolo({ id: w1.id, expectedRev: 1, writer: 'writer-1b', save: saveText(5) })
  check('saveSolo at the right rev is ok with rev 2', ok.kind === 'ok' && ok.rev === 2 && ok.updatedAt > 1e12, JSON.stringify(ok))
  const stale = await p.saveSolo({ id: w1.id, expectedRev: 1, writer: 'writer-1c', save: saveText(6) })
  check('saveSolo at an old rev is a conflict holding the cloud document', stale.kind === 'conflict' && stale.doc?.rev === 2 && stale.doc.writer === 'writer-1b', JSON.stringify(stale).slice(0, 200))
  const gone = await p.saveSolo({ id: `${uid}-7`, expectedRev: 1, writer: 'w', save: saveText(1) })
  check('saveSolo of a missing own slot is a conflict with no document', gone.kind === 'conflict' && gone.doc === null)
  const got = await p.getWorld(w1.id)
  check('getWorld reads the new save', got?.rev === 2 && JSON.parse(got.save).gold === 5)
  check('getWorld of a free own slot is null', (await p.getWorld(`${uid}-5`)) === null)
  check("getWorld of someone else's slot is denied", (await kindOf(() => p.getWorld('someone-else-0'))) === 'denied')
  const listed = await p.listWorlds()
  check('listWorlds returns both parsed worlds', listed.length === 2 && listed.every((d) => d.ownerUid === uid))

  const ids = [w1.id, w2.id]
  for (let i = 2; i < 10; i += 1) ids.push((await p.createSolo({ ...base, name: `W${i}`, writer: `fill-${i}`, save: saveText(i) })).id)
  check('ten worlds fit', new Set(ids).size === 10)
  check('the eleventh is worldLimit', (await kindOf(() => p.createSolo({ ...base, name: 'W10', writer: 'fill-10', save: saveText(1) }))) === 'worldLimit')

  await stopEmulators()
  stopped = true
  check('with the emulators gone, a list is offline', (await kindOf(() => p.listWorlds())) === 'offline')
  check('and a save is offline', (await kindOf(() => p.saveSolo({ id: w1.id, expectedRev: 2, writer: 'x', save: saveText(1) }))) === 'offline')
} catch (error) {
  crashed = true
  console.error(error)
  check('script ran to the end', false, String(error?.message ?? error))
} finally {
  if (!stopped) await stopEmulators()
}
const bad = failed()
console.log(bad === 0 && !crashed ? `RESULT: PASS (${list.length} checks)` : `RESULT: FAIL (${bad} failed checks)`)
process.exit(bad === 0 && !crashed ? 0 : 1)
