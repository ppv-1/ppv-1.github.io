// Game clock (ui.md rule 12.1): maps real time (performance.now) to integer game time.

export interface GameClock {
  /** Game time 0 happens at `realNow`. */
  start(realNow: number): void
  /** Integer game time that real time `realNow` corresponds to. */
  target(realNow: number): number
  /** Game time of a key event timestamp; never negative. */
  stamp(timeStamp: number): number
  /** Shift the origin so that `realNow` is exactly game time `gameTime`. */
  rebase(realNow: number, gameTime: number): void
}

export function createGameClock(): GameClock {
  let startReal = 0
  return {
    start(realNow) {
      startReal = realNow
    },
    target: (realNow) => Math.floor(realNow - startReal),
    stamp: (timeStamp) => Math.max(0, Math.floor(timeStamp - startReal)),
    rebase(realNow, gameTime) {
      startReal = realNow - gameTime
    },
  }
}
