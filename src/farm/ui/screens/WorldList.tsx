// "My worlds" on the signed-in menu (specs/farm/ui.md rules 16.1, 16.3). The list scrolls by itself, so New world and
// the buttons beside it stay in reach with any number of rows.
import type { AccountsState, WorldRow } from '../../account/types.ts'
import { ACCOUNT_LOADING_TEXT, ACCOUNT_UNAVAILABLE_TEXT, cloudReach, localTz, worldMaking, worldRowView } from './worlds-view.ts'

export interface WorldListProps {
  state: AccountsState
  /** The world being opened: its button says so and the other rows wait. */
  openingId: string | null
  onPlay(row: WorldRow): void
  onOpen(row: WorldRow): void
  onShare(row: WorldRow): void
  onDelete(row: WorldRow): void
  onNew(): void
  onRefresh(): void
}

export function WorldList({ state, openingId, onPlay, onOpen, onShare, onDelete, onNew, onRefresh }: WorldListProps) {
  const { worlds, worldsPhase } = state
  const making = worldMaking(state)
  const busy = openingId !== null
  const reach = cloudReach(state)
  const accountLoading = state.phase === 'loading'
  const loading = accountLoading || worldsPhase === 'loading' || worldsPhase === 'idle'
  const now = Date.now()
  const views = worlds.map((row) => ({ row, view: worldRowView(row, now, localTz) }))
  const offlineText = accountLoading
    ? ACCOUNT_LOADING_TEXT
    : reach === 'account'
      ? worlds.length > 0
        ? 'Your account could not be loaded. Showing worlds kept in this browser.'
        : ACCOUNT_UNAVAILABLE_TEXT
      : worlds.length > 0
        ? 'Cloud not reachable. Showing worlds kept in this browser.'
        : 'Cloud not reachable, and this browser keeps no worlds of this account.'
  const primary = views.find(({ view }) => view.action !== null)?.row.id

  return (
    <section className="tw-worlds" aria-labelledby="tw-worlds-title">
      <h2 id="tw-worlds-title" className="tw-group-title">
        My worlds
      </h2>
      {reach !== 'ok' && (
        <div className="tw-status-line" role="status">
          <p className={accountLoading ? 'tw-notice' : 'tw-notice tw-warn'}>{offlineText}</p>
          <button type="button" className="tw-btn" aria-disabled={loading} onClick={loading ? undefined : onRefresh}>
            Try again
          </button>
        </div>
      )}
      {worlds.length === 0 && reach === 'ok' && (
        <p className="tw-worlds-empty" role="status">
          {accountLoading ? ACCOUNT_LOADING_TEXT : loading ? 'Loading your worlds.' : 'No worlds yet. A world you make here opens in any browser you sign in from.'}
        </p>
      )}
      {worlds.length > 0 && (
        <ul className="tw-world-list" aria-labelledby="tw-worlds-title">
          {views.map(({ row, view }) => (
            <li key={view.id} className="tw-world">
              <div className="tw-world-text">
                <p className="tw-world-name" title={view.name}>
                  {view.name}
                </p>
                {view.date !== null && <p className="tw-num">{view.date}</p>}
                <p className="tw-label tw-num">{view.detail}</p>
                {view.blocked !== null && <p className="tw-help tw-warn">{view.blocked}</p>}
              </div>
              {(view.action !== null || view.removal !== null) && (
                <div className="tw-world-actions">
                  {view.removal !== null && (
                    <button
                      type="button"
                      className="tw-btn"
                      aria-label={`${view.removal === 'leave' ? 'Leave' : 'Delete'} ${view.name}`}
                      aria-disabled={busy}
                      onClick={() => (busy ? undefined : onDelete(row))}
                    >
                      {view.removal === 'leave' ? 'Leave' : 'Delete'}
                    </button>
                  )}
                  {view.canShare && (
                    <button
                      type="button"
                      className="tw-btn"
                      aria-label={`Open to friends: ${view.name}`}
                      aria-disabled={busy}
                      onClick={() => (busy ? undefined : onShare(row))}
                    >
                      Open to friends
                    </button>
                  )}
                  {view.action !== null && (
                    <button
                      type="button"
                      className={`tw-btn tw-world-go${view.id === primary ? ' tw-btn-primary' : ''}`}
                      aria-label={`${view.action === 'play' ? 'Play' : 'Open'} ${view.name}`}
                      aria-disabled={busy}
                      onClick={() => (busy ? undefined : view.action === 'play' ? onPlay(row) : onOpen(row))}
                    >
                      {openingId === view.id ? 'Opening' : view.action === 'play' ? 'Play' : 'Open'}
                    </button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {making.reason !== null && (
        <p id="tw-new-world-rule" className="tw-help">
          {making.reason}
        </p>
      )}
      <button
        type="button"
        className={making.can && worlds.length === 0 && !loading ? 'tw-btn tw-btn-primary' : 'tw-btn'}
        disabled={!making.can}
        aria-describedby={making.reason === null ? undefined : 'tw-new-world-rule'}
        onClick={onNew}
      >
        New world
      </button>
    </section>
  )
}
