import { useRef } from 'react'
import { REAR_STEER_LOCK_SPEED, VEHICLES, type DrivetrainState } from '@/game/vehicle'
import { useVehicleStore, vehicleTelemetry } from '@/state/vehicleStore'
import { HudPanel, usePolling } from './HudPanel'

type Key = Exclude<keyof DrivetrainState, 'lowRange'>

const OPTIONS: { key: Key; label: string; hint: string; missing: string }[] = [
  { key: 'allWheelDrive', label: 'All-wheel drive', hint: 'Off: only the main driven axles are', missing: 'No all-wheel drive on this vehicle' },
  {
    key: 'diffLock',
    label: 'Diff lock',
    hint: 'Both wheels of an axle turn together: a lifted wheel no longer steals the torque',
    missing: 'Open differentials only on this vehicle',
  },
]

const REAR_STEER_HINT = `Rear axles counter-steer for tighter turns; locked above ${Math.round(REAR_STEER_LOCK_SPEED * 3.6)} km/h`

/**
 * Drivetrain settings of the active vehicle (low range lives in the Gearbox panel), greyed out
 * when its driveline lacks the hardware.
 * Rear steering shows only on vehicles that have it, tagged while the speed lock holds it centered.
 */
export const DrivetrainPanel = () => {
  const toggles = useVehicleStore((s) => s.vehicles[s.active])
  const setDrivetrain = useVehicleStore((s) => s.setDrivetrain)
  const setRearSteer = useVehicleStore((s) => s.setRearSteer)
  const hasRearSteer = useVehicleStore((s) => VEHICLES[s.active].spec.rearSteerCenter !== undefined)
  const driveline = useVehicleStore((s) => VEHICLES[s.active].spec.driveline)
  const lockRef = useRef<HTMLSpanElement>(null)

  usePolling(() => {
    if (lockRef.current) lockRef.current.hidden = Math.abs(vehicleTelemetry.speed) < REAR_STEER_LOCK_SPEED
  }, hasRearSteer && toggles.rearSteer)

  return (
    <HudPanel title="Drivetrain" className="drivetrain">
      {OPTIONS.map(({ key, label, hint, missing }) => (
        <label key={key} className={`drivetrain__option ${driveline[key] ? '' : 'is-auto'}`} title={driveline[key] ? hint : missing}>
          <input
            type="checkbox"
            checked={driveline[key] && toggles[key]}
            disabled={!driveline[key]}
            onChange={(e) => {
              setDrivetrain({ [key]: e.currentTarget.checked })
              // Keyboard keys belong to driving, not to the last clicked box.
              e.currentTarget.blur()
            }}
          />
          {label}
        </label>
      ))}
      {hasRearSteer && (
        <label className="drivetrain__option" title={REAR_STEER_HINT}>
          <input
            type="checkbox"
            checked={toggles.rearSteer}
            onChange={(e) => {
              setRearSteer(e.currentTarget.checked)
              e.currentTarget.blur()
            }}
          />
          Rear steering
          {toggles.rearSteer && (
            <span ref={lockRef} className="drivetrain__auto" hidden>
              locked
            </span>
          )}
        </label>
      )}
    </HudPanel>
  )
}
