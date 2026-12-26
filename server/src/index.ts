// Server entry point: reads PORT and starts the relay (specs/tet/protocol.md rule 1).
import { startRelay } from './relay.ts'

const port = Number(process.env.PORT ?? '8787')
const relay = await startRelay({ port })
console.log(`tet relay listening on ${relay.port}`)
