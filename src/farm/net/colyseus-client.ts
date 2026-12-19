// The one file that imports @colyseus/sdk: a RoomConnector over the real SDK (specs/farm/sync.md rules 1.4, 14.3).
import { Client } from '@colyseus/sdk'
import type { Room } from '@colyseus/sdk'
import { FarmRoomState, ROOM_NAME } from '../protocol/index.ts'
import type { CreateOptions, FarmRoomStateType, JoinOptions } from '../protocol/index.ts'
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

  onMessage(type: 'events' | 'snapshot' | 'ended', listener: (payload: unknown) => void): void {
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
