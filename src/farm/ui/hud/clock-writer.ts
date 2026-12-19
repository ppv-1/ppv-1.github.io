// The clock and date are written straight into DOM text nodes by the frame loop, never through React state
// (specs/farm/ui.md rule 9). `Hud` attaches its nodes; the loop calls `write` each frame.

/** The text nodes `Hud` owns. Any may be null while unmounted. */
export interface ClockNodes {
  clock: HTMLElement | null
  date: HTMLElement | null
  shortDate: HTMLElement | null
}

export interface ClockWriter {
  /** Called by the frame loop. Touches the DOM only when a text changed, so calling it every frame is cheap. */
  write(clockText: string, dateText: string, shortDateText: string): void
  /** Called by `Hud` on mount (nodes) and unmount (null). The last written texts are applied on attach. */
  attach(nodes: ClockNodes | null): void
}

function put(node: HTMLElement | null, text: string): void {
  if (node !== null && node.textContent !== text) node.textContent = text
}

export function createClockWriter(): ClockWriter {
  let nodes: ClockNodes | null = null
  let clock = ''
  let date = ''
  let shortDate = ''
  const flush = (): void => {
    if (nodes === null) return
    put(nodes.clock, clock)
    put(nodes.date, date)
    put(nodes.shortDate, shortDate)
  }
  return {
    write(clockText, dateText, shortDateText) {
      if (clockText === clock && dateText === date && shortDateText === shortDate) return
      clock = clockText
      date = dateText
      shortDate = shortDateText
      flush()
    },
    attach(next) {
      nodes = next
      flush()
    },
  }
}
