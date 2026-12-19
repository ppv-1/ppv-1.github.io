import { afterEach, describe, expect, it } from 'vitest'
import { ERR, worldSlotIds } from '../../src/farm/protocol/index.ts'
import { MemoryAccounts } from './accounts/memory.ts'
import type { Harness} from './test-helpers.ts';
import { TEST_TIMEOUT_MS, failure, sleep, waitFor } from './test-helpers.ts'
import { accountJoin, createWorld, makeUser, startWith } from './world-helpers.ts'

let harness: Harness | null = null
afterEach(async () => {
  await harness?.stop().catch(() => undefined)
  harness = null
})

describe('review: shutdown', () => {
  it('3 writes and releases within the bound although another join is still being verified', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    const b = await makeUser(backend, 2)
    harness = await startWith(backend, { worldSaveIntervalMs: 3_600_000, closeWriteMs: 1500 })
    const h = harness
    const room = await createWorld(h, a)
    const id = worldSlotIds(a.uid)[0] ?? ''
    const before = backend.calls.filter((c) => c === 'verify').length
    const release = backend.hold('verify')
    const joining = failure(h.client.joinById(room.roomId, accountJoin(b)))
    await waitFor('the verify to be held', () => backend.calls.filter((c) => c === 'verify').length > before)
    const closing = h.server.close()
    await sleep(2200)
    expect(backend.writes.length).toBeGreaterThanOrEqual(1)
    expect(backend.worldOf(id)?.live).toBeNull()
    release()
    await joining.catch(() => undefined)
    await closing.catch(() => undefined)
    harness = null
  }, TEST_TIMEOUT_MS)

  it('3 refuses a join that was still being verified when the room ended while the server stays up', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    const b = await makeUser(backend, 2)
    harness = await startWith(backend, { worldSaveIntervalMs: 200 })
    const room = await createWorld(harness, a)
    const id = worldSlotIds(a.uid)[0] ?? ''
    const before = backend.calls.filter((c) => c === 'verify').length
    const release = backend.hold('verify')
    const joining = failure(harness.client.joinById(room.roomId, accountJoin(b)))
    await waitFor('the verify to be held', () => backend.calls.filter((c) => c === 'verify').length > before)
    const ended = new Promise<void>((resolve) => room.onLeave(() => resolve()))
    const stored = backend.worldOf(id)
    if (stored === undefined) throw new Error('no world')
    // Another server took the lease: this room must end.
    backend.putWorld(stored.doc, { holder: 'another', until: Date.now() + 90_000 })
    await ended
    release()
    expect((await joining).code).toBe(ERR.closing)
  }, TEST_TIMEOUT_MS)
})
