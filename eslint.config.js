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
