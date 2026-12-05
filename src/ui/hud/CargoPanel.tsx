import { GOOD_IDS, GOODS, type CargoHold } from '@/game/cargo'
import { useT } from '@/i18n'
import { useCargoStore, vehicleCargo } from '@/state/cargoStore'
import { useVehicleStore } from '@/state/vehicleStore'
import { HudPanel } from './HudPanel'

/** One decimal under 10, whole numbers above. */
const round = (v: number): string => (v < 10 ? v.toFixed(1) : String(Math.round(v)))

const Gauge = ({ label, value, max, unit }: { label: string; value: number; max: number; unit: string }) => (
  <>
    <div className="gearbox__readout gearbox__readout--small">
      <span>{label}</span>
      <span>
        {round(value)} / {round(max)} {unit}
      </span>
    </div>
    <div className="gearbox__bar cargo__bar">
      <div className="gearbox__fill cargo__fill" style={{ clipPath: `inset(0 ${(1 - Math.min(1, value / max)) * 100}% 0 0)` }} />
    </div>
  </>
)

/** A hold's weight and volume against its ratings, units per good; `null` without a load bay. */
export const HoldReadout = ({ hold }: { hold: CargoHold }) => {
  const t = useT()
  const bay = hold.bay
  if (!bay) return null
  return (
    <div>
      <Gauge label={t('cargo.mass')} value={hold.mass} max={bay.maxMass} unit="kg" />
      <Gauge label={t('cargo.volume')} value={hold.volume} max={bay.maxVolume} unit="m³" />
      {hold.empty ? (
        <div className="gearbox__readout gearbox__readout--small">{t('cargo.empty')}</div>
      ) : (
        <ul className="cargo__list">
          {GOOD_IDS.filter((id) => hold.counts[id] > 0).map((id) => (
            <li key={id} className="gearbox__readout gearbox__readout--small">
              <span>
                <span className="cargo__swatch" style={{ background: GOODS[id].color }} /> {t(`cargo.good.${id}`)}
              </span>
              <span>× {hold.counts[id]}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Load of the active vehicle: weight and volume against its ratings, units per good. Renders on load changes only. */
export const CargoPanel = () => {
  const t = useT()
  const active = useVehicleStore((s) => s.active)
  // Re-reads the hold when a load or delivery bumps it.
  useCargoStore((s) => s.revision)
  const hold = vehicleCargo[active]
  return (
    <HudPanel title={t('cargo.title')} className="cargo" startCollapsed={!hold.bay}>
      {hold.bay ? <HoldReadout hold={hold} /> : <div className="gearbox__readout gearbox__readout--small">{t('cargo.none')}</div>}
    </HudPanel>
  )
}
