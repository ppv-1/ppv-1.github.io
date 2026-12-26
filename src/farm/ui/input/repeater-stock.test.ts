// What a held Space or E does with the Stock update (stock.md rules 1.6 and 15.3f), with its switches on.
import { describe, expect, it, vi } from 'vitest'
import type { FarmState, ItemId, TileXY } from '../../engine/index.ts'
import { setPlot } from '../../engine/test-helpers.ts'
import type { LocalAction } from '../../protocol/session.ts'
import { animal, BELOW, keyOf, ME, penFarm, stockFarm } from '../session/test-stock.ts'
import { ACTION_REPEAT_MIN_MS, createRepeater } from './repeater.ts'
import type { HeldAction } from './repeater.ts'

vi.mock('../../engine/constants.ts', async (original) => ({
  ...(await original<object>()),
  PENS_ON: true,
  ORCHARD_ON: true,
  COMPOST_ON: true,
  DECOR_ON: true,
  STOCK_ORDERS_ON: true,
}))

const NEXT: TileXY = { x: 11, y: 10 }

/** The press was at the faced tile; then the pointer goes to NEXT while the key stays down. */
function hold(action: HeldAction, state: FarmState): LocalAction[] {
  const sent: LocalAction[] = []
  const repeater = createRepeater((a) => sent.push(a))
  repeater.start(action, 0, state, ME, null)
  repeater.frame(ACTION_REPEAT_MIN_MS, state, ME, null)
  expect(sent).toEqual([])
  repeater.frame(2 * ACTION_REPEAT_MIN_MS, state, ME, NEXT)
  repeater.frame(3 * ACTION_REPEAT_MIN_MS, state, ME, NEXT)
  return sent
}
const used = [{ type: 'useItem', tx: 11, ty: 10 }]

describe('a held Space', () => {
  it('lays fences, slabs and compost on each new tile', () => {
    for (const item of ['railFence', 'paver'] satisfies ItemId[]) expect(hold('use', stockFarm(item, 9))).toEqual(used)
    const field = stockFarm('richCompost', 9)
    setPlot(field, NEXT.x, NEXT.y)
    expect(hold('use', field)).toEqual(used)
  })

  it('never places a pen, sapling or gate and never moves an animal in', () => {
    for (const item of ['pen', 'veilpearSapling', 'fieldGate'] satisfies ItemId[]) expect(hold('use', stockFarm(item, 9))).toEqual([])
    expect(hold('use', penFarm('quibbin', [animal()], 0, 'quibbinCrate', 2))).toEqual([])
  })

  it('never lifts a fixture', () => {
    const fence = stockFarm('hoe')
    fence.decor[keyOf(NEXT)] = 'railFence'
    fence.decor[keyOf(BELOW)] = 'paver'
    expect(hold('use', fence)).toEqual([])
    expect(hold('use', penFarm(null, [], 0, 'hoe'))).toEqual([])
    const tree = stockFarm('hoe')
    tree.trees[keyOf(NEXT)] = { kind: 'veilpear', days: 0 }
    expect(hold('use', tree)).toEqual([])
  })
})

describe('a held E', () => {
  it('tends or collects once for each tile of a pen', () => {
    expect(hold('interact', penFarm('quibbin', [animal(), animal()]))).toEqual([{ type: 'tend', tx: 11, ty: 10 }])
    expect(hold('interact', penFarm('quibbin', [animal({ product: 'common' })]))).toEqual([{ type: 'harvest', tx: 11, ty: 10 }])
    expect(hold('interact', penFarm('quibbin', [animal({ tended: true })]))).toEqual([])
  })
})
