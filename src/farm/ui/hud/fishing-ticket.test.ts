import { describe, expect, it } from 'vitest'
import type { FishingGame, RippleMark } from '../session/fishing.ts'
import { createRingWriter, fishingTicket, ringRadii, sameTicket } from './fishing-ticket.ts'
import type { TicketGame, TicketStub } from './fishing-ticket.ts'

const OPEN: RippleMark[] = ['open', 'open', 'open']
const game = (sinceBiteMs: number, over: Partial<FishingGame> = {}): FishingGame => ({ phase: 'play', sinceBiteMs, marks: OPEN, hits: 0, calm: false, caught: null, ...over })
const drawn = (g: FishingGame) => fishingTicket(g) as TicketGame
const stub = (over: Partial<FishingGame>) => fishingTicket(game(3300, { phase: 'result', ...over })) as TicketStub

describe('the ticket while the rings run (PP-AC-36)', () => {
  it('is not there before the bite', () => {
    expect(fishingTicket(null)).toBeNull()
    expect(fishingTicket(game(0, { phase: 'wait' }))).toBeNull()
  })

  it('closes each ring from 48 to 17 px in its own field', () => {
    expect(ringRadii(game(0))).toEqual([48, null, null])
    expect(ringRadii(game(500))).toEqual([34, null, null])
    expect(ringRadii(game(1000))).toEqual([17, 48, null])
    expect(ringRadii(game(1500, { marks: ['hit', 'open', 'open'] }))).toEqual([17, 34, null])
    expect(ringRadii(game(2500, { marks: ['hit', 'miss', 'open'] }))).toEqual([17, null, 34])
    expect(ringRadii(game(3100))).toEqual([17, 17, 17])
    expect(ringRadii(game(500, { calm: true }))).toEqual([])
  })

  it('names the ring whose turn it is in the count and the straw box', () => {
    for (const [ms, turn] of [[0, 1], [1499, 1], [1500, 2], [2500, 3], [3600, 3]] as const) {
      const { count, fields } = drawn(game(ms))
      expect([count, fields.filter((f) => f.turn).map((f) => f.place)]).toEqual([`${turn} of 3`, [turn]])
    }
  })

  it('gives a hit a tick and a dipped float, and a miss an empty field', () => {
    const { fields } = drawn(game(2200, { marks: ['hit', 'miss', 'open'] }))
    expect(fields[0]).toMatchObject({ mark: 'hit', band: true, ring: true, art: 'fish.float.1' })
    expect(fields[1]).toMatchObject({ mark: 'miss', band: false, ring: false, art: 'fish.float.0' })
    expect(fields[2]).toMatchObject({ mark: 'open', band: true, ring: true, art: 'fish.float.0', now: false })
  })

  it('says one sentence for the whole game', () => {
    expect(drawn(game(0))).toMatchObject({ press: 'Press', key: 'Space', how: 'as the ring meets the float', live: 'Press Space as the ring meets the float: 1 of 3' })
    expect(drawn(game(2900)).live).toBe(drawn(game(0)).live)
    expect(drawn(game(0, { calm: true }))).toMatchObject({ how: 'when a lamp says Now', live: 'Press Space when a lamp says Now: 1 of 3' })
  })

  it('is the same ticket from frame to frame until something changes', () => {
    expect(sameTicket(fishingTicket(game(100)), fishingTicket(game(400)))).toBe(true)
    expect(sameTicket(fishingTicket(game(900)), fishingTicket(game(1000)))).toBe(false)
  })
})

describe('reduced motion (PP-AC-27)', () => {
  it('lights one lamp, with the word, for 300 ms on each side of its touch', () => {
    const lit = (ms: number, marks = OPEN) => drawn(game(ms, { calm: true, marks })).fields.filter((f) => f.now).map((f) => [f.place, f.art])
    expect([699, 700, 1300, 1301, 2000, 3000].map((ms) => lit(ms))).toEqual([[], [[1, 'fish.lamp.1']], [[1, 'fish.lamp.1']], [], [[2, 'fish.lamp.1']], [[3, 'fish.lamp.1']]])
    expect(lit(1000, ['hit', 'open', 'open'])).toEqual([])
  })

  it('has no ring, no band and no float', () => {
    const { fields } = drawn(game(1100, { calm: true, marks: ['hit', 'open', 'open'] }))
    expect(fields.every((f) => !f.ring && !f.band && f.art.startsWith('fish.lamp.'))).toBe(true)
  })
})

describe('the result (rule 7.12g)', () => {
  it('names the fish, its rarity and its price', () => {
    expect(stub({ hits: 2, marks: ['hit', 'hit', 'miss'], caught: { fish: 'siltwink', rarity: 'rare' } })).toEqual({
      kind: 'stub', icon: { frame: 'item.siltwink', marker: 'rarity.rare' }, name: 'Rare Siltwink', text: 'You caught a rare Siltwink.',
      marks: ['hit', 'hit', 'miss'], price: 'Sells for 18 gold', live: 'Rare Siltwink. You caught a rare Siltwink.',
    })
    expect(stub({ hits: 1, caught: { fish: 'siltwink', rarity: 'common' } })).toMatchObject({ icon: { marker: null }, name: 'Siltwink', text: 'You caught a Siltwink.', price: 'Sells for 12 gold' })
    expect(stub({ hits: 3, caught: { fish: 'dapplegill', rarity: 'epic' } })).toMatchObject({ name: 'Clean catch!', text: 'You caught an epic Dapplegill.' })
  })

  it('says when it got away', () => {
    expect(stub({ caught: { fish: null, rarity: 'common' } })).toMatchObject({ icon: null, name: 'It got away.', text: 'Cast again, or walk on.', price: 'No fish' })
  })
})

describe('the ring writer', () => {
  it('sets the radius of the circles that are there, also of one that comes later', () => {
    const set: string[] = []
    const node = { setAttribute: (name: string, value: string) => set.push(`${name}=${value}`) }
    const writer = createRingWriter()
    writer.write([34, null, null])
    writer.attach([node, null, null])
    writer.write([17, 48, null])
    writer.attach(null)
    writer.write([1])
    expect(set).toEqual(['r=34.0', 'r=17.0'])
  })
})
