// The fishing game as the page plays it (specs/farm/pantry.md rule 3): three ripples after the bite, one press for each, then one `reel` with the hits.
// Pure: the caller passes the time, the state and the events, as for the repeater. What the ticket shows of it is in hud/fishing-ticket.ts.
import { REEL_MAX_MS, REEL_MIN_MS, rarityOf } from '../../engine/index.ts'
import type { FarmState, FishId, GameEvent, Rarity, ReelIntent } from '../../engine/index.ts'
import type { LocalAction } from '../../protocol/session.ts'
import { MAX_FRAME_MS } from './solo.ts'

export const RIPPLES = 3
/** From one touch to the next; the first comes this long after the bite. */
export const RIPPLE_MS = 1000
/** A press this close to the touch is a hit. */
export const RIPPLE_HIT_MS = 150
/** The same with reduced motion, where no movement tells when it will come (rule 3.6). */
export const RIPPLE_CALM_MS = 300
/** Life of the result stub. */
export const CATCH_CARD_MS = 4000

export type RippleMark = 'open' | 'hit' | 'miss'

export interface FishingGame {
  /** `sent`: the reel is on its way. */ phase: 'wait' | 'play' | 'sent' | 'result'
  /** The game's own clock, 0 until the bite. */ sinceBiteMs: number
  /** One for each ripple. */ marks: readonly RippleMark[]
  hits: ReelIntent['hits']
  /** Reduced motion. */ calm: boolean
  /** Set in `result`; `fish` null: it got away. */ caught: { fish: FishId | null; rarity: Rarity } | null
}

export interface FishingFrame {
  nowMs: number
  /** After `events`. */ state: FarmState
  me: string
  events: readonly GameEvent[]
  calm: boolean
  /** A paused solo game: the clock stands still. */ stopped: boolean
}

export interface Fishing {
  /** A fresh press of `use` or a left click. True: the game took it, so it must not do anything else. */
  press(nowMs: number): boolean
  /** Once per frame. True when the fish bites in it. Sends the one `reel` of a line. */
  frame(frame: FishingFrame): boolean
  /** A copy for the ticket, or null: no line, no game and no result. */
  game(): FishingGame | null
}

/** Rule 3.2: a turn runs from halfway after the touch before it to halfway to the next. 0 before the first turn, above RIPPLES after the last. */
export function turnAt(sinceBiteMs: number): number {
  return Math.floor((sinceBiteMs + RIPPLE_MS / 2) / RIPPLE_MS)
}

/** Rule 3.2 and 3.6: half the width of the window. */
export function hitWindow(calm: boolean): number {
  return calm ? RIPPLE_CALM_MS : RIPPLE_HIT_MS
}

export function createFishing(send: (action: LocalAction) => void): Fishing {
  let phase: FishingGame['phase'] | 'idle' = 'idle'
  let since = 0
  let marks: RippleMark[] = []
  let calm = false
  let stopped = false
  let lastNow = 0
  let resultMs = 0
  let caught: FishingGame['caught'] = null
  /** The bite of the line that was handled, so a line that a slow server still shows does not start a second game. */
  let doneBiteAt: number | null = null

  const hits = (): ReelIntent['hits'] => marks.filter((mark) => mark === 'hit').length as ReelIntent['hits']
  const running = (): boolean => phase === 'play' || phase === 'sent' || phase === 'result'

  return {
    press(nowMs) {
      if (phase === 'idle') return false
      if (phase === 'wait') return true
      // Between two frames the clock is where the next frame will find it.
      const at = since + (stopped ? 0 : Math.min(Math.max(nowMs - lastNow, 0), MAX_FRAME_MS))
      const turn = turnAt(at)
      // A late press for the last ripple must not throw the next line.
      if (turn > RIPPLES) return phase !== 'result'
      if (phase === 'play' && marks[turn - 1] === 'open') marks[turn - 1] = Math.abs(at - turn * RIPPLE_MS) <= hitWindow(calm) ? 'hit' : 'miss'
      return true
    },
    frame({ nowMs, state, me, events, calm: isCalm, stopped: isStopped }) {
      const delta = isStopped ? 0 : Math.min(Math.max(nowMs - lastNow, 0), MAX_FRAME_MS)
      lastNow = nowMs
      calm = isCalm
      stopped = isStopped
      if (running()) since += delta
      if (phase === 'result') resultMs += delta

      const line = state.players[me]?.line ?? null
      for (const event of events) {
        if (event.type === 'reeled' && event.playerId === me && phase !== 'idle') {
          phase = 'result'
          resultMs = 0
          caught = { fish: event.fish, rarity: rarityOf(event) }
        } else if (event.type === 'rejected' && event.playerId === me && event.intent === 'reel' && phase === 'sent') phase = 'idle'
      }
      if (line === null) {
        doneBiteAt = null
        // Rule 1.5. A `reel` on its way is answered by `reeled`, which can come after the state.
        if (phase === 'wait' || phase === 'play') phase = 'idle'
      } else if ((phase === 'idle' || phase === 'result') && line.biteAt !== doneBiteAt) {
        phase = 'wait'
        since = 0
        marks = Array.from({ length: RIPPLES }, () => 'open')
        caught = null
      }
      if (phase === 'result' && resultMs >= CATCH_CARD_MS) phase = 'idle'
      if (phase === 'sent' && since > REEL_MAX_MS) phase = 'idle'

      if (phase === 'wait' && line !== null && state.clockMs >= line.biteAt) {
        phase = 'play'
        return true
      }
      if (phase === 'play' && line !== null) {
        marks = marks.map((mark, i) => (mark === 'open' && since > (i + 1) * RIPPLE_MS + hitWindow(calm) ? 'miss' : mark))
        // The press can come a moment before the farm's own clock allows the reel.
        if (!marks.includes('open') && state.clockMs >= line.biteAt + REEL_MIN_MS) {
          phase = 'sent'
          doneBiteAt = line.biteAt
          send({ type: 'reel', hits: hits() })
        }
      }
      return false
    },
    game() {
      return phase === 'idle' ? null : { phase, sinceBiteMs: since, marks: [...marks], hits: hits(), calm, caught }
    },
  }
}
