// Every repo check in one command: npm run verify. One line per check; a failed check also prints the end of its output.
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const TAIL_LINES = 40
const TSC = 'node_modules/typescript/bin/tsc'

type Check = readonly [name: string, ...args: string[]]

const STATIC_CHECKS: readonly Check[] = [
  ['types: client', TSC, '--noEmit'],
  ['types: server', TSC, '--noEmit', '-p', 'server'],
  ['types: farm-server', TSC, '--noEmit', '-p', 'farm-server'],
  ['types: tools', TSC, '--noEmit', '-p', 'tools'],
  ['lint', 'node_modules/eslint/bin/eslint.js', '.', '--concurrency=auto'],
  ['farm art', 'tools/farm-art/bake.ts', '--check'],
  ['paths', 'tools/check-paths.ts'],
]
// On their own: some tests have a 5 s limit and time out when the checks above compete for the processor.
const TESTS: Check = ['tests', 'node_modules/vitest/vitest.mjs', 'run']

function run([name, ...args]: Check): Promise<boolean> {
  const start = performance.now()
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, { cwd: ROOT, env: { ...process.env, NO_COLOR: '1' } })
    let output = ''
    child.stdout.on('data', (d: Buffer) => (output += d.toString()))
    child.stderr.on('data', (d: Buffer) => (output += d.toString()))
    child.on('error', (e) => (output += e.message))
    child.on('close', (code) => {
      const ok = code === 0
      const counts = output.match(/^\s*Tests\s+(.+)$/m)?.[1]
      console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} (${((performance.now() - start) / 1000).toFixed(0)} s)${counts ? `: ${counts}` : ''}`)
      if (!ok) console.log(output.trimEnd().split('\n').slice(-TAIL_LINES).join('\n'))
      resolve(ok)
    })
  })
}

const results = await Promise.all(STATIC_CHECKS.map(run))
results.push(await run(TESTS))
process.exitCode = results.every(Boolean) ? 0 : 1
