// Plays the farm's sounds (specs/farm/clearing.md rule 8). Without Web Audio every call does nothing.
import { MAX_VOLUME, type AudioSettingsStore } from './settings.ts'
import type { EffectId, SoundId } from './sounds.ts'
import { noiseBuffer, startEffect, startRain } from './synth.ts'

export const MAX_VOICES = 8
/** Ids the DEV handle shows (rule 8.7). */
export const ASKED_KEPT = 50

/** Time constant of a volume change: at once to the ear, without a click. */
const VOLUME_S = 0.01

export interface FarmAudio {
  readonly settings: AudioSettingsStore
  /** Listens for the first press, which makes the context, and for the tab being hidden. Call once, at page start. */
  listen(win: EventTarget, doc: EventTarget & { readonly visibilityState: DocumentVisibilityState }): void
  /** Plays one frame's sounds; what finds no free voice is dropped. */
  play(ids: readonly EffectId[]): void
  /** Says whether the rain loop should run. Call it each frame, and with false when the play screen goes. */
  setRain(on: boolean): void
  /** The last ASKED_KEPT ids asked for, oldest first, also while muted. A copy. */
  asked(): SoundId[]
}

interface Graph {
  ctx: AudioContext
  master: GainNode
  noise: AudioBuffer
}

/** `makeContext` is null where Web Audio is missing. */
export function createFarmAudio(settings: AudioSettingsStore, makeContext: (() => AudioContext) | null): FarmAudio {
  let make = makeContext
  let graph: Graph | null = null
  let pressed = false
  let hidden = false
  let rainOn = false
  let stopRain: (() => number) | null = null
  /** Context times at which the running sounds end; the rain loop is counted beside them. */
  let ends: number[] = []
  const asked: SoundId[] = []

  /** Squared, so the slider's steps sound even. */
  const volume = (): number => (settings.get().muted ? 0 : (settings.get().volume / MAX_VOLUME) ** 2)

  function note(id: SoundId): void {
    asked.push(id)
    if (asked.length > ASKED_KEPT) asked.shift()
  }

  /** The graph while it can be heard, else null. A suspended context would play its whole queue at once later. */
  function live(): Graph | null {
    return graph !== null && graph.ctx.state === 'running' && volume() > 0 ? graph : null
  }

  function hasVoice(ctx: AudioContext): boolean {
    ends = ends.filter((end) => end > ctx.currentTime)
    return ends.length + (stopRain === null ? 0 : 1) < MAX_VOICES
  }

  function syncRain(): void {
    const g = rainOn && !hidden ? live() : null
    if (g !== null && stopRain === null && hasVoice(g.ctx)) stopRain = startRain(g.ctx, g.master, g.noise)
    else if (g === null && stopRain !== null) {
      ends.push(stopRain())
      stopRain = null
    }
  }

  function wake(): void {
    if (!pressed || volume() === 0) return
    if (graph === null && make !== null) {
      try {
        const ctx = make()
        const master = ctx.createGain()
        master.gain.value = volume()
        // A safety net: several sounds in one frame can add up to more than full scale.
        master.connect(ctx.createDynamicsCompressor()).connect(ctx.destination)
        graph = { ctx, master, noise: noiseBuffer(ctx) }
      } catch {
        make = null
      }
    }
    // Escape does not count as a gesture for the browser, so a later press may still have to resume.
    if (graph !== null && graph.ctx.state !== 'running') graph.ctx.resume().catch(() => undefined)
  }

  settings.subscribe(() => {
    wake()
    if (graph !== null) graph.master.gain.setTargetAtTime(volume(), graph.ctx.currentTime, VOLUME_S)
    syncRain()
  })

  return {
    settings,
    listen(win, doc) {
      const onPress = (): void => {
        pressed = true
        wake()
      }
      // Capture, so a handler that stops the event cannot hide the first press.
      win.addEventListener('keydown', onPress, true)
      win.addEventListener('pointerdown', onPress, true)
      doc.addEventListener('visibilitychange', () => {
        hidden = doc.visibilityState === 'hidden'
        syncRain()
      })
    },
    play(ids) {
      ids.forEach(note)
      const g = live()
      if (g === null) return
      for (const id of ids) if (hasVoice(g.ctx)) ends.push(startEffect(g.ctx, g.master, g.noise, id, g.ctx.currentTime))
    },
    setRain(on) {
      if (on && !rainOn) note('rain')
      rainOn = on
      syncRain()
    },
    asked: () => [...asked],
  }
}
