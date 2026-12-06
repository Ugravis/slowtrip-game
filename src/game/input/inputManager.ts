import { clamp } from '@/game/core/math'

/** Movement intent from one device, each axis in [-1, 1]. */
export interface InputAxes {
  forward: number
  strafe: number
  vertical: number
  boost: boolean
  /** Action key held (E): uses the interactive zone in reach, as long as it is down; on foot, gets in the vehicle in reach. */
  use: boolean
  /** Winch drum: +1 winds in (Y), -1 pays out (H). */
  winch: number
  /** Ignition key held (I): held, cranks the engine; pressed while it runs, stops it. */
  ignition: boolean
  /** Crouch key held (C) on foot: the walker crouches as long as it is down. */
  crouch: boolean
}

export interface InputFrame extends InputAxes {
  /** Accumulated look delta in radians since the last frame. */
  lookYaw: number
  lookPitch: number
  /** Accumulated camera zoom since the last frame, as a log distance factor: > 0 pulls the camera away. */
  zoom: number
  /** The player holds the look (a button or a finger down on the view): the camera must not recenter. */
  lookHeld: boolean
}

export const NEUTRAL_AXES: InputAxes = { forward: 0, strafe: 0, vertical: 0, boost: false, use: false, winch: 0, ignition: false, crouch: false }

/** One-shot commands, independent of the active camera. */
export type InputAction =
  | 'toggleHandbrake'
  | 'toggleLights'
  /** Driving / work mode of a vehicle with a slewing house (A on AZERTY). */
  | 'toggleWorkMode'
  | 'resetVehicle'
  | 'switchVehicle'
  /** Previous vehicle (Shift+Tab). */
  | 'previousVehicle'
  /** Get in the nearest vehicle, or out of the driven one (touch, quick menu). */
  | 'interact'
  /** Out of the driven vehicle (C); on foot, E gets in. */
  | 'getOut'
  /** Fly camera on / off. */
  | 'toggleFly'
  /** Vehicle view: chase camera / driver's seat. */
  | 'toggleView'
  /** Winch menu: open it to pick an anchor, or unhook the cable (T). */
  | 'toggleWinch'
  /** Next winch, or next selection of hooked winches; opens the menu when closed (Shift+T). */
  | 'cycleWinch'
  /** Quick actions menu: shown while X is held, the hovered option runs on release. */
  | 'quickMenuOpen'
  | 'quickMenuClose'
type ActionListener = (action: InputAction) => void

/**
 * Device-agnostic input hub. Each source (keyboard, touch, gamepad later)
 * writes its own axes; the simulation reads one merged frame.
 */
export class InputManager {
  private readonly sources = new Map<string, InputAxes>()
  private lookYaw = 0
  private lookPitch = 0
  private zoom = 0
  private readonly lookHolds = new Set<string>()
  private readonly actionListeners = new Set<ActionListener>()
  /** While set, a captured mouse moves this (the quick menu's cursor, in pixels) instead of the camera. */
  pointerSink: ((dx: number, dy: number) => void) | null = null
  /** Captures the mouse for the scene; call it from a user gesture (set by the mouse binding). */
  lockPointer: (() => void) | null = null
  /** A dialog is up (welcome): the first key press must not take the mouse. */
  lockBlocked = false
  /** A full-screen window (the garage) owns the keys: no action fires, the axes read neutral, the look stays put. */
  suspended = false
  /** The browser still refuses the lock (just after Esc) but the scene acts as if it had the mouse. */
  softLocked = false
  /** The mouse is held only for a drag-to-look with the cursor free: not aim mode (no center dot). */
  dragLooking = false
  /** Where the cursor was when a drag-to-look started (client pixels), while it lasts: drawn by the HUD. */
  dragCursor: { x: number; y: number } | null = null

  setAxes(sourceId: string, axes: InputAxes): void {
    this.sources.set(sourceId, axes)
  }

  clearSource(sourceId: string): void {
    this.sources.delete(sourceId)
  }

  addLook(yaw: number, pitch: number): void {
    if (this.suspended) return
    this.lookYaw += yaw
    this.lookPitch += pitch
  }

  /** Source `id` holds the look (a button or a finger down on the view) or lets it go. */
  holdLook(id: string, held: boolean): void {
    if (held) this.lookHolds.add(id)
    else this.lookHolds.delete(id)
  }

  addZoom(amount: number): void {
    if (this.suspended) return
    this.zoom += amount
  }

  triggerAction(action: InputAction): void {
    if (this.suspended) return
    for (const listener of this.actionListeners) listener(action)
  }

  /** Returns an unsubscribe function. */
  onAction(listener: ActionListener): () => void {
    this.actionListeners.add(listener)
    return () => this.actionListeners.delete(listener)
  }

  /** Merged axes of every source. Does not consume anything: safe to call from fixed physics steps. */
  readAxes(): InputAxes {
    if (this.suspended) return NEUTRAL_AXES
    let forward = 0
    let strafe = 0
    let vertical = 0
    let boost = false
    let use = false
    let winch = 0
    let ignition = false
    let crouch = false
    for (const a of this.sources.values()) {
      forward += a.forward
      strafe += a.strafe
      vertical += a.vertical
      boost ||= a.boost
      use ||= a.use
      winch += a.winch
      ignition ||= a.ignition
      crouch ||= a.crouch
    }
    return {
      forward: clamp(forward, -1, 1),
      strafe: clamp(strafe, -1, 1),
      vertical: clamp(vertical, -1, 1),
      boost,
      use,
      winch: clamp(winch, -1, 1),
      ignition,
      crouch,
    }
  }

  /** Merged axes plus the accumulated look delta, which is consumed. Call once per rendered frame. */
  consumeFrame(): InputFrame {
    const frame: InputFrame = { ...this.readAxes(), lookYaw: this.lookYaw, lookPitch: this.lookPitch, zoom: this.zoom, lookHeld: this.lookHolds.size > 0 }
    this.lookYaw = 0
    this.lookPitch = 0
    this.zoom = 0
    return frame
  }
}

export const inputManager = new InputManager()
