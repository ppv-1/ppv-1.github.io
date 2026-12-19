// What the pause sheet and the HUD say about the cloud copy of a saved world (specs/farm/ui.md rule 16.7). Pure.
import type { CloudStatus } from '../../protocol/session.ts'
import { clockTime } from './last-save.ts'

export interface SaveLine {
  text: string
  /** Drawn as a warning. */ warn: boolean
}

/** Only a solo world has a copy in the browser, and only while that browser can write it (`localFailed`). */
export function cloudSaveLine(cloud: CloudStatus, mode: 'solo' | 'coop', localFailed: boolean, tzOffsetMin: number): SaveLine {
  switch (cloud.state) {
    case 'saved':
      return { text: cloud.at === null ? 'Saved to the cloud.' : `Saved to the cloud at ${clockTime(cloud.at, tzOffsetMin)}.`, warn: false }
    case 'saving':
      return { text: 'Saving to the cloud.', warn: false }
    case 'conflict':
      return { text: 'Not saved to the cloud: another copy is there.', warn: true }
    case 'offline':
      if (mode === 'solo') {
        return localFailed
          ? { text: 'Not saved: offline, and storage in this browser is full or blocked.', warn: true }
          : { text: 'Offline: kept in this browser and sent later.', warn: true }
      }
      // Offline in co-op means this browser lost the room; the server still has the farm and saves it.
      return { text: 'Not connected. The farm server keeps the save.', warn: true }
    case 'failed':
      return { text: 'Not saved to the cloud: trying again.', warn: true }
  }
}

export interface SaveChip {
  text: string
  title: string
}

/** The HUD chip, or null when there is nothing to warn about. With no cloud copy it reports the browser's own save. */
export function saveChip(cloud: CloudStatus | null, mode: 'solo' | 'coop', localFailed: boolean): SaveChip | null {
  if (cloud === null) return localFailed ? { text: 'Not saved', title: 'Storage is full or blocked' } : null
  if (cloud.state === 'saved' || cloud.state === 'saving') return null
  const title = cloudSaveLine(cloud, mode, localFailed, 0).text
  return { text: cloud.state === 'offline' && !(mode === 'solo' && localFailed) ? 'Offline' : 'Not saved', title }
}
