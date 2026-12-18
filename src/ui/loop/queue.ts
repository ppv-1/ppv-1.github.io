// Input queue (ui.md rule 12.2): holds key events until the frame that advances past them.
import type { InputAction, InputEvent } from '../../engine/index.ts'

export interface InputQueue {
  /** Queue a key edge with its game-time stamp (see `GameClock.stamp`). */
  push(action: InputAction, type: 'press' | 'release', stamp: number): void
  /** Queue incoming garbage with its game-time stamp. */
  pushGarbage(rows: number, stamp: number): void
  /**
   * Events whose `t = max(stamp, stateTime) < untilMs`, in arrival order. The rest stay queued.
   * `t` is an integer, never below `stateTime`, and never decreases along the result.
   */
  take(stateTime: number, untilMs: number): InputEvent[]
  /**
   * Move every queued event stamped above `limit` down to `limit` and lower the stamp memory to at most
   * `limit` (ui.md 12.3, Sprint rebase). Order is kept.
   */
  limitTo(limit: number): void
  /** Number of queued events. */
  size(): number
  clear(): void
}

export function createInputQueue(): InputQueue {
  let items: InputEvent[] = []
  // Latest stamp pushed; later pushes never go below it so arrival order is also time order.
  let lastStamp = 0

  const norm = (stamp: number): number => {
    lastStamp = Math.max(lastStamp, Math.max(0, Math.floor(stamp)))
    return lastStamp
  }

  return {
    push(action, type, stamp) {
      items.push({ type, action, t: norm(stamp) })
    },
    pushGarbage(rows, stamp) {
      items.push({ type: 'garbage', rows, t: norm(stamp) })
    },
    take(stateTime, untilMs) {
      const out: InputEvent[] = []
      let used = 0
      for (const item of items) {
        const t = Math.max(item.t, stateTime)
        if (t >= untilMs) break
        out.push({ ...item, t })
        used += 1
      }
      if (used > 0) items = items.slice(used)
      return out
    },
    limitTo(limit) {
      items = items.map((item) => (item.t > limit ? { ...item, t: limit } : item))
      lastStamp = Math.min(lastStamp, limit)
    },
    size: () => items.length,
    clear() {
      items = []
      lastStamp = 0
    },
  }
}

const INPUT_ACTION_ORDER: readonly InputAction[] = [
  'moveLeft',
  'moveRight',
  'softDrop',
  'hardDrop',
  'rotateCW',
  'rotateCCW',
  'rotate180',
  'hold',
]

/**
 * Held-at-start rule (ui.md rule 12.4): a `press` at game time 0 for each action that is physically
 * down, in `InputAction` list order. Call it before any other push.
 */
export function pushHeldAtStart(queue: InputQueue, held: readonly InputAction[]): void {
  for (const action of INPUT_ACTION_ORDER) {
    if (held.includes(action)) queue.push(action, 'press', 0)
  }
}
