import { useEffect, useMemo } from 'react'
import { MeshLambertMaterial } from 'three'
import { FACTORY_HEAD, FACTORY_TAIL, LIT_SMOKE, UNLIT_SHADE } from '@/game/garage'
import type { TrailerUnitId } from '@/game/trailer'
import { HEAD_LAMP, LAMP_X, LAMP_Y, bodyBounds, lampLayout, type VehicleUnitId, type VehicleSpec } from '@/game/vehicle'
import { useFitStore } from '@/state/fitStore'

/** Head lamp of one side (-1 left, 1 right), in chassis space: flush with the body front, or where `lamps` sets it. */
export const headLampPosition = (spec: VehicleSpec, side: -1 | 1): { x: number; y: number; z: number } => {
  const head = spec.lamps?.head
  return head ? { x: side * head.x, y: head.y, z: head.z } : { x: side * LAMP_X, y: spec.lampY ?? LAMP_Y, z: bodyBounds(spec).min.z }
}

/**
 * Lens materials (head, tail, the tail lamps' bar), in the fitted colors; unlit, a darker shade of them. Lit, the color
 * is emitted; unlit, the scene's lights shade it, so an unlit lamp goes dark at night. Switching only changes
 * uniforms: no shader rebuilt.
 */
export interface LampLenses {
  head: MeshLambertMaterial
  tail: MeshLambertMaterial
  bar: MeshLambertMaterial
}

/**
 * Lens materials in the fitted colors. Smoke (0–1) is the share of light the tint takes, keeping the hue: all of it
 * when unlit, `LIT_SMOKE` of it when lit, the lamp shining through the tint.
 */
export const useLampLenses = (
  on: boolean,
  headColor: string = FACTORY_HEAD,
  tailColor: string = FACTORY_TAIL,
  headSmoke = 0,
  tailSmoke = 0,
): LampLenses => {
  const lenses = useMemo(
    () => ({
      head: new MeshLambertMaterial({ color: '#5a5a50' }),
      tail: new MeshLambertMaterial({ color: '#4a1010' }),
      bar: new MeshLambertMaterial({ color: '#2b2e33' }),
    }),
    [],
  )
  useEffect(() => () => Object.values(lenses).forEach((m) => m.dispose()), [lenses])
  useEffect(() => {
    lenses.head.color.set(headColor)
    lenses.tail.color.set(tailColor)
    if (!on) {
      lenses.head.color.multiplyScalar(UNLIT_SHADE)
      lenses.tail.color.multiplyScalar(UNLIT_SHADE)
    }
    const shown = on ? LIT_SMOKE : 1
    lenses.head.color.multiplyScalar(1 - headSmoke * shown)
    lenses.tail.color.multiplyScalar(1 - tailSmoke * shown)
    for (const m of [lenses.head, lenses.tail]) {
      if (on) {
        m.emissive.copy(m.color)
        m.color.setRGB(0, 0, 0)
      } else m.emissive.setRGB(0, 0, 0)
    }
  }, [on, lenses, headColor, tailColor, headSmoke, tailSmoke])
  return lenses
}

/** A vehicle's lens materials in the colors the garage fitted: a drawn model lights its own lamp parts with them. */
export const useVehicleLenses = (id: VehicleUnitId, on: boolean): LampLenses => {
  const fit = useFitStore((s) => s.vehicles[id])
  return useLampLenses(on, fit.headColor, fit.tailColor, fit.headSmoke, fit.tailSmoke)
}

/**
 * Emissive head and tail lenses; the beams are cast by the shared pool (see `HeadlightBeams`). Tail
 * lenses only (`tailOnly`) on a trailer, lit with its towing vehicle's lights: no light cast either way.
 * Lens colors as fitted in the garage; unlit, a darker shade of them.
 */
export const Headlights = ({
  spec,
  on,
  tailOnly = false,
  headColor = FACTORY_HEAD,
  tailColor = FACTORY_TAIL,
  headSmoke = 0,
  tailSmoke = 0,
}: {
  spec: VehicleSpec
  on: boolean
  tailOnly?: boolean
  headColor?: string
  tailColor?: string
  headSmoke?: number
  tailSmoke?: number
}) => {
  const layout = useMemo(() => lampLayout(spec, tailOnly), [spec, tailOnly])
  const lenses = useLampLenses(on, headColor, tailColor, headSmoke, tailSmoke)

  return (
    <group>
      {layout.head.map((p, k) => (
        <mesh key={k} material={lenses.head} position={[p.x, p.y, p.z]} rotation-x={layout.headSize ? 0 : Math.PI / 2}>
          {layout.headSize ? (
            <boxGeometry args={[layout.headSize.x, layout.headSize.y, layout.headSize.z]} />
          ) : (
            <cylinderGeometry args={[HEAD_LAMP.radius, HEAD_LAMP.radius, HEAD_LAMP.depth, 14]} />
          )}
        </mesh>
      ))}
      {layout.tail.map((b, k) => (
        <mesh key={k} material={lenses.tail} position={[b.center.x, b.center.y, b.center.z]}>
          <boxGeometry args={[b.size.x, b.size.y, b.size.z]} />
        </mesh>
      ))}
      {layout.bar && (
        // The bar carrying them across the frame end.
        <mesh material={lenses.bar} position={[layout.bar.center.x, layout.bar.center.y, layout.bar.center.z]}>
          <boxGeometry args={[layout.bar.size.x, layout.bar.size.y, layout.bar.size.z]} />
        </mesh>
      )}
    </group>
  )
}

/** A vehicle's lamps, in the colors the garage fitted: only they re-render on a fit change. */
export const VehicleHeadlights = ({ id, spec, on }: { id: VehicleUnitId; spec: VehicleSpec; on: boolean }) => {
  const fit = useFitStore((s) => s.vehicles[id])
  return <Headlights spec={spec} on={on} headColor={fit.headColor} tailColor={fit.tailColor} headSmoke={fit.headSmoke} tailSmoke={fit.tailSmoke} />
}

/** A trailer's tail lamps, in the color the garage fitted. */
export const TrailerTailLights = ({ id, spec, on }: { id: TrailerUnitId; spec: VehicleSpec; on: boolean }) => {
  const tailColor = useFitStore((s) => s.trailers[id].tailColor)
  return <Headlights spec={spec} on={on} tailOnly tailColor={tailColor} />
}
