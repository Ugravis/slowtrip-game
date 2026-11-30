import { useRef } from 'react'
import { REAR_STEER_LOCK_SPEED, VEHICLES, type DrivetrainState } from '@/game/vehicle'
import { useVehicleStore, vehicleTelemetry } from '@/state/vehicleStore'
import { HudPanel, usePolling } from './HudPanel'

type Key = keyof DrivetrainState

const OPTIONS: { key: Key; label: string; hint: string }[] = [
  { key: 'allWheelDrive', label: 'All-wheel drive', hint: 'Off: only the non-steered axles are driven' },
  { key: 'diffLock', label: 'Diff lock', hint: 'Both wheels of an axle turn together: a lifted wheel no longer steals the torque' },
  { key: 'autoGearbox', label: 'Auto gearbox', hint: 'Picks low range by itself when crawling uphill' },
  { key: 'lowRange', label: 'Low range', hint: 'More torque, lower top speed' },
]

const REAR_STEER_HINT = `Rear axles counter-steer for tighter turns; locked above ${Math.round(REAR_STEER_LOCK_SPEED * 3.6)} km/h`

/**
 * Drivetrain settings of the active vehicle. Low range follows the gearbox while it is on auto.
 * Rear steering shows only on vehicles that have it, tagged while the speed lock holds it centered.
 */
export const DrivetrainPanel = () => {
  const toggles = useVehicleStore((s) => s.vehicles[s.active])
  const setDrivetrain = useVehicleStore((s) => s.setDrivetrain)
  const setRearSteer = useVehicleStore((s) => s.setRearSteer)
  const hasRearSteer = useVehicleStore((s) => VEHICLES[s.active].spec.rearSteerCenter !== undefined)
  const lowRef = useRef<HTMLInputElement>(null)
  const lockRef = useRef<HTMLSpanElement>(null)

  // Auto range is decided in the physics step: poll it instead of rendering per change.
  usePolling(() => {
    if (lowRef.current) lowRef.current.checked = vehicleTelemetry.lowRange
  }, toggles.autoGearbox)
  usePolling(() => {
    if (lockRef.current) lockRef.current.hidden = Math.abs(vehicleTelemetry.speed) < REAR_STEER_LOCK_SPEED
  }, hasRearSteer && toggles.rearSteer)

  return (
    <HudPanel title="Drivetrain" className="drivetrain">
      {OPTIONS.map(({ key, label, hint }) => {
        // Remounted when auto toggles: the box switches between driver-controlled and polled.
        const auto = key === 'lowRange' && toggles.autoGearbox
        return (
          <label key={auto ? `${key}-auto` : key} className={`drivetrain__option ${auto ? 'is-auto' : ''}`} title={hint}>
            <input
              ref={key === 'lowRange' ? lowRef : undefined}
              type="checkbox"
              checked={auto ? undefined : toggles[key]}
              defaultChecked={auto ? vehicleTelemetry.lowRange : undefined}
              disabled={auto}
              onChange={(e) => {
                setDrivetrain({ [key]: e.currentTarget.checked })
                // Keyboard keys belong to driving, not to the last clicked box.
                e.currentTarget.blur()
              }}
            />
            {label}
            {auto && <span className="drivetrain__auto">auto</span>}
          </label>
        )
      })}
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
