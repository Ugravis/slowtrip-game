import { useEffect, useMemo } from 'react'
import { BoxGeometry, CylinderGeometry, SphereGeometry, TorusGeometry, type BufferGeometry } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { COMBINED_HOOK_OFFSET, FIFTH_WHEEL_STEP, isFifthWheel, type HitchSpec } from '@/game/trailer'
import type { Vec3 } from '@/game/core/math'
import type { VehicleUnitId } from '@/game/vehicle'
import { fittedHitches, useFitStore } from '@/state/fitStore'
import { useCargoStore } from '@/state/cargoStore'
import { trailerOf } from '@/state/trailerStore'
import { FIFTH_WHEEL, KitPart, WithKit, hitchPart } from '@/scene/parts/partsKit'
import { metal } from './materials'
import { trailerSpecs } from '@/state/liveSpecs'

const BALL_RADIUS = 0.025
const SADDLE_RADIUS = 0.45
const SADDLE_THICKNESS = 0.08

const merge = (parts: BufferGeometry[]): BufferGeometry => {
  const merged = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)))!
  for (const p of parts) p.dispose()
  return merged
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number): BufferGeometry => new BoxGeometry(w, h, d).translate(x, y, z)

/**
 * Pintle hook around its throat `t` (chassis axes, the vehicle toward -Z): the lower jaw the drawbar
 * eye rests in, the latch arching over it, the body behind and the plate bolted to the vehicle.
 */
const hookParts = (t: Vec3): BufferGeometry[] => [
  box(0.09, 0.05, 0.12, t.x, t.y - 0.055, t.z + 0.01),
  new TorusGeometry(0.05, 0.016, 5, 8, Math.PI).rotateY(Math.PI / 2).translate(t.x, t.y, t.z),
  box(0.1, 0.17, 0.06, t.x, t.y - 0.02, t.z - 0.08),
  box(0.2, 0.24, 0.03, t.x, t.y - 0.02, t.z - 0.125),
]

/** Tow ball on its neck and seat, the ball's center at the origin. */
const ballParts = (): BufferGeometry[] => [
  new SphereGeometry(BALL_RADIUS * 1.8, 8, 6),
  new CylinderGeometry(0.02, 0.024, 0.05, 6).translate(0, -0.05, 0),
  box(0.09, 0.045, 0.1, 0, -0.095, 0),
]

/** A fifth wheel's riser under its plate: an adjustable one's rises by its step unless lowered. */
const riserHeight = (kind: HitchSpec['kind'], lowered: boolean): number =>
  kind === 'fifthCombined' ? (lowered ? 0.04 : FIFTH_WHEEL_STEP + 0.04) : 0.18

/** Hitch geometry around its coupling point (origin), chassis axes. */
const hitchGeometry = (kind: HitchSpec['kind'], lowered: boolean): BufferGeometry => {
  if (isFifthWheel(kind)) {
    // Saddle plate, its top on the coupling point; on an adjustable one, the riser under it.
    const plate = new CylinderGeometry(SADDLE_RADIUS, SADDLE_RADIUS, SADDLE_THICKNESS, 20).translate(0, -SADDLE_THICKNESS / 2, 0)
    const riserH = riserHeight(kind, lowered)
    const riser = new BoxGeometry(0.7, riserH, 0.5).translate(0, -SADDLE_THICKNESS - riserH / 2, 0)
    return merge([plate, riser])
  }
  if (kind === 'hook') return merge(hookParts({ x: 0, y: 0, z: 0 }))
  // Gooseneck: a large ball on its neck, standing on a plate bolted on the bed floor (7 cm under the ball's center).
  if (kind === 'gooseneck') return merge([new SphereGeometry(0.04, 10, 8), new CylinderGeometry(0.025, 0.03, 0.03, 8).translate(0, -0.045, 0), box(0.3, 0.008, 0.3, 0, -0.064, 0)])
  if (kind === 'ball') return merge([...ballParts(), box(0.06, 0.06, 0.25, 0, -0.1, -0.15)])
  // Combined, like a pintle hook with a ball: the ball on the jaw's outer end, the throat above it and
  // toward the vehicle (`COMBINED_HOOK_OFFSET`); a web joins the ball's seat to the jaw.
  const t = COMBINED_HOOK_OFFSET
  return merge([...ballParts(), ...hookParts(t), box(0.09, 0.09, 0.1, 0, -0.06, t.z / 2)])
}

/**
 * The vehicle's trailer hitch at its coupling point. `lowered`: an adjustable fifth wheel set to its
 * low level (a low semitrailer coupled), drawn that much lower.
 */
export const HitchView = ({ hitch, lowered = false, kit = false }: { hitch: HitchSpec; lowered?: boolean; kit?: boolean }) => {
  const material = useMemo(() => metal(isFifthWheel(hitch.kind) ? '#3b3f45' : '#c9ccd1', 0.45), [hitch.kind])
  const geometry = useMemo(() => hitchGeometry(hitch.kind, lowered), [hitch.kind, lowered])
  useEffect(() => () => material.dispose(), [material])
  useEffect(() => () => geometry.dispose(), [geometry])
  const { x, y, z } = hitch.mount
  const position = [x, y - (lowered ? FIFTH_WHEEL_STEP : 0), z] as const
  const drawn = <mesh geometry={geometry} material={material} position={position} />
  if (isFifthWheel(hitch.kind)) {
    // The kit's plate on the coupling point, its riser fitted under it (the drawn one's box).
    const riser = riserHeight(hitch.kind, lowered)
    return (
      <WithKit use={kit} fallback={drawn}>
        <group position={position}>
          <KitPart name={FIFTH_WHEEL.plate} fallback={drawn} />
          <KitPart name={FIFTH_WHEEL.riser} position={[0, -SADDLE_THICKNESS - riser / 2, 0]} scale={[0.7, riser, 0.5]} />
        </group>
      </WithKit>
    )
  }
  return (
    <WithKit use={kit} fallback={drawn}>
      <KitPart name={hitchPart(hitch.kind)} position={position} fallback={drawn} />
    </WithKit>
  )
}

/**
 * A vehicle's hitches, if it has any (the rear one, a gooseneck ball in the bed); an adjustable fifth
 * wheel drops while a low semitrailer is coupled.
 */
export const VehicleHitch = ({ id, kit = false }: { id: VehicleUnitId; kit?: boolean }) => {
  // Re-rendered when the garage changes the fit.
  useFitStore((s) => s.vehicles[id])
  const { hitch, gooseneck } = fittedHitches[id]
  // Bumped on every coupling.
  useCargoStore((s) => s.revision)
  const trailer = trailerOf(id)
  const lowered = hitch?.kind === 'fifthCombined' && trailer !== null && trailerSpecs[trailer].coupler.kind === 'fifthLow'
  return (
    <>
      {hitch && <HitchView hitch={hitch} lowered={lowered} kit={kit} />}
      {gooseneck && <HitchView hitch={gooseneck} kit={kit} />}
    </>
  )
}
