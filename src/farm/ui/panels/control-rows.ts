// Rows of the Controls sheet (specs/farm/ui.md rules 6 and 8), built from DEFAULT_BINDINGS with keyLabel. Pure.
import { PENS_ON, STORAGE_ON } from '../../engine/index.ts'
import { DEFAULT_BINDINGS, keyLabel, LEDGER_ON } from '../input/bindings.ts'
import type { FarmAction } from '../input/bindings.ts'

export interface ControlRow {
  label: string
  /** Groups of key labels; each group is one alternative. */ keys: readonly string[][]
  mouse: string
}

/** Both Shift keys share a label, which is listed once. */
function keysOf(action: FarmAction): string[][] {
  return [...new Set(DEFAULT_BINDINGS[action].map(keyLabel))].map((label) => [label])
}

/** The eight slot actions collapse into one row: "1 to 8", "Num 1 to Num 8". */
function slotKeys(): string[][] {
  const first = DEFAULT_BINDINGS.slot1
  const last = DEFAULT_BINDINGS.slot8
  return first.map((code, i) => [keyLabel(code), keyLabel(last[i] ?? code)])
}

/** One row per action; the eight slot actions share one row. */
export function controlRows(): ControlRow[] {
  return [
    { label: 'Walk up', keys: keysOf('moveUp'), mouse: '' },
    { label: 'Walk down', keys: keysOf('moveDown'), mouse: '' },
    { label: 'Walk left', keys: keysOf('moveLeft'), mouse: '' },
    { label: 'Walk right', keys: keysOf('moveRight'), mouse: '' },
    { label: 'Run (hold while walking)', keys: keysOf('run'), mouse: '' },
    { label: 'Use the item in hand (hold to repeat)', keys: keysOf('use'), mouse: 'Left click a tile in reach' },
    { label: `Harvest, ${PENS_ON ? 'tend, ' : ''}sleep, shop, ship, orders${STORAGE_ON ? ', chest' : ''} (hold to repeat)`, keys: keysOf('interact'), mouse: 'Right click a tile in reach' },
    { label: 'Pick a hotbar slot', keys: slotKeys(), mouse: 'Click a hotbar slot' },
    { label: 'Previous slot', keys: keysOf('slotPrev'), mouse: 'Wheel up over the field' },
    { label: 'Next slot', keys: keysOf('slotNext'), mouse: 'Wheel down over the field' },
    { label: 'Open the bag', keys: keysOf('inventory'), mouse: '' },
    { label: 'Open the farm map', keys: keysOf('map'), mouse: '' },
    ...(LEDGER_ON ? [{ label: 'Open the farm ledger', keys: keysOf('ledger'), mouse: '' }] : []),
    { label: 'Pause, or go back', keys: keysOf('pause'), mouse: '' },
    { label: 'Point out a tile to the team (co-op)', keys: keysOf('ping'), mouse: 'The tile under the pointer' },
    { label: 'Cheer (co-op)', keys: keysOf('cheer'), mouse: '' },
  ]
}
