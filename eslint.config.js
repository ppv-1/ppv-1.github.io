import path from 'node:path'
import { fileURLToPath } from 'node:url'
import js from '@eslint/js'
import { defineConfig, globalIgnores } from 'eslint/config'
import tseslint from 'typescript-eslint'

// Enforces the rules in specs/guide/architecture.md and conventions.md: no `any`, named exports, and the module dependency rules.

const NAMED_EXPORTS_ONLY = {
  selector: 'ExportDefaultDeclaration',
  message: 'Use named exports (specs/guide/conventions.md).',
}

const ROOT = path.dirname(fileURLToPath(import.meta.url))

const FARM_SERVER_DIRS = ['farm-server/', 'src/farm/engine/', 'src/farm/protocol/', 'server/src/relay.ts']

/**
 * Import zones of the games (specs/guide/architecture.md; specs/farm/site.md rule 3). The first zone whose `dir`
 * prefixes the file wins. `allowDirs` and `allowPackages` are allow-lists. Test files may also import `vitest`.
 */
const ZONES = [
  { dir: 'src/tet/engine/', allowDirs: ['src/tet/engine/'], allowPackages: [] },
  { dir: 'src/tet/render/', allowDirs: ['src/tet/engine/', 'src/tet/render/', 'assets/tetrimino.png'], allowPackages: ['pixi.js'] },
  { dir: 'src/tet/net/', allowDirs: ['src/tet/engine/', 'src/tet/net/'], allowPackages: [] },
  { dir: 'src/tet/', allowDirs: ['src/tet/'], allowPackages: ['react', 'react-dom'] },
  {
    dir: 'server/',
    allowDirs: ['server/', 'src/tet/net/protocol.ts', 'src/tet/engine/'],
    allowPackages: ['ws'],
    allowNode: true,
  },
  { dir: 'src/farm/engine/', allowDirs: ['src/farm/engine/'], allowPackages: [] },
  { dir: 'src/farm/protocol/', allowDirs: ['src/farm/engine/', 'src/farm/protocol/'], allowPackages: ['@colyseus/schema'] },
  { dir: 'src/farm/render/', allowDirs: ['src/farm/engine/', 'src/farm/render/', 'src/farm/assets/'], allowPackages: ['pixi.js'] },
  {
    dir: 'src/farm/net/',
    allowDirs: ['src/farm/engine/', 'src/farm/protocol/', 'src/farm/net/'],
    allowPackages: ['@colyseus/sdk', '@colyseus/schema'],
  },
  // The provider SDK is imported by one client file and one server file (specs/farm/accounts.md rule 10).
  {
    dir: 'src/farm/account/firebase.ts',
    allowDirs: ['src/farm/engine/', 'src/farm/protocol/', 'src/farm/account/'],
    allowPackages: ['firebase'],
  },
  { dir: 'src/farm/account/', allowDirs: ['src/farm/engine/', 'src/farm/protocol/', 'src/farm/account/'], allowPackages: [] },
  { dir: 'src/farm/', allowDirs: ['src/farm/'], allowPackages: ['react', 'react-dom'] },
  // Gravity Line (specs/gravity/game.md): raw WebGL2, so no package outside its React shell.
  { dir: 'src/gravity/engine/', allowDirs: ['src/gravity/engine/'], allowPackages: [] },
  { dir: 'src/gravity/render/', allowDirs: ['src/gravity/engine/', 'src/gravity/render/'], allowPackages: [] },
  { dir: 'src/gravity/leaderboard.ts', allowDirs: ['src/gravity/'], allowPackages: ['firebase'] },
  { dir: 'src/gravity/community/cloud.ts', allowDirs: ['src/gravity/'], allowPackages: ['firebase'] },
  { dir: 'src/gravity/', allowDirs: ['src/gravity/'], allowPackages: ['react', 'react-dom'] },
  { dir: 'src/site/', allowDirs: ['src/site/'], allowPackages: [] },
  { dir: 'farm-server/src/accounts/firebase.ts', allowDirs: FARM_SERVER_DIRS, allowPackages: ['firebase-admin'], allowNode: true },
  {
    dir: 'farm-server/',
    allowDirs: FARM_SERVER_DIRS,
    allowPackages: ['@colyseus/core', '@colyseus/ws-transport', '@colyseus/schema', '@colyseus/sdk', 'ws'],
    allowNode: true,
  },
  { dir: 'tools/', allowDirs: ['tools/'], allowPackages: [], allowNode: true },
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
      dir: "'{{target}}' is outside the paths this directory may import (specs/guide/architecture.md).",
      pkg: "The package '{{pkg}}' may not be imported here (specs/guide/architecture.md).",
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
        const allowed = zone.allowDirs.some((d) => target.startsWith(d))
        if (!allowed) context.report({ node, messageId: 'dir', data: { target } })
        return
      }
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
    // All games: who may import what, resolved per file (ZONES above).
    files: ['src/**/*.{ts,tsx}', 'server/**/*.ts', 'farm-server/**/*.ts', 'tools/**/*.ts'],
    plugins: { local: { rules: { boundaries } } },
    rules: { 'local/boundaries': 'error' },
  },
  {
    // The engines are pure and deterministic: no clock, no DOM, no unseeded randomness.
    files: ['src/tet/engine/**/*.ts', 'src/farm/engine/**/*.ts', 'src/gravity/engine/**/*.ts'],
    rules: PURE_ENGINE_RULES,
  },
  {
    // Tool config files must use a default export.
    files: ['*.config.{js,ts}'],
    rules: { 'no-restricted-syntax': 'off' },
  },
])
