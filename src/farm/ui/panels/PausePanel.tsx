// The pause sheet (specs/farm/ui.md rule 8, pause row). In co-op it also shows the room code with Copy, the player
// count and each player's connection word, at every width (rule 8.6).
import type { SessionPlayer } from '../../protocol/session.ts'
import { RoomCode } from '../hud/RoomCard.tsx'
import type { WorldSettings } from '../../engine/index.ts'
import type { SaveLine } from './cloud-text.ts'
import { settingFacts } from './farm-settings.ts'
import { Sheet } from './Sheet.tsx'

export interface PausePanelProps {
  mode: 'solo' | 'coop'
  /** "Last saved at 14:02.", or the cloud line of a saved world (rule 16.7). */ save: SaveLine
  /** The farm's own settings, for a guest too (almanac.md rule 14.9). */ settings: WorldSettings
  /** Co-op: the room's players (rule 8.6). Omit in solo. */
  players?: readonly SessionPlayer[]
  /** Co-op: the room code. Omit in solo. */
  roomCode?: string
  /** Player cap, 4. */
  maxPlayers?: number
  onResume(): void
  onControls(): void
  onGuide(): void
  /** Solo "Save and quit" / co-op "Leave farm". */ onQuit(): void
  /** Close button (same as Resume). */ onClose(): void
}

export function PausePanel({ mode, save, settings, players, roomCode, maxPlayers = 4, onResume, onControls, onGuide, onQuit, onClose }: PausePanelProps) {
  return (
    <Sheet title={mode === 'solo' ? 'Paused' : 'Menu'} onClose={onClose}>
      {mode === 'coop' ? <p className="pnl-meta">The farm keeps running while this menu is open.</p> : null}
      <div className="pnl-stack">
        <button type="button" className="tw-btn tw-btn-primary" onClick={onResume}>
          Resume
        </button>
        <button type="button" className="tw-btn" onClick={onGuide}>
          How to play
        </button>
        <button type="button" className="tw-btn" onClick={onControls}>
          Controls
        </button>
        <button type="button" className="tw-btn" onClick={onQuit}>
          {mode === 'solo' ? 'Save and quit' : 'Leave farm'}
        </button>
      </div>
      <p className={save.warn ? 'tw-warn pnl-line' : 'tw-label pnl-line'}>{save.text}</p>
      {mode !== 'coop' || roomCode === undefined ? null : (
        <div className="pnl-pause-players">
          <h3 className="pnl-sub">Room</h3>
          <RoomCode code={roomCode} className="pnl-room-code" />
          <p className="tw-label pnl-line">
            <span className="tw-num">{players?.length ?? 0}</span> of <span className="tw-num">{maxPlayers}</span> players
          </p>
          <ul className="pnl-list">
            {(players ?? []).map((p) => (
              <li key={p.id} className="pnl-row pnl-player-row">
                <span className="pnl-name">
                  {p.name}
                  {p.isLocal ? <span className="tw-label"> (you)</span> : null}
                </span>
                {p.connected ? <span className="tw-label">here</span> : <span className="tw-warn">reconnecting</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      <h3 className="pnl-sub">World settings</h3>
      <dl className="pnl-facts pnl-settings-facts">
        {settingFacts(settings).map((fact) => (
          <div key={fact.label}>
            <dt>{fact.label}</dt>
            <dd>{fact.value}</dd>
          </div>
        ))}
      </dl>
    </Sheet>
  )
}
