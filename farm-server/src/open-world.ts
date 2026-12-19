// POST /world/open (specs/farm/accounts.md rule 5.1): opens or makes a saved world and answers with its room code, so a
// second opener who loses the race is told the code in an ordinary 200 answer instead of an HTTP error the browser
// would log. The client then joins by that code. The room itself is made by the same matchMaker call the SDK's own
// create makes, so onCreate's checks (token, player id, member, lease) are the only gate.
import type { IncomingMessage, ServerResponse } from 'node:http'
import { matchMaker } from '@colyseus/core'
import { ERR, ROOM_NAME, parseCreateOptions } from '../../src/farm/protocol/index.ts'
import { postBody, send } from './http-util.ts'

function readJson(body: string): unknown {
  try {
    return JSON.parse(body)
  } catch {
    return undefined
  }
}

export async function handleOpenWorld(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const body = await postBody(req, res)
  if (body === null) return
  const parsed = parseCreateOptions(readJson(body))
  if (typeof parsed === 'number') return send(res, req, 200, { error: parsed })
  if (parsed.world === undefined) return send(res, req, 200, { error: ERR.badOptions })
  try {
    // Reserves a seat like the SDK's create does: it keeps the empty room open for 15 s, long enough for a slow join,
    // and then lets it close if the opener never comes. It takes none of the 4 places (onJoin counts members).
    const seat = await matchMaker.create(ROOM_NAME, parsed)
    send(res, req, 200, { code: seat.roomId })
  } catch (err) {
    const code = (err as { code?: unknown } | null)?.code
    const message = (err as { message?: unknown } | null)?.message
    if (code === ERR.worldOpen && typeof message === 'string') return send(res, req, 200, { code: message })
    if (typeof code === 'number') return send(res, req, 200, { error: code, message: typeof message === 'string' ? message : '' })
    send(res, req, 200, { error: ERR.cloudDown })
  }
}
