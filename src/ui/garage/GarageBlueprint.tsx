import { useMemo } from 'react'
import { buildBlueprint, type Blueprint } from '@/game/blueprint'
import { trailerModelOf, TRAILERS, type TrailerUnitId } from '@/game/trailer'
import { modelOf, VEHICLES, type VehicleUnitId } from '@/game/vehicle'
import { useT } from '@/i18n'
import { fittedHitches, useFitStore } from '@/state/fitStore'
import { OrthoView, viewBoxOf, type ViewId } from '@/ui/blueprints/OrthoView'
import '@/ui/blueprints/drawing.css'
import { trailerSpecs, vehicleSpecs } from '@/state/liveSpecs'

export interface Drawing {
  blueprint: Blueprint
  wheelBase: number
  axleSpan: [number, number]
}

/** The blueprint of the body shown: the vehicle with its fitted hitches, or its trailer. */
export const useDrawing = (vehicle: VehicleUnitId, trailer: TrailerUnitId | null): Drawing => {
  // A new fit, a new drawing (the hitch markers move).
  const fit = useFitStore((s) => s.vehicles[vehicle])
  const trailerFit = useFitStore((s) => (trailer ? s.trailers[trailer] : null))
  return useMemo(() => {
    if (trailer) {
      // Its own spec: a fit-out layout changed its weight.
      const def = { ...TRAILERS[trailerModelOf(trailer)], spec: trailerSpecs[trailer] }
      const front = def.spec.coupler.mount.z
      return { blueprint: buildBlueprint(def), wheelBase: def.spec.wheelBase, axleSpan: [front, front + def.spec.wheelBase] }
    }
    const def = { ...VEHICLES[modelOf(vehicle)], spec: vehicleSpecs[vehicle] }
    const { hitch, gooseneck } = fittedHitches[vehicle]
    const spec = { ...def.spec, hitch, gooseneck } as typeof def.spec
    const front = spec.axles[0]!.z
    return { blueprint: buildBlueprint({ ...def, spec }), wheelBase: spec.wheelBase, axleSpan: [front, front + spec.wheelBase] }
    // `fit` stands for `fittedHitches[vehicle]`, rebuilt with it.
  }, [vehicle, trailer, fit, trailerFit])
}

const TITLES = { side: 'bp.view.side', top: 'bp.view.top', front: 'bp.view.front' } as const
const VIEWS: readonly ViewId[] = ['side', 'top', 'front']
/** Room kept clear around the drawing, in pixels: the arrows on the sides, the title above, the dots below. */
const ROOM = { x: 48, top: 30, bottom: 44 }
/** Share of the clear room the largest view takes: the drawing breathes inside the grid. */
const FILL = 0.8

/**
 * Meters the slide shows, the same for the three views of a body: one scale, set by the view that
 * needs the most room, so the views compare at a glance.
 */
export const slideFrame = (drawing: Drawing, size: { width: number; height: number }): { width: number; height: number } | undefined => {
  const w = size.width - ROOM.x * 2
  const h = size.height - ROOM.top - ROOM.bottom
  if (w <= 0 || h <= 0) return undefined
  const pxPerM =
    FILL *
    Math.min(
      ...VIEWS.map((view) => {
        const [u, v] = viewBoxOf(view, drawing.blueprint, 'right')
        return Math.min(w / (u[1] - u[0]), h / (v[1] - v[0]))
      }),
    )
  return { width: size.width / pxPerM, height: size.height / pxPerM }
}

/** One view of the blueprint, front to the right as in the showroom, at the body's slide scale, the grid every meter across the whole slide. */
export const BlueprintSlide = ({ view, drawing, frame }: { view: ViewId; drawing: Drawing; frame: { width: number; height: number } | undefined }) => {
  const t = useT()
  if (!frame) return <div className="garage__bp" />
  return (
    <div className="garage__bp">
      <OrthoView view={view} blueprint={drawing.blueprint} wheelBase={drawing.wheelBase} axleSpan={drawing.axleSpan} grid="m" title={t(TITLES[view])} frame={frame} facing="right" />
    </div>
  )
}
