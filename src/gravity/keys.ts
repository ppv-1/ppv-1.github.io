// Key bindings (specs/gravity/game.md rule 14). A binding is a `KeyboardEvent.code`, or `Mouse` and the button number.

export const ACTIONS = [
  ['forward', 'Forward', 'KeyW'],
  ['left', 'Left', 'KeyA'],
  ['back', 'Back', 'KeyS'],
  ['right', 'Right', 'KeyD'],
  ['jump', 'Jump, wall jump', 'Space'],
  ['sprint', 'Sprint', 'ShiftLeft'],
  ['slide', 'Slide', 'ControlLeft'],
  ['dive', 'Dive in air, slide on ground', 'KeyC'],
  ['grapple', 'Grapple (hold)', 'Mouse0'],
  ['superJump', 'Super jump', 'KeyE'],
  ['restart', 'Start again', 'KeyR'],
] as const

export type Action = (typeof ACTIONS)[number][0]
export type Keys = Readonly<Record<Action, string>>

export const DEFAULT_KEYS = Object.fromEntries(ACTIONS.map(([action, , code]) => [action, code])) as Keys

const STORAGE_KEY = 'gravity.keys'

/** Left and right Shift, Ctrl and Alt count as one key. */
export const normalCode = (code: string): string => code.replace(/^(Shift|Control|Alt)Right$/, '$1Left')

/** Gives `code` to an action. An action that already had it takes the old key, so none is ever without one. */
export function rebind(keys: Keys, action: Action, code: string): Keys {
  const next = { ...keys, [action]: code }
  for (const [other] of ACTIONS) if (other !== action && keys[other] === code) next[other] = keys[action]
  return next
}

/** Stored text to bindings; anything damaged or doubled gives the defaults. */
export function parseKeys(text: string | null): Keys {
  try {
    const stored = JSON.parse(text ?? '') as Partial<Record<Action, unknown>> | null
    const codes = ACTIONS.map(([action]) => stored?.[action])
    if (codes.every((c) => typeof c === 'string' && c !== '') && new Set(codes).size === codes.length) {
      return Object.fromEntries(ACTIONS.map(([action], i) => [action, codes[i]])) as Keys
    }
  } catch {
    // Not JSON: nothing stored yet, or damaged.
  }
  return DEFAULT_KEYS
}

export function loadKeys(): Keys {
  try {
    return parseKeys(localStorage.getItem(STORAGE_KEY))
  } catch {
    return DEFAULT_KEYS
  }
}

export function saveKeys(keys: Keys): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(keys))
  } catch {
    // Storage is blocked: the bindings still hold until the page closes.
  }
}

const NAMES: Record<string, string> = {
  ControlLeft: 'Ctrl', ShiftLeft: 'Shift', AltLeft: 'Alt', Mouse0: 'Left mouse', Mouse1: 'Middle mouse', Mouse2: 'Right mouse',
}

export function keyName(code: string): string {
  if (NAMES[code]) return NAMES[code]
  const mouse = /^Mouse(\d+)$/.exec(code)
  if (mouse) return `Mouse ${Number(mouse[1]) + 1}`
  const arrow = /^Arrow(.+)$/.exec(code)
  if (arrow) return `${arrow[1]} arrow`
  return code.replace(/^(Key|Digit)/, '').replace(/([a-z])([A-Z0-9])/g, '$1 $2')
}
