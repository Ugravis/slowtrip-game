import { useMemo } from 'react'
import { buildBlueprint, vehicleTraits } from '@/game/blueprint'
import { trailerModelOf, TRAILERS, type TrailerUnitId } from '@/game/trailer'
import { modelOf, VEHICLES, type VehicleUnitId } from '@/game/vehicle'
import { useT, type MessageKey } from '@/i18n'
import { useFitStore } from '@/state/fitStore'
import { trailerSpecs, vehicleSpecs } from '@/state/liveSpecs'

interface Kpi {
  label: MessageKey
  value: string
}

const tons = (kg: number): string => `${(kg / 1000).toFixed(1)} t`
const size = (min: { x: number; y: number; z: number }, max: { x: number; y: number; z: number }): string =>
  `${(max.z - min.z).toFixed(1)} × ${(max.x - min.x).toFixed(1)} × ${max.y.toFixed(1)} m`

/** The figures that matter at a glance, always shown under the showroom: the vehicle's, or the trailer's on its tab. */
export const GarageKpis = ({ vehicle, trailer }: { vehicle: VehicleUnitId; trailer: TrailerUnitId | null }) => {
  const t = useT()
  // A fit-out layout changes the weight and the payload.
  const layout = useFitStore((s) => (trailer ? s.trailers[trailer].layout : s.vehicles[vehicle].layout))
  // Built once per body: a blueprint walks every part.
  const kpis = useMemo((): Kpi[] => {
    if (trailer) {
      // Its own spec: a fit-out layout changed its weight.
      const def = { ...TRAILERS[trailerModelOf(trailer)], spec: trailerSpecs[trailer] }
      const { min, max } = buildBlueprint(def)
      const s = def.spec
      const payload = s.carrier ? s.carrier.capacity : (s.cargo?.maxMass ?? 0)
      return [
        { label: 'bp.spec.mass', value: tons(s.mass) },
        { label: 'bp.spec.dimensions', value: size(min, max) },
        { label: 'bp.spec.cargo', value: payload ? tons(payload) : '—' },
        { label: 'bp.spec.coupler', value: `trailer.hitch.${s.coupler.kind}` },
      ]
    }
    const def = { ...VEHICLES[modelOf(vehicle)], spec: vehicleSpecs[vehicle] }
    const { min, max } = buildBlueprint(def)
    const traits = vehicleTraits(def)
    const s = def.spec
    return [
      { label: 'garage.kpi.drive', value: traits.formula },
      { label: 'bp.spec.mass', value: tons(traits.totalMass) },
      { label: 'bp.spec.dimensions', value: size(min, max) },
      { label: 'bp.spec.topSpeed', value: `${Math.round(def.tuning.maxSpeed * 3.6)} km/h` },
      { label: 'bp.spec.force', value: `${((def.tuning.engineForce * s.axles.length * 2) / 1000).toFixed(1)} kN` },
      { label: 'bp.spec.cargo', value: s.cargo ? tons(s.cargo.maxMass) : '—' },
    ]
  }, [vehicle, trailer, layout])
  return (
    <dl className="garage__kpis">
      {kpis.map((k) => (
        <div key={k.label} className="garage__kpi">
          <dt>{t(k.label)}</dt>
          <dd>{k.value.startsWith('trailer.') ? t(k.value as MessageKey) : k.value}</dd>
        </div>
      ))}
    </dl>
  )
}
