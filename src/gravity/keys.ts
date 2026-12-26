// Key bindings (specs/gravity/game.md rule 14). A binding is a `KeyboardEvent.code`, `Mouse` and the button number, or
// `WheelUp` or `WheelDown`.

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
  ['tapStrafe', 'Tap strafe', 'WheelUp'],
  ['restart', 'Start again', 'KeyR'],
] as const

export type Action = (typeof ACTIONS)[number][0]
/** The first key of a control and an optional second one, '' when there is none. The first is never empty. */
export type Pair = readonly [string, string]
export type Keys = Readonly<Record<Action, Pair>>

export const DEFAULT_KEYS = Object.fromEntries(ACTIONS.map(([action, , code]) => [action, [code, '']])) as unknown as Keys

/** Left and right Shift, Ctrl and Alt count as one key. */
export const normalCode = (code: string): string => code.replace(/^(Shift|Control|Alt)Right$/, '$1Left')

/**
 * Puts `code` in a slot (0 or 1) of an action; '' empties the second slot. Whoever had the key takes the old one of this
 * slot. Returns null when that would leave another action without any key.
 */
export function rebind(keys: Keys, action: Action, slot: 0 | 1, code: string): Keys | null {
  const old = keys[action][slot]
  const next: Record<Action, Pair> = { ...keys }
  const put = (to: Action, at: number, key: string): void => {
    const [first, second] = at === 0 ? [key, next[to][1]] : [next[to][0], key]
    next[to] = first === '' ? [second, ''] : [first, second]
  }
  if (code !== '') {
    for (const [other] of ACTIONS) {
      const at = keys[other].indexOf(code)
      if (at < 0) continue
      // Its own other slot: the two change places, or nothing happens when this one is empty.
      if (other === action) return at === slot || old === '' ? keys : { ...keys, [action]: [keys[action][1], keys[action][0]] }
      put(other, at, old)
      if (next[other][0] === '') return null
    }
  }
  put(action, slot, code)
  return next[action][0] === '' ? null : next
}

/** Stored text to bindings. A control newer than the text gets its default; anything damaged or doubled gives all defaults. */
export function parseKeys(text: string | null): Keys {
  try {
    const stored = JSON.parse(text ?? '') as Partial<Record<Action, unknown>> | null
    const pairs = ACTIONS.map(([action, , code]): unknown[] => {
      const value = stored?.[action] ?? code
      // One plain key per control, as it was stored before there were second keys.
      return Array.isArray(value) ? value : [value, '']
    })
    const codes = pairs.flat().filter((c) => c !== '')
    const sound = pairs.every((p) => p.length === 2 && p[0] !== '' && p.every((c) => typeof c === 'string'))
    if (sound && new Set(codes).size === codes.length) return Object.fromEntries(ACTIONS.map(([action], i) => [action, pairs[i]])) as unknown as Keys
  } catch {
    // Not JSON: nothing stored yet, or damaged.
  }
  return DEFAULT_KEYS
}

const NAMES: Record<string, string> = {
  ControlLeft: 'Ctrl', ShiftLeft: 'Shift', AltLeft: 'Alt', Mouse0: 'Left mouse', Mouse1: 'Middle mouse', Mouse2: 'Right mouse', WheelUp: 'Scroll up', WheelDown: 'Scroll down',
}

export function keyName(code: string): string {
  if (code === '') return 'None'
  if (NAMES[code]) return NAMES[code]
  const mouse = /^Mouse(\d+)$/.exec(code)
  if (mouse) return `Mouse ${Number(mouse[1]) + 1}`
  const arrow = /^Arrow(.+)$/.exec(code)
  if (arrow) return `${arrow[1]} arrow`
  return code.replace(/^(Key|Digit)/, '').replace(/([a-z])([A-Z0-9])/g, '$1 $2')
}
