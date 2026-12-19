// What the account sheets promise the player (specs/farm/ui.md rule 16.2, 16.5), read from their markup.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ACCOUNT_ERROR_TEXT } from '../../account/index.ts'
import type { Conflict } from '../../account/types.ts'
import { AccountSheet } from './AccountSheet.tsx'
import { ConflictSheet } from './ConflictSheet.tsx'
import { UploadSheet } from './WorldSheets.tsx'

const textOf = (html: string): string =>
  html
    .replace(/<\/?strong[^>]*>/g, '')
    .replace(/<[^>]+>/g, '\n')
    .replace(/&#x27;/g, "'")
const copy = (day: number) => ({ date: { season: 'spring' as const, day, year: 1 }, savedAt: 0 })
const conflict = (canKeepMine: boolean): Conflict => ({ mine: copy(1), theirs: copy(2), canKeepMine })
const conflictText = (canKeepMine: boolean): string =>
  textOf(
    renderToStaticMarkup(
      createElement(ConflictSheet, { worldName: 'Rosehill', conflict: conflict(canKeepMine), onPick: () => Promise.resolve(null), onClose: () => undefined }),
    ),
  )

describe('account sheet texts (FU-AC-49)', () => {
  it('a conflict says that the pick is final here and that one backup is kept', () => {
    const text = conflictText(true)
    expect(text).toContain('The game cannot switch back')
    expect(text).toContain('one backup of the other copy')
    expect(text).toContain("Keep this device's copy")
  })

  it('a conflict with a co-op world leads with that and offers one button', () => {
    const text = conflictText(false)
    expect(text).toContain("Rosehill is a co-op world now, so this device's copy cannot be used.")
    expect(text).not.toContain('Pick the copy')
    expect(text).not.toContain("Keep this device's copy")
    expect(text).toContain('Use the cloud copy')
    expect(text).toContain('The game cannot switch back')
  })

  it('the copy sheet says that each copy takes a place', () => {
    const html = renderToStaticMarkup(
      createElement(UploadSheet, { saveLabel: 'Spring 3, year 1', onCopy: () => Promise.resolve(null), onClose: () => undefined }),
    )
    expect(textOf(html)).toContain('Each copy is a separate world and uses one of the 10')
  })

  it('signing out says where unsent changes go', () => {
    const html = renderToStaticMarkup(
      createElement(AccountSheet, { label: 'ada@example.com', onSignOut: () => Promise.resolve(null), onDelete: () => undefined, onClose: () => undefined }),
    )
    expect(textOf(html)).toContain('wait in this browser until you sign in here again')
  })

  it('a failed backup says that nothing changed and what to do', () => {
    expect(ACCOUNT_ERROR_TEXT.backupFailed).toBe('The other copy could not be backed up, so nothing changed. Free some browser storage and try again.')
  })
})
