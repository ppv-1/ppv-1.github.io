// Emulator test of farm-server/src/accounts/firebase.ts (the AccountsBackend of accounts.md rules 4 to 8).
// Run: node playtest/farm-accounts-server.mjs. Starts the Auth and Firestore emulators, imports the backend directly
// (Node type stripping) and checks it against real emulator tokens and documents. Exit 0 only if all pass.
import { randomBytes } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import path from 'node:path'
import { initializeApp as initAdmin, deleteApp as deleteAdmin } from 'firebase-admin/app'
import { getAuth as getAdminAuth } from 'firebase-admin/auth'
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore'
import { startEmulators } from './farm-emulators.mjs'
import { createChecks, ROOT, sleep } from './farm-helpers.mjs'

const { check, failed, list } = createChecks()
const emu = await startEmulators()
let crashed = false
let adminApp = null

const url = (rel) => pathToFileURL(path.join(ROOT, rel)).href
const rnd = () => randomBytes(4).toString('hex')

try {
  // The admin SDK reads these when its services are first created.
  process.env.FIRESTORE_EMULATOR_HOST = emu.env.FIRESTORE_EMULATOR_HOST
  process.env.FIREBASE_AUTH_EMULATOR_HOST = emu.env.FIREBASE_AUTH_EMULATOR_HOST
  process.env.FIREBASE_PROJECT_ID = emu.projectId

  const { createFirebaseBackend } = await import(url('farm-server/src/accounts/firebase.ts'))
  const { loadAccountsBackend } = await import(url('farm-server/src/accounts/config.ts'))
  const { ERR, WORLD_LEASE_MS, MAX_WORLDS_PER_ACCOUNT, parseWorldDoc } = await import(url('src/farm/protocol/index.ts'))
  const { createFarm, toSave, fromSave } = await import(url('src/farm/engine/index.ts'))

  adminApp = initAdmin({ projectId: emu.projectId }, 'srv-admin')
  const adminDb = getAdminFirestore(adminApp)
  const adminAuth = getAdminAuth(adminApp)
  const worlds = adminDb.collection('worlds')

  let clock = Date.now()
  const backend = createFirebaseBackend({ projectId: emu.projectId, now: () => clock })
  const backend2 = createFirebaseBackend({ projectId: emu.projectId, now: () => clock }) // a second "process"
  const viaConfig = await loadAccountsBackend(process.env)
  check('config.ts loads a backend for the emulator environment', viaConfig !== null && typeof viaConfig.verify === 'function')

  const SAVE = JSON.stringify(toSave(createFarm(1)))
  const PID = (n) => `${n}`.repeat(12) + 'a' + `${n}`.repeat(3) + 'f' + `${n}`.repeat(15)

  // ---- Auth emulator REST: real tokens ----
  async function signUp() {
    const res = await fetch(`http://127.0.0.1:${emu.authPort}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: `u-${rnd()}@example.test`, password: randomBytes(10).toString('hex'), returnSecureToken: true }),
    })
    const body = await res.json()
    if (!res.ok) throw new Error(`signUp failed: ${JSON.stringify(body)}`)
    return { uid: body.localId, token: body.idToken }
  }
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
  /** Unsigned token, which the auth emulator accepts; so only the claims can make it fail. */
  const unsigned = (uid, over = {}) => {
    const t = Math.floor(Date.now() / 1000)
    const claims = { iss: `https://securetoken.google.com/${emu.projectId}`, aud: emu.projectId, sub: uid, user_id: uid, auth_time: t, iat: t, exp: t + 3000, firebase: { identities: {}, sign_in_provider: 'password' }, ...over }
    return `${b64({ alg: 'none', typ: 'JWT' })}.${b64(claims)}.`
  }
  const rejects = async (p) => p.then(() => false, () => true)

  // ---- verify ----
  const U1 = await signUp()
  const v1 = await backend.verify(U1.token)
  check('verify: a real emulator token gives its uid', v1?.uid === U1.uid, JSON.stringify(v1))
  check('verify: the control unsigned token with good claims is accepted by the emulator', (await backend.verify(unsigned(U1.uid)))?.uid === U1.uid)
  check('verify: garbage "not-a-token" gives null', (await backend.verify('not-a-token')) === null)
  check('verify: "a.b.c" gives null', (await backend.verify('a.b.c')) === null)
  check('verify: empty string gives null', (await backend.verify('')) === null)
  check('verify: a token of another project (wrong aud and iss) gives null', (await backend.verify(unsigned(U1.uid, { aud: 'demo-other', iss: 'https://securetoken.google.com/demo-other' }))) === null)
  check('verify: right iss, wrong aud gives null', (await backend.verify(unsigned(U1.uid, { aud: 'demo-other' }))) === null)
  const shortLived = unsigned(U1.uid, { exp: Math.floor(Date.now() / 1000) + 1 })
  check('verify: a short-lived token is accepted while it is valid', (await backend.verify(shortLived))?.uid === U1.uid)
  await sleep(2500)
  check('verify: the same token after its exp gives null', (await backend.verify(shortLived)) === null)
  check('verify: a token of a user that never existed gives null', (await backend.verify(unsigned(`ghost-${rnd()}`))) === null)
  const U2 = await signUp()
  check('verify: a second user is accepted before deletion', (await backend.verify(U2.token))?.uid === U2.uid)
  await adminAuth.deleteUser(U2.uid)
  check('verify: a deleted user (admin-deleted) gives null with its once-valid token', (await backend.verify(U2.token)) === null)
  const U3 = await signUp()
  await backend.deleteUser(U3.uid)
  check('verify: after backend.deleteUser the token gives null', (await backend.verify(U3.token)) === null)
  check('deleteUser: repeating it is safe', !(await rejects(backend.deleteUser(U3.uid))))

  // ---- helpers over documents ----
  const read = async (id) => {
    const s = await worlds.doc(id).get()
    return s.exists ? { data: s.data(), time: s.updateTime } : null
  }
  const seed = (id, over = {}) => {
    const ownerUid = over.ownerUid ?? id.slice(0, id.lastIndexOf('-'))
    const memberUids = over.memberUids ?? [ownerUid]
    const members = over.members ?? Object.fromEntries(memberUids.map((u, i) => [u, { playerId: PID(i + 1), name: `P${i + 1}` }]))
    return worlds.doc(id).set({ kind: 'coop', name: 'Seed', ownerUid, memberUids, members, rev: 1, writer: 'seed', updatedAt: new Date(), save: SAVE, live: null, ...over, memberUids, members, ownerUid })
  }
  const newWorld = (uid, holder, name = 'W') => ({ uid, playerId: PID(1), memberName: 'Ada', name, save: SAVE, holder, createId: `create-${holder}` })
  const none = () => null

  // ---- createWorld ----
  const owner = `own-${rnd()}`
  const ids = []
  for (let i = 0; i < MAX_WORLDS_PER_ACCOUNT; i += 1) {
    const r = await backend.createWorld(newWorld(owner, `h${i}`, `W${i}`))
    if (r.kind === 'ok') ids.push(r.doc.id)
    else ids.push(`refused:${r.code}`)
  }
  check('createWorld: ten worlds fill slots 0 to 9 in order', JSON.stringify(ids) === JSON.stringify(Array.from({ length: 10 }, (_, i) => `${owner}-${i}`)), JSON.stringify(ids))
  const eleventh = await backend.createWorld(newWorld(owner, 'h10'))
  check('createWorld: the 11th world is refused with worldLimit', eleventh.kind === 'refused' && eleventh.code === ERR.worldLimit, JSON.stringify(eleventh))
  const first = await read(`${owner}-0`)
  check('createWorld: stored as coop, rev 1, one member, the lease of its holder', first?.data.kind === 'coop' && first.data.rev === 1 && first.data.memberUids.length === 1 && first.data.live?.holder === 'h0' && first.data.live.until === clock + WORLD_LEASE_MS, JSON.stringify(first?.data.live))
  check('createWorld: the stored document parses as a WorldDoc', parseWorldDoc(`${owner}-0`, { ...first.data, updatedAt: first.data.updatedAt.toMillis() }) !== null)
  await worlds.doc(`${owner}-3`).delete()
  const retried = await backend.createWorld({ ...newWorld(owner, 'h-retry'), createId: 'create-h9' })
  const retriedDoc = retried.kind === 'ok' ? await read(retried.doc.id) : null
  check('createWorld: the same create tried again finds its world and takes the lease', retriedDoc !== null && ids.includes(retriedDoc.data.id ?? retried.doc.id) && retriedDoc.data.live?.holder === 'h-retry', JSON.stringify(retried))
  const refill = await backend.createWorld(newWorld(owner, 'h11'))
  check('createWorld: a freed slot 3 is the next one used', refill.kind === 'ok' && refill.doc.id === `${owner}-3`, refill.kind === 'ok' ? refill.doc.id : JSON.stringify(refill))
  const race = `race-${rnd()}`
  const both = await Promise.all([backend.createWorld(newWorld(race, 'ra')), backend2.createWorld(newWorld(race, 'rb'))])
  const raceIds = both.map((r) => (r.kind === 'ok' ? r.doc.id : 'x'))
  check('createWorld: two concurrent creates take two different slots', raceIds[0] !== raceIds[1] && !raceIds.includes('x'), JSON.stringify(raceIds))

  // ---- openWorld ----
  const alice = `alice-${rnd()}`
  const bob = `bob-${rnd()}`
  const carol = `carol-${rnd()}`
  const wid = `${alice}-0`
  await seed(wid, { memberUids: [alice, bob], rev: 4 })
  const open = (id, uid, holder, check_ = none) => backend.openWorld({ worldId: id, uid, holder, check: check_ })
  let r = await open(wid, carol, 'hx')
  check('openWorld: a non-member gets notMember', r.kind === 'refused' && r.code === ERR.notMember, JSON.stringify(r))
  r = await open(`${alice}-7`, alice, 'hx')
  check('openWorld: a missing world gets the same notMember', r.kind === 'refused' && r.code === ERR.notMember, JSON.stringify(r))
  const before = await read(wid)
  check('openWorld: the refusals changed nothing', JSON.stringify(before.data.live) === 'null')
  r = await open(wid, bob, 'h1')
  check('openWorld: a non-owner member opens a free world and takes the lease', r.kind === 'ok' && r.doc.rev === 4 && (await read(wid)).data.live.holder === 'h1')
  r = await open(wid, alice, 'h2')
  check('openWorld: a foreign unexpired lease gives worldBusy', r.kind === 'refused' && r.code === ERR.worldBusy, JSON.stringify(r))
  r = await open(wid, alice, 'h1')
  check('openWorld: the lease holder itself may open again', r.kind === 'ok')
  clock += WORLD_LEASE_MS + 1000
  r = await open(wid, alice, 'h2')
  check('openWorld: after the lease ran out another holder opens it', r.kind === 'ok' && (await read(wid)).data.live.holder === 'h2')
  r = await backend2.openWorld({ worldId: wid, uid: bob, holder: 'h3', check: none })
  check('openWorld: the second backend sees the new lease (worldBusy)', r.kind === 'refused' && r.code === ERR.worldBusy, JSON.stringify(r))

  // solo to coop
  const soloId = `${alice}-1`
  await seed(soloId, { kind: 'solo', rev: 5, writer: 'browser-1' })
  r = await open(soloId, alice, 'h5')
  const afterSolo = await read(soloId)
  check('openWorld: a solo world becomes coop at rev + 1, with our lease', r.kind === 'ok' && r.doc.kind === 'coop' && r.doc.rev === 6 && afterSolo.data.kind === 'coop' && afterSolo.data.rev === 6 && afterSolo.data.live.holder === 'h5', JSON.stringify({ kind: afterSolo.data.kind, rev: afterSolo.data.rev }))

  // check refusal leaves the document byte-identical
  const chkId = `${alice}-2`
  await seed(chkId, { kind: 'solo', rev: 3 })
  const snapBefore = await read(chkId)
  r = await open(chkId, alice, 'h6', () => ERR.memberLimit)
  const snapAfter = await read(chkId)
  check('openWorld: a check refusal returns its code', r.kind === 'refused' && r.code === ERR.memberLimit, JSON.stringify(r))
  check('openWorld: a check refusal leaves the document byte-identical (data and update time)', JSON.stringify(snapBefore.data) === JSON.stringify(snapAfter.data) && snapBefore.time.isEqual(snapAfter.time))
  const badId = `${alice}-3`
  await worlds.doc(badId).set({ kind: 'coop', name: 'Broken', memberUids: [alice] })
  const badBefore = await read(badId)
  r = await open(badId, alice, 'h7')
  const badAfter = await read(badId)
  check('openWorld: a document of the wrong shape gives badSave and stays unchanged', r.kind === 'refused' && r.code === ERR.badSave && badBefore.time.isEqual(badAfter.time), JSON.stringify(r))

  // concurrent opens, different holders
  let oneWinner = 0
  const rounds = 4
  for (let i = 0; i < rounds; i += 1) {
    const id = `${alice}-${4 + (i % 5)}x`.replace('x', '')
    await seed(id, { memberUids: [alice, bob], rev: 1, live: null })
    const [x, y] = await Promise.all([backend.openWorld({ worldId: id, uid: alice, holder: `ca${i}`, check: none }), backend2.openWorld({ worldId: id, uid: bob, holder: `cb${i}`, check: none })])
    const oks = [x, y].filter((q) => q.kind === 'ok').length
    const busy = [x, y].filter((q) => q.kind === 'refused' && q.code === ERR.worldBusy).length
    const holder = (await read(id)).data.live.holder
    if (oks === 1 && busy === 1 && (holder === `ca${i}` || holder === `cb${i}`)) oneWinner += 1
  }
  check(`openWorld: two concurrent opens with different holders give one winner (${rounds} rounds, two backends)`, oneWinner === rounds, `${oneWinner}/${rounds}`)

  // ---- saveWorld ----
  const sid = `${alice}-9`
  const created = await backend.createWorld(newWorld(alice, 'hs'))
  const sworld = created.kind === 'ok' ? created.doc.id : null
  check('saveWorld setup: the world was created in a free slot', sworld !== null, JSON.stringify(created))
  const write = (over = {}) => ({ worldId: sworld, holder: 'hs', expectedRev: 1, ownerUid: alice, memberUids: [alice], members: { [alice]: { playerId: PID(1), name: 'Ada' } }, save: SAVE, ...over })
  let w = await backend.saveWorld(write())
  check('saveWorld: a write at the expected rev stores rev + 1 and a new lease end', w.kind === 'ok' && w.rev === 2 && (await read(sworld)).data.rev === 2, JSON.stringify(w))
  w = await backend.saveWorld(write({ expectedRev: 2, save: JSON.stringify({ ...JSON.parse(SAVE), marker: 1 }) }))
  check('saveWorld: the next write goes to rev 3 and stores the save', w.kind === 'ok' && w.rev === 3 && (await read(sworld)).data.save.includes('marker'))
  const stale = await read(sworld)
  w = await backend.saveWorld(write({ expectedRev: 1 }))
  check('saveWorld: a stale rev is lost and writes nothing', w.kind === 'lost' && (await read(sworld)).time.isEqual(stale.time))
  const gapId = `${alice}-gap`
  await seed(gapId, { memberUids: [alice], rev: 4, writer: 'hs', live: { holder: 'hs', until: clock + WORLD_LEASE_MS } })
  w = await backend.saveWorld(write({ worldId: gapId, expectedRev: 1, unconfirmed: true }))
  check('saveWorld: several ahead after unanswered writes of our own is not a loss', w.kind === 'ok' && w.rev === 5, JSON.stringify(w))
  await worlds.doc(gapId).delete()
  w = await backend.saveWorld(write({ expectedRev: 9 }))
  check('saveWorld: a rev ahead of the document is lost', w.kind === 'lost')
  w = await backend.saveWorld(write({ expectedRev: 2 }))
  check('saveWorld: rev one ahead and written by our own holder is our lost answer, not a loss', w.kind === 'ok' && w.rev === 4, JSON.stringify(w))
  await worlds.doc(sworld).update({ writer: 'someone-else' })
  w = await backend.saveWorld(write({ expectedRev: 3 }))
  check('saveWorld: rev one ahead but written by another is a loss', w.kind === 'lost', JSON.stringify(w))
  await worlds.doc(sworld).update({ writer: 'hs' })
  w = await backend.saveWorld(write({ holder: 'other', expectedRev: 4 }))
  check('saveWorld: a holder that does not hold the lease is lost', w.kind === 'lost')
  clock += WORLD_LEASE_MS + 5000
  const taken = await backend.openWorld({ worldId: sworld, uid: alice, holder: 'hnew', check: none })
  w = await backend.saveWorld(write({ expectedRev: 4 }))
  check('saveWorld: after another holder took the world over, the old room is lost and the doc is theirs', taken.kind === 'ok' && w.kind === 'lost' && (await read(sworld)).data.live.holder === 'hnew')
  w = await backend.saveWorld({ ...write(), worldId: `${alice}-9`, holder: 'hs' })
  check('saveWorld: a missing world is lost', w.kind === 'lost')
  w = await backend.saveWorld(write({ holder: 'hnew', expectedRev: 4, memberUids: [alice, bob], members: { [alice]: { playerId: PID(1), name: 'Ada' }, [bob]: { playerId: PID(2), name: 'Bob' } } }))
  const afterMembers = await read(sworld)
  check('saveWorld: the new holder writes, including a new member list', w.kind === 'ok' && afterMembers.data.memberUids.length === 2 && afterMembers.data.members[bob]?.name === 'Bob', JSON.stringify(w))
  void sid

  // ---- releaseWorld ----
  await backend.releaseWorld(sworld, 'wrong-holder')
  check('releaseWorld: another holder changes nothing', (await read(sworld)).data.live?.holder === 'hnew')
  await backend.releaseWorld(sworld, 'hnew')
  check('releaseWorld: our own lease is cleared', (await read(sworld)).data.live === null)
  check('releaseWorld: releasing a missing world does not throw', !(await rejects(backend.releaseWorld(`${alice}-9`, 'x'))))
  const reopened = await backend2.openWorld({ worldId: sworld, uid: bob, holder: 'h-after', check: none })
  check('releaseWorld: the world opens at once for another holder', reopened.kind === 'ok')

  // ---- worldsOf ----
  const mine = await backend.worldsOf(alice)
  check('worldsOf: lists every world the account is a member of', mine.includes(wid) && mine.includes(sworld) && mine.length >= 6, `${mine.length}`)
  check('worldsOf: an account with none gets an empty list', (await backend.worldsOf(`nobody-${rnd()}`)).length === 0)

  // ---- removeMember ----
  const d = `dora-${rnd()}`
  const e = `eli-${rnd()}`
  const f = `fay-${rnd()}`
  const rid = `${d}-0`
  const members3 = { [d]: { playerId: PID(1), name: 'Dora' }, [e]: { playerId: PID(2), name: 'Eli' }, [f]: { playerId: PID(3), name: 'Fay' } }
  const farmWithRecords = createFarm(1)
  await seed(rid, { memberUids: [d, e, f], members: members3, rev: 8, live: null })
  const rm0 = await backend.removeMember(rid, `stranger-${rnd()}`)
  check('removeMember: a non-member is ok and nothing changes', rm0 === 'ok' && (await read(rid)).data.memberUids.length === 3)
  const rm1 = await backend.removeMember(rid, d)
  const after1 = (await read(rid)).data
  check('removeMember: the owner leaves, ownership goes to the earliest other member, rev + 1', rm1 === 'ok' && after1.ownerUid === e && JSON.stringify(after1.memberUids) === JSON.stringify([e, f]) && after1.members[d] === undefined && after1.rev === 9, JSON.stringify({ owner: after1.ownerUid, uids: after1.memberUids, rev: after1.rev }))
  check('removeMember: the save is still readable', fromSave(JSON.parse(after1.save)) !== null)
  void farmWithRecords
  await worlds.doc(rid).update({ live: { holder: 'running', until: clock + 60_000 } })
  const rmBusy = await backend.removeMember(rid, f)
  check('removeMember: a running world (unexpired lease) gives busy and changes nothing', rmBusy === 'busy' && (await read(rid)).data.memberUids.length === 2)
  await worlds.doc(rid).update({ live: { holder: 'gone', until: clock - 1 } })
  check('removeMember: an expired lease no longer blocks', (await backend.removeMember(rid, f)) === 'ok' && (await read(rid)).data.memberUids.length === 1)
  check('removeMember: the last member deletes the world', (await backend.removeMember(rid, e)) === 'ok' && (await read(rid)) === null)
  check('removeMember: repeating it on the gone world is ok', (await backend.removeMember(rid, e)) === 'ok')

  // ---- provider unreachable ----
  const down = createFirebaseBackend({ projectId: emu.projectId, now: () => clock })
  void down
} catch (error) {
  crashed = true
  console.error(error)
  check('script ran to the end', false, String(error?.message ?? error))
} finally {
  if (adminApp) await deleteAdmin(adminApp).catch(() => {})
  await emu.stop()
}
const bad = failed()
console.log(bad === 0 && !crashed ? `RESULT: PASS (${list.length} checks)` : `RESULT: FAIL (${bad} failed checks)`)
process.exit(bad === 0 && !crashed ? 0 : 1)
