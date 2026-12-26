import { describe, expect, it } from 'vitest'
import { leavesBack, leavesForward } from './tab-trap.ts'

const sheet = {}
const button = { type: 'button', name: '' }
const radio = (name: string) => ({ type: 'radio', name })
const presets = [radio('preset'), radio('preset')]
const days = [radio('days'), radio('days')]

describe('the Tab trap of a sheet (ui.md rule 8.5)', () => {
  it('Shift+Tab leaves from the first stop, from any radio of the first group, and from the sheet itself', () => {
    expect(leavesBack(presets[0], presets[0], sheet)).toBe(true)
    expect(leavesBack(presets[1], presets[0], sheet)).toBe(true)
    expect(leavesBack(sheet, button, sheet)).toBe(true)
    expect(leavesBack(days[1], presets[0], sheet)).toBe(false)
    expect(leavesBack({ ...button }, button, sheet)).toBe(false)
  })

  it('Tab leaves from the last stop and from any radio of the last group', () => {
    expect(leavesForward(button, button)).toBe(true)
    expect(leavesForward(days[0], days[1])).toBe(true)
    expect(leavesForward(presets[0], days[1])).toBe(false)
  })

  it('radios without a name are stops of their own', () => {
    expect(leavesBack(radio(''), radio(''), sheet)).toBe(false)
  })
})
