import { useEffect, useState, type SyntheticEvent } from 'react'
import { getTestLab, stationAt, type LabStation } from '@/game/world/testLab'
import { useDebugStore } from '@/state/debugStore'
import { useVehicleStore, vehicleTelemetry } from '@/state/vehicleStore'
import './StationBar.css'

const POLL_MS = 250

/** Keyboard driving must not re-trigger the control (Space on a focused button). */
const release = (e: SyntheticEvent<HTMLElement>) => e.currentTarget.blur()

/**
 * Test lab shortcuts, top-center: jump to any station, restart the current one
 * from its entry, or go back to the spawn. The current station is polled from telemetry.
 */
export const StationBar = () => {
  const [current, setCurrent] = useState<LabStation | null>(null)
  const lab = getTestLab()

  useEffect(() => {
    const id = window.setInterval(() => {
      const { x, z } = vehicleTelemetry.position
      const next = stationAt(lab, x, z)
      setCurrent((prev) => (prev?.id === next?.id ? prev : next))
    }, POLL_MS)
    return () => window.clearInterval(id)
  }, [lab])

  const goTo = (station: LabStation) => {
    const { x, z, yaw } = station.start
    useVehicleStore.getState().requestTeleport(x, z, yaw)
  }

  return (
    <div className="station-bar">
      <select
        className="station-bar__select"
        aria-label="Station"
        value={current?.id ?? ''}
        onChange={(e) => {
          const station = lab.stations.find((s) => s.id === e.target.value)
          if (station) goTo(station)
          release(e)
        }}
      >
        <option value="" disabled>
          Stations…
        </option>
        {lab.stations.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
      {current && (
        <button
          type="button"
          className="station-bar__button"
          title="Back to the start of this station"
          onClick={(e) => {
            goTo(current)
            release(e)
          }}
        >
          ↺ Restart
        </button>
      )}
      <button
        type="button"
        className="station-bar__button"
        title="Back to the spawn"
        onClick={(e) => {
          useDebugStore.getState().requestRespawn()
          release(e)
        }}
      >
        ⌂ Spawn
      </button>
    </div>
  )
}
