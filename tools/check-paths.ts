// Finds paths in the docs, stylesheets and playtests that point at nothing: node tools/check-paths.ts. Part of `npm run verify`.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
/** The root CLAUDE.md is loaded into every session and agent, so it stays an index. */
export const MAX_INDEX_LINES = 60
export const MAX_INDEX_BYTES = 4096

/** Generated, local-only, a branch prefix or a lint rule: absent from a fresh clone, or not a path at all. */
const NOT_CHECKED = /^(docs|local|feat|fix|chore|node_modules|playtest\/out)(\/|$)/
const FILE_NAME = /\.(ts|tsx|mjs|md|json|yaml|html|css|rules)$/

export type Exists = (repoPath: string) => boolean

/** Relative targets of Markdown links, without anchors. */
export function brokenLinks(file: string, text: string, exists: Exists): string[] {
  const targets = [...text.matchAll(/\]\(([^)\s#]+)(?:#[^)]*)?\)/g)].map((m) => m[1] ?? '')
  return targets.filter((t) => !/^[a-z]+:/i.test(t) && !exists(path.posix.join(path.posix.dirname(file), t)))
}

/**
 * `Code spans` that look like a path. A folder note may name anything below its own folder by the end of its path, and
 * a guide anything in the repo; both may give a full path, or a playtest script without playtest/ and .mjs.
 */
export function stalePaths(file: string, text: string, files: readonly string[]): string[] {
  const dir = path.posix.dirname(file)
  const local = file.startsWith('specs/guide/') || dir === '.' ? files : files.filter((f) => f.startsWith(`${dir}/`))
  const known = (w: string) =>
    files.some((f) => f === w || f.startsWith(`${w}/`) || f === `playtest/${w}.mjs`) ||
    local.some((f) => `/${f}/`.includes(`/${w}/`))
  const spans = [...text.replace(/^```[\s\S]*?^```/gm, '').matchAll(/`([^`\n]+)`/g)].map((m) => m[1] ?? '')
  // A command names its script as an argument.
  const words = spans.flatMap((s) => (s.startsWith('node ') ? [s.split(' ')[1] ?? ''] : [s]))
  return words.filter((w) => {
    if (!/^[\w-][\w.-]*(\/[\w.-]+)*\/?$/.test(w) || NOT_CHECKED.test(w)) return false
    if (!w.includes('/') && !(FILE_NAME.test(w) && path.posix.basename(file) === 'CLAUDE.md')) return false
    return !known(w.replace(/\/$/, ''))
  })
}

/** Relative imports of a script. ESLint and TypeScript both skip playtest/, so nothing else catches these. */
export function brokenImports(file: string, text: string, exists: Exists): string[] {
  const found = [...text.matchAll(/(?:from|import|import\()\s*['"](\.\.?\/[^'"]+)['"]/g)].map((m) => m[1] ?? '')
  return found.filter((t) => !exists(path.posix.join(path.posix.dirname(file), t)))
}

/** Relative url() targets of a stylesheet. Vite only warns about these, and the page then asks for a missing file. */
export function brokenUrls(file: string, text: string, exists: Exists): string[] {
  const found = [...text.matchAll(/url\(\s*['"]?(\.\.?\/[^'")?#]+)/g)].map((m) => m[1] ?? '')
  return found.filter((t) => !exists(path.posix.join(path.posix.dirname(file), t)))
}

export function indexTooBig(text: string): boolean {
  return text.trimEnd().split('\n').length > MAX_INDEX_LINES || Buffer.byteLength(text.replaceAll('\r\n', '\n')) > MAX_INDEX_BYTES
}

function main(): number {
  const exists: Exists = (p) => existsSync(path.join(ROOT, p))
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' })
    .split('\n')
    .filter((f) => f !== '' && !f.startsWith('.agents/') && !f.startsWith('docs/') && exists(f))
  const problems: string[] = []
  for (const file of files) {
    const isPlaytest = /^playtest\/.*\.mjs$/.test(file)
    const isCss = file.endsWith('.css')
    if (!isPlaytest && !isCss && !file.endsWith('.md')) continue
    const text = readFileSync(path.join(ROOT, file), 'utf8')
    if (isCss) {
      problems.push(...brokenUrls(file, text, exists).map((t) => `${file}: url '${t}' does not resolve`))
      continue
    }
    if (isPlaytest) {
      problems.push(...brokenImports(file, text, exists).map((t) => `${file}: import '${t}' does not resolve`))
      continue
    }
    problems.push(...brokenLinks(file, text, exists).map((t) => `${file}: link '${t}' does not resolve`))
    if (path.posix.basename(file) === 'CLAUDE.md' || file.startsWith('specs/guide/')) {
      problems.push(...stalePaths(file, text, files).map((t) => `${file}: \`${t}\` does not exist`))
    }
    if (file === 'CLAUDE.md' && indexTooBig(text)) {
      problems.push(`CLAUDE.md is over ${MAX_INDEX_LINES} lines or ${MAX_INDEX_BYTES} bytes: move detail to specs/guide/`)
    }
  }
  for (const p of problems) console.error(p)
  console.log(problems.length === 0 ? 'paths ok' : `${problems.length} problem(s)`)
  return problems.length === 0 ? 0 : 1
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main()
