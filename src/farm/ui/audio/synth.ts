// What each sound is made from (specs/farm/clearing.md rule 8.2, pantry.md rule 7.9), and the one function that builds it.
import type { EffectId } from './sounds.ts'

/** One note or noise burst. The sweep is the pitch of an oscillator, or the filter frequency of noise. */
export interface Layer {
  source: OscillatorType | 'noise'
  /** Noise only. */ filter?: BiquadFilterType
  fromHz: number
  toHz: number
  /** Start after the sound's start. */ atMs: number
  ms: number
  /** Peak gain. Filtered noise loses most of its power, so it needs more than a tone. */ gain: number
}

function tone(source: OscillatorType, fromHz: number, toHz: number, ms: number, gain: number, atMs = 0): Layer {
  return { source, fromHz, toHz, ms, gain, atMs }
}

function noise(filter: BiquadFilterType, fromHz: number, toHz: number, ms: number, gain: number, atMs = 0): Layer {
  return { source: 'noise', filter, fromHz, toHz, ms, gain, atMs }
}

function notes(source: OscillatorType, hz: readonly number[], ms: number, gain: number): Layer[] {
  return hz.map((f, i) => tone(source, f, f, ms, gain, i * ms))
}

/** The longest hit sound (`chop`): `break` starts when it ends. */
const HIT_MS = 90

export const RECIPES: Readonly<Record<EffectId, readonly Layer[]>> = {
  soil: [noise('lowpass', 500, 500, 90, 1.2)],
  pour: [noise('bandpass', 1800, 900, 180, 0.7)],
  seed: [tone('sine', 520, 390, 60, 0.35)],
  pick: [tone('triangle', 440, 660, 90, 0.4)],
  shine: notes('sine', [660, 830, 990], 80, 0.3),
  cut: [noise('highpass', 2500, 2500, 70, 0.25)],
  chop: [tone('triangle', 180, 110, 90, 0.5), noise('lowpass', 3000, 3000, 12, 0.4)],
  knock: [tone('square', 300, 210, 60, 0.15)],
  break: [noise('lowpass', 900, 200, 220, 1.2, HIT_MS)],
  coin: notes('sine', [880, 1175], 50, 0.3),
  thud: [tone('sine', 140, 90, 80, 0.8)],
  done: notes('triangle', [523, 659, 784], 110, 0.35),
  refuse: [tone('sine', 200, 170, 70, 0.45)],
  night: notes('sine', [392, 330, 262], 220, 0.35),
  tug: [tone('sine', 160, 120, 90, 0.6)],
}

export const RAIN = { lowpassHz: 1200, gain: 0.12, fadeMs: 500 } as const

const MS = 1000
/** Short enough to sound immediate, long enough not to click. */
const ATTACK_S = 0.004
/** Exponential ramps cannot reach 0. */
const SILENCE = 0.001
const NOISE_S = 2

/** White noise, looped by its users; it has no seam to hear. */
export function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const buffer = ctx.createBuffer(1, NOISE_S * ctx.sampleRate, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1
  return buffer
}

/** Starts one sound at `now` and returns the context time at which it is over. */
export function startEffect(ctx: BaseAudioContext, out: AudioNode, buffer: AudioBuffer, id: EffectId, now: number): number {
  let end = now
  for (const layer of RECIPES[id]) {
    const start = now + layer.atMs / MS
    const stop = start + layer.ms / MS
    const envelope = ctx.createGain()
    envelope.gain.setValueAtTime(0, start)
    envelope.gain.linearRampToValueAtTime(layer.gain, start + ATTACK_S)
    envelope.gain.exponentialRampToValueAtTime(SILENCE, stop)
    envelope.connect(out)

    let sweep: AudioParam
    if (layer.source === 'noise') {
      const filter = ctx.createBiquadFilter()
      filter.type = layer.filter ?? 'lowpass'
      filter.connect(envelope)
      sweep = filter.frequency
      const source = ctx.createBufferSource()
      source.buffer = buffer
      source.loop = true
      source.connect(filter)
      // A random place in the noise, so repeated hits are not the same clip.
      source.start(start, Math.random() * NOISE_S)
      source.stop(stop)
    } else {
      const source = ctx.createOscillator()
      source.type = layer.source
      source.connect(envelope)
      sweep = source.frequency
      source.start(start)
      source.stop(stop)
    }
    sweep.setValueAtTime(layer.fromHz, start)
    sweep.exponentialRampToValueAtTime(layer.toHz, stop)
    end = Math.max(end, stop)
  }
  return end
}

/** Fades the rain loop in; the returned function fades it out and gives the context time at which it is over. */
export function startRain(ctx: BaseAudioContext, out: AudioNode, buffer: AudioBuffer): () => number {
  const fade = RAIN.fadeMs / MS
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = RAIN.lowpassHz
  const level = ctx.createGain()
  level.gain.setValueAtTime(0, ctx.currentTime)
  level.gain.linearRampToValueAtTime(RAIN.gain, ctx.currentTime + fade)
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.loop = true
  source.connect(filter).connect(level).connect(out)
  source.start()
  return () => {
    const now = ctx.currentTime
    const current = level.gain.value
    level.gain.cancelScheduledValues(now)
    level.gain.setValueAtTime(current, now)
    level.gain.linearRampToValueAtTime(0, now + fade)
    source.stop(now + fade)
    return now + fade
  }
}
