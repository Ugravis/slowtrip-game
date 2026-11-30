import { useRef } from 'react'
import { REVERSE, VEHICLES } from '@/game/vehicle'
import { useVehicleStore, vehicleTelemetry } from '@/state/vehicleStore'
import { HudPanel, usePolling } from './HudPanel'

const LOW_HINT = 'Transfer case low range: more torque, lower top speed'
const NO_LOW_HINT = 'No transfer case low range on this vehicle'
const LIMITS = {
  grip: { label: 'Traction limit', hint: 'The tires cannot put the engine torque down: more grip or diff lock' },
  power: { label: 'Power limit', hint: 'The engine gives all it has: low range or a gentler line' },
} as const

/**
 * Automatic gearbox of the active vehicle: engine speed, gear in use, engine load, what holds
 * the vehicle back, and the low range box (enabled only with a transfer case).
 * Readouts are polled, the bars are clipped instead of re-rendered.
 */
export const GearboxPanel = () => {
  const gearbox = useVehicleStore((s) => VEHICLES[s.active].spec.gearbox)
  const lowRange = useVehicleStore((s) => s.vehicles[s.active].lowRange)
  const setDrivetrain = useVehicleStore((s) => s.setDrivetrain)
  const rpmRef = useRef<HTMLSpanElement>(null)
  const gearRef = useRef<HTMLSpanElement>(null)
  const fillRef = useRef<HTMLDivElement>(null)
  const loadRef = useRef<HTMLSpanElement>(null)
  const loadFillRef = useRef<HTMLDivElement>(null)
  const limitRef = useRef<HTMLDivElement>(null)

  usePolling(() => {
    const { rpm, gear } = vehicleTelemetry
    if (rpmRef.current) rpmRef.current.textContent = String(Math.round(rpm / 10) * 10)
    if (gearRef.current) gearRef.current.textContent = gear === REVERSE ? 'R' : String(gear + 1)
    const shown = Math.min(1, rpm / gearbox.maxRpm)
    if (fillRef.current) fillRef.current.style.clipPath = `inset(0 ${(1 - shown) * 100}% 0 0)`
    const load = vehicleTelemetry.engineLoad
    if (loadRef.current) loadRef.current.textContent = String(Math.round(load * 100))
    if (loadFillRef.current) loadFillRef.current.style.clipPath = `inset(0 ${(1 - load) * 100}% 0 0)`
    const el = limitRef.current
    const limit = vehicleTelemetry.driveLimit
    if (el && el.dataset.limit !== (limit ?? '')) {
      el.dataset.limit = limit ?? ''
      el.hidden = !limit
      el.textContent = limit ? LIMITS[limit].label : ''
      el.title = limit ? LIMITS[limit].hint : ''
    }
  }, true)

  // Green up to the end of the torque plateau, then yellow into the red governed band.
  const peak = (gearbox.peakRpm / gearbox.maxRpm) * 100
  const gradient = `linear-gradient(90deg, #3aa85a 0%, #8cc84b ${peak * 0.8}%, #e8b030 ${peak}%, #e03a2a 100%)`

  return (
    <HudPanel title="Gearbox" badge="Auto" className="gearbox">
      <div className="gearbox__readout">
        <span>
          <span ref={rpmRef} className="gearbox__rpm">
            {gearbox.idleRpm}
          </span>{' '}
          rpm
        </span>
        <span className="gearbox__gear" title="Gear in use / gears">
          <span ref={gearRef}>1</span> / {gearbox.ratios.length}
        </span>
      </div>
      <div className="gearbox__bar">
        <div ref={fillRef} className="gearbox__fill" style={{ background: gradient, clipPath: 'inset(0 100% 0 0)' }} />
      </div>
      <div className="gearbox__readout gearbox__readout--small" title="Share of the engine's push spent against resistance">
        <span>Load</span>
        <span>
          <span ref={loadRef}>0</span> %
        </span>
      </div>
      <div className="gearbox__bar gearbox__bar--load">
        <div ref={loadFillRef} className="gearbox__fill gearbox__fill--load" style={{ clipPath: 'inset(0 100% 0 0)' }} />
      </div>
      <div ref={limitRef} className="gearbox__limit" hidden />
      <label
        className={`drivetrain__option ${gearbox.lowRange ? '' : 'is-auto'}`}
        title={gearbox.lowRange ? LOW_HINT : NO_LOW_HINT}
      >
        <input
          type="checkbox"
          checked={gearbox.lowRange && lowRange}
          disabled={!gearbox.lowRange}
          onChange={(e) => {
            setDrivetrain({ lowRange: e.currentTarget.checked })
            // Keyboard keys belong to driving, not to the last clicked box.
            e.currentTarget.blur()
          }}
        />
        Low range
      </label>
    </HudPanel>
  )
}
