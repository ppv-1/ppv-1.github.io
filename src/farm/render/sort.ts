// Depth order of the sorted layer (ui.md rule 5.7): lower foot y first, props before players on a tie, then x, then id.
export type SortKind = 'prop' | 'player'

export interface SortKey {
  /** Bottom edge of the footprint in art px. */ footY: number
  kind: SortKind
  /** Art px. */ x: number
  id: string
}

export function compareSorted(a: SortKey, b: SortKey): number {
  if (a.footY !== b.footY) return a.footY - b.footY
  if (a.kind !== b.kind) return a.kind === 'prop' ? -1 : 1
  if (a.x !== b.x) return a.x - b.x
  // Code-unit order like the engine, never locale order.
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}
