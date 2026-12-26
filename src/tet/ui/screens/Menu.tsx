import { PixelShimmer } from '../bits/PixelShimmer.tsx'
import { useFocusOnMount } from '../hooks.ts'
import { Wordmark } from './Wordmark.tsx'

export interface MenuProps {
  /** Best Sprint time text, or null when there is none yet. */
  bestText: string | null
  /** `controlsHint(keys)`: the current bindings in one line (ui.md rule 15.11). */
  hint: string
  /** The Reduce motion setting: the mode buttons' pixel shimmer is off when true. */
  reducedMotion: boolean
  onSprint: () => void
  onVersus: () => void
  onSettings: () => void
}

// The Sprint tile is filled with the accent (the O colour), so its pixels use the darker pieces.
const SPRINT_TOKENS = ['--mino-j', '--mino-z', '--mino-t'] as const
const VERSUS_TOKENS = ['--mino-i', '--mino-s', '--mino-o'] as const

export function Menu({ bestText, hint, reducedMotion, onSprint, onVersus, onSettings }: MenuProps) {
  const heading = useFocusOnMount<HTMLHeadingElement>()
  return (
    <main className="screen">
      <div className="menu">
        <h1 className="wordmark" ref={heading} tabIndex={-1}>
          <span className="visually-hidden">tet</span>
          <Wordmark />
        </h1>
        <nav className="menu-nav" aria-label="Main menu">
          <button type="button" className="btn mode-tile is-primary" onClick={onSprint}>
            <PixelShimmer tokens={SPRINT_TOKENS} reduced={reducedMotion} />
            <span className="mode-name">40-Line Sprint</span>
            <span className="mode-sub">{bestText === null ? 'No best yet' : `Best ${bestText}`}</span>
          </button>
          <button type="button" className="btn mode-tile" onClick={onVersus}>
            <PixelShimmer tokens={VERSUS_TOKENS} reduced={reducedMotion} />
            <span className="mode-name">Versus</span>
            <span className="mode-sub">1v1 by room code</span>
          </button>
          <button type="button" className="btn menu-settings" onClick={onSettings}>
            Settings
          </button>
        </nav>
        <p className="muted controls-hint">{hint}</p>
        <a className="muted all-games" href="../">
          All games
        </a>
      </div>
    </main>
  )
}
