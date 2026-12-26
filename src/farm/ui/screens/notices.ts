// Notices that wait while a sheet hides the toast line (specs/farm/ledger.md rule 8.5). Pure.
export interface Notice {
  text: string
  good: boolean
  /** Atlas frame before the text, or null. */ icon: string | null
}

export interface NoticeQueue {
  hold(notice: Notice): void
  /** The next notice to show; null when there is none or a sheet is open. */
  next(overlayOpen: boolean): Notice | null
}

export function createNoticeQueue(): NoticeQueue {
  const waiting: Notice[] = []
  return {
    hold: (notice) => void waiting.push(notice),
    next: (overlayOpen) => (overlayOpen ? null : (waiting.shift() ?? null)),
  }
}
