// Sprint session controller (specs/tet/sprint.md). Plain TypeScript: every outside thing is injected, so it
// runs in Node tests. It imports no React and touches no DOM.
import { createGame, piecesPerSecond } from '../../engine/index.ts'
import type { GameEvent, GameState, InputAction, InputEvent } from '../../engine/index.ts'
import { DEFAULT_LINE_GOAL } from '../../engine/constants.ts'
import type { Playfield } from '../../render/index.ts'
import { loadBest, recordFinish } from '../best.ts'
import type { BestRun } from '../best.ts'
import { HUD_SAMPLE_MS, MAX_CATCHUP_MS, SPRINT_COUNTDOWN_MS, SPRINT_RESTART_COUNTDOWN_MS } from '../config.ts'
import { countdownLabel, formatPps, formatTime, linesLeft } from '../format.ts'
import { createGameClock } from '../loop/clock.ts'
import { runFrame } from '../loop/frame.ts'
import type { LoopSession } from '../loop/frame.ts'
import { createInputQueue, pushHeldAtStart } from '../loop/queue.ts'
import type { ActionEdge, KeyRouter } from '../input/keys.ts'
import type { Settings } from '../settings.ts'
import type { KeyValueStore } from '../storage.ts'
import type { SprintHud, SprintPhase } from '../screens/Sprint.tsx'
import type { SprintFinishInfo, SprintToppedOutInfo } from '../screens/SprintPanels.tsx'

export type SprintSessionPhase = 'idle' | SprintPhase

export interface SprintSnapshot {
  phase: SprintSessionPhase
  hud: SprintHud
  countdownLabel: string | null
  finish: SprintFinishInfo | null
  toppedOut: SprintToppedOutInfo | null
}

/** The only DOM-like thing the session writes to: the timer text node. */
export interface TextSink {
  textContent: string | null
}

export interface SprintDeps {
  /** `performance.now()`. */
  now(): number
  /** `Date.now()`, only for the `setAt` of a stored best run. */
  epochNow(): number
  requestFrame(callback: () => void): number
  cancelFrame(id: number): void
  store: KeyValueStore
  /** One seed per run (sprint.md rule 9). */
  seed(): number
  /** The saved settings at the moment a countdown starts. */
  getSettings(): Settings
  router: KeyRouter
}

export interface SprintSession {
  /** Start the first run (3 s countdown). Does nothing when already begun. */
  begin(): void
  /** The restart action: a new run with the short countdown. Does nothing before `begin`. */
  restart(): void
  /** Edges from the key binder. */
  onEdges(edges: readonly ActionEdge[]): void
  /** Page visibility: hidden freezes the game clock, visible resumes without a jump. */
  setHidden(hidden: boolean): void
  setPlayfield(playfield: Playfield | null): void
  setTimerNode(node: TextSink | null): void
  getSnapshot(): SprintSnapshot
  subscribe(listener: () => void): () => void
  /** The live game state (read-only use), or null before `begin`. */
  getState(): Readonly<GameState> | null
  /** Every event passed to `advance` in this run (engine.md 20.6). */
  getLog(): readonly InputEvent[]
  dispose(): void
}

const REASON_TEXT: Readonly<Record<string, string>> = {
  blockOut: 'The stack reached the spawn area',
  lockOut: 'A piece locked above the board',
}
const FALLBACK_REASON_TEXT = 'The stack reached the top'

const EMPTY_HUD: SprintHud = { linesLeft: DEFAULT_LINE_GOAL, ppsText: '0.00', finesseFaults: 0, pieces: 0, bestText: null }

function engineAction(action: ActionEdge['action']): InputAction | null {
  return action === 'restart' ? null : action
}

export function createSprintSession(deps: SprintDeps): SprintSession {
  const { router } = deps
  const listeners = new Set<() => void>()
  const clock = createGameClock()
  const queue = createInputQueue()
  const noEvents: GameEvent[] = []
  const frameInput = { own: null as Readonly<GameState> | null, opponent: null, events: noEvents as readonly GameEvent[], nowMs: 0 }

  let phase: SprintSessionPhase = 'idle'
  let loop: LoopSession | null = null
  let countdownEnd = 0
  let frameId: number | null = null
  let disposed = false
  let hidden = false
  let boundKeys = ''
  let playfield: Playfield | null = null
  let timerNode: TextSink | null = null
  let best: BestRun | null = null
  let finish: SprintFinishInfo | null = null
  let toppedOut: SprintToppedOutInfo | null = null
  let label: string | null = null
  let hud: SprintHud = EMPTY_HUD
  let lastHudAt = Number.NEGATIVE_INFINITY
  let snapshot: SprintSnapshot = { phase, hud, countdownLabel: null, finish: null, toppedOut: null }

  const bestText = (): string | null => (best === null ? null : formatTime(best.timeMs))

  const publish = (): void => {
    const next: SprintSnapshot = { phase, hud, countdownLabel: label, finish, toppedOut }
    if (
      next.phase === snapshot.phase &&
      next.hud === snapshot.hud &&
      next.countdownLabel === snapshot.countdownLabel &&
      next.finish === snapshot.finish &&
      next.toppedOut === snapshot.toppedOut
    ) {
      return
    }
    snapshot = next
    for (const listener of [...listeners]) listener()
  }

  const computeHud = (state: GameState): SprintHud => ({
    linesLeft: linesLeft(state.config.lineGoal ?? DEFAULT_LINE_GOAL, state.stats.linesCleared),
    ppsText: formatPps(piecesPerSecond(state)),
    finesseFaults: state.stats.finesseFaults,
    pieces: state.stats.piecesPlaced,
    bestText: bestText(),
  })

  const sameHud = (a: SprintHud, b: SprintHud): boolean =>
    a.linesLeft === b.linesLeft &&
    a.ppsText === b.ppsText &&
    a.finesseFaults === b.finesseFaults &&
    a.pieces === b.pieces &&
    a.bestText === b.bestText

  const refreshHud = (state: GameState, force: boolean, real: number): void => {
    if (!force && real - lastHudAt < HUD_SAMPLE_MS) return
    lastHudAt = real
    const next = computeHud(state)
    if (!sameHud(next, hud)) hud = next
  }

  const startRun = (countdownMs: number): void => {
    const settings = deps.getSettings()
    const config = { seed: deps.seed(), lineGoal: DEFAULT_LINE_GOAL, garbage: false, handling: settings.handling }
    const state = createGame(config)
    queue.clear()
    loop = { state, clock, queue, log: [] }
    best = loadBest(deps.store)
    finish = null
    toppedOut = null
    phase = 'countdown'
    countdownEnd = deps.now() + countdownMs
    label = countdownLabel(countdownEnd - deps.now())
    // Rebinding releases held keys, so only do it when the bindings really changed (restart keeps them).
    const keysJson = JSON.stringify(settings.keys)
    if (keysJson !== boundKeys) {
      boundKeys = keysJson
      router.setBindings(settings.keys, deps.now())
    }
    router.setEnabled(true, deps.now())
    playfield?.reset()
    lastHudAt = Number.NEGATIVE_INFINITY
    hud = computeHud(state)
    if (timerNode) timerNode.textContent = formatTime(0)
    publish()
  }

  const beginPlaying = (real: number): void => {
    if (loop === null) return
    // A first frame long after the countdown end (hidden tab) must not charge that time to the run.
    clock.start(real - countdownEnd > MAX_CATCHUP_MS ? real : countdownEnd)
    queue.clear()
    const held: InputAction[] = []
    for (const action of router.held()) {
      const mapped = engineAction(action)
      if (mapped !== null) held.push(mapped)
    }
    pushHeldAtStart(queue, held)
    phase = 'playing'
  }

  const stopRun = (state: GameState, kind: 'finished' | 'toppedOut'): void => {
    queue.clear()
    if (kind === 'finished') {
      const timeMs = state.finishTime ?? state.time
      const outcome = recordFinish(
        deps.store,
        { timeMs, pieces: state.stats.piecesPlaced, finesseFaults: state.stats.finesseFaults },
        deps.epochNow(),
      )
      best = outcome.best
      finish = {
        timeText: formatTime(timeMs),
        newBest: outcome.newBest,
        saved: outcome.saved,
        bestText: bestText(),
        pieces: state.stats.piecesPlaced,
        ppsText: formatPps(piecesPerSecond(state)),
        finesseFaults: state.stats.finesseFaults,
        lines: state.stats.linesCleared,
      }
      phase = 'finished'
    } else {
      toppedOut = {
        reasonText: REASON_TEXT[state.topOutReason ?? ''] ?? FALLBACK_REASON_TEXT,
        timeText: formatTime(state.time),
        lines: state.stats.linesCleared,
        pieces: state.stats.piecesPlaced,
      }
      phase = 'toppedOut'
    }
  }

  const frame = (): void => {
    frameId = null
    if (disposed) return
    frameId = deps.requestFrame(frame)
    if (loop === null) return
    const real = deps.now()
    const state = loop.state
    let events: readonly GameEvent[] = noEvents
    if (!hidden) {
      if (phase === 'countdown') {
        if (real >= countdownEnd) beginPlaying(real)
        else label = countdownLabel(countdownEnd - real)
      }
      if (phase === 'playing') {
        events = runFrame(loop, real, 'sprint')
        label = countdownLabel(countdownEnd - real)
        if (state.finished) stopRun(state, 'finished')
        else if (state.toppedOut) stopRun(state, 'toppedOut')
        refreshHud(state, phase !== 'playing', real)
      }
    }
    if (timerNode) timerNode.textContent = formatTime(state.finishTime ?? state.time)
    if (playfield) {
      frameInput.own = state
      frameInput.events = events
      frameInput.nowMs = real
      playfield.render(frameInput)
    }
    publish()
  }

  const ensureLoop = (): void => {
    if (frameId === null && !disposed) frameId = deps.requestFrame(frame)
  }

  const restart = (): void => {
    if (disposed || phase === 'idle') return
    startRun(SPRINT_RESTART_COUNTDOWN_MS)
  }

  return {
    begin() {
      if (disposed || phase !== 'idle') return
      startRun(SPRINT_COUNTDOWN_MS)
      ensureLoop()
    },
    restart,
    onEdges(edges) {
      if (disposed || loop === null) return
      for (const edge of edges) {
        if (edge.action === 'restart') {
          if (edge.type === 'press') restart()
          continue
        }
        // Keys pressed in the countdown never reach the engine (sprint.md 2.3); the router remembers them.
        if (phase !== 'playing') continue
        queue.push(edge.action, edge.type, clock.stamp(edge.timeStamp))
      }
    },
    setHidden(value) {
      if (disposed || value === hidden) return
      hidden = value
      if (!value && loop !== null && phase === 'playing') clock.rebase(deps.now(), loop.state.time)
    },
    setPlayfield(next) {
      playfield = next
      if (next !== null && loop !== null) {
        next.reset()
        const state = loop.state
        frameInput.own = state
        frameInput.events = noEvents
        frameInput.nowMs = deps.now()
        next.render(frameInput)
      }
    },
    setTimerNode(node) {
      timerNode = node
      if (node !== null) node.textContent = formatTime(loop === null ? 0 : (loop.state.finishTime ?? loop.state.time))
    },
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    getState: () => (loop === null ? null : loop.state),
    getLog: () => (loop === null ? [] : loop.log),
    dispose() {
      if (disposed) return
      disposed = true
      if (frameId !== null) deps.cancelFrame(frameId)
      frameId = null
      router.setEnabled(false, deps.now())
      listeners.clear()
      playfield = null
      timerNode = null
    },
  }
}
