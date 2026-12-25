// Fixed key table of specs/farm/ui.md rule 6. Keys are matched by `event.code`, so the table holds physical
// positions and stays correct on any keyboard layout. Not rebindable (out of scope).
import { LOG_ON, SKILLS_ON, YEAR_GOALS_ON } from '../../engine/index.ts'

/** The book exists (specs/farm/ledger.md rule 8.1). Until then its key is not bound. */
export const LEDGER_ON: boolean = SKILLS_ON || LOG_ON || YEAR_GOALS_ON

export type FarmAction =
  | 'moveUp'
  | 'moveDown'
  | 'moveLeft'
  | 'moveRight'
  | 'run'
  | 'use'
  | 'interact'
  | 'slot1'
  | 'slot2'
  | 'slot3'
  | 'slot4'
  | 'slot5'
  | 'slot6'
  | 'slot7'
  | 'slot8'
  | 'slotPrev'
  | 'slotNext'
  | 'inventory'
  | 'map'
  | 'ledger'
  | 'pause'
  | 'ping'
  | 'cheer'

/** Every action, in the order the Controls overlay lists them. */
export const FARM_ACTIONS: readonly FarmAction[] = [
  'moveUp',
  'moveDown',
  'moveLeft',
  'moveRight',
  'run',
  'use',
  'interact',
  'slot1',
  'slot2',
  'slot3',
  'slot4',
  'slot5',
  'slot6',
  'slot7',
  'slot8',
  'slotPrev',
  'slotNext',
  'inventory',
  'map',
  ...(LEDGER_ON ? (['ledger'] as const) : []),
  'pause',
  'ping',
  'cheer',
]

export const DEFAULT_BINDINGS: Readonly<Record<FarmAction, readonly string[]>> = {
  moveUp: ['KeyW', 'ArrowUp'],
  moveDown: ['KeyS', 'ArrowDown'],
  moveLeft: ['KeyA', 'ArrowLeft'],
  moveRight: ['KeyD', 'ArrowRight'],
  run: ['ShiftLeft', 'ShiftRight'],
  use: ['Space'],
  interact: ['KeyE'],
  slot1: ['Digit1', 'Numpad1'],
  slot2: ['Digit2', 'Numpad2'],
  slot3: ['Digit3', 'Numpad3'],
  slot4: ['Digit4', 'Numpad4'],
  slot5: ['Digit5', 'Numpad5'],
  slot6: ['Digit6', 'Numpad6'],
  slot7: ['Digit7', 'Numpad7'],
  slot8: ['Digit8', 'Numpad8'],
  slotPrev: ['KeyQ'],
  slotNext: ['KeyR'],
  inventory: ['KeyI'],
  map: ['KeyM'],
  ledger: ['KeyL'],
  pause: ['Escape'],
  // Co-op signals (almanac.md rule 9.6): F marks a tile, C cheers.
  ping: ['KeyF'],
  cheer: ['KeyC'],
}

const ACTION_OF_CODE: ReadonlyMap<string, FarmAction> = new Map(
  FARM_ACTIONS.flatMap((action) => DEFAULT_BINDINGS[action].map((code) => [code, action] as const)),
)

/** The action bound to `code`, or null for an unbound code. */
export function actionOf(code: string): FarmAction | null {
  return ACTION_OF_CODE.get(code) ?? null
}

const SPECIAL_LABELS: Readonly<Record<string, string>> = {
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  ShiftLeft: 'Shift',
  ShiftRight: 'Shift',
  Space: 'Space',
  Escape: 'Esc',
}

/** Short label of a key code: "W", "Up", "Shift", "Space", "1", "Num 1", "Esc". An unknown code is returned as is. */
export function keyLabel(code: string): string {
  const special = SPECIAL_LABELS[code]
  if (special !== undefined) return special
  if (/^Key[A-Z]$/.test(code)) return code.slice(3)
  if (/^Digit[0-9]$/.test(code)) return code.slice(5)
  if (/^Numpad[0-9]$/.test(code)) return `Num ${code.slice(6)}`
  return code
}
