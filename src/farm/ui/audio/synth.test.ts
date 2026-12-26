import { describe, expect, it } from 'vitest'
import { RAIN, RECIPES } from './synth.ts'

/** Rule 8.2's third column: source, filter, from Hz, to Hz, start ms, length ms. */
const shape = (id: keyof typeof RECIPES) => RECIPES[id].map((l) => [l.source, l.filter, l.fromHz, l.toHz, l.atMs, l.ms])

describe('RECIPES', () => {
  it('follows the table of rule 8.2', () => {
    expect(shape('soil')).toEqual([['noise', 'lowpass', 500, 500, 0, 90]])
    expect(shape('pour')).toEqual([['noise', 'bandpass', 1800, 900, 0, 180]])
    expect(shape('seed')).toEqual([['sine', undefined, 520, 390, 0, 60]])
    expect(shape('pick')).toEqual([['triangle', undefined, 440, 660, 0, 90]])
    expect(shape('shine')).toEqual([660, 830, 990].map((f, i) => ['sine', undefined, f, f, i * 80, 80]))
    expect(shape('cut')).toEqual([['noise', 'highpass', 2500, 2500, 0, 70]])
    expect(shape('chop')[0]).toEqual(['triangle', undefined, 180, 110, 0, 90])
    expect(RECIPES.chop[1]?.source).toBe('noise')
    expect(shape('knock')).toEqual([['square', undefined, 300, 210, 0, 60]])
    expect(shape('break')).toEqual([['noise', 'lowpass', 900, 200, 90, 220]])
    expect(shape('coin')).toEqual([880, 1175].map((f, i) => ['sine', undefined, f, f, i * 50, 50]))
    expect(shape('thud')).toEqual([['sine', undefined, 140, 90, 0, 80]])
    expect(shape('done')).toEqual([523, 659, 784].map((f, i) => ['triangle', undefined, f, f, i * 110, 110]))
    expect(shape('refuse')).toEqual([['sine', undefined, 200, 170, 0, 70]])
    expect(shape('night')).toEqual([392, 330, 262].map((f, i) => ['sine', undefined, f, f, i * 220, 220]))
    // Pantry.md rule 7.9.
    expect(shape('tug')).toEqual([['sine', undefined, 160, 120, 0, 90]])
    expect(RAIN).toMatchObject({ lowpassHz: 1200, fadeMs: 500 })
  })
})
