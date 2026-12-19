import path from 'node:path'
import { fileURLToPath } from 'node:url'
import js from '@eslint/js'
import { defineConfig, globalIgnores } from 'eslint/config'
import tseslint from 'typescript-eslint'

// Enforces the rules in CLAUDE.md: no `any`, named exports, and the module dependency rules.

const NAMED_EXPORTS_ONLY = {
  selector: 'ExportDefaultDeclaration',
  message: 'Use named exports (CLAUDE.md, code conventions).',
}

/**
 * @param {string} dirs Regex alternation of sibling module folders that must not be imported.
 * @param {string} packages Regex alternation of npm packages that must not be imported.
 * @param {string} message Shown when the rule fires.
 */
function forbidImports(dirs, packages, message) {
  return [
    'error',
    {
      patterns: [
        { regex: `(^|/)(${dirs})/`, message },
        { regex: `^(${packages})(/|$)`, message },
      ],
    },
  ]
}

const ROOT = path.dirname(fileURLToPath(import.meta.url))

const FARM_SERVER_DIRS = ['farm-server/', 'src/farm/engine/', 'src/farm/protocol/', 'server/src/relay.ts']
const SECOND_GAME_DIRS = ['src/farm/', 'src/site/', 'farm-server/', 'tools/']

/**
 * Import zones of the second game (CLAUDE.md dependency rules; specs/farm/site.md rule 3). The first zone whose
 * `dir` prefixes the file wins. `allowDirs` and `allowPackages` are allow-lists; `forbidDirs` is a deny-list for
 * tet's own files, which keep their older rules below. Test files may also import `vitest`.
 */
const ZONES = [
  { dir: 'src/farm/engine/', allowDirs: ['src/farm/engine/'], allowPackages: [] },
  { dir: 'src/farm/protocol/', allowDirs: ['src/farm/engine/', 'src/farm/protocol/'], allowPackages: ['@colyseus/schema'] },
  { dir: 'src/farm/render/', allowDirs: ['src/farm/engine/', 'src/farm/render/', 'src/farm/assets/'], allowPackages: ['pixi.js'] },
  {
    dir: 'src/farm/net/',
    allowDirs: ['src/farm/engine/', 'src/farm/protocol/', 'src/farm/net/'],
    allowPackages: ['@colyseus/sdk', '@colyseus/schema'],
  },
  { dir: 'src/farm/', allowDirs: ['src/farm/'], allowPackages: ['react', 'react-dom'] },
  { dir: 'src/site/', allowDirs: ['src/site/'], allowPackages: [] },
  {
    dir: 'farm-server/',
    allowDirs: FARM_SERVER_DIRS,
    allowPackages: ['@colyseus/core', '@colyseus/ws-transport', '@colyseus/schema', '@colyseus/sdk', 'ws'],
    allowNode: true,
  },
  { dir: 'tools/', allowDirs: ['tools/'], allowPackages: [], allowNode: true },
  { dir: 'src/', forbidDirs: SECOND_GAME_DIRS },
  { dir: 'server/', forbidDirs: SECOND_GAME_DIRS },
]

function packageName(source) {
  const parts = source.split('/')
  return source.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]
}

/** Resolves every relative import against the importing file, so a path such as `../../engine/` cannot hide. */
const boundaries = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      dir: "'{{target}}' is outside the paths this directory may import (CLAUDE.md, dependency rules).",
      pkg: "The package '{{pkg}}' may not be imported here (CLAUDE.md, dependency rules).",
    },
  },
  create(context) {
    const file = path.relative(ROOT, context.filename).split(path.sep).join('/')
    const zone = ZONES.find((z) => file.startsWith(z.dir))
    if (!zone) return {}
    const isTest = /\.test\.tsx?$/.test(file)
    function check(node, source) {
      if (typeof source !== 'string') return
      if (source.startsWith('.')) {
        const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), source))
        const bad = zone.forbidDirs ? zone.forbidDirs.some((d) => target.startsWith(d)) : !zone.allowDirs.some((d) => target.startsWith(d))
        if (bad) context.report({ node, messageId: 'dir', data: { target } })
        return
      }
      if (zone.forbidDirs) return
      if (source.startsWith('node:')) {
        if (!zone.allowNode) context.report({ node, messageId: 'pkg', data: { pkg: source } })
        return
      }
      const pkg = packageName(source)
      if (pkg === 'vitest' && isTest) return
      if (!zone.allowPackages.includes(pkg)) context.report({ node, messageId: 'pkg', data: { pkg } })
    }
    return {
      ImportDeclaration: (node) => check(node, node.source.value),
      ExportAllDeclaration: (node) => check(node, node.source.value),
      ExportNamedDeclaration: (node) => {
        if (node.source) check(node, node.source.value)
      },
      ImportExpression: (node) => {
        if (node.source.type === 'Literal') check(node, node.source.value)
      },
    }
  },
}

const PURE_ENGINE_RULES = {
  'no-restricted-globals': [
    'error',
    'window',
    'document',
    'performance',
    'localStorage',
    'setTimeout',
    'setInterval',
    'requestAnimationFrame',
  ],
  'no-restricted-properties': [
    'error',
    { object: 'Math', property: 'random', message: 'Use the seeded RNG in the game state.' },
    { object: 'Date', property: 'now', message: 'The engine never reads a clock.' },
  ],
}

export default defineConfig([
  globalIgnores([
    'docs/**',
    'dist/**',
    'node_modules/**',
    '.agents/**',
    '.claude/**',
    'assets/**',
    'public/**',
    'playtest/**',
  ]),
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      'no-restricted-syntax': ['error', NAMED_EXPORTS_ONLY],
    },
  },
  {
    // Both games: who may import what, resolved per file (ZONES above).
    files: ['src/**/*.{ts,tsx}', 'server/**/*.ts', 'farm-server/**/*.ts', 'tools/**/*.ts'],
    plugins: { local: { rules: { boundaries } } },
    rules: { 'local/boundaries': 'error' },
  },
  {
    // The farm engine is pure and deterministic, like tet's: no clock, no DOM, no unseeded randomness.
    files: ['src/farm/engine/**/*.ts'],
    rules: PURE_ENGINE_RULES,
  },
  {
    // The engine is pure and deterministic: no other module, no framework, no clock, no DOM.
    files: ['src/engine/**/*.ts'],
    rules: {
      'no-restricted-imports': forbidImports(
        'render|ui|net|server',
        'pixi\\.js|react|react-dom|ws',
        'src/engine imports nothing outside src/engine (CLAUDE.md, dependency rules).',
      ),
      'no-restricted-globals': [
        'error',
        'window',
        'document',
        'performance',
        'localStorage',
        'setTimeout',
        'setInterval',
        'requestAnimationFrame',
      ],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Use the seeded RNG in the game state.' },
        { object: 'Date', property: 'now', message: 'The engine never reads a clock.' },
      ],
    },
  },
  {
    files: ['src/render/**/*.ts'],
    rules: {
      'no-restricted-imports': forbidImports(
        'ui|net|server',
        'react|react-dom|ws',
        'src/render may import src/engine only (CLAUDE.md, dependency rules).',
      ),
    },
  },
  {
    files: ['src/net/**/*.ts'],
    rules: {
      'no-restricted-imports': forbidImports(
        'render|ui|server',
        'pixi\\.js|react|react-dom|ws',
        'src/net may import src/engine only (CLAUDE.md, dependency rules).',
      ),
    },
  },
  {
    files: ['src/ui/**/*.{ts,tsx}', 'src/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': forbidImports(
        'server',
        'pixi\\.js|ws',
        'pixi.js is imported only under src/render; the client never imports server code.',
      ),
    },
  },
  {
    files: ['server/**/*.ts'],
    rules: {
      'no-restricted-imports': forbidImports(
        'render|ui|net/(?!protocol\\.ts$)[^/]+',
        'pixi\\.js|react|react-dom',
        'server may import src/net/protocol.ts and src/engine only (CLAUDE.md, dependency rules).',
      ),
    },
  },
  {
    // Tool config files must use a default export.
    files: ['*.config.{js,ts}'],
    rules: { 'no-restricted-syntax': 'off' },
  },
])
