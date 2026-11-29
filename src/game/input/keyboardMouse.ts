import type { InputAction, InputManager } from './inputManager'

const SOURCE_ID = 'keyboard-mouse'
const MOUSE_SENSITIVITY = 0.0022

/**
 * Physical key codes (layout independent): KeyW/KeyA/KeyS/KeyD map to
 * Z/Q/S/D on AZERTY automatically.
 */
const BINDINGS = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  up: ['Space', 'KeyE'],
  down: ['KeyC', 'KeyQ'],
  boost: ['ShiftLeft', 'ShiftRight'],
} as const

type Action = keyof typeof BINDINGS

/** Toggle keys, fired once per press (key repeat ignored). KeyP / KeyL / KeyR are the same on AZERTY. */
const ACTION_KEYS: Partial<Record<string, InputAction>> = {
  KeyP: 'toggleHandbrake',
  KeyL: 'toggleLights',
  KeyR: 'resetVehicle',
  Tab: 'switchVehicle',
}

const isTypingTarget = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))

/**
 * Binds keyboard and pointer-locked mouse look to the input manager.
 * Clicking `lockTarget` captures the pointer, unless `canLock` says otherwise
 * (e.g. another camera needs the mouse). Returns a cleanup function.
 */
export const attachKeyboardMouse = (
  input: InputManager,
  lockTarget: HTMLElement,
  canLock: () => boolean = () => true,
): (() => void) => {
  const pressed = new Set<string>()
  const held = (action: Action): boolean => BINDINGS[action].some((code) => pressed.has(code))

  const publish = (): void => {
    input.setAxes(SOURCE_ID, {
      forward: Number(held('forward')) - Number(held('back')),
      strafe: Number(held('right')) - Number(held('left')),
      vertical: Number(held('up')) - Number(held('down')),
      boost: held('boost'),
    })
  }

  const onKeyDown = (e: KeyboardEvent): void => {
    if (isTypingTarget(e.target)) return
    // Tab would move the focus to the debug panel.
    if (e.code === 'Space' || e.code === 'Tab' || e.code.startsWith('Arrow')) e.preventDefault()
    const action = ACTION_KEYS[e.code]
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
    input.addLook(-e.movementX * MOUSE_SENSITIVITY, -e.movementY * MOUSE_SENSITIVITY)
  }
  const onClick = (e: MouseEvent): void => {
    if (e.button === 0 && canLock() && document.pointerLockElement !== lockTarget) {
      void lockTarget.requestPointerLock()
    }
  }

  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', onBlur)
  document.addEventListener('mousemove', onMouseMove)
  lockTarget.addEventListener('click', onClick)

  return () => {
    window.removeEventListener('keydown', onKeyDown)
    window.removeEventListener('keyup', onKeyUp)
    window.removeEventListener('blur', onBlur)
    document.removeEventListener('mousemove', onMouseMove)
    lockTarget.removeEventListener('click', onClick)
    input.clearSource(SOURCE_ID)
  }
}
