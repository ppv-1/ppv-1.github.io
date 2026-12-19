// The one file that imports @colyseus/sdk: a RoomConnector over the real SDK (specs/farm/sync.md rules 1.4, 14.3).
import { Client } from '@colyseus/sdk'
import type { Room } from '@colyseus/sdk'
import { FarmRoomState, OPEN_WORLD_PATH, ROOM_NAME } from '../protocol/index.ts'
import type { CreateOptions, FarmRoomStateType, JoinOptions } from '../protocol/index.ts'
import { ATTEMPT_TIMEOUT_MS } from './constants.ts'
import type { RoomConnector, RoomHandle } from './coop-session.ts'

type SdkRoom = Room<unknown, FarmRoomStateType>

/** Close code reported when the SDK gives none (an abnormal close). */
const CLOSE_ABNORMAL = 1006

class SdkHandle implements RoomHandle {
  readonly code: string
  readonly reconnectionToken: string
  private readonly room: SdkRoom
  private gotState = false
  private readonly patchListeners: (() => void)[] = []
  private readonly closeListeners: ((code: number) => void)[] = []
  private closed = false

  constructor(room: SdkRoom) {
    this.room = room
    this.code = room.roomId
    this.reconnectionToken = room.reconnectionToken
    // The session handles drops itself, so the SDK must not reconnect behind its back.
    room.reconnection.enabled = false
    room.onStateChange(() => {
      this.gotState = true
      for (const listener of this.patchListeners) listener()
    })
    room.onLeave((code: number) => {
      if (this.closed) return
      this.closed = true
      for (const listener of this.closeListeners) listener(typeof code === 'number' ? code : CLOSE_ABNORMAL)
    })
    // An error is always followed by a close; swallowing it here keeps it from being unhandled.
    room.onError(() => undefined)
  }

  get state(): FarmRoomStateType {
    return this.room.state
  }

  hasState(): boolean {
    return this.gotState
  }

  send(type: 'act' | 'requestSave', payload: unknown): void {
    this.room.send(type, payload)
  }

  leave(): void {
    this.room.leave().catch(() => undefined)
  }

  onPatch(listener: () => void): void {
    this.patchListeners.push(listener)
  }

  onMessage(type: 'events' | 'snapshot' | 'ended' | 'cloud', listener: (payload: unknown) => void): void {
    this.room.onMessage(type, listener)
  }

  onClose(listener: (code: number) => void): void {
    this.closeListeners.push(listener)
  }
}

/** Wraps `new Client(url)`; the URL keeps its pathname (`/farm` in production). */
export function connectColyseus(url: string): RoomConnector {
  const client = new Client(url)
  return {
    async create(options: CreateOptions): Promise<RoomHandle> {
      return new SdkHandle(await client.create(ROOM_NAME, options, FarmRoomState))
    },
    async openWorld(options: CreateOptions): Promise<string> {
      // A plain request, not the SDK's create: a lost race must be a 200 answer, which a browser does not log as an error.
      const res = await fetch(`${url.replace(/\/+$/, '')}${OPEN_WORLD_PATH}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(options),
        signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
      })
      if (!res.ok) throw new Error(`world route answered ${res.status}`)
      const body: unknown = await res.json()
      const answer = typeof body === 'object' && body !== null ? (body as { code?: unknown; error?: unknown; message?: unknown }) : {}
      if (typeof answer.code === 'string') return answer.code
      if (typeof answer.error === 'number') throw Object.assign(new Error(typeof answer.message === 'string' ? answer.message : 'refused'), { code: answer.error })
      throw new Error('the world route gave no answer')
    },
    async join(code: string, options: JoinOptions): Promise<RoomHandle> {
      return new SdkHandle(await client.joinById(code, options, FarmRoomState))
    },
    async reconnect(token: string): Promise<RoomHandle> {
      return new SdkHandle(await client.reconnect(token, FarmRoomState))
    },
    after(ms: number, fn: () => void): void {
      setTimeout(fn, ms)
    },
  }
}
