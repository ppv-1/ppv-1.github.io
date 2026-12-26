// The ticket above the hotbar (specs/farm/pantry.md rule 7.12): three floats with a ring each, or three lamps, then the stub with the catch.
// Its words come from `fishingTicket`. The frame loop sets the rings through `rings`, so React draws only what changes in steps.
// It has no controls and lets clicks through; the hint line's live region speaks for it.
import { useLayoutEffect, useRef } from 'react'
import { iconStyle } from '../panels/icon-frame.ts'
import type { RingWriter, Ticket, TicketField, TicketGame, TicketStub } from './fishing-ticket.ts'

/** CSS px of a field of the ticket, and of what stands in its middle. */
const FIELD = { width: 132, height: 100, float: 32, lamp: 48 } as const
/** The still band of the hit window, and the radius a met ring keeps. */
const BAND_RADIUS = 17
/** From the middle of the band to the light line at each of its edges. */
const BAND_HALF = 5
const FISH_PX = 48

type Mark = TicketField['mark']

/** Shape says it, not only the fill: a number, a tick, or an empty dashed box. */
function MarkBox({ mark, place, turn = false }: { mark: Mark; place?: number; turn?: boolean }) {
  return (
    <span className={`hud-mark hud-mark-${mark}${turn && mark === 'open' ? ' hud-mark-turn' : ''}`}>
      {mark === 'open' ? place : mark === 'hit' ? (
        <svg viewBox="0 0 16 16">
          <path d="M2 8.5 6.5 13 14 3.5" />
        </svg>
      ) : null}
    </span>
  )
}

function Game({ ticket, rings }: { ticket: TicketGame; rings?: RingWriter }) {
  const groups = useRef<(SVGGElement | null)[]>([])

  // After every commit: a ring's circles come and go with its field.
  useLayoutEffect(() => {
    rings?.attach(
      groups.current.map((group) =>
        group === null ? null : { setAttribute: (name, value) => group.querySelectorAll('circle').forEach((circle) => circle.setAttribute(name, value)) },
      ),
    )
    return () => rings?.attach(null)
  })

  const middle = { cx: FIELD.width / 2, cy: FIELD.height / 2 }
  return (
    <div className="tw-card hud-ticket" aria-hidden="true">
      <span className="hud-ticket-side">
        <b className="hud-ticket-count tw-num">{ticket.count}</b>
        <span>
          {ticket.press} <kbd className="tw-kbd">{ticket.key}</kbd>
        </span>
        <span className="tw-label">{ticket.how}</span>
      </span>
      <span className="hud-fields">
        {ticket.fields.map((field, i) => (
          <span key={field.place} className={field.now ? 'hud-field hud-field-lit' : 'hud-field'}>
            <svg viewBox={`0 0 ${FIELD.width} ${FIELD.height}`}>
              <path className="hud-reel" d={`M0 ${middle.cy}H${FIELD.width}`} />
              {field.band ? (
                <g className="hud-band">
                  <circle {...middle} r={BAND_RADIUS} />
                  {[-1, 1].map((side) => (
                    <circle key={side} className="hud-edge" {...middle} r={BAND_RADIUS + side * BAND_HALF} />
                  ))}
                </g>
              ) : null}
              {field.ring ? (
                <g
                  ref={(el) => {
                    groups.current[i] = el
                  }}
                  className={field.mark === 'hit' ? 'hud-ring hud-ring-met' : 'hud-ring'}
                >
                  <circle className="hud-ring-edge" {...middle} />
                  <circle {...middle} />
                </g>
              ) : null}
            </svg>
            <span className="pnl-icon" style={iconStyle(field.art, ticket.calm ? FIELD.lamp : FIELD.float)} />
            {field.now ? <b className="hud-now">Now</b> : null}
            <MarkBox mark={field.mark} place={field.place} turn={field.turn} />
          </span>
        ))}
      </span>
    </div>
  )
}

function Stub({ stub }: { stub: TicketStub }) {
  return (
    <div className="tw-card hud-ticket hud-stub" aria-hidden="true">
      {stub.icon === null ? null : <span className="pnl-icon" style={iconStyle(stub.icon.frame, FISH_PX, stub.icon.marker ?? undefined)} />}
      <span className="hud-stub-what">
        <b className="hud-stub-name">{stub.name}</b>
        <span>{stub.text}</span>
      </span>
      <span className="hud-stub-side">
        <span className="hud-marks">
          {stub.marks.map((mark, i) => (
            <MarkBox key={i} mark={mark} />
          ))}
        </span>
        <span className="tw-label tw-num">{stub.price}</span>
      </span>
    </div>
  )
}

export function FishingTicket({ ticket, rings }: { ticket: Ticket; rings?: RingWriter }) {
  return ticket.kind === 'game' ? <Game ticket={ticket} rings={rings} /> : <Stub stub={ticket} />
}
