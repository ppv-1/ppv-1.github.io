// DEV-only `?seed=N` override of the new-farm seed (specs/farm/ui.md rule 3.9). Pure: the caller passes
// `location.search`, and only calls this in DEV builds.

const MAX_SEED = 0xffffffff

/** The u32 seed in `?seed=N` (decimal digits only, 0..4294967295), or null when absent or invalid. */
export function devSeed(search: string): number | null {
  const raw = new URLSearchParams(search).get('seed')
  if (raw === null || !/^\d{1,10}$/.test(raw)) return null
  const seed = Number(raw)
  return seed <= MAX_SEED ? seed : null
}
