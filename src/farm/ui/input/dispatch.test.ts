import { describe, expect, it } from 'vitest'
import { addPlayer, makeState } from '../../engine/test-helpers.ts'
import type { Facing, TileXY } from '../../engine/index.ts'
import { resolveCommand } from './dispatch.ts'

function stateWith(tile: TileXY, facing: Facing) {
  const state = makeState()
  addPlayer(state, 'p', { tile, facing })
  return state
}

describe('ping commands (almanac.md rule 9.6)', () => {
  const look = { kind: 'ping', ping: 'look' } as const
  const cheer = { kind: 'ping', ping: 'cheer' } as const

  it('look marks the hovered tile, however far it is', () => {
    const s = stateWith({ x: 20, y: 15 }, 'down')
    expect(resolveCommand(s, 'p', look, { x: 3, y: 2 })).toEqual({ kind: 'send', action: { type: 'ping', kind: 'look', tx: 3, ty: 2 } })
  })

  it('look marks the faced tile without a hover', () => {
    const s = stateWith({ x: 20, y: 15 }, 'left')
    expect(resolveCommand(s, 'p', look, null)).toEqual({ kind: 'send', action: { type: 'ping', kind: 'look', tx: 19, ty: 15 } })
  })

  it('cheer marks the sender tile and ignores the hover', () => {
    const s = stateWith({ x: 20, y: 15 }, 'down')
    expect(resolveCommand(s, 'p', cheer, { x: 3, y: 2 })).toEqual({ kind: 'send', action: { type: 'ping', kind: 'cheer', tx: 20, ty: 15 } })
  })

  it('gives none for an absent player', () => {
    expect(resolveCommand(makeState(), 'p', look, { x: 3, y: 2 })).toEqual({ kind: 'none' })
  })
})
