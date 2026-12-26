// The "Mystery seeds" part of the shop sheet and the opening of a pack (specs/farm/almanac.md rules 17.4, 17.8 to 17.10).
import { useEffect, useRef, useState } from 'react'
import { ItemIcon } from './ItemIcon.tsx'
import { PACK_WARNING } from './packs.ts'
import type { Packet, PackRow } from './packs.ts'
import { stopHeldEnter, usePressGuard } from './press-guard.ts'

/** Rule 17.8: one packet turns over after another, real ms. */
const PACKET_TURN_MS = 250

export interface MysterySectionProps {
  /** `packRows(state, me)`. */ rows: readonly PackRow[]
  /** `packLeftText(state, hidden)`. */ leftText: string
  /** The pack opened since the sheet opened, or null; `id` is new for each pack; `turned` once every packet was seen open. */
  opened: { id: number; packets: readonly Packet[]; turned: boolean } | null
  reducedMotion: boolean
  onBuy(row: PackRow): void
  /** Every packet is open. */ onOpened(): void
}

/** What a pack is, what the bag still holds and, once, that today's pack is gone (rules 17.4 and 17.9). */
export function PackNotes({ leftText, soldOutText }: { leftText: string; soldOutText: string | null }) {
  return (
    <>
      <p className="tw-label">Six crops that come only from packs and grow in every season.</p>
      <p className="tw-label">One pack a day for the whole farm. {PACK_WARNING}</p>
      <p className="tw-label">{leftText}</p>
      {soldOutText === null ? null : <p className="pnl-strong">{soldOutText}</p>}
    </>
  )
}

export function MysterySection({ rows, leftText, opened, reducedMotion, onBuy, onOpened }: MysterySectionProps) {
  const mayPress = usePressGuard()
  const shared = rows[0]?.disabledReason
  const soldOut = shared === 'packSoldOut'
  // One line says it for all rows; for a closed shop that is the hours line.
  const quiet = soldOut || shared === 'shopClosed'
  return (
    <section className="pnl-mystery">
      <h3 className="pnl-sub">Mystery seeds</h3>
      <PackNotes leftText={leftText} soldOutText={soldOut ? (rows[0]?.disabledText ?? null) : null} />
      {opened === null ? null : <PacketReveal key={opened.id} packets={opened.packets} turned={opened.turned} reducedMotion={reducedMotion} onOpened={onOpened} />}
      <ul className="pnl-list">
        {rows.map((row) => {
          const reason = quiet ? null : row.disabledText
          return (
            <li key={row.size} className="pnl-row pnl-shop-row pnl-upgrade-row">
              <ItemIcon frame="icon.pack" size={32} />
              <span className="pnl-name pnl-strong">{row.name}</span>
              <span className={reason === null ? 'pnl-reason pnl-row-reason' : 'tw-warn pnl-reason pnl-row-reason'}>{reason ?? ''}</span>
              <span className="pnl-act">
                {/* Stays a button when sold out, so the keyboard focus is not lost with the purchase. */}
                <button
                  type="button"
                  className="tw-btn"
                  aria-label={`Buy a pack of ${row.size} for ${row.price} gold`}
                  aria-disabled={row.disabledReason !== null}
                  onKeyDown={stopHeldEnter}
                  onClick={() => {
                    if (row.disabledReason === null && mayPress()) onBuy(row)
                  }}
                >
                  <span>
                    Buy for <span className="tw-num">{row.price}</span>
                  </span>
                </button>
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export interface PacketRevealProps {
  packets: readonly Packet[]
  /** Already turned over before this mount (another tab was open): nothing to play or to tell again. */ turned: boolean
  reducedMotion: boolean
  onOpened(): void
}

export function PacketReveal({ packets, turned, reducedMotion, onOpened }: PacketRevealProps) {
  const [count, setCount] = useState(turned ? packets.length : 0)
  const listRef = useRef<HTMLUListElement>(null)
  const shown = reducedMotion ? packets.length : count
  const done = shown >= packets.length

  useEffect(() => {
    // A block body: newer browsers return a promise here, which React would take for a clean-up.
    void listRef.current?.scrollIntoView({ block: 'nearest' })
  }, [])

  useEffect(() => {
    if (done) {
      if (!turned) onOpened()
      return undefined
    }
    const id = window.setTimeout(() => setCount((n) => n + 1), PACKET_TURN_MS)
    return () => window.clearTimeout(id)
    // `onOpened` is left out: the parent draws again several times a second, and that must not restart the timer.
  }, [shown, done])

  useEffect(() => {
    if (done) return undefined
    const from = performance.now()
    const turnAll = (): boolean => {
      // The second half of a double press on Buy is no wish to skip.
      if (performance.now() - from < PACKET_TURN_MS) return false
      setCount(packets.length)
      return true
    }
    const onKey = (event: KeyboardEvent): void => {
      // Escape still closes the sheet, and a key held since the purchase is no new press.
      if (event.repeat || event.key === 'Escape' || !turnAll() || event.key === 'Tab') return
      // The key only turns the packets: it must not also press a button or close the sheet.
      event.preventDefault()
      event.stopPropagation()
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('pointerdown', turnAll, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('pointerdown', turnAll, true)
    }
  }, [done, packets.length])

  return (
    <ul ref={listRef} className="pnl-packets" aria-label="Opened pack">
      {packets.map((packet, i) =>
        i < shown ? (
          <li key={`${i} open`} className={`pnl-packet pnl-packet-open${packet.jackpot ? ' pnl-packet-jackpot' : ''}`}>
            <ItemIcon frame={packet.frame} size={48} />
            <span className="pnl-name">
              <span className="pnl-strong">{packet.name}</span>
              <span className="tw-label">{packet.line}</span>
            </span>
          </li>
        ) : (
          <li key={`${i} closed`} className="pnl-packet">
            <ItemIcon frame="icon.pack" size={48} label="Closed packet" />
          </li>
        ),
      )}
    </ul>
  )
}
