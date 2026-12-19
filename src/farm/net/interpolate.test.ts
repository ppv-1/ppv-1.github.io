import { describe, expect, it } from 'vitest'
import { createBuffer, pushSample, sampleAt } from './interpolate.ts'

function two(ax: number, bx: number) {
  const b = createBuffer()
  pushSample(b, { time: 1000, x: ax, y: 100, facing: 'left' })
  pushSample(b, { time: 1050, x: bx, y: 300, facing: 'right' })
  return b
}

describe('sampleAt (N-AC-25)', () => {
  it('interpolates between samples and keeps the older facing', () => {
    expect(sampleAt(two(4500, 4700), 1020)).toEqual({ x: 4580, y: 180, facing: 'left' })
  })

  it('truncates toward zero when moving left', () => {
    expect(sampleAt(two(4700, 4500), 1020)).toEqual({ x: 4620, y: 180, facing: 'left' })
  })

  it('jumps to b over a teleport', () => {
    expect(sampleAt(two(9000, 4500), 1020)).toEqual({ x: 4500, y: 300, facing: 'right' })
  })

  it('clamps to the first and last sample', () => {
    const b = two(4500, 4700)
    expect(sampleAt(b, 990)).toEqual({ x: 4500, y: 100, facing: 'left' })
    expect(sampleAt(b, 1060)).toEqual({ x: 4700, y: 300, facing: 'right' })
    expect(sampleAt(b, 1050)).toEqual({ x: 4700, y: 300, facing: 'right' })
  })

  it('returns null for an empty buffer', () => {
    expect(sampleAt(createBuffer(), 5)).toBeNull()
  })
})

describe('pushSample buffer limits (N-AC-25)', () => {
  it('keeps at most 32 samples', () => {
    const b = createBuffer()
    for (let i = 0; i < 100; i += 1) pushSample(b, { time: i * 10, x: i, y: 0, facing: 'down' })
    expect(b.samples).toHaveLength(32)
    expect(b.samples[31]?.time).toBe(990)
  })

  it('keeps only the last 1000 ms of server time', () => {
    const b = createBuffer()
    for (let i = 0; i < 100; i += 1) pushSample(b, { time: i * 50, x: i, y: 0, facing: 'down' })
    const newest = b.samples[b.samples.length - 1]?.time ?? 0
    expect(newest).toBe(4950)
    expect(b.samples[0]?.time).toBe(3950)
    expect(b.samples).toHaveLength(21)
  })

  it('ignores an older sample and replaces one with the same time', () => {
    const b = createBuffer()
    pushSample(b, { time: 100, x: 1, y: 0, facing: 'down' })
    pushSample(b, { time: 50, x: 9, y: 0, facing: 'down' })
    pushSample(b, { time: 100, x: 2, y: 0, facing: 'down' })
    expect(b.samples).toHaveLength(1)
    expect(b.samples[0]?.x).toBe(2)
  })
})
