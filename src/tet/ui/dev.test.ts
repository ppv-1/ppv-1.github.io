import { describe, expect, it } from 'vitest'
import { advance, createGame, defaultHandling } from '../engine/index.ts'
import type { GameState } from '../engine/index.ts'
import type { Playfield } from '../render/index.ts'
import { createDevHandle, installDevHandle } from './dev.ts'
import type { Probe } from './session/probe.ts'

function makeProbe(): { source: Probe; state: GameState } {
  const state = createGame({ seed: 5, lineGoal: 40, garbage: false, handling: defaultHandling() })
  advance(state, [], 100)
  const source: Probe = {
    screen: 'sprint',
    session: { phase: () => 'playing', state: () => state, opponent: () => null, roomCode: () => 'ABCDEF' },
    playfield: { backend: 'webgl', debugCounts: () => ({ displayObjects: 3, textures: 2 }) } as unknown as Playfield,
  }
  return { source, state }
}

describe('dev handle (U-AC-42)', () => {
  it('has the getters of ui.md rule 13 and returns copies', () => {
    const { source, state } = makeProbe()
    const handle = createDevHandle(source)
    expect(handle.screen).toBe('sprint')
    expect(handle.phase).toBe('playing')
    expect(handle.roomCode).toBe('ABCDEF')
    expect(handle.backend).toBe('webgl')
    expect(handle.renderCounts).toEqual({ displayObjects: 3, textures: 2 })
    expect(handle.opponent).toBeNull()
    expect(handle.ghost).not.toBeNull()
    expect(handle.pps).toBe(0)
    const copy = handle.state as GameState
    expect(copy).toEqual(state)
    copy.board.cells[0] = 'G'
    copy.stats.piecesPlaced = 99
    expect(state.board.cells[0]).toBeNull()
    expect(state.stats.piecesPlaced).toBe(0)
  })

  it('reports none and nulls without a session', () => {
    const handle = createDevHandle({ screen: 'menu', session: null, playfield: null })
    expect(handle).toMatchObject({ screen: 'menu', phase: 'none', state: null, opponent: null, ghost: null, pps: 0, roomCode: null, backend: null, renderCounts: null })
  })

  it('is installed read-only and frozen', () => {
    const target: Record<string, unknown> = {}
    installDevHandle(target, makeProbe().source)
    const handle = target.__tet as Record<string, unknown>
    expect(Object.isFrozen(handle)).toBe(true)
    expect(() => {
      target.__tet = 1
    }).toThrow()
    expect(() => {
      handle.screen = 'x'
    }).toThrow()
    expect(handle.screen).toBe('sprint')
    expect(Object.getOwnPropertyDescriptor(target, '__tet')).toMatchObject({ writable: false, configurable: false })
  })
})
