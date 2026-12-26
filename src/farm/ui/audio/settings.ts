// Volume and mute, kept per browser (specs/farm/clearing.md rule 8.5). Read and written like `farm.tips`.
import type { KeyValueStore } from '../storage.ts'

export const AUDIO_KEY = 'farm.audio'
export const MAX_VOLUME = 10

export interface AudioSettings {
  /** Integer 0..MAX_VOLUME. */ readonly volume: number
  readonly muted: boolean
}

export const DEFAULT_AUDIO: AudioSettings = Object.freeze({ volume: 5, muted: false })

/** `subscribe` and `get` fit React's `useSyncExternalStore`: `get` returns the same object until a change. */
export interface AudioSettingsStore {
  get(): AudioSettings
  set(next: AudioSettings): void
  /** Returns the unsubscribe function. */ subscribe(listener: () => void): () => void
}

function load(kv: KeyValueStore | null): AudioSettings {
  try {
    const parsed: unknown = JSON.parse(kv?.getItem(AUDIO_KEY) ?? 'null')
    if (typeof parsed !== 'object' || parsed === null) return DEFAULT_AUDIO
    const { volume, muted } = parsed as { volume?: unknown; muted?: unknown }
    const valid = typeof volume === 'number' && Number.isInteger(volume) && volume >= 0 && volume <= MAX_VOLUME
    return { volume: valid ? volume : DEFAULT_AUDIO.volume, muted: muted === true }
  } catch {
    return DEFAULT_AUDIO
  }
}

export function createAudioSettings(kv: KeyValueStore | null): AudioSettingsStore {
  let current = load(kv)
  const listeners = new Set<() => void>()
  return {
    get: () => current,
    set(next) {
      current = { volume: next.volume, muted: next.muted }
      try {
        kv?.setItem(AUDIO_KEY, JSON.stringify(current))
      } catch {
        // Storage is full or blocked: the setting still holds for this page.
      }
      for (const listener of listeners) listener()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
