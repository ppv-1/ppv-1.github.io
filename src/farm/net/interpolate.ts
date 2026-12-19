// Remote player interpolation (specs/farm/sync.md rule 13.5). Pure.
import type { Facing } from '../engine/index.ts'
import { INTERP_BUFFER_MS, MAX_INTERP_SAMPLES, TELEPORT_UNITS } from './constants.ts'

export interface Sample {
  /** Server time of the patch. */ time: number
  x: number
  y: number
  facing: Facing
}

export interface InterpBuffer {
  samples: Sample[]
}

export interface InterpPosition {
  x: number
  y: number
  facing: Facing
}

export function createBuffer(): InterpBuffer {
  return { samples: [] }
}

/** Appends a sample, keeping the last INTERP_BUFFER_MS of server time and at most MAX_INTERP_SAMPLES. */
export function pushSample(buffer: InterpBuffer, sample: Sample): void {
  const samples = buffer.samples
  const last = samples[samples.length - 1]
  if (last !== undefined) {
    if (sample.time < last.time) return
    if (sample.time === last.time) {
      samples[samples.length - 1] = sample
      return
    }
  }
  samples.push(sample)
  const oldestKept = sample.time - INTERP_BUFFER_MS
  let drop = 0
  while (drop < samples.length - 1 && (samples[drop] as Sample).time < oldestKept) drop += 1
  drop = Math.max(drop, samples.length - MAX_INTERP_SAMPLES)
  if (drop > 0) samples.splice(0, drop)
}

/** Position at `renderTime` (server time), or null for an empty buffer. */
export function sampleAt(buffer: InterpBuffer, renderTime: number): InterpPosition | null {
  const samples = buffer.samples
  const first = samples[0]
  const last = samples[samples.length - 1]
  if (first === undefined || last === undefined) return null
  if (renderTime < first.time) return pos(first)
  if (renderTime >= last.time) return pos(last)
  for (let i = 0; i < samples.length - 1; i += 1) {
    const a = samples[i] as Sample
    const b = samples[i + 1] as Sample
    if (a.time <= renderTime && renderTime < b.time) {
      if (Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) > TELEPORT_UNITS) return pos(b)
      const span = b.time - a.time
      const into = renderTime - a.time
      return {
        x: a.x + Math.trunc(((b.x - a.x) * into) / span),
        y: a.y + Math.trunc(((b.y - a.y) * into) / span),
        facing: a.facing,
      }
    }
  }
  return pos(last)
}

function pos(s: Sample): InterpPosition {
  return { x: s.x, y: s.y, facing: s.facing }
}
