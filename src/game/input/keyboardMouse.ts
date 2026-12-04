import type { InputAction, InputManager } from './inputManager'

const SOURCE_ID = 'keyboard-mouse'
const MOUSE_SENSITIVITY = 0.0022
/** Drag-to-look with the cursor free turns faster: one drag should swing the camera well around. */
const DRAG_SENSITIVITY = 0.005
/** A press that moves less than this before release is a click (takes the mouse), else a drag, in pixels. */
const CLICK_SLOP = 4
/** Wheel to camera zoom: one notch (~100 px of deltaY) changes the distance by ~10 %. */
const WHEEL_ZOOM = 0.001
/** Line and page wheel deltas (Firefox), in pixels. */
const WHEEL_LINE = 16
const WHEEL_PAGE = 400
/**
 * Chromium refuses a new lock for 1.25 s after Esc ended the last one, even on a click. The request is
 * retried meanwhile, while the click still counts as a user gesture (5 s), and the scene behaves as if
 * it had the mouse already (see `soft`).
 */
const LOCK_RETRY_MS = 100
const LOCK_RETRY_FOR_MS = 2500
/** Fired on `document` when the soft lock starts or ends (see `soft`). */
export const SOFT_LOCK_EVENT = 'softlockchange'
/** Fired on `document` when a drag-to-look starts or ends: the HUD draws a stand-in cursor at `dragCursor`. */
export const DRAG_CURSOR_EVENT = 'dragcursorchange'

/**
 * Physical key codes (layout independent): KeyW/KeyA/KeyS/KeyD map to
 * Z/Q/S/D on AZERTY automatically, KeyQ to A.
 */
const BINDINGS = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  up: ['Space'],
  // C also gets out of the vehicle: only flying reads it as down.
  down: ['KeyC', 'KeyQ'],
  boost: ['ShiftLeft', 'ShiftRight'],
  // On foot, also gets in the vehicle in reach.
  use: ['KeyE'],
  // Same keys on AZERTY.
  winchIn: ['KeyY'],
  winchOut: ['KeyH'],
  // I for "ignition", same key on AZERTY.
  ignition: ['KeyI'],
} as const

type Action = keyof typeof BINDINGS

/** Toggle keys, fired once per press (key repeat ignored). KeyP / KeyL / KeyR / KeyF / KeyV / KeyT / KeyX / KeyC are the same on AZERTY. */
const ACTION_KEYS: Partial<Record<string, InputAction>> = {
  KeyP: 'toggleHandbrake',
  KeyL: 'toggleLights',
  KeyR: 'resetVehicle',
  Tab: 'switchVehicle',
  KeyC: 'getOut',
  KeyF: 'toggleFly',
  KeyV: 'toggleView',
  KeyT: 'toggleWinch',
  KeyX: 'quickMenuOpen',
}

/** Held, shows the quick menu; let go, runs the hovered option. Same key on AZERTY. */
const QUICK_MENU_KEY = 'KeyX'

/**
 * How the mouse looks around. lock: the scene holds the mouse, which turns the camera; once the cursor is
 * free (Esc, or the winch picking an anchor), a drag on the scene still turns the camera and a click takes
 * the mouse back, unless something on the scene claimed it first (an anchor: `stopImmediatePropagation`
 * on a capturing pointerdown). none: the mouse belongs to someone else (map orbit controls).
 */
export type PointerMode = 'lock' | 'none'

const isTypingTarget = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))

/**
 * Binds keyboard and mouse look to the input manager. `pointerMode` is read on every mouse event: a click
 * on `lockTarget` captures the pointer in lock mode, a drag on it looks around while the cursor is free,
 * the wheel over it zooms the camera. Until the mouse was first captured, the first key press captures it
 * (a key press is the user gesture the browser asks for). X held shows the quick menu (see
 * `InputManager.pointerSink`). Returns a cleanup function.
 */
export const attachKeyboardMouse = (
  input: InputManager,
  lockTarget: HTMLElement,
  pointerMode: () => PointerMode = () => 'lock',
): (() => void) => {
  const pressed = new Set<string>()
  const held = (action: Action): boolean => BINDINGS[action].some((code) => pressed.has(code))

  const publish = (): void => {
    input.setAxes(SOURCE_ID, {
      forward: Number(held('forward')) - Number(held('back')),
      strafe: Number(held('right')) - Number(held('left')),
      vertical: Number(held('up')) - Number(held('down')),
      boost: held('boost'),
      use: held('use'),
      winch: Number(held('winchIn')) - Number(held('winchOut')),
      ignition: held('ignition'),
    })
  }

  const onKeyDown = (e: KeyboardEvent): void => {
    if (isTypingTarget(e.target)) return
    // The game starts: the first key takes the mouse.
    if (!everLocked && e.code !== 'Escape' && !input.lockBlocked) lock(performance.now())
    // Esc while the lock is still being retried: the player wants the cursor.
    if (e.code === 'Escape' && soft) {
      window.clearTimeout(retry)
      setSoft(false)
    }
    // Tab would move the focus to the debug panel.
    if (e.code === 'Space' || e.code === 'Tab' || e.code.startsWith('Arrow')) e.preventDefault()
    const action = e.shiftKey && e.code === 'Tab' ? 'previousVehicle' : e.shiftKey && e.code === 'KeyT' ? 'cycleWinch' : ACTION_KEYS[e.code]
    if (action && !e.repeat) input.triggerAction(action)
    pressed.add(e.code)
    publish()
  }
  const onKeyUp = (e: KeyboardEvent): void => {
    if (e.code === QUICK_MENU_KEY && pressed.has(e.code)) input.triggerAction('quickMenuClose')
    pressed.delete(e.code)
    publish()
  }
  const onBlur = (): void => {
    if (drag?.moved) showDragCursor(null)
    drag = null
    setCursor()
    if (pressed.has(QUICK_MENU_KEY)) input.triggerAction('quickMenuClose')
    pressed.clear()
    publish()
  }
  /**
   * Refused lock still being retried: the cursor is hidden over the scene and the mouse already turns the
   * camera (the cursor moves under it, but not for long), so the click takes the mouse back at once.
   */
  let soft = false
  /**
   * Left button down on the scene with the cursor free: a click takes the mouse, a drag looks around. The
   * drag holds the mouse while it lasts (`dragLooking`), so the cursor stays where the press was, and lets
   * it go on release; if the browser refuses, the cursor just hides meanwhile.
   */
  let drag: { x: number; y: number; moved: boolean } | null = null
  const setCursor = (): void => {
    lockTarget.style.cursor = soft || drag?.moved ? 'none' : ''
  }
  const showDragCursor = (at: { x: number; y: number } | null): void => {
    input.dragCursor = at
    document.dispatchEvent(new Event(DRAG_CURSOR_EVENT))
  }
  const startDragLook = (d: { x: number; y: number; moved: boolean }): void => {
    d.moved = true
    input.dragLooking = true
    setCursor()
    // The real cursor is hidden by the lock: a stand-in stays where the press was.
    showDragCursor({ x: d.x, y: d.y })
    Promise.resolve(lockTarget.requestPointerLock()).then(
      () => {
        // Released before the lock came: let it go at once.
        if (drag) return
        input.dragLooking = true
        document.exitPointerLock()
      },
      () => undefined,
    )
  }
  const onLockChange = (): void => {
    if (!document.pointerLockElement && !drag) input.dragLooking = false
  }
  const setSoft = (on: boolean): void => {
    if (soft === on) return
    soft = on
    input.softLocked = on
    setCursor()
    // Same as a real lock for the HUD (the center dot shows at once): see `usePointerLocked`.
    document.dispatchEvent(new Event(SOFT_LOCK_EVENT))
  }
  const onMouseMove = (e: MouseEvent): void => {
    if (drag && !drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > CLICK_SLOP) startDragLook(drag)
    if (drag?.moved) return input.addLook(-e.movementX * DRAG_SENSITIVITY, -e.movementY * DRAG_SENSITIVITY)
    if (document.pointerLockElement !== lockTarget && !soft) return
    if (input.pointerSink) input.pointerSink(e.movementX, e.movementY)
    else input.addLook(-e.movementX * MOUSE_SENSITIVITY, -e.movementY * MOUSE_SENSITIVITY)
  }
  let retry = 0
  let everLocked = false
  const lock = (since: number): void => {
    window.clearTimeout(retry)
    if (document.pointerLockElement === lockTarget || pointerMode() !== 'lock') return setSoft(false)
    Promise.resolve(lockTarget.requestPointerLock()).then(
      () => {
        everLocked = true
        setSoft(false)
      },
      () => {
        const going = performance.now() - since < LOCK_RETRY_FOR_MS
        setSoft(going)
        if (going) retry = window.setTimeout(() => lock(since), LOCK_RETRY_MS)
      },
    )
  }
  const onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 || e.pointerType === 'touch' || pointerMode() === 'none' || document.pointerLockElement === lockTarget || soft) return
    drag = { x: e.clientX, y: e.clientY, moved: false }
  }
  // Released without moving: a click, the scene takes the mouse back.
  const onPointerUp = (e: PointerEvent): void => {
    if (e.button !== 0 || !drag) return
    const click = !drag.moved
    drag = null
    setCursor()
    if (!click) showDragCursor(null)
    if (click && pointerMode() === 'lock') return lock(performance.now())
    // The end of a drag: the mouse held for it goes back.
    if (document.pointerLockElement === lockTarget) document.exitPointerLock()
    else input.dragLooking = false
  }
  const onWheel = (e: WheelEvent): void => {
    if (pointerMode() === 'none') return
    const unit = e.deltaMode === 1 ? WHEEL_LINE : e.deltaMode === 2 ? WHEEL_PAGE : 1
    input.addZoom(e.deltaY * unit * WHEEL_ZOOM)
  }

  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', onBlur)
  document.addEventListener('mousemove', onMouseMove)
  lockTarget.addEventListener('pointerdown', onPointerDown)
  window.addEventListener('pointerup', onPointerUp)
  document.addEventListener('pointerlockchange', onLockChange)
  input.lockPointer = () => lock(performance.now())
  lockTarget.addEventListener('wheel', onWheel, { passive: true })

  return () => {
    window.removeEventListener('keydown', onKeyDown)
    window.removeEventListener('keyup', onKeyUp)
    window.removeEventListener('blur', onBlur)
    document.removeEventListener('mousemove', onMouseMove)
    lockTarget.removeEventListener('pointerdown', onPointerDown)
    window.removeEventListener('pointerup', onPointerUp)
    document.removeEventListener('pointerlockchange', onLockChange)
    input.dragLooking = false
    if (input.dragCursor) showDragCursor(null)
    window.clearTimeout(retry)
    setSoft(false)
    input.lockPointer = null
    lockTarget.removeEventListener('wheel', onWheel)
    input.clearSource(SOURCE_ID)
  }
}
