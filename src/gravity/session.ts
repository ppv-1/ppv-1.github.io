// One play session: input capture, the fixed-step loop, camera, drawing and HUD text. React only mounts it.
import { createCamera } from './camera.ts'
import { createPlayer, createWorld, DT, findRopeTarget, speedOf, step, SUPER_COOLDOWN, SUPER_MIN_SPEED, superReady, TICK_RATE } from './engine/index.ts'
import type { Input, MapDef, Mode, RopeTarget } from './engine/index.ts'
import { createGhost, createRecorder } from './ghost.ts'
import type { Ghost } from './ghost.ts'
import { normalCode } from './keys.ts'
import type { Action, Keys } from './keys.ts'
import { createView } from './render/index.ts'
import { formatTime } from './time.ts'

export interface HudElements {
  speed: HTMLElement
  bar: HTMLElement
  mode: HTMLElement
  leap: HTMLElement
  time: HTMLElement
  cross: HTMLElement
  notice: HTMLElement
}

export interface Session {
  /** Call from a click: the browser grants mouse capture and full screen only then. */
  play(fullscreen: boolean): void
  setKeys(keys: Keys): void
  /** Mouse sensitivity as a factor. */
  setLook(look: number): void
  restart(): void
  /** The recorded run to race, or null for none. */
  setGhost(data: Int16Array | null): void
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

/** Chromium's Keyboard Lock API: in full screen it keeps Ctrl+W from closing the tab. */
interface LockableNavigator {
  keyboard?: { lock?: (codes: string[]) => Promise<void>; unlock?: () => void }
}

const toMs = (ticks: number): number => Math.round((ticks * 1000) / TICK_RATE)

export function createSession(
  canvas: HTMLCanvasElement,
  hud: HudElements,
  map: MapDef,
  keys: Keys,
  look: number,
  onPlaying: (playing: boolean) => void,
  onFinish: (ms: number, recording: string | null) => void,
): Session {
  const world = createWorld(map)
  const view = createView(canvas, world)
  const camera = createCamera()
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const target: RopeTarget = { x: 0, y: 0, z: 0, anchor: false }
  const input: Input = {
    moveX: 0, moveZ: 0, yaw: 0, pitch: -0.12, jump: false, superJump: false, slide: false, sprint: false, grapple: false, dive: false, tapStrafe: false, eyeX: 0, eyeY: 0, eyeZ: 0,
  }
  const down = new Set<string>()
  // Keys pressed since the last step, so a tap shorter than one frame still counts.
  const tapped = new Set<string>()
  const recorder = createRecorder()
  let ghost: Ghost | null = null
  let player = createPlayer(world)
  let playing = false
  let snap = true
  let seenRespawns = 0
  let last = performance.now()
  let rest = 0
  let frame = 0
  let hudWait = 0

  const held = (action: Action): boolean => keys[action].some((code) => down.has(code) || tapped.has(code))
  const bound = (code: string): boolean => Object.values(keys).some((pair) => pair.includes(code))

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
    recorder.clear()
    seenRespawns = 0
    input.yaw = world.spawn.yaw
    input.pitch = -0.12
    rest = 0
    snap = true
  }

  function readKeys(): void {
    input.moveX = (held('right') ? 1 : 0) - (held('left') ? 1 : 0)
    input.moveZ = (held('forward') ? 1 : 0) - (held('back') ? 1 : 0)
    input.jump = held('jump')
    input.superJump = held('superJump')
    input.slide = held('slide')
    input.sprint = held('sprint')
    input.dive = held('dive')
    input.grapple = held('grapple')
    // A press, never a hold: each notch or key press is one tap.
    input.tapStrafe = keys.tapStrafe.some((code) => tapped.has(code))
    input.eyeX = camera.x
    input.eyeY = camera.y
    input.eyeZ = camera.z
  }

  function drawHud(): void {
    const speed = speedOf(player)
    hud.speed.textContent = speed.toFixed(0)
    hud.bar.style.transform = `scaleX(${Math.min(1, speed / BAR_SPEED)})`
    const tapping = player.mode === 'airborne' && player.tick - player.tapTick < TICK_RATE / 4
    hud.mode.textContent = tapping ? 'Tap strafe' : player.padJump && player.mode === 'airborne' ? 'Double jump ready' : player.hops > 0 && player.mode === 'airborne' ? `Bunny hop ${player.hops}` : MODE_NAMES[player.mode]
    hud.leap.dataset.ready = String(superReady(player))
    hud.leap.textContent = superReady(player)
      ? 'Super jump ready'
      : player.superWait > 0
        ? `Super jump in ${Math.min(SUPER_COOLDOWN, player.superWait).toFixed(1)} s`
        : `Super jump needs ${SUPER_MIN_SPEED} m/s`
    const done = player.finishTick >= 0
    hud.time.textContent = player.startTick < 0 ? formatTime(0) : formatTime(toMs((done ? player.finishTick : player.tick) - player.startTick))
    hud.cross.dataset.target = player.mode === 'grappling' ? 'held' : findRopeTarget(world, player, input, target) ? (target.anchor ? 'anchor' : 'surface') : 'none'
    const loose = playing && document.pointerLockElement === null
    hud.notice.hidden = !loose
  }

  function onFrame(now: number): void {
    frame = requestAnimationFrame(onFrame)
    const dt = Math.min(MAX_FRAME, Math.max(0, (now - last) / 1000))
    last = now
    if (playing) {
      rest += dt
      readKeys()
      const running = player.finishTick < 0
      while (rest >= DT) {
        step(world, player, input)
        if (running) recorder.add(player)
        rest -= DT
        if (tapped.size > 0) {
          // A tap lasts one step, so the next one is seen as a new press.
          tapped.clear()
          readKeys()
        }
      }
      if (running && player.finishTick >= 0) {
        // The name form needs the pointer and the keyboard back.
        document.exitPointerLock()
        setPlaying(false)
        onFinish(toMs(player.finishTick - player.startTick), recorder.encode())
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
    // Drawn between the last two steps, like the player.
    ghost?.seek(player.startTick < 0 ? 0 : player.tick - 1 + t - player.startTick)
    view.draw(player, x, y, z, camera, shown, effects, ghost?.player ?? null)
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
  function press(code: string): void {
    if (keys.restart.includes(code)) restart()
    down.add(code)
    tapped.add(code)
  }
  window.addEventListener('keydown', (e) => {
    const code = normalCode(e.code)
    if (!playing || !bound(code)) return
    e.preventDefault()
    if (!e.repeat) press(code)
  }, { signal })
  window.addEventListener('keyup', (e) => down.delete(normalCode(e.code)), { signal })
  window.addEventListener('mousedown', (e) => {
    if (!playing) return
    // The browser may have refused the first request, for example right after Esc.
    if (document.pointerLockElement === null) void capture()
    if (!bound(`Mouse${e.button}`)) return
    e.preventDefault()
    press(`Mouse${e.button}`)
  }, { signal })
  window.addEventListener('mouseup', (e) => {
    // Side buttons would go back a page.
    if (playing) e.preventDefault()
    down.delete(`Mouse${e.button}`)
  }, { signal })
  window.addEventListener('wheel', (e) => {
    if (!playing) return
    // Also stops Ctrl and the wheel from zooming the page during a slide.
    e.preventDefault()
    const code = e.deltaY < 0 ? 'WheelUp' : 'WheelDown'
    // The wheel has no release, so a turn is a tap and never a held key.
    if (e.deltaY === 0 || !bound(code)) return
    if (keys.restart.includes(code)) restart()
    tapped.add(code)
  }, { signal, passive: false })
  window.addEventListener('mousemove', (e) => {
    if (!playing) return
    input.yaw -= e.movementX * LOOK_SPEED * look
    input.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, input.pitch - e.movementY * LOOK_SPEED * look))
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
        }
        if (document.fullscreenElement !== null) {
          const codes = Object.values(keys).flat().filter((code) => code !== '' && !/^(Mouse|Wheel)/.test(code))
          await (navigator as LockableNavigator).keyboard?.lock?.([...codes, 'ControlRight', 'ShiftRight']).catch(() => undefined)
        }
        if (!signal.aborted) setPlaying(true)
      }
      void start()
    },
    setKeys(next) {
      keys = next
    },
    setLook(next) {
      look = next
    },
    restart,
    setGhost(data) {
      ghost = data && createGhost(world, data)
    },
    destroy() {
      cancelAnimationFrame(frame)
      events.abort()
      view.destroy()
    },
  }
}
