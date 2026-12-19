import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Client } from '@colyseus/sdk'
import { WebSocket } from 'ws'
import { FarmRoomState, ROOM_NAME } from '../../src/farm/protocol/index.ts'
import { startHost } from './host.ts'
import type { Host } from './host.ts'
import { HOST, TEST_TIMEOUT_MS, createOptions, joinOptions, waitFor } from './test-helpers.ts'

let host: Host
beforeAll(async () => {
  host = await startHost({ port: 0, listenHost: HOST })
}, TEST_TIMEOUT_MS)
afterAll(() => host.close(), TEST_TIMEOUT_MS)

describe('production host (ST-AC-8)', () => {
  it('routes a plain WebSocket on / to the tet relay', async () => {
    const frame = await new Promise<string>((resolve, reject) => {
      const ws = new WebSocket(`ws://${HOST}:${host.port}/`)
      const timer = setTimeout(() => reject(new Error('no relay frame')), 10_000)
      ws.on('message', (d) => {
        clearTimeout(timer)
        ws.close()
        resolve(d.toString())
      })
      ws.on('error', reject)
    })
    expect(JSON.parse(frame)).toBeTypeOf('object')
  }, TEST_TIMEOUT_MS)

  it('creates and joins a farm room through /farm', async () => {
    const client = new Client(`http://${HOST}:${host.port}/farm`)
    const a = await client.create(ROOM_NAME, createOptions(1), FarmRoomState)
    const b = await client.joinById(a.roomId, joinOptions(2), FarmRoomState)
    try {
      expect(a.roomId).toMatch(/^[A-HJ-NP-Z2-9]{6}$/)
      await waitFor('two players through the gateway', () => b.state?.players?.size === 2)
    } finally {
      a.reconnection.enabled = false
      b.reconnection.enabled = false
      await b.leave().catch(() => undefined)
      await a.leave().catch(() => undefined)
    }
  }, TEST_TIMEOUT_MS)
})

describe('host shutdown order (ST-AC-11)', () => {
  it('lets a client joined through the gateway receive close code 4001', async () => {
    const own = await startHost({ port: 0, listenHost: HOST })
    const client = new Client(`http://${HOST}:${own.port}/farm`)
    const room = await client.create(ROOM_NAME, createOptions(1), FarmRoomState)
    room.reconnection.enabled = false
    for (const type of ['events', 'snapshot', 'ended']) room.onMessage(type, () => undefined)
    let code = -1
    room.onLeave((c) => {
      code = c
    })
    await own.close()
    await waitFor('the close code', () => code !== -1)
    expect(code).toBe(4001)
  }, TEST_TIMEOUT_MS)
})
