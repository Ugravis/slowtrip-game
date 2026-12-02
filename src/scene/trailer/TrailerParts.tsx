import { useEffect, useMemo } from 'react'
import { BoxGeometry, CylinderGeometry, TorusGeometry, type BufferGeometry, type Material } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { VehicleTuning } from '@/game/vehicle'
import type { TrailerSpec } from '@/game/trailer'
import { ghost, metal } from '@/scene/vehicle/materials'

interface Part {
  geometry: BufferGeometry
  material: Material
  position: [number, number, number]
}

/**
 * What tells the trailers apart beyond their body volumes: the coupler (a ball socket, a drawbar eye,
 * a kingpin plate; an adjustable drawbar tilted from its hinge to the eye, set `drawbarOffset` up), the stands (a jockey wheel, landing legs: stowed out of sight while `coupled`), and the
 * body's look (a tarp, a box van's walls, a tank).
 */
export const TrailerParts = ({
  spec,
  tuning,
  coupled,
  drawbarOffset = 0,
}: {
  spec: TrailerSpec
  tuning: VehicleTuning
  coupled: boolean
  drawbarOffset?: number
}) => {
  const materials = useMemo(
    () => ({
      steel: metal('#3b3f45', 0.5),
      coupler: metal('#c9ccd1', 0.4),
      tire: metal('#1d1f22', 0.9),
      tarp: ghost('#4f7a4a'),
      walls: ghost('#e6e6e6'),
      tank: ghost('#c0c6cc'),
    }),
    [],
  )
  useEffect(
    () => () => {
      for (const m of Object.values(materials)) m.dispose()
    },
    [materials],
  )

  const parts = useMemo(() => {
    const out: Part[] = []
    const c = spec.coupler.mount
    if (spec.coupler.kind === 'ball') out.push({ geometry: new CylinderGeometry(0.05, 0.05, 0.08, 10), material: materials.coupler, position: [c.x, c.y, c.z] })
    else if (spec.coupler.kind === 'hook')
      out.push({ geometry: new TorusGeometry(0.06, 0.018, 6, 14).rotateX(Math.PI / 2), material: materials.coupler, position: [c.x, c.y, c.z] })
    // Kingpin plate under the nose, the pin hanging from its center into the saddle.
    else
      out.push({
        geometry: mergeGeometries([
          new BoxGeometry(2.2, 0.04, 1.6).translate(0, 0.02, 0.3).toNonIndexed(),
          new CylinderGeometry(0.045, 0.045, 0.09, 10).translate(0, -0.045, 0).toNonIndexed(),
        ])!,
        material: materials.steel,
        position: [c.x, c.y, c.z],
      })

    const top = spec.coupler.kind === 'ball' || spec.coupler.kind === 'hook' ? c.y : 0
    for (const s of spec.stands) {
      const foot = s.center.y - s.halfExtents.y
      const height = top - foot
      // A tube from the drawbar or the floor down to the foot; the jockey wheel's or the leg's pad at its end.
      out.push({ geometry: new BoxGeometry(0.07, height, 0.07).translate(0, -height / 2, 0), material: materials.steel, position: [s.center.x, top, s.center.z] })
      const pad =
        spec.stands.length === 1
          ? new CylinderGeometry(0.09, 0.09, 0.06, 12).rotateZ(Math.PI / 2).translate(0, 0.09, 0)
          : new BoxGeometry(s.halfExtents.x * 2, s.halfExtents.y * 2, s.halfExtents.z * 2).translate(0, s.halfExtents.y, 0)
      out.push({ geometry: pad, material: spec.stands.length === 1 ? materials.tire : materials.steel, position: [s.center.x, foot, s.center.z] })
    }

    const body = spec.body[spec.body.length - 1]!
    const h = body.halfExtents
    const b = body.center
    if (spec.look === 'tarp') out.push({ geometry: new BoxGeometry(h.x * 2 - 0.04, h.y * 1.4, h.z * 2 - 0.04), material: materials.tarp, position: [b.x, b.y + h.y * 0.3, b.z] })
    else if (spec.look === 'boxVan') out.push({ geometry: new BoxGeometry(h.x * 2 - 0.04, h.y * 2 - 0.04, h.z * 2 - 0.04), material: materials.walls, position: [b.x, b.y, b.z] })
    else if (spec.look === 'tanker')
      out.push({ geometry: new CylinderGeometry(h.x - 0.05, h.x - 0.05, h.z * 2 - 0.1, 24).rotateX(Math.PI / 2), material: materials.tank, position: [b.x, b.y, b.z] })

    if (spec.look === 'boxVan' || spec.look === 'tanker') {
      // Bodywork over the wheels: mudguards over each side's wheels, from the wheels' top up to the floor
      // (the tanker's subframe sits high: a deep skirt); the rear underrun bar carrying the lamps.
      const first = spec.axles[0]!.z
      const last = spec.axles[spec.axles.length - 1]!.z
      const r = spec.wheelRadius
      const span = last - first + 2 * r + 0.3
      const wheelTop = spec.mountHeight - tuning.restLength + r + 0.06
      const top = 0
      const height = Math.max(0.04, top - wheelTop)
      for (const side of [-1, 1])
        out.push({
          geometry: new BoxGeometry(spec.wheelWidth + 0.12, height, span),
          material: spec.look === 'tanker' ? materials.tank : materials.walls,
          position: [side * spec.track / 2, wheelTop + height / 2, (first + last) / 2],
        })
      const rear = Math.max(...spec.body.map((v) => v.center.z + v.halfExtents.z))
      out.push({
        geometry: new BoxGeometry(spec.tailLamps.x * 2 + 0.2, 0.1, 0.08),
        material: materials.steel,
        position: [0, spec.tailLamps.y, rear - 0.04],
      })
      // Its posts up to the floor.
      for (const side of [-1, 1])
        out.push({
          geometry: new BoxGeometry(0.06, -spec.tailLamps.y, 0.06),
          material: materials.steel,
          position: [side * spec.tailLamps.x * 0.6, spec.tailLamps.y / 2, rear - 0.1],
        })
    }
    return out
  }, [spec, tuning, materials])
  useEffect(
    () => () => {
      for (const p of parts) p.geometry.dispose()
    },
    [parts],
  )

  // Adjustable drawbar: hinged where the fixed one ends, its eye moved to the hitch's height.
  const c = spec.coupler.mount
  const fixed = spec.body.find((b) => Math.abs(b.center.z - b.halfExtents.z - c.z) < 0.05)
  const hingeZ = fixed ? fixed.center.z + fixed.halfExtents.z : c.z
  const barLength = Math.hypot(hingeZ - c.z, drawbarOffset)
  const barTilt = Math.atan2(drawbarOffset, hingeZ - c.z)
  const adjustable = spec.coupler.drawbarRange !== undefined && drawbarOffset !== 0

  const standCount = spec.stands.length * 2
  const firstStand = 1
  return (
    <group>
      {adjustable && (
        <mesh material={materials.steel} position={[c.x, c.y + drawbarOffset / 2, (hingeZ + c.z) / 2]} rotation-x={barTilt}>
          <boxGeometry args={[0.1, 0.08, barLength]} />
        </mesh>
      )}
      {parts.map((p, i) => {
        const isStand = i >= firstStand && i < firstStand + standCount
        // The coupler (first part) rides on the drawbar's eye.
        const lift = i === 0 ? drawbarOffset : 0
        return (
          <mesh
            key={i}
            visible={!(isStand && coupled)}
            geometry={p.geometry}
            material={p.material}
            position={[p.position[0], p.position[1] + lift, p.position[2]]}
            renderOrder={p.material.transparent ? 1 : 0}
          />
        )
      })}
    </group>
  )
}
