import { describe, expect, it, vi } from 'vitest'
import { createFarm, tileIndex, toSave } from '../../engine/index.ts'
import type { TileXY } from '../../engine/index.ts'
import type { RenderFrame } from '../../render/index.ts'
import type { ClockWriter } from '../hud/clock-writer.ts'
import { createSnapshotGate, HUD_SNAPSHOT_MS, type HudSnapshot } from '../hud/snapshot.ts'
import { REJECT_MESSAGES } from '../messages.ts'
import { probe } from '../session/probe.ts'
import { createSoloSession } from '../session/solo.ts'
import { memoryStore } from '../session/test-store.ts'
import { clockText, crossedMidnight, MIDNIGHT_MINUTE, MIDNIGHT_TEXT, shortDateLabel, startPlayLoop, type LoopFrameInfo } from './play-loop.ts'

vi.mock('../../engine/constants.ts', async (original) => ({ ...(await original<object>()), MACHINES_ON: true }))

const ME = '0123456789abcdef0123456789abcdef'

function harness(askedMachine?: () => TileXY | null) {
  const session = createSoloSession({ playerId: ME, name: 'Ada', save: toSave(createFarm(1)), store: memoryStore(), nowMs: 0 })
  const queue: ((time: number) => void)[] = []
  let time = 0
  const renders: { camera: RenderFrame['camera']; frame: RenderFrame; hasPlayer: boolean }[] = []
  const writes: string[] = []
  const snapshots: HudSnapshot[] = []
  const infos: LoopFrameInfo[] = []
  const clock: ClockWriter = { write: (c, d, s) => writes.push(`${c}|${d}|${s}`), attach: () => {} }
  const loop = startPlayLoop({
    session,
    renderer: {
      widthPx: 1440,
      heightPx: 900,
      backend: 'webgl',
      debugCounts: () => ({ displayObjects: 1, textures: 1 }),
      render: (frame) => renders.push({ camera: frame.camera, frame, hasPlayer: frame.state.players[ME] !== undefined }),
    },
    hovered: () => null,
    clock,
    gate: createSnapshotGate(HUD_SNAPSHOT_MS),
    messages: REJECT_MESSAGES,
    saveFailed: () => false,
    askedMachine,
    perCssPx: () => 2,
    onSnapshot: (s) => snapshots.push(s),
    onFrame: (info) => infos.push(info),
    requestFrame: (cb) => queue.push(cb),
    cancelFrame: () => {},
    now: () => time,
  })
  const run = (frames: number, stepMs: number): void => {
    for (let i = 0; i < frames; i++) {
      time += stepMs
      const cb = queue.shift()
      cb?.(time)
    }
  }
  return { session, loop, run, renders, writes, snapshots, infos, queue }
}

describe('play loop', () => {
  it('puts the machine card, or the question, beside its tile in CSS px', () => {
    let asked: TileXY | null = null
    const h = harness(() => asked)
    h.run(3, 16)
    const target = h.renders.at(-1)?.frame.target
    const player = h.session.state().players[ME]
    if (target === null || target === undefined || player === undefined) throw new Error('no target')
    h.session.state().machines[String(tileIndex(target.x, target.y))] = { kind: 'sunRack', load: { item: 'dewbulb', readyAt: 720 } }
    h.run(2, HUD_SNAPSHOT_MS)
    const card = h.snapshots.at(-1)?.machine
    // 1440 canvas px at zoom 3 on a screen of density 2.
    expect(card).toMatchObject({ name: 'Sun rack', question: null, anchor: { artPx: 1.5, view: { width: 720, height: 450 }, tile: { width: 24 } } })
    player.inventory[player.selectedSlot] = { item: 'hoe', count: 1 }
    asked = target
    h.run(2, HUD_SNAPSHOT_MS)
    expect(h.snapshots.at(-1)?.machine).toMatchObject({ name: 'Lift the busy rack?', anchor: card?.anchor })
  })

  it('renders the map centre before the join, then follows the joined player', () => {
    const h = harness()
    h.run(1, 0)
    expect(h.renders[0]?.hasPlayer).toBe(false)
    h.run(5, 16)
    const last = h.renders.at(-1)
    expect(last?.hasPlayer).toBe(true)
    expect(last?.camera.zoom).toBe(3)
    expect(Number.isInteger(last?.camera.offsetX)).toBe(true)
  })

  it('reuses one RenderFrame object and writes the clock only when game time changes', () => {
    const h = harness()
    h.run(10, 16)
    const frames = new Set(h.renders.map((r) => r.frame))
    expect(frames.size).toBe(1)
    expect(h.writes[0]).toBe('06:00|Spring 1, year 1|Spr 1, Y1')
    // A paused session keeps the same time, so nothing more is written.
    h.session.setPaused('menu', true)
    const before = h.writes.length
    h.run(10, 16)
    expect(h.writes.length).toBe(before)
  })

  it('publishes HUD snapshots at most once per 100 ms and reports each frame', () => {
    const h = harness()
    h.run(60, 16)
    expect(h.infos).toHaveLength(60)
    expect(h.snapshots.length).toBeGreaterThan(0)
    expect(h.snapshots.length).toBeLessThanOrEqual(Math.ceil((60 * 16) / HUD_SNAPSHOT_MS) + 1)
    expect(h.snapshots.at(-1)?.present).toBe(true)
  })

  it('sets the probe while running and stops calling anything after stop', () => {
    const h = harness()
    h.run(2, 16)
    expect(probe.camera).not.toBeNull()
    h.loop.stop()
    expect(probe.camera).toBeNull()
    const count = h.renders.length
    h.run(5, 16)
    expect(h.renders.length).toBe(count)
    expect(h.queue.length).toBe(0)
  })

  it('formats the clock and the short date', () => {
    const h = harness()
    expect(clockText(h.session.state())).toBe('06:00')
    expect(shortDateLabel('autumn', 12, 3)).toBe('Aut 12, Y3')
  })
})

describe('crossedMidnight (FU-AC-61)', () => {
  it('is true only when a frame crosses the midnight minute', () => {
    expect(MIDNIGHT_MINUTE).toBe(1440)
    expect(MIDNIGHT_TEXT).toBe('Midnight. Sleep before 02:00 or you pass out.')
    expect(crossedMidnight(1439, 1440)).toBe(true)
    expect(crossedMidnight(1000, 1500)).toBe(true)
    expect(crossedMidnight(1440, 1441)).toBe(false)
    expect(crossedMidnight(1559, 360)).toBe(false)
    expect(crossedMidnight(null, 1500)).toBe(false)
  })
})
