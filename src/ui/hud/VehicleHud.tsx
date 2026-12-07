import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { NEUTRAL_AXES, inputManager } from '@/game/input'
import { totalMass } from '@/game/vehicle'
import { useNames } from '@/ui/useNames'
import { useT } from '@/i18n'
import { useCargoStore, vehicleCargo } from '@/state/cargoStore'
import { trailerLoad, useTrailerStore } from '@/state/trailerStore'
import { useVehicleStore, vehicleTelemetry } from '@/state/vehicleStore'
import './VehicleHud.css'
import { trailerSpecs, vehicleSpecs } from '@/state/liveSpecs'

const POLL_MS = 100
const MS_TO_KMH = 3.6

/** Total weight, unsprung parts included: tonnes with one decimal, kilograms under a tonne. */
export const formatWeight = (kg: number): string => (kg < 1000 ? `${Math.round(kg)} kg` : `${(kg / 1000).toFixed(1)} t`)

const SOURCE_ID = 'vehicle-hud'

type Hint = 'engine' | 'handbrake' | null

/** Ignition held from the engine tag, like the I key. */
const setIgnition = (on: boolean) => (): void => inputManager.setAxes(SOURCE_ID, { ...NEUTRAL_AXES, ignition: on })

/** Keeps the keys for driving: a clicked tag must not take the focus. */
const noFocus = (e: PointerEvent): void => e.preventDefault()

/**
 * Active vehicle, its weight, speed, engine, parking brake and lights, in the bottom row; each toggle is a button.
 * Above it, the key to press when the pedal is held against a stopped engine or the parking brake.
 * Speed is polled to keep React out of the frame loop.
 */
export const VehicleHud = ({ touch }: { touch: boolean }) => {
  const t = useT()
  const names = useNames()
  const active = useVehicleStore((s) => s.active)
  const handbrake = useVehicleStore((s) => s.vehicles[s.active].handbrake)
  const lights = useVehicleStore((s) => s.vehicles[s.active].lights)
  // The weight counts the load: re-read when it changes.
  useCargoStore((s) => s.revision)
  const coupled = useTrailerStore((s) => s.coupled)
  const { toggleHandbrake, toggleLights } = useVehicleStore.getState()
  const engineRef = useRef<HTMLButtonElement>(null)
  const speedRef = useRef<HTMLSpanElement>(null)
  const hudRef = useRef<HTMLDivElement>(null)
  const [hint, setHint] = useState<Hint>(null)

  useEffect(() => {
    const id = window.setInterval(() => {
      if (speedRef.current) speedRef.current.textContent = String(Math.round(Math.abs(vehicleTelemetry.speed) * MS_TO_KMH))
      hudRef.current?.classList.toggle('is-blocked', vehicleTelemetry.blockedByHandbrake)
      engineRef.current?.classList.toggle('is-on', vehicleTelemetry.engineRunning)
      engineRef.current?.classList.toggle('is-blocked', vehicleTelemetry.blockedByEngine)
      // The engine first: the brake comes off once it runs.
      setHint(vehicleTelemetry.blockedByEngine ? 'engine' : vehicleTelemetry.blockedByHandbrake ? 'handbrake' : null)
    }, POLL_MS)
    return () => {
      window.clearInterval(id)
      inputManager.clearSource(SOURCE_ID)
    }
  }, [])

  const tag = (on: boolean, extra = '') => `vehicle-hud__tag ${extra} ${on ? 'is-on' : ''}`

  return (
    <div className="vehicle-hud" ref={hudRef}>
      {hint && (
        <div className="vehicle-hud__hint">
          <kbd>{hint === 'engine' ? (touch ? '🔑' : 'I') : 'P'}</kbd> {t(`hint.${hint}`)}
        </div>
      )}
      <span className="vehicle-hud__name">{names.vehicle(active)}</span>
      <span className="vehicle-hud__weight" title={t('hud.totalWeight')}>
        {formatWeight(totalMass(vehicleSpecs[active]) + vehicleCargo[active].mass)}
      </span>
      {coupled && (
        <span className="vehicle-hud__weight vehicle-hud__train" title={t('hud.trainWeight')}>
          {t('hud.withTrailer', {
            weight: formatWeight(totalMass(vehicleSpecs[active]) + vehicleCargo[active].mass + trailerSpecs[coupled].mass + trailerLoad(coupled)),
          })}
        </span>
      )}
      <span className="vehicle-hud__speed">
        <span ref={speedRef}>0</span> km/h
      </span>
      {/* Held like the I key: cranks until the engine starts; a click while it runs stops it. */}
      <button
        ref={engineRef}
        className="vehicle-hud__tag vehicle-hud__engine"
        title={t('hud.engine')}
        onPointerDown={(e) => {
          noFocus(e)
          setIgnition(true)()
        }}
        onPointerUp={setIgnition(false)}
        onPointerCancel={setIgnition(false)}
        onPointerLeave={setIgnition(false)}
      >
        ⏻
      </button>
      <button className={tag(handbrake, 'vehicle-hud__brake')} title={t('hud.handbrake')} onPointerDown={noFocus} onClick={toggleHandbrake}>
        P
      </button>
      <button className={tag(lights, 'vehicle-hud__lights')} title={t('hud.lights')} onPointerDown={noFocus} onClick={toggleLights}>
        L
      </button>
    </div>
  )
}
