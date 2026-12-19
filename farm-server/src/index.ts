// Entry point of the standalone farm server: `node farm-server/src/index.ts` (npm run farm:server).
import { DEFAULT_FARM_PORT } from '../../src/farm/protocol/index.ts'
import { loadAccountsFromEnv } from './accounts/config.ts'
import { startFarmServer } from './server.ts'

const port = Number(process.env.PORT ?? DEFAULT_FARM_PORT)
const server = await startFarmServer({ port, accounts: await loadAccountsFromEnv(process.env) })
console.log(`farm server listening on port ${server.port}`)

const stop = (): void => {
  server.close().then(
    () => process.exit(0),
    () => process.exit(1),
  )
}
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
