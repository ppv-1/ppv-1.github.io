// Shared helpers for the relay tests: real in-process relay, real ws clients, no fixed sleeps.
import { WebSocket } from 'ws'
import type { ClientOptions } from 'ws'
import { startRelay } from './relay.ts'
import type { Relay, RelayOptions } from './relay.ts'
import { parseServerMessage } from '../../src/tet/net/protocol.ts'
import type { RoomMsg, ServerMessage } from '../../src/tet/net/protocol.ts'
import type { HandlingSettings } from '../../src/tet/engine/types.ts'

export const HANDLING: HandlingSettings = { das: 133, arr: 10, sdf: 20 }
const WAIT_MS = 3000

type OfType<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>

export interface TestClient {
  ws: WebSocket
  /** Every message received so far that has not been taken by `next`. */
  inbox: ServerMessage[]
  /** Resolves with the next message, which must have the given type. */
  next<T extends ServerMessage['type']>(type: T): Promise<OfType<T>>
  /** Like next, but skips messages of other types. */
  until<T extends ServerMessage['type']>(type: T): Promise<OfType<T>>
  send(msg: unknown): void
  sendRaw(text: string): void
  /** Resolves with the close code. */
  closed: Promise<number>
}

export interface Harness {
  relay: Relay
  clients: TestClient[]
  connect(options?: ClientOptions): Promise<TestClient>
  /** Creates a room with a, joins with b, drains the room messages; returns the code. */
  lobby(a: TestClient, b: TestClient): Promise<string>
  /** Both ready; drains room and start messages; returns the start messages. */
  startMatch(a: TestClient, b: TestClient): Promise<void>
  /** Waits until the match is in the playing phase (the countdown timer has fired). */
  waitPlaying(a: TestClient, b: TestClient): Promise<void>
  stop(): Promise<void>
}

export async function createHarness(options: RelayOptions = {}): Promise<Harness> {
  const relay = await startRelay({ port: 0, countdownMs: 20, ...options })
  const clients: TestClient[] = []

  async function connect(clientOptions?: ClientOptions): Promise<TestClient> {
    const ws = new WebSocket(`ws://127.0.0.1:${relay.port}`, clientOptions)
    const inbox: ServerMessage[] = []
    let waiter: (() => void) | null = null
    ws.on('message', (data) => {
      const msg = parseServerMessage(String(data))
      if (msg === null) throw new Error(`unparsable server frame: ${String(data)}`)
      inbox.push(msg)
      waiter?.()
    })
    const closed = new Promise<number>((resolve) => {
      ws.on('close', (code) => { resolve(code); waiter?.() })
    })
    ws.on('error', () => { /* close follows */ })
    const client: TestClient = {
      ws, inbox, closed,
      async until(type) {
        for (;;) {
          const msg = await takeAny(type)
          if (msg.type === type) return msg as OfType<typeof type>
        }
      },
      async next(type) {
        const msg = await takeAny(type)
        if (msg.type !== type) throw new Error(`expected ${type}, got ${JSON.stringify(msg)}`)
        return msg as OfType<typeof type>
      },
      send: (msg) => { ws.send(JSON.stringify(msg)) },
      sendRaw: (text) => { ws.send(text) },
    }
    async function takeAny(type: string): Promise<ServerMessage> {
        const deadline = Date.now() + WAIT_MS
        while (inbox.length === 0) {
          if (Date.now() > deadline) throw new Error(`timed out waiting for ${type}`)
          await new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, 50)
            waiter = () => { clearTimeout(timer); resolve() }
          })
          waiter = null
        }
        const msg = inbox.shift()
        if (msg === undefined) throw new Error(`no message while waiting for ${type}`)
        return msg
    }
    clients.push(client)
    await new Promise<void>((resolve, reject) => {
      ws.once('open', () => { resolve() })
      ws.once('error', reject)
    })
    return client
  }

  async function lobby(a: TestClient, b: TestClient): Promise<string> {
    a.send({ type: 'create', v: 1 })
    const created: RoomMsg = await a.next('room')
    b.send({ type: 'join', v: 1, code: created.code })
    await a.next('room')
    await b.next('room')
    return created.code
  }

  async function startMatch(a: TestClient, b: TestClient): Promise<void> {
    a.send({ type: 'ready', ready: true, handling: HANDLING })
    await a.next('room')
    await b.next('room')
    b.send({ type: 'ready', ready: true, handling: HANDLING })
    await a.next('room')
    await b.next('room')
    await a.next('start')
    await b.next('start')
  }

  /**
   * Probes with an attack followed by a ready: both are rejected in the countdown, only ready in play.
   * The error texts tell the two cases apart, so no fixed sleep is needed.
   */
  async function waitPlaying(a: TestClient, b: TestClient): Promise<void> {
    for (;;) {
      a.send({ type: 'attack', t: 0, lines: 1 })
      a.send({ type: 'ready', ready: true, handling: HANDLING })
      let countdown = false
      for (;;) {
        const err = await a.next('error')
        if (err.message.startsWith('ready')) break
        countdown = true
      }
      if (!countdown) {
        await b.next('garbage')
        return
      }
      await new Promise<void>((resolve) => { setTimeout(resolve, 2) })
    }
  }

  return {
    relay, clients, connect, lobby, startMatch, waitPlaying,
    stop: async () => {
      for (const c of clients) c.ws.terminate()
      await relay.close()
    },
  }
}
