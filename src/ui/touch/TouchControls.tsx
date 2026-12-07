import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { inputManager, type InputAction } from '@/game/input'
import { hasWorkMode, slewControlOf, swingRingOf } from '@/game/vehicle'
import { useInteractStore } from '@/state/interactStore'
import { closeQuickMenu, openQuickMenu, useQuickMenuStore } from '@/state/quickMenuStore'
import { usePlayerStore } from '@/state/playerStore'
import { useVehicleStore, vehicleTelemetry } from '@/state/vehicleStore'
import { useWinchStore, winchMenuOpen } from '@/state/winchStore'
import { footIcon, zoneIcon } from '@/ui/hud/zoneIcon'
import './TouchControls.css'
import { vehicleSpecs } from '@/state/liveSpecs'

const SOURCE_ID = 'touch'
const ENGINE_POLL_MS = 150

/** Whether the driven vehicle's engine runs, polled: it changes inside the physics step. */
const useEngineRunning = (): boolean => {
  const [on, setOn] = useState(vehicleTelemetry.engineRunning)
  useEffect(() => {
    const id = window.setInterval(() => setOn(vehicleTelemetry.engineRunning), ENGINE_POLL_MS)
    return () => window.clearInterval(id)
  }, [])
  return on
}
const JOYSTICK_RADIUS = 50
const LOOK_SENSITIVITY = 0.005

/**
 * Left joystick to move (drive: Y throttle / brake, X steering), drag elsewhere to look.
 * Side buttons: ignition (held) / handbrake / get out / lights / view / upright / fly / switch vehicle / winch when driving,
 * get in / sprint / jump / crouch / lamp / fly on foot, get in / boost / altitude / lamp / land when flying; the quick menu in every mode.
 */
export const TouchControls = ({ mode }: { mode: 'drive' | 'walk' | 'fly' }) => {
  const handbrake = useVehicleStore((s) => s.vehicles[s.active].handbrake)
  const engineOn = useEngineRunning()
  const lights = useVehicleStore((s) => s.vehicles[s.active].lights)
  const cockpit = usePlayerStore((s) => s.vehicleView === 'cockpit')
  const nearby = usePlayerStore((s) => s.nearby !== null)
  const footTarget = usePlayerStore((s) => s.target?.kind ?? null)
  const crouched = usePlayerStore((s) => s.crouched)
  const lamp = usePlayerStore((s) => s.held === 'lamp')
  const zonePrompt = useInteractStore((s) => s.prompt)
  const zone = zonePrompt !== null
  const usable = useInteractStore((s) => s.usable)
  const working = useVehicleStore((s) => hasWorkMode(vehicleSpecs[s.active]))
  const turret = useVehicleStore((s) => {
    const ring = swingRingOf(vehicleSpecs[s.active])
    return ring !== null && slewControlOf(ring) === 'camera'
  })
  const workMode = useVehicleStore((s) => s.vehicles[s.active].workMode)
  const hasWinch = useVehicleStore((s) => !!vehicleSpecs[s.active].winches?.length)
  const winchOn = useWinchStore(winchMenuOpen)
  const quickOpen = useQuickMenuStore((s) => s.open)
  const axes = useRef({ forward: 0, strafe: 0, vertical: 0, boost: false, use: false, winch: 0, ignition: false, crouch: false })
  const joyOrigin = useRef<{ x: number; y: number; id: number } | null>(null)
  const lookPointer = useRef<{ x: number; y: number; id: number } | null>(null)
  /** Second finger on the look area: pinching zooms the camera. */
  const pinch = useRef<{ x: number; y: number; id: number; distance: number } | null>(null)
  const [knob, setKnob] = useState({ x: 0, y: 0 })
  const [boost, setBoost] = useState(false)

  const publish = (): void => inputManager.setAxes(SOURCE_ID, { ...axes.current })
  useEffect(() => () => inputManager.clearSource(SOURCE_ID), [])
  // The use button goes away with the target under a finger: let go of the key, or the next press is missed.
  useEffect(() => {
    if (footTarget || !axes.current.use || mode === 'drive') return
    axes.current.use = false
    publish()
  }, [footTarget, mode])

  const onJoyDown = (e: PointerEvent<HTMLDivElement>): void => {
    const rect = e.currentTarget.getBoundingClientRect()
    joyOrigin.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, id: e.pointerId }
    e.currentTarget.setPointerCapture(e.pointerId)
    onJoyMove(e)
  }
  const onJoyMove = (e: PointerEvent<HTMLDivElement>): void => {
    const o = joyOrigin.current
    if (!o || o.id !== e.pointerId) return
    let dx = e.clientX - o.x
    let dy = e.clientY - o.y
    const len = Math.hypot(dx, dy)
    if (len > JOYSTICK_RADIUS) {
      dx = (dx / len) * JOYSTICK_RADIUS
      dy = (dy / len) * JOYSTICK_RADIUS
    }
    setKnob({ x: dx, y: dy })
    axes.current.strafe = dx / JOYSTICK_RADIUS
    axes.current.forward = -dy / JOYSTICK_RADIUS
    publish()
  }
  const onJoyUp = (): void => {
    joyOrigin.current = null
    setKnob({ x: 0, y: 0 })
    axes.current.strafe = 0
    axes.current.forward = 0
    publish()
  }

  const onLookDown = (e: PointerEvent<HTMLDivElement>): void => {
    const p = lookPointer.current
    if (p && !pinch.current) pinch.current = { x: e.clientX, y: e.clientY, id: e.pointerId, distance: Math.hypot(e.clientX - p.x, e.clientY - p.y) }
    else if (!p) lookPointer.current = { x: e.clientX, y: e.clientY, id: e.pointerId }
    // A finger on the view steers the camera: no recentering while it stays.
    inputManager.holdLook('touch-look', true)
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onLookMove = (e: PointerEvent<HTMLDivElement>): void => {
    const p = lookPointer.current
    const q = pinch.current
    if (!p) return
    const moved = p.id === e.pointerId ? p : q?.id === e.pointerId ? q : null
    if (!moved) return
    if (!q) inputManager.addLook(-(e.clientX - p.x) * LOOK_SENSITIVITY, -(e.clientY - p.y) * LOOK_SENSITIVITY)
    moved.x = e.clientX
    moved.y = e.clientY
    if (!q) return
    // Fingers apart: closer in (the zoom is a log distance factor).
    const distance = Math.hypot(q.x - p.x, q.y - p.y)
    if (q.distance > 0 && distance > 0) inputManager.addZoom(-Math.log(distance / q.distance))
    q.distance = distance
  }
  const onLookUp = (e: PointerEvent<HTMLDivElement>): void => {
    if (pinch.current?.id === e.pointerId) pinch.current = null
    else if (lookPointer.current?.id === e.pointerId) {
      // The second finger, if any, goes on looking alone.
      const q = pinch.current
      lookPointer.current = q ? { x: q.x, y: q.y, id: q.id } : null
      pinch.current = null
    }
    if (!lookPointer.current) inputManager.holdLook('touch-look', false)
  }

  const setVertical = (v: number) => (): void => {
    axes.current.vertical = v
    publish()
  }
  const setIgnition = (on: boolean) => (): void => {
    axes.current.ignition = on
    publish()
  }
  const setUse = (on: boolean) => (): void => {
    axes.current.use = on
    publish()
  }
  const setCrouch = (on: boolean) => (): void => {
    axes.current.crouch = on
    publish()
  }
  const trigger = (action: InputAction) => (): void => inputManager.triggerAction(action)
  const toggleBoost = (): void => {
    axes.current.boost = !axes.current.boost
    setBoost(axes.current.boost)
    publish()
  }

  return (
    <div className="touch-controls">
      <div
        className="touch-look"
        onPointerDown={onLookDown}
        onPointerMove={onLookMove}
        onPointerUp={onLookUp}
        onPointerCancel={onLookUp}
      />
      <div
        className="touch-joystick"
        onPointerDown={onJoyDown}
        onPointerMove={onJoyMove}
        onPointerUp={onJoyUp}
        onPointerCancel={onJoyUp}
      >
        <div className="touch-joystick__knob" style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
      </div>
      {mode === 'drive' && (
        // Held like the I key: cranks until the engine starts; a tap while it runs stops it.
        <button
          className={`touch-btn touch-btn--ignition ${engineOn ? 'is-active' : ''}`}
          onPointerDown={setIgnition(true)}
          onPointerUp={setIgnition(false)}
          onPointerCancel={setIgnition(false)}
          onPointerLeave={setIgnition(false)}
        >
          🔑
        </button>
      )}
      {mode === 'drive' && zone && (
        // Held like the E key: the zone in reach is used as long as the finger stays down.
        <button
          className={`touch-btn touch-btn--use ${usable ? 'is-active' : ''}`}
          disabled={!usable}
          onPointerDown={setUse(true)}
          onPointerUp={setUse(false)}
          onPointerCancel={setUse(false)}
          onPointerLeave={setUse(false)}
        >
          {zoneIcon(zonePrompt)}
        </button>
      )}
      {mode === 'drive' && (
        <div className="touch-buttons touch-buttons--grid">
          <button className={`touch-btn ${handbrake ? 'is-active' : ''}`} onPointerDown={trigger('toggleHandbrake')}>
            P
          </button>
          <button className="touch-btn" onPointerDown={trigger('interact')}>
            🚶
          </button>
          <button className={`touch-btn ${lights ? 'is-active' : ''}`} onPointerDown={trigger('toggleLights')}>
            💡
          </button>
          <button className={`touch-btn ${cockpit ? 'is-active' : ''}`} onPointerDown={trigger('toggleView')}>
            👁
          </button>
          {/* Work mode: the steering arrows swing the house, the pedals tip the bed. A turret: locks it (it follows the camera). */}
          {working && (
            <button className={`touch-btn ${workMode ? 'is-active' : ''}`} onPointerDown={trigger('toggleWorkMode')}>
              {turret ? '🔒' : '🏗'}
            </button>
          )}
          <button className="touch-btn" onPointerDown={trigger('resetVehicle')}>
            ↺
          </button>
          <button className="touch-btn" onPointerDown={trigger('toggleFly')}>
            ✈
          </button>
          {/* Right to left grid: next vehicle on the right, previous on the left. */}
          <button className="touch-btn" onPointerDown={trigger('switchVehicle')}>
            ⇉
          </button>
          <button className="touch-btn" onPointerDown={trigger('previousVehicle')}>
            ⇇
          </button>
          {hasWinch && (
            <button className={`touch-btn ${winchOn ? 'is-active' : ''}`} onPointerDown={trigger('toggleWinch')}>
              ⚓
            </button>
          )}
        </div>
      )}
      <button
        className={`touch-btn touch-btn--quick ${quickOpen ? 'is-active' : ''}`}
        aria-label="quick"
        onPointerDown={() => (quickOpen ? closeQuickMenu(false) : openQuickMenu())}
      >
        ☰
      </button>
      {mode !== 'drive' && footTarget && (
        // Like the E key: a door opens or closes, or the walker takes the wheel, once per press.
        <button
          className="touch-btn touch-btn--use is-active"
          onPointerDown={setUse(true)}
          onPointerUp={setUse(false)}
          onPointerCancel={setUse(false)}
          onPointerLeave={setUse(false)}
        >
          {footIcon(footTarget)}
        </button>
      )}
      {mode === 'walk' && (
        <div className="touch-buttons">
          <button className={`touch-btn ${nearby ? 'is-active' : ''}`} disabled={!nearby} onPointerDown={trigger('interact')}>
            🚙
          </button>
          <button className={`touch-btn ${boost ? 'is-active' : ''}`} onPointerDown={toggleBoost}>
            ⚡
          </button>
          <button className="touch-btn" onPointerDown={setVertical(1)} onPointerUp={setVertical(0)} onPointerCancel={setVertical(0)}>
            ▲
          </button>
          <button
            className={`touch-btn ${crouched ? 'is-active' : ''}`}
            onPointerDown={setCrouch(true)}
            onPointerUp={setCrouch(false)}
            onPointerCancel={setCrouch(false)}
            onPointerLeave={setCrouch(false)}
          >
            🧎
          </button>
          <button className={`touch-btn ${lamp ? 'is-active' : ''}`} onPointerDown={trigger('toggleLights')}>
            🔦
          </button>
          <button className="touch-btn" onPointerDown={trigger('toggleFly')}>
            ✈
          </button>
        </div>
      )}
      {mode === 'fly' && (
        <div className="touch-buttons">
          {nearby && (
            <button className="touch-btn is-active" onPointerDown={trigger('interact')}>
              🚙
            </button>
          )}
          <button className={`touch-btn ${boost ? 'is-active' : ''}`} onPointerDown={toggleBoost}>
            ⚡
          </button>
          <button className="touch-btn" onPointerDown={setVertical(1)} onPointerUp={setVertical(0)} onPointerCancel={setVertical(0)}>
            ▲
          </button>
          <button className="touch-btn" onPointerDown={setVertical(-1)} onPointerUp={setVertical(0)} onPointerCancel={setVertical(0)}>
            ▼
          </button>
          <button className={`touch-btn ${lamp ? 'is-active' : ''}`} onPointerDown={trigger('toggleLights')}>
            🔦
          </button>
          <button className="touch-btn is-active" onPointerDown={trigger('toggleFly')}>
            ✈
          </button>
        </div>
      )}
    </div>
  )
}
