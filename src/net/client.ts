// Browser-side socket wrapper: typed send, parsed receive, no reconnect. Spec: specs/protocol.md rule 9.
import { parseServerMessage } from './protocol.ts'
import type { ClientMessage, ServerMessage } from './protocol.ts'

const READY_STATE_OPEN = 1
const CLOSE_NORMAL = 1000

/** The subset of the DOM WebSocket used here; tests pass a fake. */
export interface SocketLike {
  readonly readyState: number
  send(data: string): void
  close(code?: number): void
  onopen: (() => void) | null
  onmessage: ((ev: { data: unknown }) => void) | null
  onclose: ((ev: { code: number }) => void) | null
}

export interface ClientHandlers {
  onOpen(): void
  onMessage(msg: ServerMessage): void
  onClose(code: number): void
}

export interface Client {
  send(msg: ClientMessage): void
  close(code?: number): void
}

/** Adapts the DOM WebSocket to SocketLike; handlers are forwarded by the property setters. */
function browserSocket(url: string): SocketLike {
  const ws = new WebSocket(url)
  const socket: SocketLike = {
    get readyState() { return ws.readyState },
    send: (data) => { ws.send(data) },
    close: (code) => { ws.close(code) },
    onopen: null,
    onmessage: null,
    onclose: null,
  }
  ws.onopen = () => { socket.onopen?.() }
  ws.onmessage = (ev) => { socket.onmessage?.({ data: ev.data }) }
  ws.onclose = (ev) => { socket.onclose?.({ code: ev.code }) }
  return socket
}

export function createClient(
  url: string,
  handlers: ClientHandlers,
  connect: (url: string) => SocketLike = browserSocket,
): Client {
  const socket = connect(url)
  let closed = false

  socket.onopen = () => { handlers.onOpen() }
  socket.onmessage = (ev) => {
    const msg = typeof ev.data === 'string' ? parseServerMessage(ev.data) : null
    if (msg === null) {
      console.warn('tet: dropped an invalid frame from the server')
      return
    }
    handlers.onMessage(msg)
  }
  socket.onclose = (ev) => {
    if (closed) return
    closed = true
    handlers.onClose(ev.code)
  }

  return {
    send(msg) {
      if (socket.readyState !== READY_STATE_OPEN) return
      socket.send(JSON.stringify(msg))
    },
    close(code = CLOSE_NORMAL) {
      socket.close(code)
    },
  }
}
