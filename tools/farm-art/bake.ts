// CLI: node tools/farm-art/bake.ts [--check] [--out <dir>] (specs/farm/art.md rule 8).
import { fileURLToPath } from 'node:url'
import { bake, diffOutputs, writeOutputs } from './pipeline.ts'

const DEFAULT_OUT = fileURLToPath(new URL('../../src/farm/assets/', import.meta.url))

function main(argv: readonly string[]): number {
  const check = argv.includes('--check')
  const outAt = argv.indexOf('--out')
  const out = outAt >= 0 ? argv[outAt + 1] : DEFAULT_OUT
  if (out === undefined) {
    console.error('--out needs a folder')
    return 1
  }
  let result
  try {
    result = bake()
  } catch (err) {
    console.error(`bake failed: ${err instanceof Error ? err.message : String(err)}`)
    return 1
  }
  const summary = `${result.packed.width}x${result.packed.height} px, ${result.frames.length} frames, plus preview.png`
  if (check) {
    const differ = diffOutputs(out, result)
    if (differ.length > 0) {
      console.error(`out of date: ${differ.join(', ')} (run node tools/farm-art/bake.ts)`)
      return 1
    }
    console.log(`up to date: ${summary}`)
    return 0
  }
  writeOutputs(out, result)
  console.log(`wrote ${out}: ${summary}`)
  return 0
}

process.exitCode = main(process.argv.slice(2))
