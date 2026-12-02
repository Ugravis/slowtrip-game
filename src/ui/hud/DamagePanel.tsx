import { useRef } from 'react'
import { FAILING_DAMAGE } from '@/game/vehicle'
import { useT } from '@/i18n'
import { vehicleTelemetry } from '@/state/vehicleStore'
import { HudPanel, usePolling } from './HudPanel'

/**
 * Damage of the active vehicle: a bar with a mark at the failing threshold, the points taken over
 * the vehicle's capacity, and the engine's state. Polled; the bar is clipped, never re-rendered.
 */
export const DamagePanel = () => {
  const t = useT()
  const valueRef = useRef<HTMLSpanElement>(null)
  const capacityRef = useRef<HTMLSpanElement>(null)
  const fillRef = useRef<HTMLDivElement>(null)
  const stateRef = useRef<HTMLSpanElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  usePolling(() => {
    const { damage, damageCapacity } = vehicleTelemetry
    if (valueRef.current) valueRef.current.textContent = String(Math.floor(damage * damageCapacity))
    if (capacityRef.current) capacityRef.current.textContent = String(damageCapacity)
    if (fillRef.current) fillRef.current.style.clipPath = `inset(0 ${(1 - damage) * 100}% 0 0)`
    panelRef.current?.classList.toggle('is-failing', damage >= FAILING_DAMAGE)
    if (stateRef.current) stateRef.current.textContent = t(damage >= 1 ? 'damage.broken' : damage >= FAILING_DAMAGE ? 'damage.failing' : 'damage.ok')
  }, true)

  return (
    <HudPanel title={t('damage.title')} className="damage">
      <div ref={panelRef} title={t('damage.hint')}>
        <div className="gearbox__readout">
          <span>
            <span ref={valueRef} className="gearbox__rpm">
              0
            </span>{' '}
            / <span ref={capacityRef}>0</span>
          </span>
          <span ref={stateRef} className="fuel__state" />
        </div>
        <div className="gearbox__bar damage__bar">
          <div ref={fillRef} className="gearbox__fill damage__fill" style={{ clipPath: 'inset(0 100% 0 0)' }} />
          <div className="damage__threshold" style={{ left: `${FAILING_DAMAGE * 100}%` }} />
        </div>
      </div>
    </HudPanel>
  )
}
