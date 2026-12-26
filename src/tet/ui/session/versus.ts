// Versus session controller (specs/tet/versus.md). Plain TypeScript: the socket, the timers, the clock and the key
// router are injected, so it runs in Node tests. It imports no React and touches no DOM.
import { createGame, piecesPerSecond } from '../../engine/index.ts'
import type { GameEvent, GameState, InputAction, InputEvent } from '../../engine/index.ts'
import { createStream } from '../../net/stream.ts'
import type { Stream } from '../../net/stream.ts'
import type { Client, ClientHandlers } from '../../net/client.ts'
import { CLOSE_NORMAL, INPUT_BATCH_MS, PROTOCOL_VERSION } from '../../net/protocol.ts'
import type { ServerMessage, StartMsg } from '../../net/protocol.ts'
import type { Playfield } from '../../render/index.ts'
import { HUD_SAMPLE_MS } from '../config.ts'
import { countdownLabel, formatClock, formatPps } from '../format.ts'
import { createGameClock } from '../loop/clock.ts'
import { runFrame } from '../loop/frame.ts'
import type { LoopSession } from '../loop/frame.ts'
import { createInputQueue, pushHeldAtStart } from '../loop/queue.ts'
import type { ActionEdge, KeyRouter } from '../input/keys.ts'
import type { VersusHud } from '../screens/VersusPlay.tsx'
import type { VersusResultInfo } from '../screens/VersusResult.tsx'
import type { Settings } from '../settings.ts'
import { canJoinCode, normalizeJoinCode } from '../join-code.ts'
import { canReady, INITIAL_VERSUS_STATE, reduceVersus, resultText, seatsOf } from './versus-state.ts'
import type { VersusAction, VersusState } from './versus-state.ts'

export interface VersusDeps {
  now(): number
  requestFrame(callback: () => void): number
  cancelFrame(id: number): void
  setInterval(callback: () => void, ms: number): number
  clearInterval(id: number): void
  /** Opens one socket; the session never reconnects on its own (`retry` makes a new one). */
  createClient(url: string, handlers: ClientHandlers): Client
  url: string
  getSettings(): Settings
  router: KeyRouter
}

export interface VersusSnapshot {
  state: VersusState
  /** "3", "2", "1", "Go" or null. */
  countdownLabel: string | null
  hud: VersusHud
  /** The local and remote games exist (a match is running or its frozen boards are still shown). */
  hasGames: boolean
  /** Set once the server's `result` arrived and the local game exists. */
  result: VersusResultInfo | null
}

export interface VersusSession {
  create(): void
  join(raw: string): void
  /** Toggle the ready flag (also the rematch toggle). */
  toggleReady(): void
  /** Leave: `'confirm'` when a match is running (open the dialog), else `'left'` (done, go to the menu). */
  requestLeave(): 'confirm' | 'left'
  cancelLeave(): void
  /** Send `leave`, close with 1000. The caller then shows the menu. */
  confirmLeave(): void
  /** After a connection error: open a new socket. */
  retry(): void
  onEdges(edges: readonly ActionEdge[]): void
  setHidden(hidden: boolean): void
  setPlayfield(playfield: Playfield | null): void
  getSnapshot(): VersusSnapshot
  subscribe(listener: () => void): () => void
  getState(): Readonly<GameState> | null
  getOpponentState(): Readonly<GameState> | null
  /** Every event passed to `advance` for the local game in the current match. */
  getLog(): readonly InputEvent[]
  dispose(): void
}

const EMPTY_HUD: VersusHud = { timeText: '0:00', lines: 0, ppsText: '0.00', sent: 0, received: 0 }

export function createVersusSession(deps: VersusDeps): VersusSession {
  const { router } = deps
  const listeners = new Set<() => void>()
  const clock = createGameClock()
  const queue = createInputQueue()
  const noEvents: GameEvent[] = []
  const frameEvents: GameEvent[] = []
  const frameInput = {
    own: null as Readonly<GameState> | null,
    opponent: null as Readonly<GameState> | null,
    events: noEvents as readonly GameEvent[],
    nowMs: 0,
  }

  let vs: VersusState = INITIAL_VERSUS_STATE
  let client: Client | null = null
  let generation = 0
  let closing = false
  let disposed = false
  let loop: LoopSession | null = null
  let local: GameState | null = null
  let remote: GameState | null = null
  let stream: Stream | null = null
  let startAt = 0
  let topOutSent = false
  let intervalId: number | null = null
  let frameId: number | null = null
  let playfield: Playfield | null = null
  let boundKeys = ''
  let label: string | null = null
  let hud: VersusHud = EMPTY_HUD
  let lastHudAt = Number.NEGATIVE_INFINITY
  let resultInfo: VersusResultInfo | null = null
  let snapshot: VersusSnapshot = { state: vs, countdownLabel: null, hud, hasGames: false, result: null }

  const publish = (): void => {
    const next: VersusSnapshot = { state: vs, countdownLabel: label, hud, hasGames: local !== null, result: resultInfo }
    if (
      next.state === snapshot.state &&
      next.countdownLabel === snapshot.countdownLabel &&
      next.hud === snapshot.hud &&
      next.hasGames === snapshot.hasGames &&
      next.result === snapshot.result
    ) {
      return
    }
    snapshot = next
    for (const listener of [...listeners]) listener()
  }

  const dispatch = (action: VersusAction): void => {
    vs = reduceVersus(vs, action)
  }

  const inMatch = (): boolean => vs.phase === 'countdown' || vs.phase === 'playing'

  const send = (msg: Parameters<Client['send']>[0]): void => {
    client?.send(msg)
  }

  const sendBatch = (): void => {
    if (stream === null) return
    send(stream.nextBatch())
  }

  const applyEdges = (edges: readonly ActionEdge[]): void => {
    if (loop === null || vs.phase !== 'playing' || topOutSent) return
    for (const edge of edges) {
      if (edge.action === 'restart') continue
      queue.push(edge.action, edge.type, clock.stamp(edge.timeStamp))
    }
  }

  const stopTimers = (): void => {
    if (intervalId !== null) deps.clearInterval(intervalId)
    intervalId = null
  }

  const computeHud = (state: GameState): VersusHud => ({
    timeText: formatClock(state.time),
    lines: state.stats.linesCleared,
    ppsText: formatPps(piecesPerSecond(state)),
    sent: state.stats.attackSent,
    received: state.stats.garbageReceived,
  })

  const refreshHud = (force: boolean, real: number): void => {
    if (local === null || (!force && real - lastHudAt < HUD_SAMPLE_MS)) return
    lastHudAt = real
    const next = computeHud(local)
    if (
      next.timeText !== hud.timeText ||
      next.lines !== hud.lines ||
      next.ppsText !== hud.ppsText ||
      next.sent !== hud.sent ||
      next.received !== hud.received
    ) {
      hud = next
    }
  }

  const handleTopOut = (t: number): void => {
    if (topOutSent) return
    topOutSent = true
    sendBatch()
    send({ type: 'topOut', t })
    queue.clear()
    dispatch({ type: 'localTopOut' })
  }

  /** Countdown to playing, once real time reaches `startAt`. Held keys enter at game time 0 (ui.md 12.4). */
  const promote = (real: number): void => {
    if (vs.phase !== 'countdown' || real < startAt) return
    dispatch({ type: 'playingBegan' })
    queue.clear()
    const held: InputAction[] = []
    for (const action of router.held()) if (action !== 'restart') held.push(action)
    pushHeldAtStart(queue, held)
  }

  /** Idempotent: both the animation frame and the 50 ms interval call it (rule 9.2). */
  const tick = (real: number): void => {
    if (loop === null || local === null || stream === null) return
    promote(real)
    if (vs.phase !== 'playing' || topOutSent) return
    const before = loop.log.length
    const events = runFrame(loop, real, 'versus')
    stream.record(loop.log.slice(before))
    for (const event of events) {
      frameEvents.push(event)
      if (event.type === 'attack') send({ type: 'attack', t: event.t, lines: event.lines })
      else if (event.type === 'topOut') handleTopOut(event.t)
    }
  }

  const frame = (): void => {
    frameId = null
    if (disposed) return
    frameId = deps.requestFrame(frame)
    const real = deps.now()
    if (local === null) return
    tick(real)
    label = inMatch() ? countdownLabel(startAt - real) : null
    refreshHud(false, real)
    if (playfield !== null) {
      frameInput.own = local
      frameInput.opponent = remote
      frameInput.events = frameEvents
      frameInput.nowMs = real
      playfield.render(frameInput)
    }
    frameEvents.length = 0
    publish()
  }

  const ensureFrameLoop = (): void => {
    if (frameId === null && !disposed) frameId = deps.requestFrame(frame)
  }

  const onInterval = (): void => {
    tick(deps.now())
    if (vs.phase === 'playing' && !topOutSent) sendBatch()
    publish()
  }

  const startMatch = (msg: StartMsg): void => {
    const you = vs.you ?? 0
    const settings = deps.getSettings()
    const keysJson = JSON.stringify(settings.keys)
    if (keysJson !== boundKeys) {
      boundKeys = keysJson
      router.setBindings(settings.keys, deps.now())
    }
    local = createGame({ seed: msg.seed, lineGoal: null, garbage: true, handling: msg.handling[you] })
    remote = createGame({ seed: msg.seed, lineGoal: null, garbage: true, handling: msg.handling[you === 0 ? 1 : 0] })
    stream = createStream(local, remote)
    startAt = deps.now() + msg.countdownMs
    clock.start(startAt)
    queue.clear()
    loop = { state: local, clock, queue, log: [] }
    topOutSent = false
    resultInfo = null
    frameEvents.length = 0
    dispatch({ type: 'server', msg })
    router.setEnabled(true, deps.now())
    playfield?.reset()
    hud = computeHud(local)
    lastHudAt = Number.NEGATIVE_INFINITY
    label = countdownLabel(startAt - deps.now())
    stopTimers()
    intervalId = deps.setInterval(onInterval, INPUT_BATCH_MS)
    ensureFrameLoop()
  }

  const endMatchLoops = (): void => {
    stopTimers()
    router.setEnabled(false, deps.now())
    queue.clear()
  }

  const buildResultInfo = (winner: 0 | 1, reason: Parameters<typeof resultText>[0]): VersusResultInfo | null => {
    if (local === null) return null
    const won = winner === vs.you
    const texts = resultText(reason, won)
    return {
      won,
      banner: texts.banner,
      reasonText: texts.reasonText,
      sent: local.stats.attackSent,
      received: local.stats.garbageReceived,
      lines: local.stats.linesCleared,
      ppsText: formatPps(piecesPerSecond(local)),
      timeText: formatClock(local.time),
    }
  }

  const handleMessage = (msg: ServerMessage): void => {
    switch (msg.type) {
      case 'opponentInputs':
        if (remote !== null && stream !== null && inMatch()) {
          try {
            stream.feedOpponent(msg)
          } catch (error) {
            console.warn('tet: opponent stream rejected', error)
          }
        }
        return
      case 'garbage':
        if (local !== null && stream !== null && vs.phase === 'playing' && !topOutSent) {
          const event = stream.stampGarbage(msg.lines)
          queue.pushGarbage(event.rows, event.t)
        }
        return
      case 'start':
        startMatch(msg)
        break
      case 'result':
        if (inMatch()) endMatchLoops()
        dispatch({ type: 'server', msg })
        resultInfo = buildResultInfo(msg.winner, msg.reason)
        break
      case 'error': {
        const before = vs
        dispatch({ type: 'server', msg })
        if (vs === before) console.warn(`tet: server reported ${msg.code}`)
        if (vs.phase === 'error') endMatchLoops()
        break
      }
      default:
        dispatch({ type: 'server', msg })
    }
    publish()
  }

  const handleClosed = (code: number): void => {
    endMatchLoops()
    dispatch({ type: 'closed', code, url: deps.url })
    publish()
  }

  const connect = (): void => {
    generation += 1
    const mine = generation
    closing = false
    client = deps.createClient(deps.url, {
      onOpen() {},
      onMessage(msg) {
        if (mine === generation && !disposed) handleMessage(msg)
      },
      onClose(code) {
        if (mine === generation && !closing && !disposed) handleClosed(code)
      },
    })
  }

  const closeClient = (): void => {
    closing = true
    client?.close(CLOSE_NORMAL)
  }

  connect()
  publish()

  return {
    create() {
      if (vs.phase !== 'entry') return
      dispatch({ type: 'attempt' })
      send({ type: 'create', v: PROTOCOL_VERSION })
      publish()
    },
    join(raw) {
      const code = normalizeJoinCode(raw)
      if (vs.phase !== 'entry' || !canJoinCode(code)) return
      dispatch({ type: 'attempt' })
      send({ type: 'join', v: PROTOCOL_VERSION, code })
      publish()
    },
    toggleReady() {
      if (!canReady(vs)) return
      send({ type: 'ready', ready: seatsOf(vs).you !== 'ready', handling: deps.getSettings().handling })
    },
    requestLeave() {
      if (inMatch()) {
        if (!vs.leaveOpen) {
          // Release everything, then stop reading keys while the dialog is open (rule 5.1).
          applyEdges(router.setEnabled(false, deps.now()))
          dispatch({ type: 'leaveDialog', open: true })
          publish()
        }
        return 'confirm'
      }
      send({ type: 'leave' })
      closeClient()
      stopTimers()
      router.setEnabled(false, deps.now())
      return 'left'
    },
    cancelLeave() {
      if (!vs.leaveOpen) return
      dispatch({ type: 'leaveDialog', open: false })
      router.setEnabled(true, deps.now())
      publish()
    },
    confirmLeave() {
      send({ type: 'leave' })
      closeClient()
      stopTimers()
      router.setEnabled(false, deps.now())
    },
    retry() {
      if (vs.phase !== 'error') return
      closeClient()
      local = null
      remote = null
      stream = null
      loop = null
      resultInfo = null
      label = null
      hud = EMPTY_HUD
      dispatch({ type: 'connect' })
      connect()
      publish()
    },
    onEdges(edges) {
      if (!disposed) applyEdges(edges)
    },
    setHidden(hidden) {
      if (disposed || hidden) return
      // Rule 9.3 and protocol 8.8: catch up fully and send one batch at once.
      tick(deps.now())
      if (vs.phase === 'playing' && !topOutSent) sendBatch()
      publish()
    },
    setPlayfield(next) {
      playfield = next
      if (next !== null && local !== null) {
        next.reset()
        frameInput.own = local
        frameInput.opponent = remote
        frameInput.events = noEvents
        frameInput.nowMs = deps.now()
        next.render(frameInput)
      }
    },
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    getState: () => local,
    getOpponentState: () => remote,
    getLog: () => (loop === null ? [] : loop.log),
    dispose() {
      if (disposed) return
      disposed = true
      stopTimers()
      if (frameId !== null) deps.cancelFrame(frameId)
      frameId = null
      closeClient()
      router.setEnabled(false, deps.now())
      listeners.clear()
      playfield = null
    },
  }
}
