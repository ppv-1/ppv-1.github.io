// Production host (specs/farm/site.md rule 5, sync.md rule 16.2): one public port in front of tet's relay (path /)
// and the farm server (path /farm), so one free Render service carries both games.
import { pathToFileURL } from 'node:url'
import { startRelay } from '../../server/src/relay.ts'
import { loadAccountsFromEnv } from './accounts/config.ts'
import type { AccountsBackend } from './accounts/types.ts'
import { startGateway } from './gateway.ts'
import { startFarmServer } from './server.ts'

const DEFAULT_HOST_PORT = 8787
const LOCALHOST = '127.0.0.1'
/** Longest wait for the servers' graceful close before the gateway is closed anyway. */
const SHUTDOWN_WAIT_MS = 5000

export interface HostOptions {
  /** Public port; 0 picks a free one. */
  port: number
  /** Interface of the public listener. Omitted: all interfaces. */
  listenHost?: string
  /** The account provider; omitted: accounts are off. */
  accounts?: AccountsBackend | null
}

export interface Host {
  port: number
  close(): Promise<void>
}

export async function startHost(options: HostOptions): Promise<Host> {
  const relay = await startRelay({ port: 0 })
  let farm: Awaited<ReturnType<typeof startFarmServer>> | null = null
  try {
    farm = await startFarmServer({ port: 0, host: LOCALHOST, accounts: options.accounts ?? null })
    const gateway = await startGateway({
      port: options.port,
      relayPort: relay.port,
      farmPort: farm.port,
      listenHost: options.listenHost,
    })
    const farmServer = farm
    return {
      port: gateway.port,
      close: async () => {
        // Servers first: the farm server's 4001 close frame must cross the gateway before it drops the sockets.
        // The wait is bounded so a client that never answers the close cannot hang shutdown.
        const servers = Promise.all([relay.close(), farmServer.close()])
        servers.catch(() => undefined)
        let timer: NodeJS.Timeout | undefined
        const bound = new Promise<void>((resolve) => {
          timer = setTimeout(resolve, SHUTDOWN_WAIT_MS)
        })
        try {
          await Promise.race([servers, bound])
        } finally {
          clearTimeout(timer)
          await gateway.close()
        }
      },
    }
  } catch (err) {
    await relay.close()
    if (farm !== null) await farm.close()
    throw err
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const host = await startHost({
    port: Number(process.env.PORT ?? DEFAULT_HOST_PORT),
    accounts: await loadAccountsFromEnv(process.env),
  })
  console.log(`host listening on port ${host.port}`)
  const stop = (): void => {
    host.close().then(
      () => process.exit(0),
      () => process.exit(1),
    )
  }
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
}
