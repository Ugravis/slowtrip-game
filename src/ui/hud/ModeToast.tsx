import { useEffect, useState } from 'react'
import { useT } from '@/i18n'
import { slewControlOf, swingRingOf } from '@/game/vehicle'
import { useVehicleStore } from '@/state/vehicleStore'
import './ModeToast.css'
import { vehicleSpecs } from '@/state/liveSpecs'

/** Milliseconds the note stays up after a switch. */
const SHOW_MS = 1500

/** Driving, top center: a short note each time the driven vehicle switches between driving and work mode, or locks or frees its turret. */
export const ModeToast = () => {
  const t = useT()
  const active = useVehicleStore((s) => s.active)
  const workMode = useVehicleStore((s) => s.vehicles[s.active].workMode)
  const ring = swingRingOf(vehicleSpecs[active])
  const turret = ring !== null && slewControlOf(ring) === 'camera'
  const [shown, setShown] = useState<{ vehicle: string; work: boolean } | null>(null)

  useEffect(
    () =>
      useVehicleStore.subscribe((s, prev) => {
        // Another vehicle taken: not a switch.
        if (s.active !== prev.active) return
        const work = s.vehicles[s.active].workMode
        if (work !== prev.vehicles[prev.active].workMode) setShown({ vehicle: s.active, work })
      }),
    [],
  )
  useEffect(() => {
    if (!shown) return
    const timer = window.setTimeout(() => setShown(null), SHOW_MS)
    return () => window.clearTimeout(timer)
  }, [shown])

  const visible = shown !== null && shown.vehicle === active && shown.work === workMode
  return (
    <div className={`mode-toast ${visible ? 'is-shown' : ''}`} role="status">
      {t(turret ? (workMode ? 'mode.turretLocked' : 'mode.turretFree') : workMode ? 'mode.work' : 'mode.drive')}
    </div>
  )
}
