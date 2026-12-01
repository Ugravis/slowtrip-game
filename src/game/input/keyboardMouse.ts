import type { InputAction, InputManager } from './inputManager'

const SOURCE_ID = 'keyboard-mouse'
const MOUSE_SENSITIVITY = 0.0022
/** Drag-to-look (vehicle views) turns faster: one drag should swing the camera well around. */
const DRAG_SENSITIVITY = 0.005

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
  // KeyQ (A on AZERTY) also gets in and out: flying ignores that, walking and driving ignore this.
  down: ['KeyC', 'KeyQ'],
  boost: ['ShiftLeft', 'ShiftRight'],
  use: ['KeyE'],
  // Same keys on AZERTY.
  winchIn: ['KeyY'],
  winchOut: ['KeyH'],
  // C for "contact", same key on AZERTY; free while driving (only flying reads it, as down).
  ignition: ['KeyC'],
} as const

type Action = keyof typeof BINDINGS

/** Toggle keys, fired once per press (key repeat ignored). KeyP / KeyL / KeyR / KeyF / KeyV / KeyT are the same on AZERTY; KeyQ is A there. */
const ACTION_KEYS: Partial<Record<string, InputAction>> = {
  KeyP: 'toggleHandbrake',
  KeyL: 'toggleLights',
  KeyR: 'resetVehicle',
  Tab: 'switchVehicle',
  KeyQ: 'interact',
  KeyF: 'toggleFly',
  KeyV: 'toggleView',
  KeyT: 'toggleWinch',
}

/**
 * How the mouse looks around. lock: a click captures the pointer (first person, fly).
 * drag: the cursor stays free; holding the left button locks the pointer while it looks around
 * (no screen edge) and pins a stand-in arrow where the cursor was, releasing it frees the cursor (vehicle views).
 * none: the mouse belongs to someone else (map orbit controls).
 */
export type PointerMode = 'lock' | 'drag' | 'none'

const isTypingTarget = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))

/** Default arrow cursor, tip at (1, 1): the locked pointer is hidden by the browser. */
const ARROW_SVG =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='21' viewBox='0 0 14 21'%3E%3Cpath d='M1 1v16l4-4 3 7 2.5-1-3-7H13z' fill='%23000' stroke='%23fff' stroke-width='1.2' stroke-linejoin='round'/%3E%3C/svg%3E"

/** Fixed arrow shown in place of the real cursor while a drag holds the pointer lock. */
const createStandInCursor = (): { show: (x: number, y: number) => void; hide: () => void; dispose: () => void } => {
  const el = document.createElement('div')
  Object.assign(el.style, {
    position: 'fixed',
    width: '14px',
    height: '21px',
    margin: '-1px 0 0 -1px',
    background: `url("${ARROW_SVG}") no-repeat`,
    pointerEvents: 'none',
    zIndex: '2147483647',
    display: 'none',
  })
  document.body.appendChild(el)
  return {
    show: (x, y) => {
      el.style.left = `${x}px`
      el.style.top = `${y}px`
      el.style.display = 'block'
    },
    hide: () => void (el.style.display = 'none'),
    dispose: () => el.remove(),
  }
}

/**
 * Binds keyboard and mouse look to the input manager. `pointerMode` is read on
 * every mouse event: a click on `lockTarget` captures the pointer in lock mode,
 * a left-button drag on it looks around in drag mode. Returns a cleanup function.
 */
export const attachKeyboardMouse = (
  input: InputManager,
  lockTarget: HTMLElement,
  pointerMode: () => PointerMode = () => 'lock',
): (() => void) => {
  const pressed = new Set<string>()
  let dragging = false
  const standIn = createStandInCursor()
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
    // Tab would move the focus to the debug panel.
    if (e.code === 'Space' || e.code === 'Tab' || e.code.startsWith('Arrow')) e.preventDefault()
    const action = e.shiftKey && e.code === 'Tab' ? 'previousVehicle' : e.shiftKey && e.code === 'KeyT' ? 'cycleWinch' : ACTION_KEYS[e.code]
    if (action && !e.repeat) input.triggerAction(action)
    pressed.add(e.code)
    publish()
  }
  const onKeyUp = (e: KeyboardEvent): void => {
    pressed.delete(e.code)
    publish()
  }
  const onBlur = (): void => {
    pressed.clear()
    publish()
  }
  const onMouseMove = (e: MouseEvent): void => {
    if (document.pointerLockElement !== lockTarget) return
    const k = dragging ? DRAG_SENSITIVITY : MOUSE_SENSITIVITY
    input.addLook(-e.movementX * k, -e.movementY * k)
  }
  const onClick = (e: MouseEvent): void => {
    if (e.button === 0 && pointerMode() === 'lock' && document.pointerLockElement !== lockTarget) {
      void lockTarget.requestPointerLock()
    }
  }
  const onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 || e.pointerType === 'touch' || pointerMode() !== 'drag') return
    dragging = true
    standIn.show(e.clientX, e.clientY)
    Promise.resolve(lockTarget.requestPointerLock()).catch(() => standIn.hide())
  }
  const onPointerUp = (): void => {
    if (!dragging) return
    dragging = false
    standIn.hide()
    if (document.pointerLockElement === lockTarget && pointerMode() === 'drag') document.exitPointerLock()
  }
  // Esc ends the lock mid-drag: the real cursor is back.
  const onLockChange = (): void => {
    if (document.pointerLockElement !== lockTarget) standIn.hide()
  }

  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', onBlur)
  document.addEventListener('mousemove', onMouseMove)
  lockTarget.addEventListener('click', onClick)
  lockTarget.addEventListener('pointerdown', onPointerDown)
  document.addEventListener('pointerlockchange', onLockChange)
  lockTarget.addEventListener('pointerup', onPointerUp)
  lockTarget.addEventListener('pointercancel', onPointerUp)

  return () => {
    window.removeEventListener('keydown', onKeyDown)
    window.removeEventListener('keyup', onKeyUp)
    window.removeEventListener('blur', onBlur)
    document.removeEventListener('mousemove', onMouseMove)
    lockTarget.removeEventListener('click', onClick)
    lockTarget.removeEventListener('pointerdown', onPointerDown)
    document.removeEventListener('pointerlockchange', onLockChange)
    standIn.dispose()
    lockTarget.removeEventListener('pointerup', onPointerUp)
    lockTarget.removeEventListener('pointercancel', onPointerUp)
    input.clearSource(SOURCE_ID)
  }
}
