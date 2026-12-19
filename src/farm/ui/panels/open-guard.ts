// The summary and ended sheets open by themselves during play, so a key press meant for the game must not dismiss
// them unread: their button ignores activation for a short time after opening (specs/farm/ui.md rule 8.5). Pure.

/** How long after opening the button of `summary` and `ended` ignores activation, real ms. */
export const SUMMARY_GUARD_MS = 600

/** Keys that press the sheet's button while focus is on the sheet itself. Space never does: it waters. */
const ACTIVATE_CODES: ReadonlySet<string> = new Set(['Enter', 'NumpadEnter', 'KeyE'])

export interface OpenGuard {
  /** True when an activation at `nowMs` counts. */
  accepts(nowMs: number): boolean
  /** True when this key-down on the sheet presses its button: after the guard, Enter or E, and not a held key. */
  keyActivates(event: { code: string; repeat: boolean }, nowMs: number): boolean
}

export function createOpenGuard(openedAtMs: number, windowMs: number = SUMMARY_GUARD_MS): OpenGuard {
  const accepts = (nowMs: number): boolean => nowMs - openedAtMs >= windowMs
  return {
    accepts,
    keyActivates: (event, nowMs) => !event.repeat && ACTIVATE_CODES.has(event.code) && accepts(nowMs),
  }
}
