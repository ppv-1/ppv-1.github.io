// POST /account/delete (specs/farm/accounts.md rule 8): removes an account from its worlds, then deletes the account.
// POST /world/delete (rule 8a): removes an account from one world.
// Each step can be repeated, so a failed request is safe to send again. Mounted on the same http server as the
// matchmaking routes; behind the gateway the path is /farm/account/delete.
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import { DELETE_ACCOUNT_PATH, DELETE_WORLD_PATH, isWorldId, MAX_TOKEN_CHARS, OPEN_WORLD_PATH } from '../../src/farm/protocol/index.ts'
import type { AccountsBackend } from './accounts/types.ts'
import { postBody, send } from './http-util.ts'
import { handleOpenWorld } from './open-world.ts'
import type { WorldRegistry } from './world-session.ts'

/** Looks at the registry and the provider again this often before a world counts as busy. */
const MAX_ATTEMPTS = 4

export interface DeleteDeps {
  accounts: AccountsBackend | null
  registry: WorldRegistry
}

/** Removes `uid` from one world, running or not. */
async function leaveWorld(deps: DeleteDeps, backend: AccountsBackend, worldId: string, uid: string): Promise<'ok' | 'busy'> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const entry = deps.registry.get(worldId)
    if (entry !== undefined) {
      if (entry.closing !== null) {
        await entry.closing.promise
        continue
      }
      if (entry.room === null) {
        await entry.opening
        continue
      }
      const evicted = await entry.room.evictAccount(uid)
      if (evicted === 'removed') return 'ok'
      if (evicted === 'failed') return 'busy'
      // The last member: the room ends, gives the lease back, and the world is deleted below.
      await deps.registry.get(worldId)?.closing?.promise
      continue
    }
    if ((await backend.removeMember(worldId, uid)) === 'ok') return 'ok'
  }
  return 'busy'
}

async function deleteAccount(deps: DeleteDeps, backend: AccountsBackend, uid: string): Promise<'ok' | 'busy'> {
  // No new room or seat for this account from here on, and opens that had already started come to their end first.
  deps.registry.refuse(uid)
  let done = false
  try {
    await deps.registry.opensSettled(uid)
    done = (await removeEverywhere(deps, backend, uid)) === 'ok'
    return done ? 'ok' : 'busy'
  } finally {
    if (!done) deps.registry.allow(uid)
  }
}

async function removeEverywhere(deps: DeleteDeps, backend: AccountsBackend, uid: string): Promise<'ok' | 'busy'> {
  // The store lists what was written; a running room may hold a member whose first write is still to come.
  const ids = new Set(await backend.worldsOf(uid))
  for (const entry of deps.registry.all()) if (entry.room?.isMember(uid) === true) ids.add(entry.worldId)
  for (const worldId of ids) {
    if ((await leaveWorld(deps, backend, worldId, uid)) === 'busy') return 'busy'
  }
  await backend.deleteUser(uid)
  return 'ok'
}

function fieldsOf(body: string): { token: string | null; world: string | null } {
  try {
    const parsed: unknown = JSON.parse(body)
    const { token, world } = (typeof parsed === 'object' && parsed !== null ? parsed : {}) as { token?: unknown; world?: unknown }
    return {
      token: typeof token === 'string' && token !== '' && token.length <= MAX_TOKEN_CHARS ? token : null,
      world: isWorldId(world) ? world : null,
    }
  } catch {
    return { token: null, world: null }
  }
}

async function handle(deps: DeleteDeps, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const body = await postBody(req, res)
  if (body === null) return
  const { token } = fieldsOf(body)
  if (token === null) return send(res, req, 400, { error: 'bad request' })
  const backend = deps.accounts
  if (backend === null) return send(res, req, 503, { error: 'accounts are off' })
  try {
    const who = await backend.verify(token)
    if (who === null) {
      // A genuine token of an account that is already gone: the first answer was lost, so this one is a success.
      if (await backend.isDeletedAccount(token)) return send(res, req, 200, { ok: true })
      return send(res, req, 401, { error: 'bad token' })
    }
    const result = await deleteAccount(deps, backend, who.uid)
    if (result === 'busy') return send(res, req, 503, { error: 'a world is busy, try again' })
    send(res, req, 200, { ok: true })
  } catch {
    send(res, req, 503, { error: 'the account service did not answer' })
  }
}

async function handleDeleteWorld(deps: DeleteDeps, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const body = await postBody(req, res)
  if (body === null) return
  const { token, world } = fieldsOf(body)
  if (token === null || world === null) return send(res, req, 400, { error: 'bad request' })
  const backend = deps.accounts
  if (backend === null) return send(res, req, 503, { error: 'accounts are off' })
  try {
    const who = await backend.verify(token)
    if (who === null) return send(res, req, 401, { error: 'bad token' })
    if ((await leaveWorld(deps, backend, world, who.uid)) === 'busy') return send(res, req, 503, { error: 'the world is busy, try again' })
    send(res, req, 200, { ok: true })
  } catch {
    send(res, req, 503, { error: 'the account service did not answer' })
  }
}

/**
 * Answers the account routes ahead of the listeners Colyseus bound (its router answers 404 to unknown paths). Call it
 * after `listen`.
 */
export function installAccountRoutes(server: Server, deps: DeleteDeps): void {
  const others = server.listeners('request') as ((req: IncomingMessage, res: ServerResponse) => void)[]
  server.removeAllListeners('request')
  const routes: Record<string, (req: IncomingMessage, res: ServerResponse) => Promise<void>> = {
    [DELETE_ACCOUNT_PATH]: (req, res) => handle(deps, req, res),
    [DELETE_WORLD_PATH]: (req, res) => handleDeleteWorld(deps, req, res),
    [OPEN_WORLD_PATH]: (req, res) => handleOpenWorld(req, res),
  }
  server.on('request', (req: IncomingMessage, res: ServerResponse) => {
    const path = (req.url ?? '').split('?')[0] ?? ''
    const route = Object.hasOwn(routes, path) ? routes[path] : undefined
    if (route !== undefined) {
      route(req, res).catch(() => {
        if (!res.headersSent) send(res, req, 503, { error: 'failed' })
      })
      return
    }
    for (const listener of others) listener.call(server, req, res)
  })
}
