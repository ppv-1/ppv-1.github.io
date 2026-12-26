/** Holds the mouse, so turning never ends at the screen edge. Raw movement skips the system's pointer acceleration. */
export async function captureMouse(canvas: HTMLCanvasElement): Promise<void> {
  try {
    await canvas.requestPointerLock({ unadjustedMovement: true })
  } catch (reason) {
    // Only a system without raw input is worth a second try.
    if (reason instanceof DOMException && reason.name === 'NotSupportedError') await Promise.resolve(canvas.requestPointerLock()).catch(() => undefined)
  }
}

export const LOOK_SPEED = 0.0022
export const MAX_PITCH = 1.45
