// Opening, leaving and sharing a saved solo world (specs/farm/ui.md rules 16.4 to 16.6). No React: App drives these.
import type { AccountErrorKind, Accounts, SoloWorld } from '../../account/types.ts'
import type { FarmSave } from '../../engine/index.ts'

/** How long leaving a world waits for the cloud copy, and how long "Open to friends" does, ms. */
export const LEAVE_FLUSH_MS = 4000
export const SHARE_FLUSH_MS = 10_000

export const SHARE_NOT_SENT_TEXT = 'The newest copy of this world did not reach the cloud, so it was not opened. Check your connection and try again.'
export const SHARE_CONFLICT_TEXT = 'This world has two different copies. Press Play and pick one first.'

export interface StoreGate {
  readonly store: { write(save: FarmSave): boolean }
  /** While closed, writes go nowhere. They report success: the session they come from is being replaced. */
  setOpen(open: boolean): void
}

/** A session saves once more when it is disposed, which must not overwrite the copy the player just picked. */
export function createStoreGate(target: { write(save: FarmSave): boolean }): StoreGate {
  let open = true
  return {
    store: { write: (save) => (open ? target.write(save) : true) },
    setOpen(next) {
      open = next
    },
  }
}

/** Ends a world after its session wrote the last save. Waits for the cloud only when an answer can be expected. */
export async function leaveWorld(world: SoloWorld): Promise<void> {
  const { state } = world.cloud()
  if (state === 'saving' || state === 'failed') await world.flush(LEAVE_FLUSH_MS)
  world.close()
}

export type ShareResult = { ok: true } | { ok: false; error: AccountErrorKind } | { ok: false; text: string }

/** Sends the newest solo copy to the cloud, where the farm server reads it when the world opens to friends. */
export async function prepareShare(accounts: Pick<Accounts, 'openSolo'>, id: string): Promise<ShareResult> {
  const opened = await accounts.openSolo(id)
  if (!opened.ok) return { ok: false, error: opened.error }
  const world = opened.value
  try {
    if (world.conflict() !== null) return { ok: false, text: SHARE_CONFLICT_TEXT }
    if (await world.flush(SHARE_FLUSH_MS)) return { ok: true }
    return { ok: false, text: world.conflict() === null ? SHARE_NOT_SENT_TEXT : SHARE_CONFLICT_TEXT }
  } finally {
    world.close()
  }
}
