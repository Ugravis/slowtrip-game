import { useEffect, useMemo } from 'react'
import type { Vector3 } from 'three'
import { bodyBounds, type VehicleSpec } from '@/game/vehicle'
import { ANCHOR_COLOR, ghost, metal } from './materials'

/** Ladder frame rails, in chassis space. */
export const RAIL_X = 0.45
export const RAIL_Y = -0.06
const RAIL_H = 0.12

/**
 * See-through ladder frame (the chassis body is one rigid body: the frame is a
 * reading aid), opaque spring brackets at the simulated top anchors, and the
 * center of mass the simulation uses. Road cars (`roadLayout`) are unibodies: only
 * a subframe across each axle, the spring anchors sitting in the body's towers.
 */
export const ChassisFrame = ({ spec, anchors }: { spec: VehicleSpec; anchors: Vector3[] }) => {
  const materials = useMemo(() => ({ frame: ghost(), bracket: metal('#4b5560'), com: metal('#f0c419', 0.4), anchor: metal(ANCHOR_COLOR) }), [])
  useEffect(
    () => () => {
      for (const m of Object.values(materials)) m.dispose()
    },
    [materials],
  )
  const { min, max } = bodyBounds(spec)
  const length = max.z - min.z - 0.2
  const unibody = spec.roadLayout !== undefined
  const axleZ = spec.axles.map((a) => a.z)
  const crossZ = unibody ? axleZ : [min.z + 0.15, ...axleZ, max.z - 0.15]
  const railBottom = RAIL_Y - RAIL_H / 2

  return (
    <group>
      {!unibody &&
        [-1, 1].map((side) => (
          <mesh key={side} material={materials.frame} position={[side * RAIL_X, RAIL_Y, (min.z + max.z) / 2]} renderOrder={1}>
            <boxGeometry args={[0.1, RAIL_H, length]} />
          </mesh>
        ))}
      {crossZ.map((z) => (
        <mesh key={z} material={materials.frame} position={[0, RAIL_Y, z]} renderOrder={1}>
          <boxGeometry args={[RAIL_X * 2, 0.08, 0.08]} />
        </mesh>
      ))}
      {/* Brackets from the rail out to each spring anchor, which they hold from above. */}
      {anchors.map((a, i) => {
        if (unibody)
          return (
            <mesh key={i} material={materials.anchor} position={a}>
              <sphereGeometry args={[0.035, 10, 8]} />
            </mesh>
          )
        const side = Math.sign(a.x)
        const inner = RAIL_X
        const outer = Math.abs(a.x) + 0.09
        // Up from the rail to the anchor, or down to it when the anchor hangs below the rail (lift brackets).
        const bottom = Math.min(railBottom, a.y - 0.03)
        const top = Math.max(railBottom, a.y + 0.03)
        return (
          <group key={i}>
            <mesh
              material={materials.bracket}
              position={[(side * (inner + outer)) / 2, (bottom + top) / 2, a.z]}
            >
              <boxGeometry args={[outer - inner, top - bottom, 0.16]} />
            </mesh>
            <mesh material={materials.anchor} position={a}>
              <sphereGeometry args={[0.035, 10, 8]} />
            </mesh>
          </group>
        )
      })}
      <mesh material={materials.com} position={[spec.centerOfMass.x, spec.centerOfMass.y, spec.centerOfMass.z]}>
        <sphereGeometry args={[0.07, 14, 10]} />
      </mesh>
    </group>
  )
}
