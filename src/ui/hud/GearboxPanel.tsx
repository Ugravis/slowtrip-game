import { useRef } from 'react'
import { useT } from '@/i18n'
import { REVERSE } from '@/game/vehicle'
import { useVehicleStore, vehicleTelemetry } from '@/state/vehicleStore'
import { HudPanel, usePolling } from './HudPanel'
import { vehicleSpecs } from '@/state/liveSpecs'

/**
 * Automatic gearbox of the active vehicle: engine speed, gear in use, engine load,
 * and the low range box (enabled only with a transfer case).
 * Readouts are polled, the bars are clipped instead of re-rendered.
 */
export const GearboxPanel = () => {
  const t = useT()
  const gearbox = useVehicleStore((s) => vehicleSpecs[s.active].gearbox)
  // Hydrostatic drive: no gears, only the direction the belts run.
  const hydro = useVehicleStore((s) => {
    const spec = vehicleSpecs[s.active]
    return spec.kind === 'tracked' && spec.transmission.kind === 'hydrostatic'
  })
  const lowRange = useVehicleStore((s) => s.vehicles[s.active].lowRange)
  const setDrivetrain = useVehicleStore((s) => s.setDrivetrain)
  const rpmRef = useRef<HTMLSpanElement>(null)
  const gearRef = useRef<HTMLSpanElement>(null)
  const fillRef = useRef<HTMLDivElement>(null)
  const loadRef = useRef<HTMLSpanElement>(null)
  const loadFillRef = useRef<HTMLDivElement>(null)

  usePolling(() => {
    const { rpm, gear } = vehicleTelemetry
    if (rpmRef.current) rpmRef.current.textContent = String(Math.round(rpm / 10) * 10)
    if (gearRef.current) gearRef.current.textContent = gear === REVERSE ? 'R' : hydro ? 'F' : String(gear + 1)
    const shown = Math.min(1, rpm / gearbox.maxRpm)
    if (fillRef.current) fillRef.current.style.clipPath = `inset(0 ${(1 - shown) * 100}% 0 0)`
    const load = vehicleTelemetry.engineLoad
    if (loadRef.current) loadRef.current.textContent = String(Math.round(load * 100))
    if (loadFillRef.current) loadFillRef.current.style.clipPath = `inset(0 ${(1 - load) * 100}% 0 0)`
  }, true)

  // Green up to the end of the torque plateau, then yellow into the red governed band.
  const peak = (gearbox.peakRpm / gearbox.maxRpm) * 100
  const gradient = `linear-gradient(90deg, #3aa85a 0%, #8cc84b ${peak * 0.8}%, #e8b030 ${peak}%, #e03a2a 100%)`

  return (
    <HudPanel title={t(hydro ? 'gearbox.hydroTitle' : 'gearbox.title')} badge={t(hydro ? 'gearbox.hydroBadge' : 'gearbox.badge')} className="gearbox">
      <div className="gearbox__readout">
        <span>
          <span ref={rpmRef} className="gearbox__rpm">
            {gearbox.idleRpm}
          </span>{' '}
          rpm
        </span>
        <span className="gearbox__gear" title={t('gearbox.gearHint')}>
          <span ref={gearRef}>{hydro ? 'F' : 1}</span>
          {!hydro && ` / ${gearbox.ratios.length}`}
        </span>
      </div>
      <div className="gearbox__bar">
        <div ref={fillRef} className="gearbox__fill" style={{ background: gradient, clipPath: 'inset(0 100% 0 0)' }} />
      </div>
      <div className="gearbox__readout gearbox__readout--small" title={t('gearbox.loadHint')}>
        <span>{t('gearbox.load')}</span>
        <span>
          <span ref={loadRef}>0</span> %
        </span>
      </div>
      <div className="gearbox__bar gearbox__bar--load">
        <div ref={loadFillRef} className="gearbox__fill gearbox__fill--load" style={{ clipPath: 'inset(0 100% 0 0)' }} />
      </div>
      <label
        className={`drivetrain__option ${gearbox.lowRange ? '' : 'is-auto'}`}
        title={t(gearbox.lowRange ? 'gearbox.lowHint' : 'gearbox.noLowHint')}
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
        {t('hud.lowRange')}
      </label>
    </HudPanel>
  )
}
