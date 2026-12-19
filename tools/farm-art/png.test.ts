import { inflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { PNG_SIGNATURE, crc32, encodePng } from './png.ts'

interface Chunk {
  type: string
  data: Buffer
  crc: number
  crcInput: Buffer
}

function readChunks(png: Buffer): Chunk[] {
  const chunks: Chunk[] = []
  let at = PNG_SIGNATURE.length
  while (at < png.length) {
    const len = png.readUInt32BE(at)
    const type = png.toString('ascii', at + 4, at + 8)
    const data = png.subarray(at + 8, at + 8 + len)
    chunks.push({ type, data, crc: png.readUInt32BE(at + 8 + len), crcInput: png.subarray(at + 4, at + 8 + len) })
    at += 12 + len
  }
  return chunks
}

const W = 3
const H = 2
const PIXELS = Uint8Array.from({ length: W * H * 4 }, (_, i) => (i * 37) % 256)

describe('png', () => {
  it('A-AC-4 crc32 matches the standard check value', () => {
    expect(crc32(Buffer.from('123456789', 'ascii'))).toBe(0xcbf43926)
  })

  it('A-AC-1 writes the signature and an RGBA IHDR first', () => {
    const png = encodePng(W, H, PIXELS)
    expect(png.subarray(0, 8)).toEqual(PNG_SIGNATURE)
    const [ihdr] = readChunks(png)
    expect(ihdr.type).toBe('IHDR')
    expect(ihdr.data.readUInt32BE(0)).toBe(W)
    expect(ihdr.data.readUInt32BE(4)).toBe(H)
    expect([...ihdr.data.subarray(8)]).toEqual([8, 6, 0, 0, 0])
  })

  it('A-AC-2 every chunk CRC is right and the file ends with IEND', () => {
    const chunks = readChunks(encodePng(W, H, PIXELS))
    for (const c of chunks) expect(c.crc).toBe(crc32(c.crcInput))
    expect(chunks.map((c) => c.type)).toEqual(['IHDR', 'IDAT', 'IEND'])
  })

  it('A-AC-3 IDAT inflates back to filter-0 scanlines of the input', () => {
    const idat = readChunks(encodePng(W, H, PIXELS)).find((c) => c.type === 'IDAT')
    if (idat === undefined) throw new Error('no IDAT')
    const raw = inflateSync(idat.data)
    expect(raw.length).toBe(H * (W * 4 + 1))
    const out: number[] = []
    for (let y = 0; y < H; y++) {
      expect(raw[y * (W * 4 + 1)]).toBe(0)
      out.push(...raw.subarray(y * (W * 4 + 1) + 1, (y + 1) * (W * 4 + 1)))
    }
    expect(out).toEqual([...PIXELS])
  })

  it('rejects a buffer of the wrong length', () => {
    expect(() => encodePng(2, 2, new Uint8Array(3))).toThrow()
  })
})
