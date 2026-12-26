// When Tab would leave an open sheet (specs/farm/ui.md rule 8.5). Pure: elements are told apart by identity, `type` and `name`.

/** The group a radio belongs to, or null: the browser makes one Tab stop of the whole group. */
function radioGroup(el: object): unknown {
  return 'type' in el && el.type === 'radio' && 'name' in el && el.name !== '' ? el.name : null
}

function sameStop(a: object, b: object): boolean {
  return a === b || (radioGroup(a) !== null && radioGroup(a) === radioGroup(b))
}

/** Shift+Tab on `active` would go out. The sheet itself has the focus when it opened by itself. */
export function leavesBack(active: object, first: object, sheet: object): boolean {
  return active === sheet || sameStop(active, first)
}

/** Tab on `active` would go out. */
export function leavesForward(active: object, last: object): boolean {
  return sameStop(active, last)
}
