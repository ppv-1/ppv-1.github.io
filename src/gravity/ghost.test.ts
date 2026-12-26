import { describe, expect, it } from 'vitest'
import { courseBot } from './engine/course-bot.ts'
import { createPlayer, createWorld, step } from './engine/index.ts'
import { FIRST_LINE } from './engine/maps/first-line.ts'
import { createGhost, createRecorder, decodeGhost } from './ghost.ts'

describe('ghost (rule 18)', () => {
  const world = createWorld(FIRST_LINE)
  it('replays a finished run where it was run', () => {
    const recorder = createRecorder()
    const p = createPlayer(world)
    const path: { x: number; y: number; z: number }[] = []
    while (p.finishTick < 0 && p.tick < 10_000) {
      step(world, p, courseBot(p))
      recorder.add(p)
      if (p.startTick >= 0) path[p.tick - p.startTick] = { x: p.x, y: p.y, z: p.z }
    }
    const text = recorder.encode()!
    expect(text.length).toBeLessThan(10_000)
    const ghost = createGhost(world, decodeGhost(text)!)
    for (let tick = 0; tick < path.length - 6; tick++) {
      ghost.seek(tick)
      const { x, y, z } = path[tick]!
      // A sharp turn between two samples, such as a hard landing, has its corner cut.
      expect(Math.hypot(ghost.player.x - x, ghost.player.y - y, ghost.player.z - z)).toBeLessThan(0.6)
    }
    ghost.seek(1e9)
    // It rests at the last sample, at most one sample before the finish.
    expect(Math.abs(ghost.player.z - p.z)).toBeLessThan(1.5)
    expect(Math.abs(ghost.player.vz)).toBe(0)
  })
  it('jumps at a respawn instead of flying there', () => {
    const ghost = createGhost(world, Int16Array.from([0, 0, 0, 0, 6400, 0, 0, 0, 6400, 0, 0, 0]))
    ghost.seek(5)
    expect(ghost.player.x).toBe(0)
    ghost.seek(6)
    expect(ghost.player.x).toBe(100)
  })
  it('gives no recording for a run over five minutes, and refuses damaged text', () => {
    const recorder = createRecorder()
    const p = createPlayer(world)
    p.startTick = 0
    for (p.tick = 0; p.tick < 36_010; p.tick++) recorder.add(p)
    expect(recorder.encode()).toBeNull()
    for (const bad of ['', '!!', 'AAAA', btoa('\x00\x00\x00\x00\x00\x00\x09\x00'.repeat(3))]) expect(decodeGhost(bad)).toBeNull()
  })
})
