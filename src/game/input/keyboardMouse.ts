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
  // C also gets out of the vehicle, Q (A on AZERTY) toggles work mode: only flying reads them as down.
  down: ['KeyC', 'KeyQ'],
  // Held on foot.
  crouch: ['KeyC'],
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
  // A on AZERTY.
  KeyQ: 'toggleWorkMode',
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
      crouch: held('crouch'),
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
    input.holdLook(SOURCE_ID, false)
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
   * Left button down on the scene with the cursor free: the mouse is held at once (`held`), so the cursor
   * stays exactly where the press was. Let go without moving, a click: the mouse stays captured (aim mode).
   * Dragged: the camera turns, a stand-in arrow marks the cursor, and the release lets the mouse go, the
   * cursor back where it was. While it is unclear (`dragLooking`) the HUD shows no center dot. If the
   * browser refuses the lock (just after Esc), the cursor hides during the drag and a click retries.
   */
  type Drag = { x: number; y: number; travel: number; moved: boolean; held: boolean; pending: boolean; click?: boolean }
  let drag: Drag | null = null
  const setCursor = (): void => {
    lockTarget.style.cursor = soft || drag?.moved ? 'none' : ''
  }
  const showDragCursor = (at: { x: number; y: number } | null): void => {
    input.dragCursor = at
    document.dispatchEvent(new Event(DRAG_CURSOR_EVENT))
  }
  const setDragLooking = (on: boolean): void => {
    if (input.dragLooking === on) return
    input.dragLooking = on
    // The HUD's lock state changes with it: see `usePointerLocked`.
    document.dispatchEvent(new Event(SOFT_LOCK_EVENT))
  }
  const onLockChange = (): void => {
    if (!document.pointerLockElement && !drag) setDragLooking(false)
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
    if (drag) {
      // Held, the cursor's position stays where the lock took it: travel is summed from the raw moves.
      drag.travel += Math.hypot(e.movementX, e.movementY)
      if (!drag.moved && drag.travel > CLICK_SLOP) {
        drag.moved = true
        setCursor()
      }
      if (!drag.moved) return
      // Where the real cursor will show again: the lock's position (frozen while held), else the press.
      showDragCursor(drag.held ? { x: e.clientX, y: e.clientY } : { x: drag.x, y: drag.y })
      return input.addLook(-e.movementX * DRAG_SENSITIVITY, -e.movementY * DRAG_SENSITIVITY)
    }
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
    const d: Drag = { x: e.clientX, y: e.clientY, travel: 0, moved: false, held: false, pending: true }
    drag = d
    setDragLooking(true)
    Promise.resolve(lockTarget.requestPointerLock()).then(
      () => {
        d.pending = false
        everLocked = true
        // Held: the real cursor hides at once, the stand-in shows where it was.
        if (drag === d) {
          d.held = true
          showDragCursor({ x: d.x, y: d.y })
        }
        // Came after the release: a click keeps it (aim mode), a drag lets it go.
        else if (d.click) setDragLooking(false)
        else {
          setDragLooking(true)
          document.exitPointerLock()
        }
      },
      () => {
        d.pending = false
        // Refused (just after Esc) and already let go as a click: retried, see `lock`.
        if (drag !== d && d.click && pointerMode() === 'lock') lock(performance.now())
      },
    )
  }
  const onPointerUp = (e: PointerEvent): void => {
    if (e.button !== 0 || !drag) return
    const d = drag
    drag = null
    d.click = !d.moved
    setCursor()
    showDragCursor(null)
    const held = document.pointerLockElement === lockTarget
    // A click: the scene keeps the mouse (or takes it, if the browser refused it on the press).
    if (d.click) {
      setDragLooking(false)
      // Still asked for: its answer decides (see the press).
      if (!held && !d.pending && pointerMode() === 'lock') lock(performance.now())
      return
    }
    // The end of a drag: the mouse held for it goes back.
    if (held) document.exitPointerLock()
    else setDragLooking(false)
  }
  // A button held on the scene (dragging, or aiming with the mouse captured): the player is steering the
  // camera, it must not swing back on its own meanwhile.
  const onButtons = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') return
    input.holdLook(SOURCE_ID, e.buttons !== 0 && (drag !== null || document.pointerLockElement === lockTarget))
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
  window.addEventListener('pointerdown', onButtons)
  window.addEventListener('pointerup', onButtons)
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
    window.removeEventListener('pointerdown', onButtons)
    window.removeEventListener('pointerup', onButtons)
    input.holdLook(SOURCE_ID, false)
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
