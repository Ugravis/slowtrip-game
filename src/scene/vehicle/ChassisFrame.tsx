import { useEffect, useMemo } from 'react'
import type { Vector3 } from 'three'
import { RAIL_X, buildFrameLayout, frameRails, type VehicleSpec } from '@/game/vehicle'
import { CHASSIS_PARTS, KitGeometries, type KitGeometry } from '@/scene/parts/partsKit'
import { ANCHOR_COLOR, ghost, metal } from './materials'

export { RAIL_X }

/**
 * See-through ladder frame (the chassis body is one rigid body: the frame is a
 * reading aid), opaque spring brackets at the simulated top anchors, and the
 * center of mass the simulation uses. Road cars (`roadLayout`) are unibodies: low
 * floor rails cut around the wheels (see `buildFrameLayout`), the spring anchors
 * sitting in the body's towers. `kit` (a drawn vehicle): the kit's opaque rails, crossmembers and brackets
 * instead, without the reading aids (anchors, center of mass).
 */
export const ChassisFrame = ({ spec, anchors, kit = false }: { spec: VehicleSpec; anchors: Vector3[]; kit?: boolean }) => (
  <KitGeometries use={kit} names={FRAME_PARTS}>
    {(k) => <FrameView spec={spec} anchors={anchors} kit={k} />}
  </KitGeometries>
)

const FRAME_PARTS = {
  rail: CHASSIS_PARTS.rail,
  crossmember: CHASSIS_PARTS.crossmember,
  bracket: CHASSIS_PARTS.bracket,
}

const FrameView = ({ spec, anchors, kit }: { spec: VehicleSpec; anchors: Vector3[]; kit?: KitGeometry<keyof typeof FRAME_PARTS> }) => {
  const materials = useMemo(() => ({ frame: ghost(), bracket: metal('#4b5560'), com: metal('#f0c419', 0.4), anchor: metal(ANCHOR_COLOR) }), [])
  useEffect(
    () => () => {
      for (const m of Object.values(materials)) m.dispose()
    },
    [materials],
  )
  const unibody = spec.roadLayout !== undefined
  const frame = useMemo(() => buildFrameLayout(spec), [spec])
  const railBottom = frameRails(spec).bottom

  return (
    <group>
      {kit ? (
        <>
          {/* The rail's web faces +x: turned on the left so it is outside, the channel open inward. */}
          {frame.rails.map((b, i) => (
            <mesh
              key={`r${i}`}
              geometry={kit.geometry.rail}
              material={kit.material}
              position={[b.center.x, b.center.y, b.center.z]}
              rotation-y={b.center.x < 0 ? Math.PI : 0}
              scale={b.size}
            />
          ))}
          {frame.crossmembers.map((b, i) => (
            <mesh
              key={`c${i}`}
              geometry={kit.geometry.crossmember}
              material={kit.material}
              position={[b.center.x, b.center.y, b.center.z]}
              scale={b.size}
            />
          ))}
        </>
      ) : (
        [...frame.rails, ...frame.crossmembers].map((b, i) => (
          <mesh key={i} material={materials.frame} position={[b.center.x, b.center.y, b.center.z]} renderOrder={1}>
            <boxGeometry args={b.size} />
          </mesh>
        ))
      )}
      {/* Brackets from the rail out to each spring anchor, which they hold from above. */}
      {anchors.map((a, i) => {
        if (unibody)
          return kit ? null : (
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
            {kit ? (
              // The gusset runs from the rail (-x) out to the spring top (+x): turned on the left.
              <mesh
                geometry={kit.geometry.bracket}
                material={kit.material}
                position={[(side * (inner + outer)) / 2, (bottom + top) / 2, a.z]}
                rotation-y={side < 0 ? Math.PI : 0}
                scale={[outer - inner, top - bottom, 0.16]}
              />
            ) : (
              <>
                <mesh material={materials.bracket} position={[(side * (inner + outer)) / 2, (bottom + top) / 2, a.z]}>
                  <boxGeometry args={[outer - inner, top - bottom, 0.16]} />
                </mesh>
                <mesh material={materials.anchor} position={a}>
                  <sphereGeometry args={[0.035, 10, 8]} />
                </mesh>
              </>
            )}
          </group>
        )
      })}
      {!kit && (
        <mesh material={materials.com} position={[spec.centerOfMass.x, spec.centerOfMass.y, spec.centerOfMass.z]}>
          <sphereGeometry args={[0.07, 14, 10]} />
        </mesh>
      )}
    </group>
  )
}
