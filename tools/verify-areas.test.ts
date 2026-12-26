import { execFileSync } from 'node:child_process'
import { matchesGlob } from 'node:path'
import { describe, expect, it } from 'vitest'
import { areaOf, AREAS, areasFor, testGlobs } from './verify-areas.ts'

describe('verify areas', () => {
  it('keeps a Gravity Line change away from the other two games', () => {
    expect(areasFor(['src/gravity/engine/player.ts', 'gravity/index.html', 'specs/gravity/game.md'])).toEqual(['gravity'])
  })

  it('adds the shared host to a change of either online game', () => {
    expect(areasFor(['src/tet/engine/board.ts'])).toEqual(['tet', 'host'])
    expect(areasFor(['tools/farm-art/bake.ts'])).toEqual(['farm', 'host'])
    expect(areaOf('server/src/relay.ts')).toBe('tet')
    expect(areaOf('farm-server/src/room.ts')).toBe('farm')
  })

  it('checks everything for shared config and for files it does not know', () => {
    expect(areasFor(['src/gravity/time.ts', 'package.json'])).toEqual([...AREAS])
    expect(areasFor(['src/newgame/main.ts'])).toEqual([...AREAS])
  })

  it('needs no tests for docs, playtests and the landing page', () => {
    expect(areasFor(['README.md', 'src/tet/CLAUDE.md', 'playtest/farm/solo.mjs', 'src/site/landing.css'])).toEqual([])
  })

  it('puts every test file of the repo in exactly one vitest project', () => {
    const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '*.test.ts', '*.test.tsx'], { encoding: 'utf8' }).split('\n').filter(Boolean)
    const homes = (file: string) =>
      AREAS.filter((a) => {
        const { include, exclude } = testGlobs(a)
        return include.some((g) => matchesGlob(file, g)) && !exclude.some((g) => matchesGlob(file, g))
      })
    expect(files.length).toBeGreaterThan(200)
    expect(files.filter((f) => homes(f).length !== 1 || homes(f)[0] !== areaOf(f))).toEqual([])
  })
})
