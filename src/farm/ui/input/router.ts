// Pure key router of specs/farm/ui.md rule 7.1 to 7.4. It turns key events into game commands and keeps the
// held movement keys. No DOM and no clock: `keys-dom.ts` feeds it and applies `preventDefault`.
import type { PingIntent } from '../../engine/index.ts'
import { actionOf, type FarmAction } from './bindings.ts'

/** One key event as the router sees it. `code` is `KeyboardEvent.code`. */
export interface KeyInput {
  type: 'down' | 'up'
  code: string
  repeat: boolean
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  /** The event target is an input, textarea, select or contenteditable element. */
  inTextField: boolean
}

/** `slot` is the hotbar index 0..7 (`Digit1` gives 0), the value `selectSlot` takes. */
export type InputCommand =
  | { kind: 'move'; dx: -1 | 0 | 1; dy: -1 | 0 | 1; run: boolean }
  | { kind: 'use' }
  | { kind: 'interact' }
  | { kind: 'actionUp'; action: 'use' | 'interact' }
  | { kind: 'slot'; slot: number }
  | { kind: 'cycle'; dir: -1 | 1 }
  | { kind: 'inventory' }
  | { kind: 'map' }
  | { kind: 'ledger' }
  | { kind: 'pause' }
  | { kind: 'ping'; ping: PingIntent['kind'] }

export interface KeyResult {
  commands: InputCommand[]
  /** The caller must call `event.preventDefault()`: the code is bound and the router handled it. */
  preventDefault: boolean
  /** A movement key went down (even while asleep): the caller clears the mouse hover (rule 7.5). */
  movementDown: boolean
}

export interface InputRouter {
  /** Feed one key event. */
  key(input: KeyInput): KeyResult
  /** Window blur or tab hidden: release every held code; one `move(0,0)` if the last move was non-zero, one `actionUp` if an action key was held. */
  releaseAll(): InputCommand[]
  /** Enable on the play screen with no overlay open. Disabling releases every held code like `releaseAll`. */
  setEnabled(enabled: boolean): InputCommand[]
  /**
   * The local player fell asleep or woke. While asleep only `pause` and `interact` pass. Falling asleep forgets
   * the held movement keys without emitting `move(0,0)`: the engine already cleared the move vector on `sleep`,
   * and a `move` sent while asleep would only be rejected. It does end a held action: one `actionUp` (rule 7.2a).
   */
  setAsleep(asleep: boolean): InputCommand[]
  readonly enabled: boolean
}

const MOVE_ACTIONS: ReadonlySet<FarmAction> = new Set(['moveUp', 'moveDown', 'moveLeft', 'moveRight'])
const SLOT_ACTIONS: readonly FarmAction[] = ['slot1', 'slot2', 'slot3', 'slot4', 'slot5', 'slot6', 'slot7', 'slot8']
const NONE: KeyResult = { commands: [], preventDefault: false, movementDown: false }

function commandOf(action: FarmAction): InputCommand | null {
  switch (action) {
    case 'use':
      return { kind: 'use' }
    case 'interact':
      return { kind: 'interact' }
    case 'slotPrev':
      return { kind: 'cycle', dir: -1 }
    case 'slotNext':
      return { kind: 'cycle', dir: 1 }
    case 'inventory':
      return { kind: 'inventory' }
    case 'map':
      return { kind: 'map' }
    case 'ledger':
      return { kind: 'ledger' }
    case 'pause':
      return { kind: 'pause' }
    case 'ping':
      return { kind: 'ping', ping: 'look' }
    case 'cheer':
      return { kind: 'ping', ping: 'cheer' }
    default: {
      const slot = SLOT_ACTIONS.indexOf(action)
      return slot >= 0 ? { kind: 'slot', slot } : null
    }
  }
}

/** A new router; starts disabled unless `options.enabled`. */
export function createInputRouter(options: { enabled?: boolean } = {}): InputRouter {
  let enabled = options.enabled ?? false
  let asleep = false
  // Held codes mapped to their movement action; only codes that went down through the router.
  const held = new Map<string, FarmAction>()
  let lastDx: -1 | 0 | 1 = 0
  let lastDy: -1 | 0 | 1 = 0
  // Held Shift codes: either one runs (rule 7.3).
  const heldRun = new Set<string>()
  let lastRun = false
  // At most one held action key (rule 7.2a).
  let heldAction: { code: string; action: 'use' | 'interact' } | null = null

  function endAction(): InputCommand[] {
    if (heldAction === null) return []
    const { action } = heldAction
    heldAction = null
    return [{ kind: 'actionUp', action }]
  }

  function moveIfChanged(): InputCommand[] {
    // A Map keeps insertion order, so the last entry is the newest held key (rule 7.3).
    const newest = [...held.values()].at(-1)
    const dx = newest === 'moveRight' ? 1 : newest === 'moveLeft' ? -1 : 0
    const dy = newest === 'moveDown' ? 1 : newest === 'moveUp' ? -1 : 0
    // Shift without a direction says nothing.
    const run = heldRun.size > 0 && newest !== undefined
    if (dx === lastDx && dy === lastDy && run === lastRun) return []
    lastDx = dx
    lastDy = dy
    lastRun = run
    return [{ kind: 'move', dx, dy, run }]
  }

  function releaseAll(): InputCommand[] {
    held.clear()
    heldRun.clear()
    return [...moveIfChanged(), ...endAction()]
  }

  function key(input: KeyInput): KeyResult {
    const action = actionOf(input.code)
    if (action === null) return NONE
    if (input.type === 'up') {
      // An up always releases a code the router saw go down, even in a text field or while disabled.
      if (heldAction?.code === input.code) return { commands: endAction(), preventDefault: !input.inTextField, movementDown: false }
      if (!held.delete(input.code) && !heldRun.delete(input.code)) return NONE
      return { commands: moveIfChanged(), preventDefault: !input.inTextField, movementDown: false }
    }
    if (input.repeat || input.ctrlKey || input.metaKey || input.altKey || input.inTextField || !enabled) return NONE
    const isMove = MOVE_ACTIONS.has(action)
    if (asleep && action !== 'pause' && action !== 'interact') {
      return { commands: [], preventDefault: true, movementDown: isMove }
    }
    if (isMove) {
      held.set(input.code, action)
      return { commands: moveIfChanged(), preventDefault: true, movementDown: true }
    }
    if (action === 'run') {
      heldRun.add(input.code)
      return { commands: moveIfChanged(), preventDefault: true, movementDown: false }
    }
    const command = commandOf(action)
    const commands = command === null ? [] : [command]
    if ((action === 'use' || action === 'interact') && !asleep) {
      commands.unshift(...endAction())
      heldAction = { code: input.code, action }
    }
    return { commands, preventDefault: true, movementDown: false }
  }

  return {
    key,
    releaseAll,
    setEnabled(next: boolean): InputCommand[] {
      enabled = next
      return next ? [] : releaseAll()
    },
    setAsleep(next: boolean): InputCommand[] {
      let commands: InputCommand[] = []
      if (next && !asleep) {
        held.clear()
        heldRun.clear()
        lastDx = 0
        lastDy = 0
        lastRun = false
        commands = endAction()
      }
      asleep = next
      return commands
    },
    get enabled(): boolean {
      return enabled
    },
  }
}
