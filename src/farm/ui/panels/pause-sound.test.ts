// The Sound part of the pause sheet (specs/farm/clearing.md rule 8.5), read from markup.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { farmAudio } from '../audio/index.ts'
import { DEFAULT_CHOICE } from './farm-settings.ts'
import { PausePanel } from './PausePanel.tsx'

const sound = vi.hoisted(() => ({ on: true }))
vi.mock('../audio/index.ts', async (original) => ({
  ...(await original<object>()),
  get SOUND_ON() {
    return sound.on
  },
}))

const noop = (): void => undefined
const pause = (): string =>
  renderToStaticMarkup(
    createElement(PausePanel, { mode: 'solo', save: { text: '', warn: false }, settings: DEFAULT_CHOICE.settings, onResume: noop, onControls: noop, onGuide: noop, onQuit: noop, onClose: noop }),
  )

describe('Sound in the pause sheet', () => {
  afterEach(() => {
    sound.on = true
    farmAudio.settings.set({ volume: 5, muted: false })
  })

  it('is not there until sound is released', () => {
    sound.on = false
    expect(pause()).not.toContain('Sound')
    expect(pause()).not.toContain('role="switch"')
  })

  it('has a slider with the label Volume, from 0 to 10, and a Mute switch', () => {
    const html = pause()
    const id = /<label[^>]*for="([^"]+)"[^>]*>Volume<\/label>/.exec(html)?.[1]
    expect(html).toContain(`<input id="${id}" type="range" class="pnl-slider" min="0" max="10" step="1" value="5"/>`)
    expect(html).toMatch(/<button[^>]*role="switch"[^>]*aria-checked="false"[^>]*>.*Mute<\/button>/)
  })

  it('shows the settings that are kept', () => {
    farmAudio.settings.set({ volume: 2, muted: true })
    expect(pause()).toContain('value="2"')
    expect(pause()).toContain('aria-checked="true"')
  })
})
