// The page's one sound player (specs/farm/clearing.md rule 8). Importing it makes no AudioContext: that waits for
// `listen` and the first press.
import type { KeyValueStore } from '../storage.ts'
import { createFarmAudio } from './player.ts'
import { createAudioSettings } from './settings.ts'

/**
 * Sound ships with the first Clearing release (user, 2026-12-25). If this is turned off, the page never listens for the first press, so no
 * audio context is ever made, and the pause sheet hides its Sound part. Kept as `boolean` so both branches typecheck.
 */
export const SOUND_ON: boolean = true

export { rainFalls, soundsFor } from './sounds.ts'
export type { EffectId, SoundId } from './sounds.ts'
export { MAX_VOLUME } from './settings.ts'
export type { AudioSettings, AudioSettingsStore } from './settings.ts'
export type { FarmAudio } from './player.ts'

/** Null when touching storage throws (ui.md rule 2.1), and in Node. */
function openStorage(): KeyValueStore | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export const farmAudio = createFarmAudio(
  createAudioSettings(openStorage()),
  typeof AudioContext === 'undefined' ? null : () => new AudioContext(),
)
