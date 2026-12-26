// The material lines of a price: "10 wood (you have 4)", with the warning mark when the bag holds too few (specs/farm/clearing.md rule 10.6d).
import { ItemIcon } from './ItemIcon.tsx'
import type { MaterialLine } from './materials.ts'

export function MaterialCosts({ lines }: { lines: readonly MaterialLine[] }) {
  return lines.map((line) => (
    <span key={line.material} className="pnl-mat">
      <ItemIcon frame={`item.${line.material}`} size={16} />
      <span className={line.short ? 'tw-warn pnl-short' : undefined}>{line.text}</span>
    </span>
  ))
}
