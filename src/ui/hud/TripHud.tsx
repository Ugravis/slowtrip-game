import { useEffect, useRef } from 'react'
import { averageFlow } from '@/game/vehicle'
import { useT } from '@/i18n'
import { vehicleTrip } from '@/state/statsStore'
import { useVehicleStore } from '@/state/vehicleStore'
import { formatFlow, formatKm, formatLiters } from '@/ui/stats/tripFormat'

const POLL_MS = 500

/**
 * The active vehicle's record since the game began, right of the vehicle HUD: distance, average draw
 * with the engine on, fuel burned (a refill leaves it be). Polled, written into the spans.
 */
export const TripHud = () => {
  const t = useT()
  const active = useVehicleStore((s) => s.active)
  const distanceRef = useRef<HTMLSpanElement>(null)
  const flowRef = useRef<HTMLSpanElement>(null)
  const fuelRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const poll = (): void => {
      const trip = vehicleTrip(active)
      if (distanceRef.current) distanceRef.current.textContent = formatKm(trip.distance)
      if (flowRef.current) flowRef.current.textContent = formatFlow(averageFlow(trip))
      if (fuelRef.current) fuelRef.current.textContent = formatLiters(trip.fuelUsed)
    }
    poll()
    const id = window.setInterval(poll, POLL_MS)
    return () => window.clearInterval(id)
  }, [active])

  return (
    <div className="vehicle-hud trip-hud">
      <span ref={distanceRef} className="trip-hud__item" title={t('trip.distance')} />
      <span ref={flowRef} className="trip-hud__item" title={t('trip.averageFlow')} />
      <span ref={fuelRef} className="trip-hud__item" title={t('trip.fuelUsed')} />
    </div>
  )
}
