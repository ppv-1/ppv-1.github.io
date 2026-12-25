// What the World settings sheet and the pause sheet show (specs/farm/almanac.md rules 14.8 and 14.9), read from markup.
import { createElement } from 'react'
import type { ComponentProps, ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { applyPreset, DEFAULT_CHOICE } from './farm-settings.ts'
import { PausePanel } from './PausePanel.tsx'
import { SettingsSheet } from './SettingsSheet.tsx'

const flags = vi.hoisted(() => ({ overgrowth: true }))
vi.mock('../../engine/constants.ts', async (original) => ({
  ...(await original<object>()),
  get OVERGROWTH_ON() {
    return flags.overgrowth
  },
}))

const noop = (): void => undefined
const sheet = (over: object = {}): string =>
  renderToStaticMarkup(createElement(SettingsSheet, { createLabel: 'Create farm', busyLabel: 'Creating farm', withRecap: false, onCreate: () => Promise.resolve(null), onClose: noop, ...over }))

describe('SettingsSheet', () => {
  beforeEach(() => {
    flags.overgrowth = true
  })

  it('opens on Standard with the create button as its first focus while Overgrowth is off', () => {
    flags.overgrowth = false
    expect(sheet()).toMatch(/<button[^>]*data-autofocus[^>]*>Create farm<\/button>/)
  })

  // clearing.md rule 10.7: with the Overgrowth pictures the sheet opens on Preset.
  it('opens on Standard, which has the first focus, with the warning above the create button', () => {
    const html = sheet()
    expect(html).toMatch(/<input[^>]*data-autofocus[^>]*value="standard"/)
    expect(html.match(/data-autofocus/g)).toHaveLength(1)
    expect(html.indexOf('These cannot be changed later.')).toBeGreaterThan(0)
    expect(html.indexOf('These cannot be changed later.')).toBeLessThan(html.indexOf('>Create farm<'))
    expect(html).toMatch(/<input[^>]*checked=""[^>]*value="standard"/)
  })

  it('says which saved farm is replaced, only when there is one', () => {
    expect(sheet({ replaces: null })).not.toContain('is replaced')
    expect(sheet({ replaces: 'The current farm is replaced.' })).toContain('<p id="pnl-settings-final">The current farm is replaced. <span')
  })

  it('shows the recap row only when asked, and the name field only with a name', () => {
    expect(sheet()).not.toContain('Co-op recap')
    expect(sheet({ withRecap: true })).toContain('Co-op recap')
    expect(sheet()).not.toContain('World name')
    expect(sheet({ initialName: 'Rosehill' })).toContain('value="Rosehill"')
  })
})

describe('Enter in the SettingsSheet (almanac.md rule 14.8a, clearing.md rule 10.7c)', () => {
  /** The sheet's own form element, taken during a render so that its hooks work. */
  const form = (over: object): ReactElement<ComponentProps<'form'>> => {
    let root: unknown = null
    const Probe = (): ReactElement => {
      const element = SettingsSheet({ createLabel: 'Create farm', busyLabel: 'Creating farm', withRecap: false, onCreate: () => Promise.resolve(null), onClose: noop, ...over })
      root = element
      return element
    }
    renderToStaticMarkup(createElement(Probe))
    return root as ReactElement<ComponentProps<'form'>>
  }

  it.each([true, false])('has every choice and the name field in one form, whose only submit button is Create (Overgrowth %s)', (overgrowth) => {
    flags.overgrowth = overgrowth
    const html = sheet({ initialName: 'Rosehill' })
    expect(html).toMatch(/^<form.*<\/form>$/s)
    expect(html.match(/<form/g)).toHaveLength(1)
    expect(html.match(/<button[^>]*type="submit"[^>]*>[^<]*/g)).toEqual([expect.stringContaining('>Create farm')])
    // A button without a type would submit too.
    expect(html).not.toMatch(/<button(?![^>]*type=)/)
    flags.overgrowth = true
  })

  it('creates a farm with the shown settings and name', () => {
    const onCreate = vi.fn(() => Promise.resolve(null))
    const preventDefault = vi.fn()
    form({ initialName: ' Rosehill ', onCreate }).props.onSubmit?.({ preventDefault } as never)
    expect(preventDefault).toHaveBeenCalledOnce()
    expect(onCreate.mock.calls).toEqual([[DEFAULT_CHOICE, 'Rosehill']])
  })

  it('creates nothing with a bad name', () => {
    const onCreate = vi.fn(() => Promise.resolve(null))
    form({ initialName: '', onCreate }).props.onSubmit?.({ preventDefault: noop } as never)
    expect(onCreate).not.toHaveBeenCalled()
  })

  it('ignores the Enter that opened the sheet while it is still held', () => {
    const preventDefault = vi.fn()
    const { onKeyDown } = form({}).props
    onKeyDown?.({ key: 'Enter', repeat: false, preventDefault } as never)
    expect(preventDefault).not.toHaveBeenCalled()
    onKeyDown?.({ key: 'Enter', repeat: true, preventDefault } as never)
    expect(preventDefault).toHaveBeenCalledOnce()
  })
})

describe('PausePanel', () => {
  it('lists the settings of the farm as text, also in co-op', () => {
    const props = { save: { text: '', warn: false }, settings: applyPreset(DEFAULT_CHOICE, 'relaxed').settings, onResume: noop, onControls: noop, onGuide: noop, onQuit: noop, onClose: noop }
    for (const mode of ['solo', 'coop'] as const) {
      const html = renderToStaticMarkup(createElement(PausePanel, { mode, ...props }))
      expect(html).toContain('<dt>Move speed</dt><dd>Brisk</dd>')
      expect(html).not.toContain('type="radio"')
    }
  })
})
