import { useRef } from 'react'
import { REAR_STEER_LOCK_SPEED, VEHICLES, type DrivetrainState } from '@/game/vehicle'
import { useVehicleStore, vehicleTelemetry } from '@/state/vehicleStore'
import { HudPanel, usePolling } from './HudPanel'

type Key = Exclude<keyof DrivetrainState, 'lowRange'>

const OPTIONS: { key: Key; label: string; hint: string }[] = [
  { key: 'allWheelDrive', label: 'All-wheel drive', hint: 'Off: only the non-steered axles are driven' },
  { key: 'diffLock', label: 'Diff lock', hint: 'Both wheels of an axle turn together: a lifted wheel no longer steals the torque' },
]

const REAR_STEER_HINT = `Rear axles counter-steer for tighter turns; locked above ${Math.round(REAR_STEER_LOCK_SPEED * 3.6)} km/h`

/**
 * Drivetrain settings of the active vehicle (low range lives in the Gearbox panel).
 * Rear steering shows only on vehicles that have it, tagged while the speed lock holds it centered.
 */
export const DrivetrainPanel = () => {
  const toggles = useVehicleStore((s) => s.vehicles[s.active])
  const setDrivetrain = useVehicleStore((s) => s.setDrivetrain)
  const setRearSteer = useVehicleStore((s) => s.setRearSteer)
  const hasRearSteer = useVehicleStore((s) => VEHICLES[s.active].spec.rearSteerCenter !== undefined)
  const lockRef = useRef<HTMLSpanElement>(null)

  usePolling(() => {
    if (lockRef.current) lockRef.current.hidden = Math.abs(vehicleTelemetry.speed) < REAR_STEER_LOCK_SPEED
  }, hasRearSteer && toggles.rearSteer)

  return (
    <HudPanel title="Drivetrain" className="drivetrain">
      {OPTIONS.map(({ key, label, hint }) => (
        <label key={key} className="drivetrain__option" title={hint}>
          <input
            type="checkbox"
            checked={toggles[key]}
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
