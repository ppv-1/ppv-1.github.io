// Seed policy (sprint.md rule 9, ui.md rule 13.1). The random source and the dev seed are injected.
import { SEED_MAX } from '../engine/constants.ts'

/** The slice of `crypto` used to draw a seed. */
export type RandomFill = (array: Uint32Array) => Uint32Array

/** One seed from a `getRandomValues`-style function: an integer 0..2^32-1. */
export function newSeed(fill: RandomFill): number {
  const out = fill(new Uint32Array(1))
  return (out[0] ?? 0) >>> 0
}

const SEED_PATTERN = /^\d{1,10}$/

/** `?seed=N` with N an integer 0..4294967295, else null. */
export function devSeed(search: string): number | null {
  const value = new URLSearchParams(search).get('seed')
  if (value === null || !SEED_PATTERN.test(value)) return null
  const n = Number(value)
  return n <= SEED_MAX ? n : null
}

/** A seed source for a run: the dev seed when given, else a fresh draw every call. */
export function createSeedSource(fill: RandomFill, fixed: number | null): () => number {
  return () => (fixed !== null ? fixed : newSeed(fill))
}
