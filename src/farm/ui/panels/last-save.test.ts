import { describe, expect, it } from 'vitest'
import { lastSaveText } from './last-save.ts'

describe('lastSaveText', () => {
  it('reports a failed write first', () => {
    expect(lastSaveText(1000, true, 0)).toBe('Not saved: storage is full or blocked')
  })
  it('reports no save yet', () => {
    expect(lastSaveText(null, false, 0)).toBe('Not saved yet.')
  })
  it('gives local HH:MM', () => {
    const at = Date.UTC(2026, 11, 19, 14, 2, 30)
    expect(lastSaveText(at, false, 0)).toBe('Last saved at 14:02.')
    // UTC-5 has offset +300 minutes.
    expect(lastSaveText(at, false, 300)).toBe('Last saved at 09:02.')
    expect(lastSaveText(at, false, -600)).toBe('Last saved at 00:02.')
  })
})
