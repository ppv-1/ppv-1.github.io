// startFarmServer: one Colyseus server with the one farm room type (specs/farm/sync.md rules 1.2 and 16).
import type { AddressInfo } from 'node:net'
import { Server, matchMaker } from '@colyseus/core'
import { WebSocketTransport } from '@colyseus/ws-transport'
import type { FarmState, Intent } from '../../src/farm/engine/index.ts'
import {
  MAX_MESSAGE_BYTES,
  RECONNECT_WINDOW_S,
  ROOM_NAME,
  SNAPSHOT_INTERVAL_MS,
} from '../../src/farm/protocol/index.ts'
import { DEFAULT_ROOM_CONFIG, FarmRoom, configuredRoom, resolveTimeScale } from './room.ts'
import type { RoomConfig } from './room.ts'

export interface FarmServerOptions {
  port: number
  host?: string
  timeScale?: number
  now?: () => number
  reconnectWindowS?: number
  snapshotIntervalMs?: number
  recordLog?: boolean
}

export interface FarmServer {
  port: number
  /** gracefullyShutdown(false): clients are closed with 4001. */
  close(): Promise<void>
  inspect(code: string): { state: FarmState; log: readonly Intent[]; hostId: string; lastSeenCount: number } | null
}

export async function startFarmServer(options: FarmServerOptions): Promise<FarmServer> {
  const config: RoomConfig = {
    timeScale: resolveTimeScale(options.timeScale, process.env.FARM_TIME_SCALE),
    now: options.now ?? DEFAULT_ROOM_CONFIG.now,
    reconnectWindowS: options.reconnectWindowS ?? RECONNECT_WINDOW_S,
    snapshotIntervalMs: options.snapshotIntervalMs ?? SNAPSHOT_INTERVAL_MS,
    recordLog: options.recordLog ?? false,
  }
  const transport = new WebSocketTransport({ maxPayload: MAX_MESSAGE_BYTES })
  // Signal handling belongs to index.ts and host.ts, so Colyseus must not exit the process itself.
  const server = new Server({ transport, greet: false, gracefullyShutdown: false })
  server.define(ROOM_NAME, configuredRoom(config))
  await server.listen(options.port, options.host)
  const http = transport.server
  if (http === undefined) throw new Error('farm server: the transport has no http server')
  const port = (http.address() as AddressInfo).port
  let closed: Promise<void> | null = null
  return {
    port,
    close: () => {
      closed ??= server.gracefullyShutdown(false)
      return closed
    },
    inspect: (code) => {
      const room = matchMaker.getLocalRoomById(code)
      return room instanceof FarmRoom ? room.inspect() : null
    },
  }
}
