// Quantity stepper shared by the shop and shipping rows: minus, a number field, plus. The typed text is local so
// the field may be empty while typing; every change reports a clamped whole number.
import { useState } from 'react'
import { MIN_QUANTITY, clampQuantity } from './rows.ts'

export interface QuantityFieldProps {
  value: number
  max: number
  /** "Dewbulb seeds", for the accessible names. */ itemName: string
  onChange(quantity: number): void
}

export function QuantityField({ value, max, itemName, onChange }: QuantityFieldProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const set = (n: number): void => {
    setDraft(null)
    onChange(clampQuantity(n, max))
  }
  return (
    <span className="pnl-qty">
      <button
        type="button"
        className="tw-btn pnl-step"
        aria-label={`Fewer ${itemName}`}
        aria-disabled={value <= MIN_QUANTITY}
        onClick={() => set(value - 1)}
      >
        -
      </button>
      <input
        className="pnl-qty-input tw-num"
        type="number"
        inputMode="numeric"
        min={MIN_QUANTITY}
        max={max}
        aria-label={`How many ${itemName}`}
        value={draft ?? String(value)}
        onChange={(event) => {
          const text = event.target.value
          setDraft(text)
          if (text !== '') onChange(clampQuantity(Number(text), max))
        }}
        onBlur={() => setDraft(null)}
      />
      <button
        type="button"
        className="tw-btn pnl-step"
        aria-label={`More ${itemName}`}
        aria-disabled={value >= max}
        onClick={() => set(value + 1)}
      >
        +
      </button>
    </span>
  )
}
