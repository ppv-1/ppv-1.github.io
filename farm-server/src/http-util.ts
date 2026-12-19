// What the account routes (delete-account.ts, open-world.ts) share: CORS, JSON answers and a bounded body.
import type { IncomingMessage, ServerResponse } from 'node:http'

export const MAX_BODY_BYTES = 16 * 1024

export function corsHeaders(req: IncomingMessage): Record<string, string> {
  const origin = req.headers.origin
  const asked = req.headers['access-control-request-headers']
  const headers: Record<string, string> = {
    'Access-Control-Allow-Origin': typeof origin === 'string' && origin !== '' ? origin : '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': typeof asked === 'string' ? asked : 'content-type',
    'Access-Control-Max-Age': '600',
  }
  if (typeof origin === 'string' && origin !== '') headers.Vary = 'Origin'
  return headers
}

export function send(
  res: ServerResponse,
  req: IncomingMessage,
  status: number,
  body: Record<string, unknown>,
  extra: Record<string, string> = {},
): void {
  const text = JSON.stringify(body)
  res.writeHead(status, { ...corsHeaders(req), ...extra, 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) })
  res.end(text)
}

/** The request body as text, or null when it is bigger than the limit. */
export function readBody(req: IncomingMessage): Promise<string | null> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        chunks.length = 0
        resolve(null)
        req.pause()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', () => resolve(null))
  })
}

/**
 * The checks every account route starts with: the preflight, the method, and a body within the limit. Returns the body
 * text, or null when it has already answered.
 */
export async function postBody(req: IncomingMessage, res: ServerResponse): Promise<string | null> {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders(req))
    res.end()
    return null
  }
  if (req.method !== 'POST') {
    send(res, req, 405, { error: 'method not allowed' })
    return null
  }
  const body = await readBody(req)
  if (body === null) {
    // Too big: answer, then drop the connection instead of reading the rest.
    res.once('finish', () => req.destroy())
    send(res, req, 400, { error: 'body too large' }, { connection: 'close' })
    return null
  }
  return body
}
