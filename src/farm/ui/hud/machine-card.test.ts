import { describe, expect, it, vi } from 'vitest'
import type { FarmState, ItemId, MachineId, MachineLoad } from '../../engine/index.ts'
import { addPlayer, fillInventory, setEnergy, setSlot } from '../../engine/test-helpers.ts'
import { computeCamera, artPos } from '../camera.ts'
import { REJECT_MESSAGES } from '../messages.ts'
import { BELOW, HERE, keyOf, machineFarm, ME } from '../session/test-pantry.ts'
import { CARD_MARGIN_PX, cardAnchor, machineCard, machineQuestion, placeCard, readyText } from './machine-card.ts'
import type { CardAnchor, Rect } from './machine-card.ts'

vi.mock('../../engine/constants.ts', async (original) => ({ ...(await original<object>()), MACHINES_ON: true }))

const card = (state: FarmState) => machineCard(state, ME, BELOW, false, REJECT_MESSAGES)
/** Farm minutes after 06:00 of the first day. */
function at(state: FarmState, minutes: number): FarmState {
  state.clockMs = minutes * 400
  return state
}

describe('the machine card (PP-AC-28, rule 7.2a)', () => {
  const kinds: [MachineId, ItemId, string, string, string, string, string][] = [
    ['pulpPress', 'dewbulb', 'Pulp press', 'Press 1, ready at 14:20', 'Takes any crop or fruit', 'Dewbulb cordial', 'cordial'],
    ['sunRack', 'dewbulb', 'Sun rack', 'Dry 1, ready at 20:20', 'Takes any crop or fruit', 'Dried Dewbulb', 'dried food'],
    ['paddleChurn', 'lumbrelCream', 'Paddle churn', 'Churn 1, ready at 14:20', 'Takes any animal product', 'Lumbrel butter', 'butter'],
    ['emberBox', 'siltwink', 'Ember box', 'Smoke 1, ready at 16:20', 'Takes any fish', 'Smoked Siltwink', 'smoked fish'],
  ]
  it.each(kinds)('has the six states of %s', (kind, raw, name, loads, takes, product, word) => {
    const empty = at(machineFarm(kind, null, raw, 3), 140)
    expect(card(empty)).toMatchObject({ name, key: 'Space', text: loads, warn: false, run: { from: { frame: `item.${raw}`, marker: null }, percent: 0 }, live: `${name}: Space: ${loads}` })
    setSlot(empty, ME, 0, { item: 'hoe', count: 1 })
    expect(card(empty)).toMatchObject({ name, run: null, key: 'Space', text: 'Lift' })
    for (const stack of [null, { item: 'dewbulbSeed', count: 1 }, { item: 'wateringCan', count: 1 }] as const) {
      setSlot(empty, ME, 0, stack)
      expect(card(empty)).toMatchObject({ name, run: null, key: null, text: takes })
    }

    const load: MachineLoad = { item: raw as MachineLoad['item'], rarity: 'rare', readyAt: 500 }
    const busy = at(machineFarm(kind, load, raw), 140)
    expect(card(busy)).toMatchObject({ name, key: null, text: 'Ready at 14:20', run: { from: { marker: 'rarity.rare' }, to: { marker: 'rarity.rare' } }, live: `${name}: Ready at 14:20` })
    setSlot(busy, ME, 0, { item: 'hoe', count: 1 })
    expect(card(busy)).toMatchObject({ name, key: 'Space', text: 'Lift' })
    expect(card(busy)?.run).not.toBeNull()

    const done = at(machineFarm(kind, load), 500)
    expect(card(done)).toMatchObject({ name: `Rare ${product}`, run: null, key: 'E', text: 'Take', warn: false })
    fillInventory(done, ME, { item: 'feedMix', count: 99 })
    expect(card(done)).toMatchObject({ name: `Rare ${product}`, key: null, text: `Your bag is full. The ${word} stays here.`, warn: true })
  })

  it('fills the bar by whole per cent of the time', () => {
    const percent = (minute: number) => card(at(machineFarm('pulpPress', { item: 'dewbulb', readyAt: 360 }), minute))?.run?.percent
    expect([0, 3, 4, 180, 359].map(percent)).toEqual([0, 0, 1, 50, 99])
  })

  it('says tomorrow and by morning when they are due', () => {
    const state = machineFarm('pulpPress')
    const texts = [860, 1199, 1200, 1439, 1440, 1441, 1560].map((minute) => readyText(state, minute))
    expect(texts).toEqual(['at 20:20', 'at 01:59', 'by morning', 'by morning', 'by morning', 'tomorrow at 06:01', 'tomorrow at 08:00'])
    state.day = 2
    expect(readyText(state, 1440 + 120)).toBe('at 08:00')
  })

  it('shows the refusal in place of a lift that cannot be', () => {
    const tired = machineFarm('sunRack', null, 'hoe')
    setEnergy(tired, ME, 0)
    expect(card(tired)).toMatchObject({ key: null, text: REJECT_MESSAGES.noEnergy, warn: true })
  })

  it('is away between two tiles, asleep, while fishing, under an overlay and out of reach', () => {
    const state = machineFarm('pulpPress')
    expect(machineCard(state, ME, null, false, REJECT_MESSAGES)).toBeNull()
    expect(machineCard(state, ME, BELOW, true, REJECT_MESSAGES)).toBeNull()
    expect(machineCard(state, ME, { x: 11, y: 10 }, false, REJECT_MESSAGES)).toBeNull()
    const me = state.players[ME]
    if (me === undefined) throw new Error('no player')
    me.y += 100
    expect(card(state)).toBeNull()
    me.y -= 100
    me.line = { tx: 1, ty: 1, biteAt: 0 }
    expect(card(state)).toBeNull()
    me.line = null
    me.asleep = true
    expect(card(state)).toBeNull()
    me.asleep = false
    me.x += 3000
    expect(card(state)).toBeNull()
  })
})

describe('the question about a busy machine (rule 7.2e)', () => {
  it.each([['pulpPress', 'press'], ['sunRack', 'rack'], ['paddleChurn', 'churn'], ['emberBox', 'ember box']] as const)('asks about %s', (kind, short) => {
    const item = { pulpPress: 'dewbulb', sunRack: 'dewbulb', paddleChurn: 'quibbinEgg', emberBox: 'siltwink' }[kind] as MachineLoad['item']
    const asked = machineQuestion(machineFarm(kind, { item, readyAt: 300 }, 'hoe'), ME, BELOW)
    expect(asked).toMatchObject({ name: `Lift the busy ${short}?`, key: null, question: { leave: 'Leave it', lift: 'Lift it' } })
    expect(asked?.text).toMatch(/^The .+ comes too\. Only time is lost\.$/)
  })

  it('is gone when the load is done, the machine is gone or out of reach, and when the engine would refuse', () => {
    const farm = (over: (state: FarmState) => void) => {
      const state = machineFarm('pulpPress', { item: 'dewbulb', readyAt: 300 }, 'hoe')
      expect(machineQuestion(state, ME, BELOW)).not.toBeNull()
      over(state)
      return machineQuestion(state, ME, BELOW)
    }
    expect(farm((state) => at(state, 300))).toBeNull()
    expect(farm((state) => delete state.machines[keyOf(BELOW)])).toBeNull()
    expect(farm((state) => { state.machines[keyOf(BELOW)] = { kind: 'pulpPress', load: null } })).toBeNull()
    expect(farm((state) => Object.assign(state.players[ME] ?? {}, { x: 20500 }))).toBeNull()
    expect(farm((state) => setEnergy(state, ME, 0))).toBeNull()
    expect(farm((state) => fillInventory(state, ME, { item: 'feedMix', count: 99 }))).toBeNull()
    expect(farm((state) => setSlot(state, ME, 0, { item: 'dewbulb', count: 1 }))).toBeNull()
  })
})

describe('placeCard (PP-AC-37)', () => {
  const SIZES = [
    { view: { width: 1280, height: 720 }, artPx: 3, card: { width: 244, height: 141 }, avoid: [{ left: 12, top: 8, width: 900, height: 44 }, { left: 400, top: 640, width: 480, height: 80 }] },
    { view: { width: 800, height: 700 }, artPx: 2, card: { width: 212, height: 133 }, avoid: [{ left: 8, top: 8, width: 784, height: 44 }, { left: 160, top: 630, width: 480, height: 70 }] },
  ] as const
  /** The machine's tile with its left upper corner here; the farmer stands on the tile `dx`, `dy` tiles away. */
  const scene = ({ view, artPx }: (typeof SIZES)[number], left: number, top: number, dx: number, dy: number): CardAnchor => {
    const size = 16 * artPx
    return { view, artPx, tile: { left, top, width: size, height: size }, farmer: { left: left + dx * size, top: top + dy * size - size, width: size, height: 24 * artPx } }
  }
  const covers = (a: Rect, b: Rect) => a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height

  it.each(SIZES)('takes the first side that fits at $view.width px', (size) => {
    const { view, card: box, avoid } = size
    const at = (left: number, top: number, dx: number, dy: number) => placeCard(box, scene(size, left, top, dx, dy), avoid)
    const middle = Math.round(view.width / 2)
    const above = at(middle, 350, 0, 1)
    expect(above.side).toBe('above')
    expect(above.top + box.height).toBe(350 - 8 * size.artPx - 8)
    expect(above.left + above.tail).toBe(middle + 8 * size.artPx)
    // Beside the machine the farmer's head stays clear.
    expect(at(middle, 350, 1, 0)).toMatchObject({ side: 'above', top: 350 - 16 * size.artPx - box.height })
    expect(at(middle, 80, 0, 1).side).toBe('right')
    expect(at(middle, 80, 1, 0).side).toBe('below')
    expect(at(middle, 350, 0, -1).side).toBe('below')
    // No room above for the farmer, none below for the hotbar.
    const low = 640 - 24 * size.artPx - 30
    expect(at(middle, low, 0, -1).side).toBe('right')
    expect(at(view.width - 16 * size.artPx - 4, low, 0, -1).side).toBe('left')
  })

  // The faced tile. A tile under the pointer can be diagonal, and in a corner of the map the last resort then stands over the farmer.
  it.each(SIZES)('never covers the farmer, the strip or the hotbar, and stays in the window at $view.width px', (size) => {
    const { view, card: box, avoid } = size
    const tile = 16 * size.artPx
    for (let left = 0; left + tile <= view.width; left += tile / 2) {
      for (let top = 60; top + tile <= 620; top += tile / 2) {
        for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
          const anchor = scene(size, left, top, dx, dy)
          const place = placeCard(box, anchor, avoid)
          const rect = { ...box, left: place.left, top: place.top }
          expect(rect.left).toBeGreaterThanOrEqual(CARD_MARGIN_PX)
          expect(rect.left + rect.width).toBeLessThanOrEqual(view.width - CARD_MARGIN_PX)
          for (const other of [anchor.farmer, ...avoid]) expect(covers(rect, other), `${left},${top} ${dx},${dy} ${place.side}`).toBe(false)
        }
      }
    }
  })

  it('opens to the right, moved into the window, when nothing fits', () => {
    const anchor: CardAnchor = { view: { width: 300, height: 200 }, artPx: 3, tile: { left: 126, top: 76, width: 48, height: 48 }, farmer: { left: 126, top: 124, width: 48, height: 72 } }
    expect(placeCard({ width: 244, height: 141 }, anchor, [])).toMatchObject({ side: 'right', left: 44 })
  })
})

describe('cardAnchor', () => {
  it('gives CSS px on any screen density', () => {
    const state = machineFarm('pulpPress')
    addPlayer(state, 'other')
    const me = state.players[ME]
    if (me === undefined) throw new Error('no player')
    const focus = { x: artPos(me.x), y: artPos(me.y) }
    const one = cardAnchor(computeCamera(1280, 720, focus), 1, BELOW, me)
    expect(one).toMatchObject({ view: { width: 1280, height: 720 }, artPx: 3, tile: { width: 48, height: 48 }, farmer: { width: 48, height: 72 } })
    expect(one.tile.left).toBe(one.farmer.left)
    // Feet in the middle of HERE, one tile above the machine.
    expect(one.tile.top - (one.farmer.top + one.farmer.height)).toBe(24)
    expect(HERE.y + 1).toBe(BELOW.y)
    const two = cardAnchor({ ...computeCamera(1280, 720, focus), zoom: 6, offsetX: 0, offsetY: 0, widthPx: 2560, heightPx: 1440 }, 2, BELOW, me)
    expect(two).toMatchObject({ view: { width: 1280, height: 720 }, artPx: 3, tile: { left: BELOW.x * 48, width: 48 } })
  })
})
