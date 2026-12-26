import http from 'node:http'
import net from 'node:net'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Server, Room } from '@colyseus/core'
import { WebSocketTransport } from '@colyseus/ws-transport'
import { schema, t } from '@colyseus/schema'
import type { SchemaType } from '@colyseus/schema'
import { Client } from '@colyseus/sdk'
import { WebSocket } from 'ws'
import { startRelay } from '../../server/src/relay.ts'
import { startGateway, routeOf } from './gateway.ts'
import type { Gateway } from './gateway.ts'

const HOST = '127.0.0.1'
const WAIT_MS = 3000

const PlayerState = schema({ name: t.string().default('') }, 'GwPlayer')
const RoomState = schema({ players: t.map(PlayerState) }, 'GwState')
type RoomStateType = SchemaType<typeof RoomState>

class TrivialRoom extends Room<{ state: RoomStateType }> {
  maxClients = 4
  onCreate(): void {
    this.state = new RoomState()
  }
  onJoin(client: { sessionId: string }, options?: { name?: string }): void {
    this.state.players.set(client.sessionId, new PlayerState({ name: options?.name ?? 'anon' }))
  }
}

interface FarmUpstream {
  port: number
  stop(): Promise<void>
}

async function startFarm(): Promise<FarmUpstream> {
  const transport = new WebSocketTransport({})
  const server = new Server({ transport, greet: false })
  server.define('farm', TrivialRoom)
  await server.listen(0, HOST)
  const srv = transport.server
  if (!srv) throw new Error('transport has no http server')
  return { port: (srv.address() as AddressInfo).port, stop: () => server.gracefullyShutdown(false) }
}

interface Reply {
  status: number
  headers: http.IncomingHttpHeaders
  body: string
}

function request(port: number, path: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: HOST, port, path, method: init.method ?? 'GET', headers: init.headers, agent: false }, (res) => {
      const chunks: Buffer[] = []
      res.on('data', (c: Buffer) => chunks.push(c))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks).toString() }))
    })
    req.on('error', reject)
    req.end(init.body)
  })
}

function waitFor(pred: () => boolean): Promise<void> {
  const start = Date.now()
  return new Promise((resolve, reject) => {
    const tick = (): void => {
      if (pred()) resolve()
      else if (Date.now() - start > WAIT_MS) reject(new Error('timeout'))
      else setTimeout(tick, 10)
    }
    tick()
  })
}

const cleanups: Array<() => Promise<void>> = []
afterEach(async () => {
  while (cleanups.length > 0) await cleanups.pop()?.()
})

async function setup(): Promise<{ gw: Gateway; relayPort: number; farm: FarmUpstream }> {
  const relay = await startRelay({ port: 0 })
  cleanups.push(() => relay.close())
  const farm = await startFarm()
  cleanups.push(() => farm.stop())
  const gw = await startGateway({ port: 0, relayPort: relay.port, farmPort: farm.port, listenHost: HOST })
  cleanups.push(() => gw.close())
  return { gw, relayPort: relay.port, farm }
}

describe('routeOf', () => {
  it.each([
    ['/', 'relay', '/'],
    ['/?x=1', 'relay', '/?x=1'],
    ['/farm', 'farm', '/'],
    ['/farm/', 'farm', '/'],
    ['/farm?x=1', 'farm', '/?x=1'],
    ['/farm/matchmake/create/farm', 'farm', '/matchmake/create/farm'],
    ['/farmhouse', 'relay', '/farmhouse'],
    ['/tet', 'relay', '/tet'],
  ] as const)('%s', (url, target, path) => {
    expect(routeOf(url)).toEqual({ target, path })
  })
})

describe('gateway', () => {
  it('ST-AC-8a: a ws client at / gets the relay welcome frame', async () => {
    const { gw } = await setup()
    const frame = await new Promise<string>((resolve, reject) => {
      const ws = new WebSocket(`ws://${HOST}:${gw.port}/`)
      const timer = setTimeout(() => reject(new Error('no frame')), WAIT_MS)
      ws.on('message', (d) => {
        clearTimeout(timer)
        ws.close()
        resolve(d.toString())
      })
      ws.on('error', reject)
    })
    expect(frame).toBe('{"type":"welcome","v":1}')
  })

  it('ST-AC-12: the upstream WebSocket connection has noDelay', async () => {
    const relay = await startRelay({ port: 0 })
    cleanups.push(() => relay.close())
    const gw = await startGateway({ port: 0, relayPort: relay.port, farmPort: 1, listenHost: HOST })
    cleanups.push(() => gw.close())
    const connect = vi.spyOn(net, 'connect')
    cleanups.push(async () => connect.mockRestore())
    const ws = new WebSocket(`ws://${HOST}:${gw.port}/`)
    await new Promise<void>((resolve, reject) => {
      ws.on('open', resolve)
      ws.on('error', reject)
    })
    ws.close()
    // By upstream port: the ws client makes its own connection through the same function.
    expect(connect).toHaveBeenCalledWith(expect.objectContaining({ port: relay.port, noDelay: true }))
  })

  it('ST-AC-8b: a Colyseus client creates and joins a room under /farm', async () => {
    const { gw } = await setup()
    const client = new Client(`http://${HOST}:${gw.port}/farm`)
    const a = await client.create('farm', { name: 'a' })
    const b = await client.joinById(a.roomId, { name: 'b' })
    const size = (r: typeof a): number => {
      const s: unknown = r.state
      const players = typeof s === 'object' && s !== null ? (s as { players?: { size: number } }).players : undefined
      return players?.size ?? 0
    }
    await waitFor(() => size(a) === 2 && size(b) === 2)
    await b.leave()
    await a.leave()
  })

  it('ST-AC-9: unknown paths get the upstream own answer', async () => {
    const { gw, relayPort, farm } = await setup()
    const viaFarm = await request(gw.port, '/farm/nope/nothing')
    const directFarm = await request(farm.port, '/nope/nothing')
    expect(viaFarm.status).toBe(directFarm.status)
    const viaRelay = await request(gw.port, '/')
    const directRelay = await request(relayPort, '/')
    expect(viaRelay.status).toBe(directRelay.status)
    expect(viaRelay.body).toBe(directRelay.body)
  })

  it('passes the Origin header to the upstream', async () => {
    const { gw } = await setup()
    const res = await request(gw.port, '/farm/matchmake/create/farm', {
      method: 'POST',
      headers: { origin: 'https://example.github.io', 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'cors' }),
    })
    expect(res.headers['access-control-allow-origin']).toBe('https://example.github.io')
  })

  it('ST-AC-9: a stopped farm gives 502 and a closed upgrade, relay still works', async () => {
    const { gw, farm } = await setup()
    // Stop the farm early; the later cleanup stop must tolerate it.
    await farm.stop()
    const res = await request(gw.port, '/farm/anything')
    expect(res.status).toBe(502)
    expect(res.body.length).toBeGreaterThan(0)

    const closed = await new Promise<boolean>((resolve) => {
      const ws = new WebSocket(`ws://${HOST}:${gw.port}/farm/x/y`)
      ws.on('error', () => undefined)
      ws.on('close', () => resolve(true))
      setTimeout(() => resolve(false), WAIT_MS)
    })
    expect(closed).toBe(true)

    const frame = await new Promise<string>((resolve, reject) => {
      const ws = new WebSocket(`ws://${HOST}:${gw.port}/`)
      const timer = setTimeout(() => reject(new Error('no frame')), WAIT_MS)
      ws.on('message', (d) => {
        clearTimeout(timer)
        ws.close()
        resolve(d.toString())
      })
      ws.on('error', reject)
    })
    expect(frame).toContain('welcome')
  })

  it('close() resolves and the port stops accepting connections', async () => {
    const relay = await startRelay({ port: 0 })
    cleanups.push(() => relay.close())
    const gw = await startGateway({ port: 0, relayPort: relay.port, farmPort: 1, listenHost: HOST })
    // Hold an open client connection so close() has something to destroy.
    const held = net.connect(gw.port, HOST)
    await new Promise<void>((resolve) => held.on('connect', resolve))
    held.on('error', () => undefined)
    await gw.close()
    const refused = await new Promise<boolean>((resolve) => {
      const s = net.connect(gw.port, HOST)
      s.on('connect', () => {
        s.destroy()
        resolve(false)
      })
      s.on('error', () => resolve(true))
    })
    expect(refused).toBe(true)
  })
})
