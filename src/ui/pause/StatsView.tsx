import { useState } from 'react'
import { VEHICLE_IDS, averageFlow } from '@/game/vehicle'
import { useLangStore, useT, vehicleName } from '@/i18n'
import { fleetTrip, gameClock, vehicleTrip } from '@/state/statsStore'
import { formatDuration, formatFlow, formatKm, formatKmh, formatLiters } from '@/ui/stats/tripFormat'

/** A vehicle settling at the spawn creeps a few millimeters: under this many meters, never used. */
const USED_DISTANCE = 1

/**
 * The whole game's figures, every vehicle added up, then each vehicle used so far. Read once: the game
 * stands still under the pause menu.
 */
export const StatsView = () => {
  const t = useT()
  const lang = useLangStore((s) => s.lang)
  const [snapshot] = useState(() => ({
    playTime: gameClock.playTime,
    fleet: fleetTrip(),
    vehicles: VEHICLE_IDS.map((id) => ({ id, trip: vehicleTrip(id) })).filter(({ trip }) => trip.distance >= USED_DISTANCE || trip.fuelUsed > 0),
  }))
  const { fleet } = snapshot
  const rows: [string, string][] = [
    [t('stats.playTime'), formatDuration(snapshot.playTime)],
    [t('stats.engineTime'), formatDuration(fleet.engineTime)],
    [t('stats.distance'), formatKm(fleet.distance)],
    [t('stats.fuelUsed'), formatLiters(fleet.fuelUsed)],
    [t('stats.averageFlow'), formatFlow(averageFlow(fleet))],
    [t('stats.refueled'), formatLiters(fleet.refueled)],
    [t('stats.topSpeed'), formatKmh(fleet.topSpeed)],
  ]
  return (
    <div className="pause__stats">
      <dl>
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {snapshot.vehicles.length > 0 && (
        <>
          <h2>{t('stats.perVehicle')}</h2>
          <dl>
            {snapshot.vehicles.map(({ id, trip }) => (
              <div key={id}>
                <dt>{vehicleName(lang, id)}</dt>
                <dd>
                  {formatKm(trip.distance)} · {formatLiters(trip.fuelUsed)}
                </dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </div>
  )
}
