import { afterEach, describe, expect, it, vi } from 'vitest'
import { createClient } from './client.ts'
import type { SocketLike } from './client.ts'
import type { ServerMessage } from './protocol.ts'

interface FakeSocket extends SocketLike {
  readyState: number
  sent: string[]
  closedWith: number[]
}

function fakeSocket(): FakeSocket {
  const sock: FakeSocket = {
    readyState: 0, sent: [], closedWith: [],
    send(data) { sock.sent.push(data) },
    close(code) { sock.closedWith.push(code ?? -1) },
    onopen: null, onmessage: null, onclose: null,
  }
  return sock
}

function setup(): { sock: FakeSocket; messages: ServerMessage[]; closes: number[]; opens: number[]; send: ReturnType<typeof createClient>['send']; close: ReturnType<typeof createClient>['close']; urls: string[] } {
  const sock = fakeSocket()
  const messages: ServerMessage[] = []
  const closes: number[] = []
  const opens: number[] = []
  const urls: string[] = []
  const client = createClient(
    'ws://example.test:1',
    { onOpen: () => { opens.push(1) }, onMessage: (m) => { messages.push(m) }, onClose: (c) => { closes.push(c) } },
    (url) => { urls.push(url); return sock },
  )
  return { sock, messages, closes, opens, send: client.send, close: client.close, urls }
}

afterEach(() => { vi.restoreAllMocks() })

describe('createClient', () => {
  it('opens one socket at once with the given url', () => {
    const t = setup()
    expect(t.urls).toEqual(['ws://example.test:1'])
  })

  it('P-AC-25 send writes JSON while open and nothing when not open', () => {
    const t = setup()
    t.send({ type: 'create', v: 1 })
    expect(t.sock.sent).toEqual([])
    t.sock.readyState = 1
    t.sock.onopen?.()
    expect(t.opens).toEqual([1])
    t.send({ type: 'join', v: 1, code: 'ABC234' })
    expect(t.sock.sent).toEqual([JSON.stringify({ type: 'join', v: 1, code: 'ABC234' })])
    t.sock.readyState = 3
    t.send({ type: 'leave' })
    expect(t.sock.sent).toHaveLength(1)
  })

  it('passes parsed server frames and drops invalid ones with one warning each', () => {
    const t = setup()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    t.sock.onmessage?.({ data: JSON.stringify({ type: 'welcome', v: 1 }) })
    t.sock.onmessage?.({ data: 'garbage' })
    t.sock.onmessage?.({ data: JSON.stringify({ type: 'welcome', v: 9 }) })
    t.sock.onmessage?.({ data: new ArrayBuffer(4) })
    expect(t.messages).toEqual([{ type: 'welcome', v: 1 }])
    expect(warn).toHaveBeenCalledTimes(3)
  })

  it('P-AC-25 a close with 4010 calls onClose(4010) exactly once', () => {
    const t = setup()
    t.sock.onclose?.({ code: 4010 })
    t.sock.onclose?.({ code: 4010 })
    expect(t.closes).toEqual([4010])
  })

  it('close defaults to 1000 and onClose still fires once after a local close', () => {
    const t = setup()
    t.close()
    t.close(4000)
    expect(t.sock.closedWith).toEqual([1000, 4000])
    t.sock.onclose?.({ code: 1000 })
    expect(t.closes).toEqual([1000])
  })

  it('reports 1006 when the socket closes without a close frame', () => {
    const t = setup()
    t.sock.onclose?.({ code: 1006 })
    expect(t.closes).toEqual([1006])
  })
})
