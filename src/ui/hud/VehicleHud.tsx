import { useEffect, useRef } from 'react'
import { VEHICLES, totalMass } from '@/game/vehicle'
import { useT } from '@/i18n'
import { useVehicleStore, vehicleTelemetry } from '@/state/vehicleStore'
import './VehicleHud.css'

const POLL_MS = 100
const MS_TO_KMH = 3.6

/** Total weight, unsprung parts included: tonnes with one decimal, kilograms under a tonne. */
const formatWeight = (kg: number): string => (kg < 1000 ? `${Math.round(kg)} kg` : `${(kg / 1000).toFixed(1)} t`)

/** Active vehicle, its weight, speed and driver toggles, bottom-center. Speed is polled to keep React out of the frame loop. */
export const VehicleHud = ({ touch }: { touch: boolean }) => {
  const t = useT()
  const active = useVehicleStore((s) => s.active)
  const handbrake = useVehicleStore((s) => s.vehicles[s.active].handbrake)
  const lights = useVehicleStore((s) => s.vehicles[s.active].lights)
  // Only what the driveline honors (see `DrivelineSpec`).
  const allWheelDrive = useVehicleStore((s) => s.vehicles[s.active].allWheelDrive && VEHICLES[s.active].spec.driveline.allWheelDrive)
  const diffLock = useVehicleStore((s) => s.vehicles[s.active].diffLock && VEHICLES[s.active].spec.driveline.diffLock)
  const lowRef = useRef<HTMLSpanElement>(null)
  const speedRef = useRef<HTMLSpanElement>(null)
  const hudRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const id = window.setInterval(() => {
      if (speedRef.current) speedRef.current.textContent = String(Math.round(Math.abs(vehicleTelemetry.speed) * MS_TO_KMH))
      hudRef.current?.classList.toggle('is-blocked', vehicleTelemetry.blockedByHandbrake)
      lowRef.current?.classList.toggle('is-on', vehicleTelemetry.lowRange)
    }, POLL_MS)
    return () => window.clearInterval(id)
  }, [])

  return (
    <div className={`vehicle-hud ${touch ? 'vehicle-hud--touch' : ''}`} ref={hudRef}>
      <span className="vehicle-hud__name">{t(`vehicle.${active}`)}</span>
      <span className="vehicle-hud__weight" title={t('hud.totalWeight')}>
        {formatWeight(totalMass(VEHICLES[active].spec))}
      </span>
      <span className="vehicle-hud__speed">
        <span ref={speedRef}>0</span> km/h
      </span>
      <span className={`vehicle-hud__tag vehicle-hud__brake ${handbrake ? 'is-on' : ''}`} title={t('hud.handbrake')}>P</span>
      <span className={`vehicle-hud__tag vehicle-hud__lights ${lights ? 'is-on' : ''}`} title={t('hud.lights')}>L</span>
      <span className={`vehicle-hud__tag vehicle-hud__tag--wide vehicle-hud__drive ${allWheelDrive ? 'is-on' : ''}`} title={t('hud.allWheelDrive')}>
        AWD
      </span>
      <span className={`vehicle-hud__tag vehicle-hud__drive ${diffLock ? 'is-on' : ''}`} title={t('hud.diffLock')}>
        DL
      </span>
      <span ref={lowRef} className="vehicle-hud__tag vehicle-hud__drive" title={t('hud.lowRange')}>
        LO
      </span>
    </div>
  )
}
