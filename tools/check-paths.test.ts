import { describe, expect, it } from 'vitest'
import { brokenImports, brokenLinks, brokenUrls, indexTooBig, MAX_INDEX_BYTES, MAX_INDEX_LINES, stalePaths } from './check-paths.ts'

const files = ['specs/tet/ui.md', 'src/tet/engine/index.ts', 'playtest/lib.mjs', 'playtest/farm/solo.mjs', 'farm-server/src/room.ts']
const exists = (p: string) => files.includes(p)

describe('check-paths', () => {
  it('reports a relative link that resolves to nothing and leaves web links and anchors alone', () => {
    const text = '[a](tet/ui.md#rules) [b](ui.md) [c](https://example.com/x) [d](#here)'
    expect(brokenLinks('specs/README.md', text, exists)).toEqual(['ui.md'])
  })

  it('accepts a full path, a path ending below the folder of the note, and a playtest script by its short name', () => {
    const text = '`src/tet/engine/` `engine/index.ts` `farm/solo` `node playtest/farm/solo.mjs --headed` `index.ts` `engine/gone.ts` `room.ts`'
    expect(stalePaths('src/tet/CLAUDE.md', text, files)).toEqual(['engine/gone.ts', 'room.ts'])
    expect(stalePaths('farm-server/CLAUDE.md', '`room.ts` `lobby.ts`', files)).toEqual(['lobby.ts'])
  })

  it('ignores commands, globs, packages and fenced blocks', () => {
    expect(stalePaths('CLAUDE.md', '`npm run dev` `src/**/*.ts` `pixi.js` `@colyseus/sdk`\n```\n`src/gone.ts`\n```\n', files)).toEqual([])
  })

  it('reports static and dynamic playtest imports that do not resolve', () => {
    const text = "import { a } from '../lib.mjs'\nimport '../old.mjs'\nawait import('./gone.mjs')\nimport fs from 'node:fs'"
    expect(brokenImports('playtest/farm/solo.mjs', text, exists)).toEqual(['../old.mjs', './gone.mjs'])
  })

  it('reports a stylesheet url that does not resolve and leaves data urls alone', () => {
    const text = "a { src: url('../lib.mjs') } b { src: url('../fonts/x.woff2') } c { background: url(data:image/png;base64,AA) }"
    expect(brokenUrls('playtest/farm/a.css', text, exists)).toEqual(['../fonts/x.woff2'])
  })

  it('caps the root index by lines and by bytes', () => {
    expect(indexTooBig('x\n'.repeat(MAX_INDEX_LINES))).toBe(false)
    expect(indexTooBig('x\n'.repeat(MAX_INDEX_LINES + 1))).toBe(true)
    expect(indexTooBig('x'.repeat(MAX_INDEX_BYTES + 1))).toBe(true)
  })
})
