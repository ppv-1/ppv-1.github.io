// WebSocket relay: rooms by code, shared seed, relays inputs and attacks. Spec: specs/tet/protocol.md.
// The server never simulates a game.
import { randomInt } from 'node:crypto'
import { WebSocketServer } from 'ws'
import type { RawData, WebSocket } from 'ws'
import {
  CLOSE_BAD_VERSION, CLOSE_IDLE, CLOSE_RATE_LIMIT, CLOSE_TOO_MANY_INVALID,
  COUNTDOWN_MS, DEFAULT_PORT, HEARTBEAT_MS, MAX_BUFFERED_BYTES, MAX_FRAME_BYTES, MAX_INVALID_FRAMES, MAX_ROOMS, MAX_SEED,
  NO_ROOM_IDLE_MS, PROTOCOL_VERSION, RATE_LIMIT_FRAMES, RATE_LIMIT_WINDOW_MS, ROOM_IDLE_MS, STALL_MS,
  parseClientMessage,
} from '../../src/tet/net/protocol.ts'
import type {
  ClientMessage, ErrorCode, InputsMsg, ResultReason, RoomPhase, ServerMessage, Slot,
} from '../../src/tet/net/protocol.ts'
import type { HandlingSettings } from '../../src/tet/engine/types.ts'
import { createRegistry } from './rooms.ts'

export interface RelayOptions {
  port?: number
  countdownMs?: number
  heartbeatMs?: number
  stallMs?: number
  roomIdleMs?: number
  noRoomIdleMs?: number
  maxRooms?: number
  /** Frames allowed per 1000 ms window per connection. */
  rateLimit?: number
  /** Seed source for each match start. */
  seed?: () => number
}

export interface Relay {
  port: number
  roomCount(): number
  close(): Promise<void>
}

interface Conn {
  ws: WebSocket
  room: Room | null
  slot: Slot
  alive: boolean
  invalidFrames: number
  windowStart: number
  windowCount: number
  noRoomTimer: NodeJS.Timeout | null
}

interface Room {
  code: string
  phase: RoomPhase
  players: [Conn | null, Conn | null]
  ready: [boolean, boolean]
  handling: [HandlingSettings | null, HandlingSettings | null]
  nextSeq: [number, number]
  upTo: [number, number]
  countdownTimer: NodeJS.Timeout | null
  stallTimers: [NodeJS.Timeout | null, NodeJS.Timeout | null]
  idleTimer: NodeJS.Timeout | null
}

const OPEN = 1

function otherSlot(slot: Slot): Slot {
  return slot === 0 ? 1 : 0
}

function rawToText(data: RawData): string {
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf8')
  if (data instanceof ArrayBuffer) return Buffer.from(data).toString('utf8')
  return data.toString('utf8')
}

/** Peeks at the raw frame so the server can tell a bad version or a bad `inputs` from other bad frames. */
function peek(text: string): { type: string; v: unknown } | null {
  try {
    const value: unknown = JSON.parse(text)
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
    const rec = value as Record<string, unknown>
    return typeof rec.type === 'string' ? { type: rec.type, v: rec.v } : null
  } catch {
    return null
  }
}

export async function startRelay(options: RelayOptions = {}): Promise<Relay> {
  const countdownMs = options.countdownMs ?? COUNTDOWN_MS
  const heartbeatMs = options.heartbeatMs ?? HEARTBEAT_MS
  const stallMs = options.stallMs ?? STALL_MS
  const roomIdleMs = options.roomIdleMs ?? ROOM_IDLE_MS
  const noRoomIdleMs = options.noRoomIdleMs ?? NO_ROOM_IDLE_MS
  const rateLimit = options.rateLimit ?? RATE_LIMIT_FRAMES
  const drawSeed = options.seed ?? ((): number => randomInt(0, MAX_SEED + 1))

  const registry = createRegistry<Room>(options.maxRooms ?? MAX_ROOMS)
  const conns = new Set<Conn>()
  const liveRooms = new Set<Room>()

  const wss = new WebSocketServer({ port: options.port ?? DEFAULT_PORT, maxPayload: MAX_FRAME_BYTES })
  await new Promise<void>((resolve, reject) => {
    wss.once('listening', () => { resolve() })
    wss.once('error', reject)
  })
  const address = wss.address()
  const port = typeof address === 'object' && address !== null ? address.port : 0

  function send(conn: Conn, msg: ServerMessage): void {
    if (conn.ws.readyState !== OPEN) return
    // A client that stops reading would otherwise grow this queue without limit; the close handler treats it as a disconnect.
    if (conn.ws.bufferedAmount > MAX_BUFFERED_BYTES) {
      conn.ws.terminate()
      return
    }
    conn.ws.send(JSON.stringify(msg))
  }

  function sendError(conn: Conn, code: ErrorCode, message: string): void {
    send(conn, { type: 'error', code, message })
  }

  function sendRoom(room: Room): void {
    for (const slot of [0, 1] as const) {
      const conn = room.players[slot]
      if (conn === null) continue
      send(conn, {
        type: 'room', code: room.code, you: slot, phase: room.phase,
        players: [
          room.players[0] === null ? null : { ready: room.ready[0] },
          room.players[1] === null ? null : { ready: room.ready[1] },
        ],
      })
    }
  }

  function startNoRoomTimer(conn: Conn): void {
    clearNoRoomTimer(conn)
    conn.noRoomTimer = setTimeout(() => { conn.ws.close(CLOSE_IDLE) }, noRoomIdleMs)
  }

  function clearNoRoomTimer(conn: Conn): void {
    if (conn.noRoomTimer !== null) clearTimeout(conn.noRoomTimer)
    conn.noRoomTimer = null
  }

  function clearMatchTimers(room: Room): void {
    if (room.countdownTimer !== null) clearTimeout(room.countdownTimer)
    room.countdownTimer = null
    for (const slot of [0, 1] as const) {
      const timer = room.stallTimers[slot]
      if (timer !== null) clearTimeout(timer)
      room.stallTimers[slot] = null
    }
  }

  function clearRoomTimers(room: Room): void {
    clearMatchTimers(room)
    if (room.idleTimer !== null) clearTimeout(room.idleTimer)
    room.idleTimer = null
  }

  /** Idle timer only runs in phases where nobody is simulating; any frame or phase change re-arms it. */
  function touchRoom(room: Room): void {
    if (room.idleTimer !== null) clearTimeout(room.idleTimer)
    room.idleTimer = null
    if (room.phase === 'countdown' || room.phase === 'playing') return
    room.idleTimer = setTimeout(() => { closeIdleRoom(room) }, roomIdleMs)
  }

  function deleteRoom(room: Room): void {
    clearRoomTimers(room)
    liveRooms.delete(room)
    registry.delete(room.code)
  }

  function closeIdleRoom(room: Room): void {
    const players = [...room.players]
    deleteRoom(room)
    for (const conn of players) {
      if (conn === null) continue
      conn.room = null
      conn.ws.close(CLOSE_IDLE)
    }
  }

  function resetMatchCounters(room: Room): void {
    room.nextSeq = [0, 0]
    room.upTo = [0, 0]
  }

  function finishMatch(room: Room, winner: Slot, reason: ResultReason): void {
    clearMatchTimers(room)
    room.phase = 'result'
    room.ready = [false, false]
    for (const conn of room.players) {
      if (conn !== null) send(conn, { type: 'result', winner, reason })
    }
    touchRoom(room)
  }

  function inMatch(room: Room): boolean {
    return room.phase === 'countdown' || room.phase === 'playing'
  }

  function forfeit(room: Room, loser: Slot, reason: ResultReason): void {
    if (!inMatch(room)) return
    finishMatch(room, otherSlot(loser), reason)
  }

  function armStall(room: Room, slot: Slot): void {
    const old = room.stallTimers[slot]
    if (old !== null) clearTimeout(old)
    room.stallTimers[slot] = setTimeout(() => { forfeit(room, slot, 'stall') }, stallMs)
  }

  function startMatch(room: Room): void {
    const [h0, h1] = room.handling
    if (h0 === null || h1 === null) return
    const seed = drawSeed()
    room.ready = [false, false]
    resetMatchCounters(room)
    room.phase = 'countdown'
    touchRoom(room)
    for (const conn of room.players) {
      if (conn !== null) send(conn, { type: 'start', seed, countdownMs, handling: [h0, h1] })
    }
    room.countdownTimer = setTimeout(() => {
      room.countdownTimer = null
      if (room.phase !== 'countdown') return
      room.phase = 'playing'
      armStall(room, 0)
      armStall(room, 1)
    }, countdownMs)
  }

  /** Takes a player out of their room (leave, disconnect, or idle close) and settles the room. */
  function removePlayer(conn: Conn, reason: 'leave' | 'disconnect'): void {
    const room = conn.room
    if (room === null) return
    const slot = conn.slot
    const other = room.players[otherSlot(slot)]
    conn.room = null
    room.players[slot] = null
    room.ready = [false, false]
    room.handling[slot] = null
    if (other === null) {
      deleteRoom(room)
      return
    }
    if (inMatch(room)) {
      clearMatchTimers(room)
      send(other, { type: 'result', winner: other.slot, reason })
    }
    room.phase = 'waiting'
    touchRoom(room)
    sendRoom(room)
  }

  function joinRoom(conn: Conn, room: Room, slot: Slot): void {
    conn.room = room
    conn.slot = slot
    room.players[slot] = conn
    room.ready[slot] = false
    clearNoRoomTimer(conn)
  }

  function handleInputs(conn: Conn, room: Room, msg: InputsMsg): void {
    const slot = conn.slot
    const first = msg.events[0]
    if (msg.seq !== room.nextSeq[slot] || msg.upTo < room.upTo[slot] || (first !== undefined && first.t < room.upTo[slot])) {
      forfeit(room, slot, 'invalid')
      return
    }
    room.nextSeq[slot] = msg.seq + 1
    room.upTo[slot] = msg.upTo
    if (room.phase === 'playing') armStall(room, slot)
    const other = room.players[otherSlot(slot)]
    if (other !== null) {
      send(other, { type: 'opponentInputs', seq: msg.seq, upTo: msg.upTo, events: msg.events })
    }
  }

  function handleMessage(conn: Conn, msg: ClientMessage): void {
    const room = conn.room
    switch (msg.type) {
      case 'create': {
        if (room !== null) return sendError(conn, 'already-in-room', 'already in a room')
        const created = registry.create((code): Room => ({
          code, phase: 'waiting', players: [null, null], ready: [false, false], handling: [null, null],
          nextSeq: [0, 0], upTo: [0, 0], countdownTimer: null, stallTimers: [null, null], idleTimer: null,
        }))
        if (created === null) return sendError(conn, 'server-full', 'too many rooms')
        liveRooms.add(created)
        joinRoom(conn, created, 0)
        touchRoom(created)
        return sendRoom(created)
      }
      case 'join': {
        if (room !== null) return sendError(conn, 'already-in-room', 'already in a room')
        const target = registry.get(msg.code)
        if (target === undefined) return sendError(conn, 'no-room', 'no such room')
        if (target.phase !== 'waiting') return sendError(conn, 'room-full', 'room is full')
        joinRoom(conn, target, target.players[0] === null ? 0 : 1)
        target.phase = 'lobby'
        touchRoom(target)
        return sendRoom(target)
      }
      case 'ready': {
        if (room === null || (room.phase !== 'lobby' && room.phase !== 'result')) {
          return sendError(conn, 'bad-phase', 'ready is not allowed now')
        }
        room.ready[conn.slot] = msg.ready
        room.handling[conn.slot] = msg.handling
        sendRoom(room)
        if (room.ready[0] && room.ready[1]) startMatch(room)
        return
      }
      case 'inputs': {
        if (room === null || !inMatch(room)) return sendError(conn, 'bad-phase', 'inputs are not allowed now')
        return handleInputs(conn, room, msg)
      }
      case 'attack': {
        if (room === null || room.phase !== 'playing') return sendError(conn, 'bad-phase', 'attack is not allowed now')
        const other = room.players[otherSlot(conn.slot)]
        if (other !== null) send(other, { type: 'garbage', lines: msg.lines })
        return
      }
      case 'topOut': {
        if (room === null || !inMatch(room)) return sendError(conn, 'bad-phase', 'topOut is not allowed now')
        return forfeit(room, conn.slot, 'topOut')
      }
      case 'leave': {
        if (room === null) return sendError(conn, 'bad-phase', 'not in a room')
        removePlayer(conn, 'leave')
        startNoRoomTimer(conn)
        return
      }
    }
  }

  function badMessage(conn: Conn): void {
    sendError(conn, 'bad-message', 'invalid message')
    conn.invalidFrames += 1
    if (conn.invalidFrames >= MAX_INVALID_FRAMES) conn.ws.close(CLOSE_TOO_MANY_INVALID)
  }

  function onFrame(conn: Conn, data: RawData, isBinary: boolean): void {
    const now = Date.now()
    if (now - conn.windowStart >= RATE_LIMIT_WINDOW_MS) {
      conn.windowStart = now
      conn.windowCount = 0
    }
    conn.windowCount += 1
    if (conn.windowCount > rateLimit) {
      sendError(conn, 'rate-limit', 'too many frames')
      conn.ws.close(CLOSE_RATE_LIMIT)
      return
    }
    if (conn.room !== null) touchRoom(conn.room)
    if (isBinary) return badMessage(conn)
    const text = rawToText(data)
    const msg = parseClientMessage(text)
    if (msg !== null) return handleMessage(conn, msg)

    const info = peek(text)
    if (info !== null && (info.type === 'create' || info.type === 'join') && typeof info.v === 'number' && info.v !== PROTOCOL_VERSION) {
      sendError(conn, 'bad-version', 'unsupported protocol version')
      conn.ws.close(CLOSE_BAD_VERSION)
      return
    }
    const room = conn.room
    if (info !== null && info.type === 'inputs' && room !== null && inMatch(room)) {
      forfeit(room, conn.slot, 'invalid')
      return
    }
    badMessage(conn)
  }

  wss.on('connection', (ws) => {
    const conn: Conn = {
      ws, room: null, slot: 0, alive: true, invalidFrames: 0,
      windowStart: Date.now(), windowCount: 0, noRoomTimer: null,
    }
    conns.add(conn)
    ws.on('error', () => { /* the close event follows and does the cleanup */ })
    ws.on('pong', () => { conn.alive = true })
    ws.on('message', (data, isBinary) => { onFrame(conn, data, isBinary) })
    ws.on('close', () => {
      clearNoRoomTimer(conn)
      removePlayer(conn, 'disconnect')
      conns.delete(conn)
    })
    startNoRoomTimer(conn)
    send(conn, { type: 'welcome', v: PROTOCOL_VERSION })
  })

  const heartbeat = setInterval(() => {
    for (const conn of conns) {
      if (!conn.alive) {
        conn.ws.terminate()
        continue
      }
      conn.alive = false
      if (conn.ws.readyState === OPEN) conn.ws.ping()
    }
  }, heartbeatMs)

  return {
    port,
    roomCount: () => registry.size(),
    close: async () => {
      clearInterval(heartbeat)
      for (const room of [...liveRooms]) deleteRoom(room)
      for (const conn of conns) {
        clearNoRoomTimer(conn)
        conn.ws.terminate()
      }
      await new Promise<void>((resolve) => { wss.close(() => { resolve() }) })
    },
  }
}
