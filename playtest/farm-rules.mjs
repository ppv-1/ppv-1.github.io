// W-AC-16: every allow and deny of accounts.md rule 9, against the Firestore and Auth emulators, with the real client SDK.
// Run: node playtest/farm-rules.mjs. Seeds worlds with firebase-admin (not subject to the rules). Exit 0 only if all pass.
import { randomBytes } from 'node:crypto'
import { deleteApp, initializeApp, setLogLevel } from 'firebase/app'
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth } from 'firebase/auth'
import { collection, connectFirestoreEmulator, deleteDoc, doc, getDoc, getDocs, getFirestore, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore/lite'
import { initializeApp as initAdmin, deleteApp as deleteAdmin } from 'firebase-admin/app'
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore'
import { startEmulators } from './farm-emulators.mjs'
import { createChecks } from './farm-helpers.mjs'

const { check, failed, list } = createChecks()
const checksCount = () => list.length
setLogLevel('silent') // the SDK logs every expected denial in full
const emu = await startEmulators()
const apps = []
let adminApp = null
let crashed = false

const PLAYER_A = 'a'.repeat(12) + 'a' + 'b'.repeat(3) + 'f' + 'c'.repeat(15) // 32 hex chars
const PLAYER_B = 'd'.repeat(12) + 'a' + 'e'.repeat(3) + 'f' + '1'.repeat(15)

async function client(label, signedIn) {
  const app = initializeApp({ apiKey: 'demo', authDomain: 'localhost', projectId: emu.projectId }, `${label}-${randomBytes(3).toString('hex')}`)
  apps.push(app)
  const auth = getAuth(app)
  connectAuthEmulator(auth, `http://127.0.0.1:${emu.authPort}`, { disableWarnings: true })
  const db = getFirestore(app)
  connectFirestoreEmulator(db, '127.0.0.1', emu.firestorePort)
  let uid = null
  if (signedIn) {
    const cred = await createUserWithEmailAndPassword(auth, `${label}-${randomBytes(4).toString('hex')}@example.test`, randomBytes(12).toString('hex'))
    uid = cred.user.uid
  }
  return { db, uid }
}

/** A valid new solo world document of `uid` for the client SDK. */
function newSolo(uid, playerId, over = {}) {
  return {
    kind: 'solo',
    name: 'My farm',
    ownerUid: uid,
    memberUids: [uid],
    members: { [uid]: { playerId, name: 'Ada' } },
    rev: 1,
    writer: 'writer-1',
    updatedAt: serverTimestamp(),
    save: '{"version":1}',
    live: null,
    ...over,
  }
}

async function outcome(promise) {
  try {
    const value = await promise
    return { ok: true, value }
  } catch (e) {
    return { ok: false, code: e?.code ?? String(e?.message ?? e) }
  }
}
const allowed = async (name, promise) => {
  const r = await outcome(promise)
  check(`allow: ${name}`, r.ok, r.ok ? '' : `denied with ${r.code}`)
  return r
}
const denied = async (name, promise) => {
  const r = await outcome(promise)
  check(`deny: ${name}`, !r.ok && r.code === 'permission-denied', r.ok ? 'was allowed' : `error was ${r.code}`)
  return r
}

try {
  process.env.FIRESTORE_EMULATOR_HOST = emu.env.FIRESTORE_EMULATOR_HOST
  adminApp = initAdmin({ projectId: emu.projectId }, 'rules-admin')
  const admin = getAdminFirestore(adminApp)
  const seed = (id, data) => admin.collection('worlds').doc(id).set(data)
  const seedSolo = (uid, playerId, slot, rev = 5) =>
    seed(`${uid}-${slot}`, { kind: 'solo', name: 'Seed', ownerUid: uid, memberUids: [uid], members: { [uid]: { playerId, name: 'Ada' } }, rev, writer: 'w0', updatedAt: Date.now(), save: '{"version":1}', live: null })
  const seedCoop = (id, owner, other, extra = {}) =>
    seed(id, {
      kind: 'coop',
      name: 'Shared',
      ownerUid: owner.uid,
      memberUids: [owner.uid, other.uid],
      members: { [owner.uid]: { playerId: PLAYER_A, name: 'Ada' }, [other.uid]: { playerId: PLAYER_B, name: 'Bo' } },
      rev: 7,
      writer: 'srv',
      updatedAt: Date.now(),
      save: '{"version":1}',
      live: { holder: 'room1', until: Date.now() + 90_000 },
      ...extra,
    })

  const A = await client('a', true)
  const B = await client('b', true)
  const OUT = await client('out', false)
  const ref = (c, id) => doc(c.db, 'worlds', id)

  // ---- Signed out ----
  await seedSolo(A.uid, PLAYER_A, 3)
  await denied('signed-out get of an existing world', getDoc(ref(OUT, `${A.uid}-3`)))
  await denied('signed-out get of a free slot', getDoc(ref(OUT, `${A.uid}-9`)))
  await denied('signed-out list', getDocs(query(collection(OUT.db, 'worlds'), where('memberUids', 'array-contains', A.uid))))
  await denied('signed-out create', setDoc(ref(OUT, `${A.uid}-0`), newSolo(A.uid, PLAYER_A)))
  await denied('signed-out update', updateDoc(ref(OUT, `${A.uid}-3`), { save: '{"version":2}', rev: 6, writer: 'x', updatedAt: serverTimestamp() }))

  // ---- Create ----
  await allowed('own create in a free slot (slot 0, rev 1)', setDoc(ref(A, `${A.uid}-0`), newSolo(A.uid, PLAYER_A)))
  await allowed('own create in slot 9 (last slot)', setDoc(ref(A, `${A.uid}-9`), newSolo(A.uid, PLAYER_A)))
  await allowed('create with a save of exactly 917504 characters', setDoc(ref(A, `${A.uid}-8`), newSolo(A.uid, PLAYER_A, { save: 'x'.repeat(917_504) })))
  await denied('create in another user\'s slot', setDoc(ref(A, `${B.uid}-0`), newSolo(A.uid, PLAYER_A)))
  await denied('create in another user\'s slot as that user (ownerUid of B, written by A)', setDoc(ref(A, `${B.uid}-1`), newSolo(B.uid, PLAYER_B)))
  await denied('create in slot 10 (two digits)', setDoc(ref(A, `${A.uid}-10`), newSolo(A.uid, PLAYER_A)))
  await denied('create with a non-digit slot', setDoc(ref(A, `${A.uid}-x`), newSolo(A.uid, PLAYER_A)))
  await denied('create with an id that is not <uid>-<slot>', setDoc(ref(A, 'free-id'), newSolo(A.uid, PLAYER_A)))
  await denied('create with rev 2', setDoc(ref(A, `${A.uid}-1`), newSolo(A.uid, PLAYER_A, { rev: 2 })))
  await denied('create with rev 0', setDoc(ref(A, `${A.uid}-1`), newSolo(A.uid, PLAYER_A, { rev: 0 })))
  await denied('create with kind coop', setDoc(ref(A, `${A.uid}-1`), newSolo(A.uid, PLAYER_A, { kind: 'coop' })))
  await denied('create with two members', setDoc(ref(A, `${A.uid}-1`), newSolo(A.uid, PLAYER_A, { memberUids: [A.uid, B.uid], members: { [A.uid]: { playerId: PLAYER_A, name: 'Ada' }, [B.uid]: { playerId: PLAYER_B, name: 'Bo' } } })))
  await denied('create with a foreign owner', setDoc(ref(A, `${A.uid}-1`), newSolo(A.uid, PLAYER_A, { ownerUid: B.uid })))
  await denied('create with live not null', setDoc(ref(A, `${A.uid}-1`), newSolo(A.uid, PLAYER_A, { live: { holder: 'x', until: Date.now() + 1000 } })))
  await denied('create with an extra field', setDoc(ref(A, `${A.uid}-1`), newSolo(A.uid, PLAYER_A, { extra: 1 })))
  await denied('create with a save of 917505 characters', setDoc(ref(A, `${A.uid}-1`), newSolo(A.uid, PLAYER_A, { save: 'x'.repeat(917_505) })))
  await denied('create with a client-made updatedAt', setDoc(ref(A, `${A.uid}-1`), newSolo(A.uid, PLAYER_A, { updatedAt: Date.now() })))
  await denied('create with an empty name', setDoc(ref(A, `${A.uid}-1`), newSolo(A.uid, PLAYER_A, { name: '' })))
  await denied('create with a 25-character name', setDoc(ref(A, `${A.uid}-1`), newSolo(A.uid, PLAYER_A, { name: 'n'.repeat(25) })))
  await denied('create with an empty save', setDoc(ref(A, `${A.uid}-1`), newSolo(A.uid, PLAYER_A, { save: '' })))
  await denied('create with a member playerId that is not 32 hex characters', setDoc(ref(A, `${A.uid}-1`), newSolo(A.uid, 'nothex')))
  await denied('create with a 17-character member name', setDoc(ref(A, `${A.uid}-1`), newSolo(A.uid, PLAYER_A, { members: { [A.uid]: { playerId: PLAYER_A, name: 'n'.repeat(17) } } })))
  await denied('create with an extra member field', setDoc(ref(A, `${A.uid}-1`), newSolo(A.uid, PLAYER_A, { members: { [A.uid]: { playerId: PLAYER_A, name: 'Ada', role: 'x' } } })))
  await denied('create over an existing slot at rev 1 (it is an update, rev must be +1)', setDoc(ref(A, `${A.uid}-0`), newSolo(A.uid, PLAYER_A)))

  // ---- Get and list ----
  await seedCoop(`${A.uid}-4`, A, B)
  await seedCoop(`${A.uid}-5`, A, B)
  const free = await allowed('get of a free own slot', getDoc(ref(A, `${A.uid}-2`)))
  check('  the free slot does not exist', free.ok && free.value.exists() === false)
  await denied('get of a missing foreign slot', getDoc(ref(A, `${B.uid}-6`)))
  await allowed('get of an existing own solo world', getDoc(ref(A, `${A.uid}-0`)))
  const coopMember = await allowed('get of a co-op world as member (not owner)', getDoc(ref(B, `${A.uid}-4`)))
  check('  the member sees the data', coopMember.ok && coopMember.value.data()?.rev === 7)
  await allowed('get of a co-op world as owner', getDoc(ref(A, `${A.uid}-4`)))
  const C = await client('c', true)
  await denied('get of an existing world as non-member', getDoc(ref(C, `${A.uid}-4`)))
  await denied('get of an existing foreign solo world', getDoc(ref(C, `${A.uid}-0`)))
  const listA = await allowed('list as member with the memberUids filter', getDocs(query(collection(A.db, 'worlds'), where('memberUids', 'array-contains', A.uid))))
  check('  the member list holds the own worlds and the co-op worlds', listA.ok && listA.value.size >= 5, listA.ok ? `${listA.value.size} docs` : '')
  const listB = await allowed('list as the other member', getDocs(query(collection(B.db, 'worlds'), where('memberUids', 'array-contains', B.uid))))
  check('  B sees exactly the two co-op worlds', listB.ok && listB.value.size === 2, listB.ok ? `${listB.value.size} docs` : '')
  await denied('list as non-member for the owner\'s uid', getDocs(query(collection(C.db, 'worlds'), where('memberUids', 'array-contains', A.uid))))
  await denied('list without the member filter (whole collection)', getDocs(collection(A.db, 'worlds')))
  await denied('list with an unrelated filter', getDocs(query(collection(A.db, 'worlds'), where('kind', '==', 'solo'))))
  const listC = await allowed('list as a user with no worlds, own uid filter', getDocs(query(collection(C.db, 'worlds'), where('memberUids', 'array-contains', C.uid))))
  check('  C sees nothing', listC.ok && listC.value.size === 0)

  // ---- Update of an own solo world ----
  const upd = (rev, extra = {}) => ({ save: '{"version":1,"x":1}', rev, writer: 'writer-2', updatedAt: serverTimestamp(), name: 'Renamed', ...extra })
  const reseed = (slot, rev = 5) => seedSolo(A.uid, PLAYER_A, slot, rev)
  await reseed(3)
  await allowed('update own solo with rev + 1', updateDoc(ref(A, `${A.uid}-3`), upd(6)))
  await reseed(3)
  await denied('update with the same rev', updateDoc(ref(A, `${A.uid}-3`), upd(5)))
  await denied('update with a stale rev (rev - 1)', updateDoc(ref(A, `${A.uid}-3`), upd(4)))
  await denied('update with rev + 2', updateDoc(ref(A, `${A.uid}-3`), upd(7)))
  await denied('update that leaves rev out', updateDoc(ref(A, `${A.uid}-3`), { save: '{"version":1}', writer: 'w', updatedAt: serverTimestamp() }))
  await denied('update changing kind to coop', updateDoc(ref(A, `${A.uid}-3`), upd(6, { kind: 'coop' })))
  await denied('update changing ownerUid', updateDoc(ref(A, `${A.uid}-3`), upd(6, { ownerUid: B.uid })))
  await denied('update changing members', updateDoc(ref(A, `${A.uid}-3`), upd(6, { members: { [A.uid]: { playerId: PLAYER_A, name: 'Zed' } } })))
  await denied('update changing memberUids (adding B)', updateDoc(ref(A, `${A.uid}-3`), upd(6, { memberUids: [A.uid, B.uid] })))
  await denied('update changing live', updateDoc(ref(A, `${A.uid}-3`), upd(6, { live: { holder: 'x', until: Date.now() + 1000 } })))
  await denied('update adding an extra field', updateDoc(ref(A, `${A.uid}-3`), upd(6, { extra: 1 })))
  await denied('update with a client-made updatedAt', updateDoc(ref(A, `${A.uid}-3`), upd(6, { updatedAt: Date.now() })))
  await denied('update with an oversize save', updateDoc(ref(A, `${A.uid}-3`), upd(6, { save: 'x'.repeat(262_145) })))
  await denied('update with an empty writer', updateDoc(ref(A, `${A.uid}-3`), upd(6, { writer: '' })))
  await denied('update of A\'s solo world by user B', updateDoc(ref(B, `${A.uid}-3`), upd(6)))
  await denied('update of a missing own slot (update of nothing)', updateDoc(ref(A, `${A.uid}-7`), upd(6)))

  // ---- Co-op worlds: no client write at all ----
  await denied('owner update of a co-op world, rev + 1', updateDoc(ref(A, `${A.uid}-4`), upd(8)))
  await denied('member update of a co-op world, rev + 1', updateDoc(ref(B, `${A.uid}-4`), upd(8)))
  await denied('owner update of a co-op world changing only the name', updateDoc(ref(A, `${A.uid}-4`), { name: 'x', rev: 8, writer: 'w', updatedAt: serverTimestamp(), save: '{"version":1}' }))
  await denied('owner overwrite of a co-op world with a new solo document', setDoc(ref(A, `${A.uid}-4`), newSolo(A.uid, PLAYER_A, { rev: 8 })))
  await denied('non-member update of a co-op world', updateDoc(ref(C, `${A.uid}-4`), upd(8)))

  // ---- Delete ----
  await denied('delete of an own solo world', deleteDoc(ref(A, `${A.uid}-0`)))
  await denied('delete of a co-op world by the owner', deleteDoc(ref(A, `${A.uid}-5`)))
  await denied('delete of a co-op world by a member', deleteDoc(ref(B, `${A.uid}-5`)))
  await denied('delete of a free own slot', deleteDoc(ref(A, `${A.uid}-2`)))
  await denied('signed-out delete', deleteDoc(ref(OUT, `${A.uid}-0`)))

  // ---- Other collections ----
  await denied('read of another collection', getDoc(doc(A.db, 'users', A.uid)))
  await denied('write to another collection', setDoc(doc(A.db, 'users', A.uid), { x: 1 }))
  await denied('list of another collection', getDocs(collection(A.db, 'users')))
  await denied('write to a nested path under worlds', setDoc(doc(A.db, 'worlds', `${A.uid}-0`, 'sub', 'x'), { x: 1 }))
} catch (error) {
  crashed = true
  console.error(error)
  check('script ran to the end', false, String(error?.message ?? error))
} finally {
  for (const app of apps) await deleteApp(app).catch(() => {})
  if (adminApp) await deleteAdmin(adminApp).catch(() => {})
  await emu.stop()
}
const bad = failed()
console.log(bad === 0 && !crashed ? `RESULT: PASS (${checksCount()} checks)` : `RESULT: FAIL (${bad} failed checks)`)
process.exit(bad === 0 && !crashed ? 0 : 1)
