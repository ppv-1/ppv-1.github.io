// Room code input helpers (versus.md rule 2). The alphabet has 32 symbols (protocol.md rule 2).

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const ROOM_CODE_LENGTH = 6
const FULL_CODE = /^[A-HJ-NP-Z2-9]{6}$/

/** Uppercase, trim, drop symbols outside the alphabet, keep at most 6 characters. */
export function normalizeJoinCode(raw: string): string {
  let out = ''
  for (const ch of raw.trim().toUpperCase()) {
    if (CODE_ALPHABET.includes(ch)) out += ch
    if (out.length === ROOM_CODE_LENGTH) break
  }
  return out
}

/** True only for a complete, valid code. */
export function canJoinCode(code: string): boolean {
  return FULL_CODE.test(code)
}

/** `ABC DEF` for display. */
export function formatRoomCode(code: string): string {
  return code.length === ROOM_CODE_LENGTH ? `${code.slice(0, 3)} ${code.slice(3)}` : code
}
