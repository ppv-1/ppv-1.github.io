// The one requestAnimationFrame loop of the play screen (specs/farm/ui.md rule 11.2). No React: the screen
// starts it with a session and a renderer and stops it on unmount. Each frame advances the session, picks the
// target, follows the local player with the camera, renders, writes the clock nodes, offers a HUD snapshot to
// the gate and hands the frame's events back to the screen.
import { clockOf, DAY_LENGTH_MINUTES, DAY_START_MINUTE, HOURS_PER_DAY, MINUTES_PER_HOUR } from '../../engine/index.ts'
import type { FarmState, GameEvent, RejectReason, Season, TileXY } from '../../engine/index.ts'
import type { FarmSession } from '../../protocol/session.ts'
import { pennantHolders } from '../panels/recap.ts'
import { hhmm } from '../panels/rows.ts'
import type { FarmRenderer, RenderFrame } from '../../render/index.ts'
import { artPos, computeCamera, type CameraView } from '../camera.ts'
import type { ClockWriter } from '../hud/clock-writer.ts'
import { cardAnchor } from '../hud/machine-card.ts'
import { hudSnapshot, type HudSnapshot, type SnapshotGate } from '../hud/snapshot.ts'
import { probe } from '../session/probe.ts'
import { dateLabel } from '../storage.ts'
import { chooseTarget, contextAction, reachTiles, refusedTiles, ringTiles } from '../target.ts'

const SHORT_SEASON: Readonly<Record<Season, string>> = { spring: 'Spr', summer: 'Sum', autumn: 'Aut', winter: 'Win' }

/** "Spr 3, Y1": the date of the narrow top strip (rule 15.7). */
export function shortDateLabel(season: Season, day: number, year: number): string {
  return `${SHORT_SEASON[season]} ${day}, Y${year}`
}

/** "06:00" from the engine clock. */
export function clockText(state: FarmState): string {
  const { hour, minute } = clockOf(state)
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

export const MIDNIGHT_MINUTE = HOURS_PER_DAY * MINUTES_PER_HOUR
export const MIDNIGHT_TEXT = `Midnight. Sleep before ${hhmm(DAY_START_MINUTE + DAY_LENGTH_MINUTES)} or you pass out.`

/** Rule 17.5: once per night; a first frame already past midnight (a loaded save) does not count. */
export function crossedMidnight(prev: number | null, now: number): boolean {
  return prev !== null && prev < MIDNIGHT_MINUTE && now >= MIDNIGHT_MINUTE
}

/** What the screen learns after each frame. `events` is the session's array for this frame; do not keep it. */
export interface LoopFrameInfo {
  state: FarmState
  events: readonly GameEvent[]
  camera: CameraView
}

export interface PlayLoopOptions {
  session: FarmSession
  renderer: Pick<FarmRenderer, 'render' | 'widthPx' | 'heightPx' | 'backend' | 'debugCounts'>
  /** The hovered tile under the mouse, or null. */
  hovered(): TileXY | null
  clock: ClockWriter
  gate: SnapshotGate
  messages: Readonly<Record<RejectReason, string>>
  /** True when the last save write failed (solo `saveFailed()`, or the co-op host's own write). */
  saveFailed(): boolean
  /** An overlay covers the farm, so the stock card is not shown. Default never. */ overlayOpen?(): boolean
  /** The machine that overlay `liftMachine` asks about, else null. */ askedMachine?(): TileXY | null
  /** Canvas px in one CSS px; default the window's. */ perCssPx?(): number
  /** A snapshot the gate let through; the screen puts it in React state. */
  onSnapshot(snapshot: HudSnapshot): void
  /** After each rendered frame. */
  onFrame(info: LoopFrameInfo): void
  /** Test seams; default to the window's animation frame and `performance.now`. */
  requestFrame?(callback: (time: number) => void): number
  cancelFrame?(handle: number): void
  now?(): number
}

export interface PlayLoop {
  /** Stops the loop; nothing is called afterwards. Idempotent. */
  stop(): void
}

export function startPlayLoop(options: PlayLoopOptions): PlayLoop {
  const { session, renderer, clock, gate, messages } = options
  const requestFrame = options.requestFrame ?? ((cb: (time: number) => void) => window.requestAnimationFrame(cb))
  const cancelFrame = options.cancelFrame ?? ((h: number) => window.cancelAnimationFrame(h))
  const now = options.now ?? (() => performance.now())
  const perCssPx = options.perCssPx ?? (() => window.devicePixelRatio || 1)
  const me = session.playerId
  let stopped = false
  let handle = 0
  let lastTime = -1

  // One RenderFrame object for the whole loop (rule 11.2); its fields are replaced each frame.
  const frame: RenderFrame = {
    state: session.state(),
    camera: computeCamera(renderer.widthPx, renderer.heightPx, null, perCssPx()),
    localPlayerId: me,
    target: null,
    reach: [],
    aura: [],
    hovered: null,
    pennants: new Set(),
    nowMs: 0,
    events: [],
  }

  function step(): void {
    if (stopped) return
    const nowMs = now()
    const events = session.frame(nowMs)
    const state = session.state()
    const hovered = options.hovered()
    const target = chooseTarget(state, me, hovered)
    // Before the first tick the join is pending, so the local player may be missing: the camera then
    // shows the map centre and the HUD draws empty values.
    const player = state.players[me]
    const focus = player === undefined ? null : { x: artPos(player.x), y: artPos(player.y) }
    const camera = computeCamera(renderer.widthPx, renderer.heightPx, focus, perCssPx())

    frame.state = state
    frame.camera = camera
    frame.target = target
    frame.reach = reachTiles(state, me, target)
    // Assigned loosely until the renderer has the field (stock.md rule 15.2).
    Object.assign(frame, { refused: refusedTiles(state, me, target) })
    frame.aura = ringTiles(state, target)
    frame.hovered = hovered
    frame.nowMs = nowMs
    frame.events = events
    if (session.mode === 'coop') {
      for (const event of events) if (event.type === 'dayEnded') frame.pennants = pennantHolders(event.tallies, state.settings.recap)
    }
    renderer.render(frame)

    if (state.time !== lastTime) {
      lastTime = state.time
      clock.write(clockText(state), dateLabel(state.season, state.day, state.year), shortDateLabel(state.season, state.day, state.year))
    }

    const asked = options.askedMachine?.() ?? null
    const snapshot = hudSnapshot(state, me, target, contextAction(state, me, target), messages, options.saveFailed(), options.overlayOpen?.(), asked)
    const faced = asked ?? target
    if (snapshot.machine !== null && faced !== null && player !== undefined) snapshot.machine.anchor = cardAnchor(camera, perCssPx(), faced, player)
    const published = gate.offer(snapshot, nowMs)
    if (published !== null) options.onSnapshot(published)

    probe.renderer = renderer
    probe.camera = camera
    probe.target = target

    options.onFrame({ state, events, camera })
  }

  function tick(): void {
    if (stopped) return
    step()
    if (!stopped) handle = requestFrame(tick)
  }

  handle = requestFrame(tick)
  return {
    stop(): void {
      if (stopped) return
      stopped = true
      cancelFrame(handle)
      probe.renderer = null
      probe.camera = null
      probe.target = null
      probe.fishing = null
    },
  }
}
