import { clamp } from '@/game/core/math'

/** Movement intent from one device, each axis in [-1, 1]. */
export interface InputAxes {
  forward: number
  strafe: number
  vertical: number
  boost: boolean
}

export interface InputFrame extends InputAxes {
  /** Accumulated look delta in radians since the last frame. */
  lookYaw: number
  lookPitch: number
}

export const NEUTRAL_AXES: InputAxes = { forward: 0, strafe: 0, vertical: 0, boost: false }

/**
 * Device-agnostic input hub. Each source (keyboard, touch, gamepad later)
 * writes its own axes; the simulation reads one merged frame.
 */
export class InputManager {
  private readonly sources = new Map<string, InputAxes>()
  private lookYaw = 0
  private lookPitch = 0

  setAxes(sourceId: string, axes: InputAxes): void {
    this.sources.set(sourceId, axes)
  }

  clearSource(sourceId: string): void {
    this.sources.delete(sourceId)
  }

  addLook(yaw: number, pitch: number): void {
    this.lookYaw += yaw
    this.lookPitch += pitch
  }

  /** Merges every source and consumes the accumulated look delta. */
  consumeFrame(): InputFrame {
    let forward = 0
    let strafe = 0
    let vertical = 0
    let boost = false
    for (const a of this.sources.values()) {
      forward += a.forward
      strafe += a.strafe
      vertical += a.vertical
      boost ||= a.boost
    }
    const frame: InputFrame = {
      forward: clamp(forward, -1, 1),
      strafe: clamp(strafe, -1, 1),
      vertical: clamp(vertical, -1, 1),
      boost,
      lookYaw: this.lookYaw,
      lookPitch: this.lookPitch,
    }
    this.lookYaw = 0
    this.lookPitch = 0
    return frame
  }
}

export const inputManager = new InputManager()
