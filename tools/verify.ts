// The repo's checks in one command, for the games you changed. One line per check; a failed check also prints the end of
// its output.
//   npm run verify                 what differs from master, committed or not
//   npm run verify -- gravity      the named games, whatever changed (tet, farm, gravity, host, tools)
//   npm run verify -- --all        everything
import { execFileSync, spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { AREAS, areasFor, GAMES } from './verify-areas.ts'
import type { Area } from './verify-areas.ts'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const TAIL_LINES = 40
const TSC = 'node_modules/typescript/bin/tsc'

type Check = readonly [name: string, ...args: string[]]

const LINT_PATHS: Record<Area, readonly string[]> = {
  tet: ['src/tet', 'server'],
  farm: ['src/farm', 'farm-server', 'tools/farm-art'],
  gravity: ['src/gravity'],
  host: ['farm-server'],
  tools: ['tools'],
}

function changedFiles(): string[] {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter(Boolean)
  const base = ['origin/master', 'master'].flatMap((ref) => {
    try {
      return git('merge-base', 'HEAD', ref)
    } catch {
      return []
    }
  })[0]
  if (base === undefined) throw new Error('No master branch to compare with. Name the games, or use --all.')
  // Without rename detection a moved file counts for the game it left as well.
  return [...git('diff', '--name-only', '--no-renames', base), ...git('ls-files', '--others', '--exclude-standard')]
}

function pickAreas(args: readonly string[]): Area[] {
  if (args.includes('--all')) return [...AREAS]
  if (args.length === 0) {
    const files = changedFiles()
    const areas = areasFor(files)
    console.log(`${files.length} file(s) differ from master: checking ${areas.join(', ') || 'paths only, as no game changed (--all checks everything)'}`)
    return areas
  }
  const unknown = args.filter((a) => !AREAS.some((area) => area === a))
  if (unknown.length > 0) throw new Error(`Unknown: ${unknown.join(', ')}. Use ${AREAS.join(', ')} or --all.`)
  return AREAS.filter((a) => args.includes(a))
}

function staticChecks(areas: readonly Area[]): Check[] {
  const all = areas.length === AREAS.length
  const has = (...wanted: Area[]) => wanted.some((a) => areas.includes(a))
  const checks: Check[] = [['paths', 'tools/check-paths.ts']]
  if (all) checks.push(['types: client', TSC, '--noEmit'])
  else for (const game of GAMES) if (has(game)) checks.push([`types: ${game}`, TSC, '--noEmit', '-p', `src/${game}`])
  if (has('tet')) checks.push(['types: server', TSC, '--noEmit', '-p', 'server'])
  // The host in farm-server/ imports tet's relay.
  if (has('tet', 'farm', 'host')) checks.push(['types: farm-server', TSC, '--noEmit', '-p', 'farm-server'])
  if (has('farm', 'tools')) checks.push(['types: tools', TSC, '--noEmit', '-p', 'tools'])
  if (has('farm')) checks.push(['farm art', 'tools/farm-art/bake.ts', '--check'])
  const lint = all ? ['.'] : [...new Set(areas.flatMap((a) => LINT_PATHS[a]))]
  if (lint.length > 0) checks.push(['lint', 'node_modules/eslint/bin/eslint.js', ...lint, '--concurrency=auto'])
  return checks
}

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

let areas: Area[]
try {
  areas = pickAreas(process.argv.slice(2))
} catch (e) {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
}
const results = await Promise.all(staticChecks(areas).map(run))
// After the static checks: some tests have a 5 s limit and time out when those compete for the processor.
if (areas.length > 0) results.push(await run(['tests', 'node_modules/vitest/vitest.mjs', 'run', ...areas.flatMap((a) => ['--project', a])]))
process.exitCode = results.every(Boolean) ? 0 : 1
