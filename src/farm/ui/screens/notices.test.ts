import { describe, expect, it } from 'vitest'
import { createNoticeQueue } from './notices.ts'

const notice = (text: string) => ({ text, good: true, icon: null })

describe('notices that wait behind a sheet (ledger.md rule 8.5)', () => {
  it('holds them while a sheet is open, then gives them one by one in order', () => {
    const queue = createNoticeQueue()
    expect(queue.next(false)).toBeNull()
    queue.hold(notice('order'))
    queue.hold(notice('goal'))
    expect(queue.next(true)).toBeNull()
    expect(queue.next(false)).toEqual(notice('order'))
    // Another sheet opened before the second one was shown: it waits again.
    expect(queue.next(true)).toBeNull()
    expect(queue.next(false)).toEqual(notice('goal'))
    expect(queue.next(false)).toBeNull()
  })
})
