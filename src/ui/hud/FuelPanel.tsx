import { useRef } from 'react'
import { useT } from '@/i18n'
import { vehicleTelemetry } from '@/state/vehicleStore'
import { HudPanel, usePolling } from './HudPanel'

/** Below this share of the capacity the gauge turns red. */
const RESERVE = 0.15

/**
 * Fuel of the active vehicle: gauge, liters left over the capacity, current draw in liters per
 * minute (game time), and the engine state. Polled; the gauge is clipped, never re-rendered.
 */
export const FuelPanel = () => {
  const t = useT()
  const levelRef = useRef<HTMLSpanElement>(null)
  const capacityRef = useRef<HTMLSpanElement>(null)
  const flowRef = useRef<HTMLSpanElement>(null)
  const fillRef = useRef<HTMLDivElement>(null)
  const stateRef = useRef<HTMLSpanElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  usePolling(() => {
    const { fuelLevel, fuelCapacity, fuelFlow, engineRunning } = vehicleTelemetry
    const share = fuelLevel / fuelCapacity
    if (levelRef.current) levelRef.current.textContent = fuelLevel.toFixed(fuelLevel < 10 ? 1 : 0)
    if (capacityRef.current) capacityRef.current.textContent = String(fuelCapacity)
    if (flowRef.current) flowRef.current.textContent = fuelFlow.toFixed(2)
    if (fillRef.current) fillRef.current.style.clipPath = `inset(0 ${(1 - share) * 100}% 0 0)`
    panelRef.current?.classList.toggle('is-reserve', share < RESERVE)
    if (stateRef.current) stateRef.current.textContent = t(fuelLevel <= 0 ? 'fuel.empty' : engineRunning ? 'fuel.running' : 'fuel.off')
  }, true)

  return (
    <HudPanel title={t('fuel.title')} className="fuel">
      <div ref={panelRef}>
        <div className="gearbox__readout">
          <span>
            <span ref={levelRef} className="gearbox__rpm">
              0
            </span>{' '}
            / <span ref={capacityRef}>0</span> L
          </span>
          <span ref={stateRef} className="fuel__state" />
        </div>
        <div className="gearbox__bar fuel__bar">
          <div ref={fillRef} className="gearbox__fill fuel__fill" style={{ clipPath: 'inset(0 100% 0 0)' }} />
        </div>
        <div className="gearbox__readout gearbox__readout--small" title={t('fuel.flowHint')}>
          <span>{t('fuel.flow')}</span>
          <span>
            <span ref={flowRef}>0</span> L/min
          </span>
        </div>
      </div>
    </HudPanel>
  )
}
