// WebGL2 view of the course: one instanced draw for the world, one for everything that moves.
import type { Player, World } from '../engine/index.ts'
import { Batch, FLOATS } from './batch.ts'
import { createFigure } from './figure.ts'
import { BOX_FRAGMENT, BOX_VERTEX, LOOK, SKY_FRAGMENT, SKY_VERTEX } from './shaders.ts'

export interface Camera {
  x: number
  y: number
  z: number
  yaw: number
  pitch: number
  roll: number
  /** Vertical field of view, radians. */
  fov: number
  /** Distance to the player; very close, the figure is hidden. */
  distance: number
}

export interface View {
  /** Without a player only the world and `extra` are drawn. */
  draw(p: Player | null, x: number, y: number, z: number, camera: Camera, dt: number, effects: boolean, ghost: Player | null, extra?: (batch: Batch) => void): void
  /** Shows other boxes, for the editor. Figures keep the world the view began with. */
  setWorld(world: World): void
  destroy(): void
}

const NEAR = 0.1
const FAR = 700
const MAX_PIXEL_RATIO = 1.5
const MOVING_BOXES = 256

function compile(gl: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram {
  const program = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    const logs = gl.getAttachedShaders(program)!.map((s) => gl.getShaderInfoLog(s)).join('\n')
    throw new Error(`Shader failed: ${gl.getProgramInfoLog(program)}\n${logs}`)
  }
  return program
}

/** Corner and face normal of the 36 vertices of a cube, wound counter-clockwise seen from outside. */
function cubeVertices(): Float32Array {
  const out: number[] = []
  for (let axis = 0; axis < 3; axis++) {
    for (const side of [-1, 1]) {
      const normal = [0, 0, 0]
      normal[axis] = side
      const corner = (u: number, v: number): number[] => {
        const c = [0, 0, 0]
        c[axis] = side
        c[(axis + 1) % 3] = u * side
        c[(axis + 2) % 3] = v
        return c
      }
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] as const) out.push(...corner(u, v), ...normal)
    }
  }
  return new Float32Array(out)
}

export function createView(canvas: HTMLCanvasElement, world: World): View {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' })
  if (!gl) throw new Error('This browser has no WebGL2, which the game needs.')
  const boxes = compile(gl, BOX_VERTEX, BOX_FRAGMENT)
  const sky = compile(gl, SKY_VERTEX, SKY_FRAGMENT)
  const at = (program: WebGLProgram, name: string): WebGLUniformLocation | null => gl.getUniformLocation(program, name)
  const uViewProj = at(boxes, 'uViewProj')
  const uEye = at(boxes, 'uEye')
  const uForward = at(sky, 'uForward')
  const uRight = at(sky, 'uRight')
  const uUp = at(sky, 'uUp')

  const cube = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, cube)
  gl.bufferData(gl.ARRAY_BUFFER, cubeVertices(), gl.STATIC_DRAW)

  /** Vertex state for one instance buffer. */
  function instances(data: Float32Array, usage: number): { vao: WebGLVertexArrayObject; buffer: WebGLBuffer } {
    const vao = gl!.createVertexArray()
    const buffer = gl!.createBuffer()
    gl!.bindVertexArray(vao)
    gl!.bindBuffer(gl!.ARRAY_BUFFER, cube)
    for (let i = 0; i < 2; i++) {
      gl!.enableVertexAttribArray(i)
      gl!.vertexAttribPointer(i, 3, gl!.FLOAT, false, 24, i * 12)
    }
    gl!.bindBuffer(gl!.ARRAY_BUFFER, buffer)
    gl!.bufferData(gl!.ARRAY_BUFFER, data, usage)
    for (let i = 0; i < 5; i++) {
      gl!.enableVertexAttribArray(i + 2)
      gl!.vertexAttribPointer(i + 2, i < 4 ? 3 : 2, gl!.FLOAT, false, FLOATS * 4, i * 12)
      gl!.vertexAttribDivisor(i + 2, 1)
    }
    return { vao, buffer }
  }

  function worldBoxes(shown: World): Batch {
    const still = new Batch(shown.boxes.length)
    for (const b of shown.boxes) {
      const [hx, hy, hz] = b.half
      const a = b.axes
      const look = b.kind === 'anchor' ? LOOK.accent : LOOK[b.kind]
      still.box(b.x, b.y, b.z, a[0] * hx, a[1] * hx, a[2] * hx, a[3] * hy, a[4] * hy, a[5] * hy, a[6] * hz, a[7] * hz, a[8] * hz, look, b.kind === 'wall' ? 0.06 : 0)
    }
    return still
  }
  let still = worldBoxes(world)
  const moving = new Batch(MOVING_BOXES)
  const stillState = instances(still.data, gl.STATIC_DRAW)
  const movingState = instances(moving.data, gl.DYNAMIC_DRAW)
  const skyState = gl.createVertexArray()
  const figure = createFigure(world)
  const rival = createFigure(world, true)
  const viewProj = new Float32Array(16)

  gl.enable(gl.DEPTH_TEST)
  gl.depthFunc(gl.LEQUAL)
  gl.enable(gl.CULL_FACE)

  function resize(): void {
    const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO)
    const w = Math.max(1, Math.round(canvas.clientWidth * ratio))
    const h = Math.max(1, Math.round(canvas.clientHeight * ratio))
    if (canvas.width === w && canvas.height === h) return
    canvas.width = w
    canvas.height = h
    gl!.viewport(0, 0, w, h)
  }

  return {
    setWorld(shown) {
      still = worldBoxes(shown)
      gl.bindBuffer(gl.ARRAY_BUFFER, stillState.buffer)
      gl.bufferData(gl.ARRAY_BUFFER, still.data, gl.STATIC_DRAW)
    },
    draw(p, x, y, z, camera, dt, effects, ghost, extra) {
      resize()
      const cp = Math.cos(camera.pitch)
      const sp = Math.sin(camera.pitch)
      const cy = Math.cos(camera.yaw)
      const sy = Math.sin(camera.yaw)
      const cr = Math.cos(camera.roll)
      const sr = Math.sin(camera.roll)
      const fx = -sy * cp
      const fy = sp
      const fz = -cy * cp
      // Right and up before roll, then rolled about the view direction.
      const vx = sy * sp
      const vy = cp
      const vz = cy * sp
      const rx = cy * cr + vx * sr
      const ry = vy * sr
      const rz = -sy * cr + vz * sr
      const ux = vx * cr - cy * sr
      const uy = vy * cr
      const uz = vz * cr + sy * sr
      const tan = Math.tan(camera.fov / 2)
      const aspect = canvas.width / canvas.height
      const px = 1 / (tan * aspect)
      const py = 1 / tan
      const a = (FAR + NEAR) / (NEAR - FAR)
      const b = (2 * FAR * NEAR) / (NEAR - FAR)
      const { x: ex, y: ey, z: ez } = camera
      const m = viewProj
      // Projection times view, column by column.
      m[0] = rx * px
      m[4] = ry * px
      m[8] = rz * px
      m[12] = -(rx * ex + ry * ey + rz * ez) * px
      m[1] = ux * py
      m[5] = uy * py
      m[9] = uz * py
      m[13] = -(ux * ex + uy * ey + uz * ez) * py
      m[2] = -fx * a
      m[6] = -fy * a
      m[10] = -fz * a
      m[14] = (fx * ex + fy * ey + fz * ez) * a + b
      m[3] = fx
      m[7] = fy
      m[11] = fz
      m[15] = -(fx * ex + fy * ey + fz * ez)

      moving.clear()
      extra?.(moving)
      if (p) figure.draw(moving, p, x, y, z, dt, camera.distance > 1.1, effects)
      if (ghost) rival.draw(moving, ghost, ghost.x, ghost.y, ghost.z, dt, true, false)

      gl.clear(gl.DEPTH_BUFFER_BIT)
      gl.useProgram(boxes)
      gl.uniformMatrix4fv(uViewProj, false, viewProj)
      gl.uniform3f(uEye, ex, ey, ez)
      gl.bindVertexArray(stillState.vao)
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, still.count)
      gl.bindVertexArray(movingState.vao)
      gl.bindBuffer(gl.ARRAY_BUFFER, movingState.buffer)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, moving.data, 0, moving.count * FLOATS)
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, moving.count)

      // The sky last, at the far plane, so it only shades what the world leaves open.
      gl.useProgram(sky)
      gl.uniform3f(uForward, fx, fy, fz)
      gl.uniform3f(uRight, rx * tan * aspect, ry * tan * aspect, rz * tan * aspect)
      gl.uniform3f(uUp, ux * tan, uy * tan, uz * tan)
      gl.bindVertexArray(skyState)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    destroy() {
      // The canvas and its context live on: React's StrictMode mounts twice on the same element.
      for (const { vao, buffer } of [stillState, movingState]) {
        gl.deleteVertexArray(vao)
        gl.deleteBuffer(buffer)
      }
      gl.deleteVertexArray(skyState)
      gl.deleteBuffer(cube)
      gl.deleteProgram(boxes)
      gl.deleteProgram(sky)
    },
  }
}
