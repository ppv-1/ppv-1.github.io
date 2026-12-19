import { describe, expect, it } from 'vitest'
import { cloudSaveLine, saveChip } from './cloud-text.ts'

const at = Date.UTC(2026, 11, 19, 14, 2, 30)

describe('cloudSaveLine (FU-AC-46)', () => {
  it('gives the local time of the last cloud write', () => {
    expect(cloudSaveLine({ state: 'saved', at }, 'solo', false, 0)).toEqual({ text: 'Saved to the cloud at 14:02.', warn: false })
    expect(cloudSaveLine({ state: 'saved', at }, 'coop', false, 300).text).toBe('Saved to the cloud at 09:02.')
    expect(cloudSaveLine({ state: 'saved', at: null }, 'coop', false, 0).text).toBe('Saved to the cloud.')
    expect(cloudSaveLine({ state: 'saving', at }, 'solo', false, 0)).toEqual({ text: 'Saving to the cloud.', warn: false })
  })

  it('says the browser keeps a copy only when that is true', () => {
    expect(cloudSaveLine({ state: 'offline', at }, 'solo', false, 0).text).toBe('Offline: kept in this browser and sent later.')
    expect(cloudSaveLine({ state: 'offline', at }, 'solo', true, 0).text).toMatch(/^Not saved: offline/)
    for (const state of ['offline', 'failed', 'conflict'] as const) {
      const line = cloudSaveLine({ state, at }, 'coop', false, 0)
      expect(line.text).not.toMatch(/browser/)
      expect(line.warn).toBe(true)
    }
  })
})

describe('saveChip (FU-AC-46)', () => {
  it('reports the browser save when there is no cloud copy', () => {
    expect(saveChip(null, 'solo', false)).toBeNull()
    expect(saveChip(null, 'solo', true)).toEqual({ text: 'Not saved', title: 'Storage is full or blocked' })
  })

  it('warns for offline, failed and conflict only', () => {
    expect(saveChip({ state: 'saved', at }, 'solo', true)).toBeNull()
    expect(saveChip({ state: 'saving', at }, 'coop', false)).toBeNull()
    expect(saveChip({ state: 'offline', at }, 'solo', false)?.text).toBe('Offline')
    expect(saveChip({ state: 'offline', at }, 'solo', true)?.text).toBe('Not saved')
    expect(saveChip({ state: 'offline', at }, 'coop', false)?.text).toBe('Offline')
    expect(saveChip({ state: 'failed', at }, 'coop', false)).toEqual({ text: 'Not saved', title: 'Not saved to the cloud: trying again.' })
    expect(saveChip({ state: 'conflict', at }, 'solo', false)?.text).toBe('Not saved')
  })
})
