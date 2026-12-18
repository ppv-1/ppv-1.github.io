import { useFocusOnMount } from '../hooks.ts'

export interface MenuProps {
  /** Best Sprint time text, or null when there is none yet. */
  bestText: string | null
  /** `controlsHint(keys)`: the current bindings in one line (ui.md rule 15.11). */
  hint: string
  onSprint: () => void
  onVersus: () => void
  onSettings: () => void
}

export function Menu({ bestText, hint, onSprint, onVersus, onSettings }: MenuProps) {
  const heading = useFocusOnMount<HTMLHeadingElement>()
  return (
    <main className="screen">
      <h1 className="screen-title" ref={heading} tabIndex={-1}>
        tet
      </h1>
      <nav className="stack" aria-label="Main menu">
        <button type="button" className="btn btn-primary" onClick={onSprint}>
          40-Line Sprint
          <span className="btn-sub">{bestText === null ? 'No best yet' : `Best ${bestText}`}</span>
        </button>
        <button type="button" className="btn" onClick={onVersus}>
          Versus
        </button>
        <button type="button" className="btn" onClick={onSettings}>
          Settings
        </button>
      </nav>
      <p className="muted controls-hint">{hint}</p>
    </main>
  )
}
