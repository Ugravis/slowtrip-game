import { useRef } from 'react'
import { useT, type MessageKey } from '@/i18n'
import { REAR_STEER_LOCK_SPEED, type DrivetrainState } from '@/game/vehicle'
import { useVehicleStore, vehicleTelemetry } from '@/state/vehicleStore'
import { HudPanel, usePolling } from './HudPanel'
import { vehicleSpecs } from '@/state/liveSpecs'

type Key = Exclude<keyof DrivetrainState, 'lowRange'>

const OPTIONS: { key: Key; label: MessageKey; hint: MessageKey; missing: MessageKey }[] = [
  { key: 'allWheelDrive', label: 'hud.allWheelDrive', hint: 'drivetrain.awdHint', missing: 'drivetrain.awdMissing' },
  { key: 'diffLock', label: 'hud.diffLock', hint: 'drivetrain.diffLockHint', missing: 'drivetrain.diffLockMissing' },
]

const REAR_STEER_LOCK_KMH = Math.round(REAR_STEER_LOCK_SPEED * 3.6)

/**
 * Drivetrain settings of the active vehicle (low range lives in the Gearbox panel), greyed out
 * when its driveline lacks the hardware.
 * Rear steering shows only on vehicles that have it, tagged while the speed lock holds it centered.
 */
export const DrivetrainPanel = () => {
  const t = useT()
  const toggles = useVehicleStore((s) => s.vehicles[s.active])
  const setDrivetrain = useVehicleStore((s) => s.setDrivetrain)
  const setRearSteer = useVehicleStore((s) => s.setRearSteer)
  const hasRearSteer = useVehicleStore((s) => vehicleSpecs[s.active].rearSteerCenter !== undefined)
  const driveline = useVehicleStore((s) => vehicleSpecs[s.active].driveline)
  const lockRef = useRef<HTMLSpanElement>(null)

  usePolling(() => {
    if (lockRef.current) lockRef.current.hidden = Math.abs(vehicleTelemetry.speed) < REAR_STEER_LOCK_SPEED
  }, hasRearSteer && toggles.rearSteer)

  return (
    <HudPanel title={t('drivetrain.title')} className="drivetrain">
      {OPTIONS.map(({ key, label, hint, missing }) => (
        <label key={key} className={`drivetrain__option ${driveline[key] ? '' : 'is-auto'}`} title={t(driveline[key] ? hint : missing)}>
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
          {t(label)}
        </label>
      ))}
      {hasRearSteer && (
        <label className="drivetrain__option" title={t('drivetrain.rearSteerHint', { speed: REAR_STEER_LOCK_KMH })}>
          <input
            type="checkbox"
            checked={toggles.rearSteer}
            onChange={(e) => {
              setRearSteer(e.currentTarget.checked)
              e.currentTarget.blur()
            }}
          />
          {t('drivetrain.rearSteer')}
          {toggles.rearSteer && (
            <span ref={lockRef} className="drivetrain__auto" hidden>
              {t('drivetrain.locked')}
            </span>
          )}
        </label>
      )}
    </HudPanel>
  )
}
