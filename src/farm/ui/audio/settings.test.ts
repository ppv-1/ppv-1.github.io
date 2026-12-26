import { describe, expect, it } from 'vitest'
import { AUDIO_KEY, createAudioSettings, DEFAULT_AUDIO, MAX_VOLUME } from './settings.ts'
import type { KeyValueStore } from '../storage.ts'

function memory(raw?: string): KeyValueStore & { map: Map<string, string> } {
  const map = new Map<string, string>(raw === undefined ? [] : [[AUDIO_KEY, raw]])
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) }
}
const broken: KeyValueStore = {
  getItem: () => { throw new Error('no') },
  setItem: () => { throw new Error('no') },
  removeItem: () => { throw new Error('no') },
}

describe('audio settings (CL-AC-36)', () => {
  it('starts at 5, not muted, and survives a reload', () => {
    const kv = memory()
    const first = createAudioSettings(kv)
    expect(first.get()).toEqual({ volume: 5, muted: false })
    first.set({ volume: 8, muted: true })
    expect(kv.map.get('farm.audio')).toBe('{"volume":8,"muted":true}')
    expect(createAudioSettings(kv).get()).toEqual({ volume: 8, muted: true })
  })

  it('reads a wrong value as the default', () => {
    for (const raw of ['', 'x', 'null', '7', '[]', '{}', '{"volume":11,"muted":"yes"}', '{"volume":-1}', '{"volume":2.5}', '{"volume":"5"}']) {
      expect(createAudioSettings(memory(raw)).get()).toEqual(DEFAULT_AUDIO)
    }
    expect(createAudioSettings(memory('{"volume":99,"muted":true}')).get()).toEqual({ volume: 5, muted: true })
    expect(createAudioSettings(memory(`{"volume":${MAX_VOLUME}}`)).get().volume).toBe(MAX_VOLUME)
  })

  it('works for the page when storage is missing or throws', () => {
    for (const kv of [null, broken]) {
      const settings = createAudioSettings(kv)
      settings.set({ volume: 1, muted: false })
      expect(settings.get().volume).toBe(1)
    }
  })

  it('tells subscribers until they leave, with a stable value between changes', () => {
    const settings = createAudioSettings(null)
    let calls = 0
    const leave = settings.subscribe(() => { calls += 1 })
    expect(settings.get()).toBe(settings.get())
    settings.set({ volume: 3, muted: false })
    leave()
    settings.set({ volume: 4, muted: false })
    expect(calls).toBe(1)
  })
})
