// Farm server URL resolution (specs/farm/sync.md rule 1.3).
import { DEFAULT_FARM_URL } from '../protocol/index.ts'

/** Turns the raw `VITE_FARM_URL` into the http(s) base URL the Colyseus client wants. */
export function resolveFarmUrl(raw: string | undefined): string {
  const text = (raw ?? '').trim()
  if (text === '') return DEFAULT_FARM_URL
  const match = /^([a-z][a-z0-9+.-]*):\/\/(.*)$/i.exec(text)
  if (match === null) return DEFAULT_FARM_URL
  const scheme = (match[1] ?? '').toLowerCase()
  const rest = (match[2] ?? '').replace(/\/+$/, '')
  if (rest === '') return DEFAULT_FARM_URL
  switch (scheme) {
    case 'http':
    case 'ws':
      return `http://${rest}`
    case 'https':
    case 'wss':
      return `https://${rest}`
    default:
      return DEFAULT_FARM_URL
  }
}
