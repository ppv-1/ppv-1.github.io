// The Controls sheet (specs/farm/ui.md rules 6 and 8): the key table built from DEFAULT_BINDINGS with keyLabel.
import { controlRows } from './control-rows.ts'
import { Sheet } from './Sheet.tsx'

export interface ControlsPanelProps {
  onClose(): void
}

export function ControlsPanel({ onClose }: ControlsPanelProps) {
  return (
    <Sheet title="Controls" onClose={onClose} className="pnl-controls">
      <table className="pnl-table">
        <thead>
          <tr>
            <th scope="col" className="tw-label">Action</th>
            <th scope="col" className="tw-label">Keys</th>
            <th scope="col" className="tw-label">Mouse</th>
          </tr>
        </thead>
        <tbody>
          {controlRows().map((row) => (
            <tr key={row.label}>
              <th scope="row">{row.label}</th>
              <td>
                {row.keys.map((group, g) => (
                  <span key={g} className="pnl-keys">
                    {g > 0 ? <span className="pnl-or"> or </span> : null}
                    {group.map((label, i) => (
                      <span key={i}>
                        {i > 0 ? <span className="pnl-or"> to </span> : null}
                        <kbd className="tw-kbd">{label}</kbd>
                      </span>
                    ))}
                  </span>
                ))}
              </td>
              <td className="pnl-mouse">{row.mouse}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Sheet>
  )
}
