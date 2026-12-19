import { describe, expect, it } from 'vitest'
import { DEFAULT_BINDINGS, FARM_ACTIONS, keyLabel } from '../input/bindings.ts'
import { controlRows } from './control-rows.ts'

describe('controlRows', () => {
  it('lists every bound key label', () => {
    const shown = new Set(controlRows().flatMap((row) => row.keys.flat()))
    for (const action of FARM_ACTIONS) {
      if (action.startsWith('slot') && action !== 'slot1' && action !== 'slot8' && action !== 'slotPrev' && action !== 'slotNext') continue
      for (const code of DEFAULT_BINDINGS[action]) expect(shown.has(keyLabel(code))).toBe(true)
    }
  })

  it('collapses the slot keys to ranges', () => {
    const slots = controlRows().find((row) => row.label === 'Pick a hotbar slot')
    expect(slots?.keys).toEqual([
      ['1', '8'],
      ['Num 1', 'Num 8'],
    ])
  })

  it('lists Shift once for both Shift keys', () => {
    expect(controlRows().find((row) => row.label.startsWith('Run'))?.keys).toEqual([['Shift']])
  })

  it('says that use and interact repeat while held', () => {
    const held = controlRows().filter((row) => row.label.endsWith('(hold to repeat)'))
    expect(held).toHaveLength(2)
  })
})
