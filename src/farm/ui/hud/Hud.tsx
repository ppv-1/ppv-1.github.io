// The play HUD (specs/farm/ui.md rules 9, 15.6, 15.7): one status strip along the top (clock, date, gold, energy,
// co-op room, the "Not saved" chip), and at the bottom the banner, the action line or toast, and the hotbar strip. The clock and dates are written by the frame loop through `clock`.
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { countHudCommit } from '../session/probe.ts'
import { ItemIcon } from '../panels/ItemIcon.tsx'
import type { CloudStatus } from '../../protocol/session.ts'
import { saveChip } from '../panels/cloud-text.ts'
import type { ClockWriter } from './clock-writer.ts'
import { Hotbar } from './Hotbar.tsx'
import { RoomCode } from './RoomCard.tsx'
import { FishingTicket } from './FishingTicket.tsx'
import type { RingWriter, Ticket } from './fishing-ticket.ts'
import { MachineCard } from './MachineCard.tsx'
import { StockCard } from './StockCard.tsx'
import type { HudSnapshot } from './snapshot.ts'
import './hud.css'

/** Co-op room code and player count shown in the status strip (rules 15.6, 15.7). */
export interface HudRoomBadge {
  code: string
  /** Present players. */ count: number
  /** Player cap, 4. */ max: number
}

export interface HudProps {
  /** The last published snapshot (rule 9); null draws the frame with empty values. */
  snapshot: HudSnapshot | null
  /** The writer the frame loop calls; `Hud` attaches its clock, date and short-date nodes to it. */
  clock: ClockWriter
  /** The current toast (rule 10), or null. It replaces the action line while set; the caller clears it after TOAST_MS. */
  toast: string | null
  /** Good news: the toast carries no warning mark. */ toastGood?: boolean
  /** Atlas frame drawn before the toast, e.g. the ink seal of a year goal (ledger.md rule 8.5). */ toastIcon?: string | null
  /** A hotbar slot was clicked (the caller sends `selectSlot`). */
  onSelectSlot(slot: number): void
  /** Co-op only: room code and player count for the strip. Null or absent in solo. */
  room?: HudRoomBadge | null
  /** A banner (`Banner`), placed directly above the action line, which it hides so its action is named once (rule 8.6). */
  banner?: ReactNode
  /** A saved world: how its cloud copy stands (rule 16.7). Null or absent for a farm kept only in the browser. */
  cloud?: CloudStatus | null
  mode?: 'solo' | 'coop'
  /** An overlay is open: the action line is hidden, so a sheet's reason is not repeated under it (rule 8, shop row). */
  overlayOpen?: boolean
  /** The first-steps card (`TipsCard`), directly above the action line; not drawn with a banner or an open overlay (rule 17.4). */
  tips?: ReactNode
  /** `fishingTicket(game)`: it takes the place of the action line (pantry.md rule 7.12). */ ticket?: Ticket | null
  /** Sets the size of the ticket's rings each frame. */ rings?: RingWriter
  /** The question on the machine card was answered; true lifts the machine (pantry.md rule 7.2e). */ onMachineAnswer?(lift: boolean): void
}

/** Energy bar cells (rule 15.6). */
const ENERGY_CELLS = 10

const EMPTY_SLOTS = Array.from({ length: 8 }, (_, slot) => ({
  slot,
  key: String(slot + 1),
  item: null,
  rarity: 'common' as const,
  frame: '',
  name: '',
  count: 0,
  countText: '',
  selected: false,
}))

/** Splits "Space: Till" into its key cap and text; a hint without a key gives a null key. */
function splitHint(hint: string): { key: string | null; text: string } {
  const match = /^(Space|E): (.+)$/.exec(hint)
  return match === null ? { key: null, text: hint } : { key: match[1] ?? null, text: match[2] ?? '' }
}

/** One key and what it does, or plain text. */
function Hint({ hint }: { hint: string }) {
  const { key, text } = splitHint(hint)
  return (
    <span className="hud-hint">
      {key === null ? null : <kbd className="tw-kbd">{key}</kbd>}
      <span className="hud-action-text">{text}</span>
    </span>
  )
}

export function Hud({ snapshot, clock, toast, toastGood = false, toastIcon = null, onSelectSlot, room, banner, cloud = null, mode = 'solo', overlayOpen = false, tips, ticket = null, rings, onMachineAnswer }: HudProps) {
  const clockRef = useRef<HTMLSpanElement>(null)
  const dateRef = useRef<HTMLSpanElement>(null)
  const shortRef = useRef<HTMLSpanElement>(null)

  // The strip renders only once the first snapshot exists, never placeholder zeros (rule 9), so the clock nodes
  // are attached again when it appears.
  const ready = snapshot !== null
  useLayoutEffect(() => {
    clock.attach({ clock: clockRef.current, date: dateRef.current, shortDate: shortRef.current })
    return () => clock.attach(null)
  }, [clock, ready])

  useEffect(() => {
    countHudCommit()
  })

  const weather = snapshot?.weather ?? null
  const gold = snapshot?.gold ?? 0
  const energy = snapshot?.energy ?? 0
  const maxEnergy = snapshot?.maxEnergy ?? 0
  const filled = maxEnergy <= 0 ? 0 : Math.ceil((energy / maxEnergy) * ENERGY_CELLS)
  const hint = snapshot?.hint ?? ''
  const second = snapshot?.hintSecond ?? ''
  const note = snapshot?.hintNote ?? ''
  const chip = saveChip(cloud, mode, snapshot?.saveFailed === true)
  const shownTicket = overlayOpen || banner != null ? null : ticket
  const machine = snapshot?.machine ?? null
  const shownMachine = machine !== null && (!overlayOpen || machine.question !== null) ? machine : null
  // A ticket or a machine card stands in place of the line, which then only speaks. A toast is still shown.
  const spoken = shownTicket?.live ?? hint
  const lineText = toast ?? spoken
  const silent = toast === null && (shownTicket !== null || shownMachine !== null)
  const lineClass =
    banner != null ? ' hud-action-gone' : lineText === '' || overlayOpen ? ' hud-action-empty' : silent ? ` hud-action-spoken${shownTicket === null ? '' : ' hud-action-out'}` : ''

  return (
    <div className="hud">
      {snapshot === null ? null : (
      <div className="tw-card hud-status" role="group" aria-label="Farm status">
        <span className="hud-time">
          <span ref={clockRef} className="hud-clock tw-num" />
          <span ref={dateRef} className="hud-date" />
          <span ref={shortRef} className="hud-short-date" />
        </span>
        {weather === null ? null : (
          <span className="hud-weather">
            <span className="hud-sky" title={`Today: ${weather.today.word.toLowerCase()}`}>
              <ItemIcon frame={weather.today.icon} size={16} />
              <span className="hud-sky-word">{weather.today.word}</span>
            </span>
            <span className="hud-sky hud-tomorrow" title={`Tomorrow: ${weather.tomorrow.word.toLowerCase()}`}>
              <ItemIcon frame={weather.tomorrow.icon} size={16} />
              <span className="hud-sky-word">Tomorrow: {weather.tomorrow.word.toLowerCase()}</span>
            </span>
          </span>
        )}
        <span className="hud-part hud-gold">
          <ItemIcon frame="icon.gold" size={16} />
          <span className="tw-visually-hidden">Gold</span>
          <span className="hud-num tw-num">{gold}</span>
        </span>
        <span className="hud-part hud-energy">
          <ItemIcon frame="icon.energy" size={16} />
          <span className="tw-visually-hidden">Energy</span>
          <span className="hud-num tw-num">{snapshot.energyText}</span>
          <span className="hud-meter" aria-hidden="true">
            {Array.from({ length: ENERGY_CELLS }, (_, i) => (
              <span key={i} className={i < filled ? 'hud-cell hud-cell-on' : 'hud-cell'} />
            ))}
          </span>
          {snapshot?.lowEnergy === true ? <span className="tw-warn hud-tired">Tired</span> : null}
        </span>
        {room === undefined || room === null ? null : (
          <span className="hud-part hud-room">
            <span className="tw-label hud-room-label">Room</span>
            <RoomCode code={room.code} className="hud-room-wide" inPlay />
            <span className="hud-num tw-num hud-room-narrow">{room.code}</span>
            <span className="hud-num tw-num" aria-label={`${room.count} of ${room.max} players`}>
              {room.count}/{room.max}
            </span>
          </span>
        )}
        {chip === null ? null : (
          <span className="tw-warn hud-chip" role="status" title={chip.title}>
            {chip.text}
          </span>
        )}
      </div>
      )}
      <div className="hud-bottom">
        {banner ?? null}
        {banner != null || overlayOpen || shownTicket !== null ? null : (tips ?? null)}
        <div className={`tw-card hud-action${lineClass}`} aria-live="polite">
          {toast !== null ? (
            <>
              {toastIcon === null ? null : <ItemIcon frame={toastIcon} size={16} />}
              <span className={toastGood ? 'hud-action-text' : 'tw-warn hud-action-text'}>{toast}</span>
            </>
          ) : (
            <>
              <Hint hint={spoken} />
              {second === '' ? null : <Hint hint={second} />}
              {note === '' ? null : <span className="tw-label hud-action-note">{note}</span>}
            </>
          )}
        </div>
        {shownTicket === null ? null : <FishingTicket ticket={shownTicket} rings={rings} />}
        <Hotbar slots={snapshot?.hotbar ?? EMPTY_SLOTS} onSelectSlot={onSelectSlot} />
      </div>
      {snapshot === null || snapshot.stock === null || overlayOpen ? null : <StockCard card={snapshot.stock} />}
      {shownMachine === null ? null : <MachineCard card={shownMachine} onAnswer={onMachineAnswer} />}
    </div>
  )
}
