// One play session: input capture, the fixed-step loop, camera, drawing and HUD text. React only mounts it.
import { createCamera } from './camera.ts'
import { createCourse, createPlayer, DT, findRopeTarget, speedOf, step, SUPER_COOLDOWN, SUPER_MIN_SPEED, superReady, TICK_RATE } from './engine/index.ts'
import type { Input, Mode, RopeTarget } from './engine/index.ts'
import { createView } from './render/index.ts'

export interface HudElements {
  speed: HTMLElement
  bar: HTMLElement
  mode: HTMLElement
  leap: HTMLElement
  time: HTMLElement
  cross: HTMLElement
  result: HTMLElement
}

export interface Session {
  /** Call from a click: the browser grants mouse capture and full screen only then. */
  play(fullscreen: boolean): void
  destroy(): void
}

const LOOK_SPEED = 0.0022
const MAX_PITCH = 1.45
/** Longest real time one frame may simulate; a longer stall slows the game instead of skipping ahead. */
const MAX_FRAME = 0.1
const BAR_SPEED = 45
const MODE_NAMES: Record<Mode, string> = {
  grounded: 'On foot', sliding: 'Slide', airborne: 'Air', wallrunning: 'Wall run', grappling: 'Grapple', diving: 'Dive',
}
const KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'KeyC', 'KeyE', 'KeyR']
const MOUSE = 'Mouse0'

/** Chromium's Keyboard Lock API: in full screen it keeps Ctrl+W from closing the tab. */
interface LockableNavigator {
  keyboard?: { lock?: (codes: string[]) => Promise<void>; unlock?: () => void }
}

export function formatTime(ticks: number): string {
  const total = ticks / TICK_RATE
  return `${Math.floor(total / 60)}:${(total % 60).toFixed(2).padStart(5, '0')}`
}

export function createSession(canvas: HTMLCanvasElement, hud: HudElements, onPlaying: (playing: boolean) => void): Session {
  const world = createCourse()
  const view = createView(canvas, world)
  const camera = createCamera()
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const target: RopeTarget = { x: 0, y: 0, z: 0, anchor: false }
  const input: Input = {
    moveX: 0, moveZ: 0, yaw: 0, pitch: -0.12, jump: false, superJump: false, slide: false, sprint: false, grapple: false, dive: false, eyeX: 0, eyeY: 0, eyeZ: 0,
  }
  const down = new Set<string>()
  // Keys pressed since the last step, so a tap shorter than one frame still counts.
  const tapped = new Set<string>()
  let player = createPlayer(world)
  let playing = false
  let snap = true
  let seenRespawns = 0
  let last = performance.now()
  let rest = 0
  let frame = 0
  let hudWait = 0

  const held = (code: string): boolean => down.has(code) || tapped.has(code)

  function setPlaying(next: boolean): void {
    if (playing === next) return
    playing = next
    down.clear()
    tapped.clear()
    last = performance.now()
    onPlaying(next)
  }

  function restart(): void {
    player = createPlayer(world)
    seenRespawns = 0
    input.yaw = world.spawn.yaw
    input.pitch = -0.12
    rest = 0
    snap = true
  }

  function readKeys(): void {
    input.moveX = (held('KeyD') ? 1 : 0) - (held('KeyA') ? 1 : 0)
    input.moveZ = (held('KeyW') ? 1 : 0) - (held('KeyS') ? 1 : 0)
    input.jump = held('Space')
    input.superJump = held('KeyE')
    input.slide = held('ControlLeft') || held('ControlRight')
    input.sprint = held('ShiftLeft') || held('ShiftRight')
    input.dive = held('KeyC')
    input.grapple = held(MOUSE)
    input.eyeX = camera.x
    input.eyeY = camera.y
    input.eyeZ = camera.z
  }

  function drawHud(): void {
    const speed = speedOf(player)
    hud.speed.textContent = speed.toFixed(0)
    hud.bar.style.transform = `scaleX(${Math.min(1, speed / BAR_SPEED)})`
    hud.mode.textContent = MODE_NAMES[player.mode]
    hud.leap.dataset.ready = String(superReady(player))
    hud.leap.textContent = superReady(player)
      ? 'Super jump ready'
      : player.superWait > 0
        ? `Super jump in ${Math.min(SUPER_COOLDOWN, player.superWait).toFixed(1)} s`
        : `Super jump needs ${SUPER_MIN_SPEED} m/s`
    const done = player.finishTick >= 0
    hud.time.textContent = player.startTick < 0 ? '0:00.00' : formatTime((done ? player.finishTick : player.tick) - player.startTick)
    hud.cross.dataset.target = player.mode === 'grappling' ? 'held' : findRopeTarget(world, player, input, target) ? (target.anchor ? 'anchor' : 'surface') : 'none'
    const loose = playing && document.pointerLockElement === null
    hud.result.hidden = !done && !loose
    if (loose) hud.result.textContent = 'The browser has not captured the mouse. Click to capture it.'
    else if (done) hud.result.textContent = `Finished in ${formatTime(player.finishTick - player.startTick)}. Press R to run it again.`
  }

  function onFrame(now: number): void {
    frame = requestAnimationFrame(onFrame)
    const dt = Math.min(MAX_FRAME, Math.max(0, (now - last) / 1000))
    last = now
    if (playing) {
      rest += dt
      readKeys()
      if (rest >= DT) tapped.clear()
      while (rest >= DT) {
        step(world, player, input)
        rest -= DT
      }
      if (player.respawns !== seenRespawns) {
        seenRespawns = player.respawns
        input.yaw = player.spawnYaw
        input.pitch = -0.12
        snap = true
      }
    }
    const t = rest / DT
    const x = player.px + (player.x - player.px) * t
    const y = player.py + (player.y - player.py) * t
    const z = player.pz + (player.z - player.pz) * t
    const effects = !motion.matches
    const shown = playing ? dt : 0
    camera.follow(world, player, x, y, z, input.yaw, input.pitch, shown, effects, snap)
    snap = false
    view.draw(player, x, y, z, camera, shown, effects)
    hudWait -= dt
    if (hudWait <= 0) {
      hudWait = 0.05
      drawHud()
    }
  }

  /** Holds the mouse, so turning never ends at the screen edge. Raw movement skips the system's pointer acceleration. */
  async function capture(): Promise<void> {
    try {
      await canvas.requestPointerLock({ unadjustedMovement: true })
    } catch (reason) {
      // Only a system without raw input is worth a second try.
      if (reason instanceof DOMException && reason.name === 'NotSupportedError') await Promise.resolve(canvas.requestPointerLock()).catch(() => undefined)
    }
  }

  const events = new AbortController()
  const { signal } = events
  window.addEventListener('keydown', (e) => {
    if (!playing || !KEYS.includes(e.code)) return
    e.preventDefault()
    if (e.repeat) return
    if (e.code === 'KeyR') restart()
    down.add(e.code)
    tapped.add(e.code)
  }, { signal })
  window.addEventListener('keyup', (e) => down.delete(e.code), { signal })
  window.addEventListener('mousedown', (e) => {
    if (!playing || e.button !== 0) return
    // The browser may have refused the first request, for example right after Esc.
    if (document.pointerLockElement === null) void capture()
    down.add(MOUSE)
    tapped.add(MOUSE)
  }, { signal })
  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) down.delete(MOUSE)
  }, { signal })
  window.addEventListener('mousemove', (e) => {
    if (!playing) return
    input.yaw -= e.movementX * LOOK_SPEED
    input.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, input.pitch - e.movementY * LOOK_SPEED))
  }, { signal })
  window.addEventListener('contextmenu', (e) => {
    if (playing) e.preventDefault()
  }, { signal })
  window.addEventListener('blur', () => setPlaying(false), { signal })
  // Ctrl+W cannot be cancelled in a window, so the browser asks before the tab closes.
  window.addEventListener('beforeunload', (e) => {
    if (playing) e.preventDefault()
  }, { signal })
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement === null) setPlaying(false)
  }, { signal })

  restart()
  frame = requestAnimationFrame(onFrame)

  return {
    play(fullscreen) {
      const start = async (): Promise<void> => {
        // Mouse first: full screen uses up the click that both requests need.
        await capture()
        if (fullscreen && document.fullscreenElement === null) {
          // Refused full screen still plays in the window.
          await document.documentElement.requestFullscreen().catch(() => undefined)
          await (navigator as LockableNavigator).keyboard?.lock?.(KEYS).catch(() => undefined)
        }
        if (!signal.aborted) setPlaying(true)
      }
      void start()
    },
    destroy() {
      cancelAnimationFrame(frame)
      events.abort()
      view.destroy()
    },
  }
}
