// Which game a file belongs to, and so which checks a change needs. Used by verify.ts and vitest.config.ts.

export const GAMES = ['tet', 'farm', 'gravity'] as const
export type Game = (typeof GAMES)[number]
/** `host` tests the process that serves tet and Tillwick together; `tools` tests the repo's own scripts. */
export type Area = Game | 'host' | 'tools'
export const AREAS: readonly Area[] = [...GAMES, 'host', 'tools']

/** Folders (ending in /) and files of each area. The first match wins, so the more specific area comes first. */
const PATHS: readonly (readonly [Area, readonly string[]])[] = [
  ['host', ['farm-server/src/gateway.ts', 'farm-server/src/gateway.test.ts', 'farm-server/src/host.ts', 'farm-server/src/host.test.ts']],
  ['tet', ['src/tet/', 'server/', 'tet/', 'assets/']],
  ['farm', ['src/farm/', 'farm-server/', 'farm/', 'tools/farm-art/']],
  ['gravity', ['src/gravity/', 'gravity/']],
  ['tools', ['tools/']],
]

/** Changes with no typecheck, lint or unit test of their own. The path check covers what can break in them. */
const UNTESTED = /\.md$|^(docs|specs|playtest|src\/site|\.github|\.agents|\.claude)\/|^(index\.html|render\.yaml|skills-lock\.json|\.mcp\.json|\.gitignore|\.env\..*|firebase\.json|firestore\..*)$/

/** The area of a file; null when it has no tests; 'all' for shared files such as package.json, and for anything unknown. */
export function areaOf(file: string): Area | 'all' | null {
  if (UNTESTED.test(file)) return null
  const hit = PATHS.find(([, paths]) => paths.some((p) => (p.endsWith('/') ? file.startsWith(p) : file === p)))
  return hit ? hit[0] : 'all'
}

/** The areas to check for a set of changed files, in the order of AREAS. */
export function areasFor(files: readonly string[]): Area[] {
  const found = new Set(files.map(areaOf))
  if (found.has('all')) return [...AREAS]
  // The host serves both online games, so its tests run for a change to either. Gravity Line has no server.
  if (found.has('tet') || found.has('farm')) found.add('host')
  return AREAS.filter((a) => found.has(a))
}

/** Test files of an area, as globs from the repo root. */
export function testGlobs(area: Area): { include: string[]; exclude: string[] } {
  const globs = (paths: readonly string[]) => paths.map((p) => (p.endsWith('/') ? `${p}**/*.test.ts` : p)).filter((p) => p.endsWith('.test.ts'))
  const at = PATHS.findIndex(([a]) => a === area)
  const own = PATHS[at]?.[1] ?? []
  const earlier = PATHS.slice(0, at).flatMap(([, paths]) => paths)
  return { include: globs(own), exclude: globs(earlier.filter((e) => own.some((p) => e.startsWith(p)))) }
}
