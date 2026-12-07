import { useState } from 'react'
import { averageFlow, type VehicleUnitId } from '@/game/vehicle'
import { useT } from '@/i18n'
import { vehicleTrip } from '@/state/statsStore'
import { formatFlow, formatKm, formatLiters } from '@/ui/stats/tripFormat'

/** The vehicle's record since the game began, top right of the garage. Read once: the game stands still in the garage. */
export const GarageTrip = ({ vehicle }: { vehicle: VehicleUnitId }) => {
  const t = useT()
  const [trip] = useState(() => vehicleTrip(vehicle))
  return (
    <div className="garage__trip">
      <span title={t('trip.distance')}>{formatKm(trip.distance)}</span>
      <span title={t('trip.averageFlow')}>{formatFlow(averageFlow(trip))}</span>
      <span title={t('trip.fuelUsed')}>{formatLiters(trip.fuelUsed)}</span>
    </div>
  )
}
