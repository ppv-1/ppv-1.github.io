// Room codes and the room registry. Pure: no sockets, so it is unit-testable alone.
import { randomInt } from 'node:crypto'
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '../../src/tet/net/protocol.ts'

/** Draws one code; `draw(n)` returns an integer in [0, n). Redraws while `taken(code)` is true. */
export function generateRoomCode(
  taken: (code: string) => boolean,
  draw: (n: number) => number = (n) => randomInt(n),
): string {
  for (;;) {
    let code = ''
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) code += ROOM_CODE_ALPHABET.charAt(draw(ROOM_CODE_ALPHABET.length))
    if (!taken(code)) return code
  }
}

export interface Registry<T> {
  /** Creates a room with a fresh code, or returns null when the registry is full. */
  create(make: (code: string) => T): T | null
  get(code: string): T | undefined
  delete(code: string): void
  size(): number
}

export function createRegistry<T>(
  maxRooms: number,
  draw?: (n: number) => number,
): Registry<T> {
  const rooms = new Map<string, T>()
  return {
    create(make) {
      if (rooms.size >= maxRooms) return null
      const code = generateRoomCode((c) => rooms.has(c), draw)
      const room = make(code)
      rooms.set(code, room)
      return room
    },
    get: (code) => rooms.get(code),
    delete: (code) => { rooms.delete(code) },
    size: () => rooms.size,
  }
}
