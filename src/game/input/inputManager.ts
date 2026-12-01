import { clamp } from '@/game/core/math'

/** Movement intent from one device, each axis in [-1, 1]. */
export interface InputAxes {
  forward: number
  strafe: number
  vertical: number
  boost: boolean
  /** Action key held (E): uses the interactive zone in reach, as long as it is down. */
  use: boolean
  /** Winch drum: +1 winds in (Y), -1 pays out (H). */
  winch: number
}

export interface InputFrame extends InputAxes {
  /** Accumulated look delta in radians since the last frame. */
  lookYaw: number
  lookPitch: number
}

export const NEUTRAL_AXES: InputAxes = { forward: 0, strafe: 0, vertical: 0, boost: false, use: false, winch: 0 }

/** One-shot commands, independent of the active camera. */
export type InputAction =
  | 'toggleHandbrake'
  | 'toggleLights'
  | 'resetVehicle'
  | 'switchVehicle'
  /** Previous vehicle (Shift+Tab). */
  | 'previousVehicle'
  /** Get in the nearest vehicle, or out of the driven one. */
  | 'interact'
  /** Fly camera on / off. */
  | 'toggleFly'
  /** Vehicle view: chase camera / driver's seat. */
  | 'toggleView'
  /** Winch menu: open it to pick an anchor, or unhook the cable (T). */
  | 'toggleWinch'
type ActionListener = (action: InputAction) => void
/** Returns true to consume the action: no listener gets it. */
type ActionInterceptor = (action: InputAction) => boolean

/**
 * Device-agnostic input hub. Each source (keyboard, touch, gamepad later)
 * writes its own axes; the simulation reads one merged frame.
 */
export class InputManager {
  private readonly sources = new Map<string, InputAxes>()
  private lookYaw = 0
  private lookPitch = 0
  private readonly actionListeners = new Set<ActionListener>()
  private readonly interceptors = new Set<ActionInterceptor>()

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

  triggerAction(action: InputAction): void {
    for (const intercept of this.interceptors) if (intercept(action)) return
    for (const listener of this.actionListeners) listener(action)
  }

  /** Lets a mode take a key over (the winch menu takes Tab); returns an unsubscribe function. */
  interceptAction(interceptor: ActionInterceptor): () => void {
    this.interceptors.add(interceptor)
    return () => this.interceptors.delete(interceptor)
  }

  /** Returns an unsubscribe function. */
  onAction(listener: ActionListener): () => void {
    this.actionListeners.add(listener)
    return () => this.actionListeners.delete(listener)
  }

  /** Merged axes of every source. Does not consume anything: safe to call from fixed physics steps. */
  readAxes(): InputAxes {
    let forward = 0
    let strafe = 0
    let vertical = 0
    let boost = false
    let use = false
    let winch = 0
    for (const a of this.sources.values()) {
      forward += a.forward
      strafe += a.strafe
      vertical += a.vertical
      boost ||= a.boost
      use ||= a.use
      winch += a.winch
    }
    return {
      forward: clamp(forward, -1, 1),
      strafe: clamp(strafe, -1, 1),
      vertical: clamp(vertical, -1, 1),
      boost,
      use,
      winch: clamp(winch, -1, 1),
    }
  }

  /** Merged axes plus the accumulated look delta, which is consumed. Call once per rendered frame. */
  consumeFrame(): InputFrame {
    const frame: InputFrame = { ...this.readAxes(), lookYaw: this.lookYaw, lookPitch: this.lookPitch }
    this.lookYaw = 0
    this.lookPitch = 0
    return frame
  }
}

export const inputManager = new InputManager()
