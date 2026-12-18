// Key capture (ui.md rule 11): a pure router and a thin DOM binder.
// The router reads `event.code` only, so keyboard layouts never matter.
import { BINDABLE_ACTIONS } from '../settings.ts'
import type { BindableAction, KeyBindings } from '../settings.ts'

/** The fields of a keyboard event the router reads. */
export interface KeyLikeEvent {
  code: string
  repeat: boolean
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  timeStamp: number
  preventDefault(): void
}

/** One action edge produced by the router. `timeStamp` is the event's own, or the release time. */
export interface ActionEdge {
  action: BindableAction
  type: 'press' | 'release'
  timeStamp: number
}

export interface KeyRouter {
  /** Replace the bindings. Held actions are released first and returned. */
  setBindings(bindings: KeyBindings, timeStamp: number): ActionEdge[]
  /** Enable or disable. Disabling with keys down releases them once and returns the edges. */
  setEnabled(enabled: boolean, timeStamp: number): ActionEdge[]
  isEnabled(): boolean
  keyDown(event: KeyLikeEvent): ActionEdge[]
  keyUp(event: KeyLikeEvent): ActionEdge[]
  /** Release every held action once, in list order (blur, hidden). */
  releaseAll(timeStamp: number): ActionEdge[]
  /** Actions physically down right now, in list order. */
  held(): BindableAction[]
}

function hasShortcutModifier(event: KeyLikeEvent): boolean {
  return event.ctrlKey || event.metaKey || event.altKey
}

export function createKeyRouter(initial: KeyBindings): KeyRouter {
  let bindings = initial
  let enabled = false
  // code -> action, for keys pressed through the router and not yet released.
  const down = new Map<string, BindableAction>()

  const actionFor = (code: string): BindableAction | null => {
    for (const action of BINDABLE_ACTIONS) {
      if (bindings[action] === code) return action
    }
    return null
  }

  const releaseAll = (timeStamp: number): ActionEdge[] => {
    if (down.size === 0) return []
    const downActions = new Set(down.values())
    down.clear()
    return BINDABLE_ACTIONS.filter((a) => downActions.has(a)).map((action) => ({ action, type: 'release' as const, timeStamp }))
  }

  return {
    setBindings(next, timeStamp) {
      const edges = releaseAll(timeStamp)
      bindings = next
      return edges
    },
    setEnabled(next, timeStamp) {
      const wasEnabled = enabled
      enabled = next
      return wasEnabled && !next ? releaseAll(timeStamp) : []
    },
    isEnabled: () => enabled,
    keyDown(event) {
      if (!enabled || hasShortcutModifier(event)) return []
      const action = actionFor(event.code)
      if (action === null) return []
      event.preventDefault()
      if (event.repeat || down.has(event.code)) return []
      down.set(event.code, action)
      return [{ action, type: 'press', timeStamp: event.timeStamp }]
    },
    keyUp(event) {
      // A key pressed without modifiers is released even if a modifier is down now, so it cannot stick.
      if (!enabled) return []
      const action = down.get(event.code)
      if (action === undefined) return []
      down.delete(event.code)
      event.preventDefault()
      return [{ action, type: 'release', timeStamp: event.timeStamp }]
    },
    releaseAll,
    held: () => {
      const downActions = new Set(down.values())
      return BINDABLE_ACTIONS.filter((a) => downActions.has(a))
    },
  }
}

/**
 * Attach the router to the window (ui.md rule 11.7). `onEdges` receives every edge list that is not empty.
 * Returns a dispose function that removes every listener.
 */
export function bindKeyboard(
  win: Window,
  router: KeyRouter,
  onEdges: (edges: ActionEdge[]) => void,
  now: () => number,
): () => void {
  const emit = (edges: ActionEdge[]): void => {
    if (edges.length > 0) onEdges(edges)
  }
  const onKeyDown = (event: KeyboardEvent): void => emit(router.keyDown(event))
  const onKeyUp = (event: KeyboardEvent): void => emit(router.keyUp(event))
  const onBlur = (): void => emit(router.releaseAll(now()))
  const onVisibility = (): void => {
    if (win.document.visibilityState === 'hidden') emit(router.releaseAll(now()))
  }
  win.addEventListener('keydown', onKeyDown)
  win.addEventListener('keyup', onKeyUp)
  win.addEventListener('blur', onBlur)
  win.document.addEventListener('visibilitychange', onVisibility)
  return () => {
    win.removeEventListener('keydown', onKeyDown)
    win.removeEventListener('keyup', onKeyUp)
    win.removeEventListener('blur', onBlur)
    win.document.removeEventListener('visibilitychange', onVisibility)
  }
}
