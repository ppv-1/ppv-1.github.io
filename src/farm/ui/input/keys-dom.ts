// DOM key binder of specs/farm/ui.md rule 7: the only input module that touches the DOM. It reads
// `event.code`, feeds the pure router, applies `preventDefault` when the router asks, and releases held keys
// on window blur and when the tab is hidden.
import type { InputCommand, InputRouter, KeyInput } from './router.ts'

type Listenable = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>

export interface KeyBinderOptions {
  /** Receives keydown, keyup and blur; normally `window`. */
  target: Listenable
  /** Receives visibilitychange and tells the visibility; normally `document`. */
  visibility: Listenable & { readonly visibilityState: DocumentVisibilityState }
  router: InputRouter
  /** Called with every non-empty batch of commands, in order. */
  onCommands: (commands: readonly InputCommand[]) => void
  /** Called on a movement key down that the router accepted or swallowed while asleep: clear the hover. */
  onMovementKey?: () => void
}

export interface KeyBinder {
  /** Removes every listener it added. Idempotent. */
  dispose(): void
}

/** True for an input, textarea, select or contenteditable target. Duck-typed so a non-element target is false. */
function isTextField(target: EventTarget | null): boolean {
  if (target === null || typeof target !== 'object') return false
  const el = target as { tagName?: unknown; isContentEditable?: unknown }
  if (el.isContentEditable === true) return true
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT'
}

function toKeyInput(type: 'down' | 'up', e: KeyboardEvent): KeyInput {
  return {
    type,
    code: e.code,
    repeat: e.repeat,
    ctrlKey: e.ctrlKey,
    metaKey: e.metaKey,
    altKey: e.altKey,
    inTextField: isTextField(e.target),
  }
}

/** Attaches the listeners and returns the handle that removes them. */
export function bindKeys(options: KeyBinderOptions): KeyBinder {
  const { target, visibility, router, onCommands, onMovementKey } = options
  const emit = (commands: readonly InputCommand[]): void => {
    if (commands.length > 0) onCommands(commands)
  }
  const handle = (type: 'down' | 'up', e: KeyboardEvent): void => {
    const result = router.key(toKeyInput(type, e))
    if (result.preventDefault) e.preventDefault()
    if (result.movementDown) onMovementKey?.()
    emit(result.commands)
  }
  const onKeyDown = (e: Event): void => handle('down', e as KeyboardEvent)
  const onKeyUp = (e: Event): void => handle('up', e as KeyboardEvent)
  const onBlur = (): void => emit(router.releaseAll())
  const onVisibility = (): void => {
    if (visibility.visibilityState === 'hidden') emit(router.releaseAll())
  }

  target.addEventListener('keydown', onKeyDown)
  target.addEventListener('keyup', onKeyUp)
  target.addEventListener('blur', onBlur)
  visibility.addEventListener('visibilitychange', onVisibility)
  let disposed = false
  return {
    dispose(): void {
      if (disposed) return
      disposed = true
      target.removeEventListener('keydown', onKeyDown)
      target.removeEventListener('keyup', onKeyUp)
      target.removeEventListener('blur', onBlur)
      visibility.removeEventListener('visibilitychange', onVisibility)
    },
  }
}
