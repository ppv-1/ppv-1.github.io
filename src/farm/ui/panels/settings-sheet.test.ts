// What the World settings sheet and the pause sheet show (specs/farm/almanac.md rules 14.8 and 14.9), read from markup.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { applyPreset, DEFAULT_CHOICE } from './farm-settings.ts'
import { PausePanel } from './PausePanel.tsx'
import { SettingsSheet } from './SettingsSheet.tsx'

const noop = (): void => undefined
const sheet = (over: object = {}): string =>
  renderToStaticMarkup(createElement(SettingsSheet, { createLabel: 'Create farm', busyLabel: 'Creating farm', withRecap: false, onCreate: () => Promise.resolve(null), onClose: noop, ...over }))

describe('SettingsSheet', () => {
  it('opens on Standard with the create button as its first focus and the warning above it', () => {
    const html = sheet()
    expect(html).toMatch(/<button[^>]*data-autofocus[^>]*>Create farm<\/button>/)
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
