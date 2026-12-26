// Test-only autoplayer. It is a driver for the playtest scripts: it reads the game through the dev handle and
// plays with real key presses. It is never imported by src/ and never ships; the game itself has no bots.
// It imports the engine only for shape data and constants.
import { BOARD_WIDTH, SPAWN_X, getShapeCells } from '../../src/tet/engine/index.ts'

const WIDTH = BOARD_WIDTH
const WELL_COLUMN = WIDTH - 1
const EMERGENCY_HEIGHT = 14
// Score of clearing n lines with one lock; multi-line clears pay more because they send garbage.
const LINE_SCORE = [0, 0.5, 2, 4, 9]
const W_HEIGHT = -0.51
const W_HOLES = -0.36
const W_BUMP = -0.18
const WELL_PENALTY = -30
const WELL_QUAD_BONUS = 12

/** Default key codes (ui.md rule 10); the playtest never rebinds. */
export const KEYS = {
  moveLeft: 'ArrowLeft',
  moveRight: 'ArrowRight',
  hardDrop: 'Space',
  rotateCW: 'ArrowUp',
  rotateCCW: 'KeyZ',
  rotate180: 'KeyA',
  hold: 'KeyC',
}

function columnTops(cells) {
  const tops = new Array(WIDTH).fill(0)
  for (let x = 0; x < WIDTH; x++) {
    for (let y = 39; y >= 0; y--) {
      if (cells[y * WIDTH + x] !== null) {
        tops[x] = y + 1
        break
      }
    }
  }
  return tops
}

/** Metrics of a board after a placement: complete rows removed first. */
function evaluate(cells, wellMode) {
  const rows = []
  for (let y = 0; y < 40; y++) {
    let full = true
    let any = false
    for (let x = 0; x < WIDTH; x++) {
      if (cells[y * WIDTH + x] === null) full = false
      else any = true
    }
    rows.push({ y, full, any })
  }
  const kept = rows.filter((r) => !r.full)
  const lines = rows.length - kept.length
  const grid = kept.map((r) => cells.slice(r.y * WIDTH, r.y * WIDTH + WIDTH))
  const lastColumn = wellMode ? WELL_COLUMN : WIDTH
  const tops = new Array(WIDTH).fill(0)
  let holes = 0
  for (let x = 0; x < lastColumn; x++) {
    let seen = false
    for (let y = grid.length - 1; y >= 0; y--) {
      const filled = grid[y][x] !== null
      if (filled && !seen) {
        seen = true
        tops[x] = y + 1
      } else if (!filled && seen) holes += 1
    }
  }
  let aggregate = 0
  let bumpiness = 0
  let maxHeight = 0
  for (let x = 0; x < lastColumn; x++) {
    aggregate += tops[x]
    maxHeight = Math.max(maxHeight, tops[x])
    if (x > 0) bumpiness += Math.abs(tops[x] - tops[x - 1])
  }
  return { lines, holes, aggregate, bumpiness, maxHeight }
}

/**
 * Best placement for the active piece: `{ rotation, x }` where x is the piece origin column.
 * With `well` the right edge column is kept open and only a vertical I may fill it (for quads).
 */
export function planPlacement(state, { well = false } = {}) {
  const piece = state.active
  const cells = state.board.cells
  const tops = columnTops(cells)
  const emergency = Math.max(...tops) >= EMERGENCY_HEIGHT
  const wellMode = well && !emergency
  let best = null
  for (const rotation of [0, 1, 2, 3]) {
    const offsets = getShapeCells(piece.kind, rotation)
    const minX = Math.min(...offsets.map((c) => c.x))
    const maxX = Math.max(...offsets.map((c) => c.x))
    const vertical = new Set(offsets.map((c) => c.x)).size === 1
    for (let x = -minX; x <= WIDTH - 1 - maxX; x++) {
      let y = 0
      for (const c of offsets) y = Math.max(y, tops[x + c.x] - c.y)
      const next = cells.slice()
      let overflow = false
      let wellCells = 0
      for (const c of offsets) {
        const cy = y + c.y
        if (cy >= 20) overflow = true
        next[cy * WIDTH + x + c.x] = piece.kind
        if (x + c.x === WELL_COLUMN) wellCells += 1
      }
      if (overflow) continue
      const m = evaluate(next, wellMode)
      let score = LINE_SCORE[m.lines] + W_HEIGHT * m.aggregate + W_HOLES * m.holes * 10 + W_BUMP * m.bumpiness
      if (wellMode && wellCells > 0) {
        score += piece.kind === 'I' && vertical && m.lines >= 3 ? WELL_QUAD_BONUS : WELL_PENALTY
      }
      if (best === null || score > best.score) best = { rotation, x, score }
    }
  }
  if (best === null) return { rotation: 0, x: SPAWN_X, score: -Infinity }
  return best
}

/** The rotation key for a target rotation from spawn (0), or null. */
export function rotationKey(rotation) {
  if (rotation === 1) return KEYS.rotateCW
  if (rotation === 2) return KEYS.rotate180
  if (rotation === 3) return KEYS.rotateCCW
  return null
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** The few fields the planner needs, copied out of the page in one round trip. */
export async function snapshot(page) {
  return page.evaluate(() => {
    const s = window.__tet?.state
    if (!s) return null
    return {
      time: s.time,
      active: s.active,
      board: { cells: s.board.cells },
      queue: s.queue.slice(0, 5),
      finished: s.finished,
      toppedOut: s.toppedOut,
      stats: s.stats,
      pending: s.pendingGarbage.reduce((n, b) => n + b.rows, 0),
    }
  })
}

async function tap(page, code) {
  await page.keyboard.press(code)
}

/**
 * Play pieces until `shouldStop(snapshot)` is true, the game ends or `deadlineMs` passes.
 * Only real key presses are used. Returns the last snapshot.
 */
export async function autoplay(page, { well = false, shouldStop = () => false, deadlineMs = 180_000, steer = () => true } = {}) {
  const deadline = Date.now() + deadlineMs
  let snap = await snapshot(page)
  while (Date.now() < deadline) {
    snap = await snapshot(page)
    if (snap === null || snap.finished || snap.toppedOut || shouldStop(snap)) break
    if (!steer()) {
      await sleep(30)
      continue
    }
    if (snap.active === null || snap.time <= 0) {
      await sleep(15)
      continue
    }
    const placedBefore = snap.stats.piecesPlaced
    const plan = planPlacement(snap, { well })
    const rotate = rotationKey(plan.rotation)
    if (rotate !== null) await tap(page, rotate)
    const turned = await snapshot(page)
    if (turned === null || turned.active === null || turned.stats.piecesPlaced !== placedBefore) continue
    const dx = plan.x - turned.active.x
    const key = dx < 0 ? KEYS.moveLeft : KEYS.moveRight
    for (let i = 0; i < Math.abs(dx); i++) await tap(page, key)
    await tap(page, KEYS.hardDrop)
    // Wait for the lock before planning the next piece.
    for (let i = 0; i < 60; i++) {
      const after = await snapshot(page)
      if (after === null || after.stats.piecesPlaced !== placedBefore || after.toppedOut) break
      await sleep(10)
    }
    // Let the page draw two frames so the next snapshot reflects everything the lock caused.
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  }
  return snap
}

/** Stop steering and hard drop until the game ends (a deliberate top-out). */
export async function dropUntilTopOut(page, deadlineMs = 60_000) {
  const deadline = Date.now() + deadlineMs
  while (Date.now() < deadline) {
    const snap = await snapshot(page)
    if (snap === null || snap.toppedOut) return snap
    await tap(page, KEYS.hardDrop)
    await sleep(40)
  }
  return snapshot(page)
}
