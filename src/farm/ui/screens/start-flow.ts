// Start decisions of the menu and co-op screens (specs/farm/ui.md rule 2.7). Pure over an injected SaveStore: each
// function reads the store when a button is pressed, never a copy taken when the screen mounted, so a save that
// another tab wrote is seen.
import type { FarmSave } from '../../engine/index.ts'
import type { LoadResult, SaveStore } from '../storage.ts'

/** True when `farm.save` holds anything, so a new farm must ask first (rule 8, confirmNew). */
export function needsConfirm(load: LoadResult): boolean {
  return load.kind === 'ok' || load.kind === 'corrupt' || load.kind === 'newer'
}

/** What making a new farm does to the saved one, or null when nothing is saved (rule 8, confirmNew and coop). */
export function replaceText(load: LoadResult): string | null {
  return needsConfirm(load) ? `The current farm (${load.kind === 'ok' ? load.label : 'unreadable'}) is replaced and kept as a backup.` : null
}

/** New farm pressed: the fresh load, and whether to open confirmNew or start at once. */
export function newFarmStep(store: SaveStore): { load: LoadResult; confirm: boolean } {
  const load = store.load()
  return { load, confirm: needsConfirm(load) }
}

/** Continue pressed: the newest `ok` save, or null when it is gone or unreadable now. */
export function continueStep(store: SaveStore): { load: LoadResult; save: FarmSave | null } {
  const load = store.load()
  return { load, save: load.kind === 'ok' ? load.save : null }
}

/**
 * One Host attempt chain: the first Host press and every Retry of it. The backup decision is taken once, at the
 * first press, so a Retry never backs up the co-op snapshot that the failed attempt may already have written.
 */
export interface HostChain {
  /** The solo save the host brings, or null for a new farm. */
  readonly hostSave: FarmSave | null
  /** True until the first good write of a new farm over an existing save, which goes through `replace`. */
  backupPending: boolean
}

/** Host pressed (not Retry): reads the store now. */
export function beginHostChain(store: SaveStore, useSave: boolean): HostChain {
  const load = store.load()
  const hostSave = useSave && load.kind === 'ok' ? load.save : null
  return { hostSave, backupPending: hostSave === null && load.kind !== 'none' && load.kind !== 'unavailable' }
}

/** The host's own save write for a chain: `replace` once while a backup is pending, then `write`. */
export function chainSaveWriter(store: SaveStore, chain: HostChain): (save: FarmSave) => boolean {
  return (save) => {
    const ok = chain.backupPending ? store.replace(save) : store.write(save)
    if (ok) chain.backupPending = false
    return ok
  }
}
