import http from 'node:http'
import net from 'node:net'
import type { AddressInfo, Socket } from 'node:net'

export const FARM_PREFIX = '/farm'
const DEFAULT_UPSTREAM_HOST = '127.0.0.1'
const BAD_GATEWAY = 502
/** How long close() waits for open sockets to finish before destroying them. */
const CLOSE_GRACE_MS = 1000

export interface GatewayOptions {
  /** Port to listen on; 0 picks a free one. */
  port: number
  /** Local port of the tet relay. */
  relayPort: number
  /** Local port of the farm server. */
  farmPort: number
  /** Host the listener binds to. Omitted: all interfaces. Upstreams are always 127.0.0.1. */
  listenHost?: string
}

export interface Gateway {
  port: number
  close(): Promise<void>
}

/** Pure: which upstream a request path goes to, and the path to send upstream. */
export function routeOf(url: string): { target: 'farm' | 'relay'; path: string } {
  if (url === FARM_PREFIX || url.startsWith(`${FARM_PREFIX}/`) || url.startsWith(`${FARM_PREFIX}?`)) {
    const rest = url.slice(FARM_PREFIX.length)
    // An empty rest, or a bare query, needs a leading slash to be a valid request target.
    const path = rest === '' ? '/' : rest.startsWith('?') ? `/${rest}` : rest
    return { target: 'farm', path }
  }
  return { target: 'relay', path: url }
}

export function startGateway(options: GatewayOptions): Promise<Gateway> {
  const open = new Set<Socket>()
  const track = (socket: Socket): void => {
    open.add(socket)
    socket.on('close', () => open.delete(socket))
    // Errors are handled by the owner of the pipe; this keeps none unhandled.
    socket.on('error', () => socket.destroy())
  }
  const portOf = (target: 'farm' | 'relay'): number => (target === 'farm' ? options.farmPort : options.relayPort)

  const server = http.createServer((req, res) => {
    const route = routeOf(req.url ?? '/')
    const upstream = http.request(
      { host: DEFAULT_UPSTREAM_HOST, port: portOf(route.target), method: req.method, path: route.path, headers: req.headers },
      (upRes) => {
        res.writeHead(upRes.statusCode ?? BAD_GATEWAY, upRes.headers)
        upRes.pipe(res)
        upRes.on('error', () => res.destroy())
      },
    )
    upstream.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(BAD_GATEWAY, { 'content-type': 'text/plain' })
        res.end('Bad gateway')
      } else {
        res.destroy()
      }
    })
    res.on('close', () => upstream.destroy())
    req.on('error', () => upstream.destroy())
    req.pipe(upstream)
  })

  server.on('connection', (socket: Socket) => track(socket))

  server.on('upgrade', (req, socket: Socket, head: Buffer) => {
    const route = routeOf(req.url ?? '/')
    // Without noDelay, Nagle holds a small frame back up to 40 ms while the one before it is unacknowledged.
    const upstream = net.connect({ port: portOf(route.target), host: DEFAULT_UPSTREAM_HOST, noDelay: true })
    track(upstream)
    const kill = (): void => {
      socket.destroy()
      upstream.destroy()
    }
    socket.on('error', kill)
    socket.on('close', kill)
    upstream.on('error', kill)
    // A clean upstream end must not destroy the public socket: the farm server's close frame may still be queued on it.
    upstream.on('close', () => socket.end())
    upstream.on('connect', () => {
      // Raw headers are replayed untouched so Origin, Host and Sec-WebSocket-* reach the upstream.
      const lines = [`${req.method ?? 'GET'} ${route.path} HTTP/${req.httpVersion}`]
      for (let i = 0; i < req.rawHeaders.length; i += 2) lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`)
      upstream.write(`${lines.join('\r\n')}\r\n\r\n`)
      if (head.length > 0) upstream.write(head)
      socket.pipe(upstream)
      upstream.pipe(socket)
    })
  })

  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(options.port, options.listenHost, () => {
      server.off('error', reject)
      const { port } = server.address() as AddressInfo
      resolve({
        port,
        close: () =>
          new Promise<void>((done) => {
            server.close(() => done())
            // Sockets that are still open get a short grace period to deliver a queued close frame, then are destroyed.
            const timer = setTimeout(() => {
              for (const s of open) s.destroy()
              server.closeAllConnections()
            }, CLOSE_GRACE_MS)
            timer.unref()
            server.once('close', () => clearTimeout(timer))
            server.closeIdleConnections()
          }),
      })
    })
  })
}
