import { useEffect, useMemo } from 'react'
import { CylinderGeometry, Object3D, Vector3, type Material } from 'three'
import {
  VEHICLES,
  axleRestOffset,
  buildDrivelineLayout,
  buildWheelSpecs,
  type Box,
  type EnginePart,
  type SolidAxleSpec,
  type VehicleId,
} from '@/game/vehicle'
import { CHASSIS_PARTS, MECH_SHAFT, mechParts, useKit } from '@/scene/parts/partsKit'
import { ChassisFrame } from '@/scene/vehicle/ChassisFrame'
import { PROP_RADIUS } from '@/scene/vehicle/Driveline'
import { ghost } from '@/scene/vehicle/materials'
import { ghostLinks, springAnchors } from '@/scene/vehicle/SolidAxleRig'
import { placeBetween } from '@/scene/vehicle/suspensionLayout'

/** A solid axle vehicle's whole mechanism at rest, kit parts only (the wheels see-through): how the game puts them together. */
export const MechanismExample = ({ id, engine }: { id: VehicleId; engine: EnginePart }) => {
  const { spec, tuning } = VEHICLES[id]
  const kit = useKit()
  const solid = spec as SolidAxleSpec
  const wheelMat = useMemo(() => ghost('#9aa4ad'), [])
  const tire = useMemo(() => new CylinderGeometry(solid.wheelRadius, solid.wheelRadius, solid.wheelWidth, 16).rotateZ(Math.PI / 2), [solid])
  useEffect(() => () => void (wheelMat.dispose(), tire.dispose()), [wheelMat, tire])

  const parts = useMemo(() => {
    const l = buildDrivelineLayout(solid)
    const axles = solid.axles.map((_, a) => axleRestOffset(solid, tuning, a))
    const at = (p: { x: number; y: number; z: number }) => new Vector3(p.x, p.y, p.z)
    const rod = (a: Vector3, b: Vector3, radius: number) => {
      const o = new Object3D()
      placeBetween(a, b, radius, o)
      return { position: o.position.clone(), quaternion: o.quaternion.clone(), scale: o.scale.clone() }
    }
    const diffs = axles.map(at)
    // Propshafts down the chain (through-drive: from the axle ahead), the gearbox output to the transfer case.
    const shafts = l.propFrom ? solid.axles.map((_, a) => rod(l.propSource[a]! < 0 ? at(l.propFrom!) : diffs[l.propSource[a]!]!, diffs[a]!, PROP_RADIUS)) : []
    const input = l.gearboxOut && l.transferIn ? [l.gearboxOut, l.transferIn] : l.clutchShaft
    if (input) shafts.push(rod(at(input[0]!), at(input[1]!), PROP_RADIUS * 1.3))
    const springs = springAnchors(solid).map((s) => rod(s.top, s.seat.clone().add(diffs[s.axle]!), 1))
    const links = ghostLinks(solid).map((g) => rod(g.chassis, g.onAxle.clone().add(diffs[g.axle]!), 0.03))
    return { l, axles: diffs, shafts, springs, links, wheels: buildWheelSpecs(solid) }
  }, [solid, tuning])

  const mat = Object.values(kit)[0]?.material as Material | undefined
  const names = mechParts(engine)
  const part = (name: string, b: Box | null, key: string) =>
    b && <mesh key={key} geometry={kit[name]?.geometry} material={mat} position={[b.center.x, b.center.y, b.center.z]} scale={b.size} />
  const h = solid.housingHalfExtents
  const diff = solid.diffRadius * 2.1

  // Standing on the ground: the wheels' bottom at y = 0.
  const w0 = parts.wheels[0]!
  const lift = solid.wheelRadius - (parts.axles[w0.axle]!.y + w0.mount.y)

  return (
    <group position-y={lift}>
      <ChassisFrame spec={solid} anchors={springAnchors(solid).map((s) => s.top)} kit />
      {part(names.engine, parts.l.engine, 'engine')}
      {part(names.sump, parts.l.sump, 'sump')}
      {part(names.gearbox, parts.l.gearbox, 'gearbox')}
      {part(names.transferCase, parts.l.transferCase, 'transfer')}
      {parts.shafts.map((s, i) => (
        <mesh key={`s${i}`} geometry={kit[MECH_SHAFT]?.geometry} material={mat} {...s} />
      ))}
      {parts.springs.map((s, i) => (
        <mesh key={`k${i}`} geometry={kit[CHASSIS_PARTS.coil]?.geometry} material={mat} {...s} />
      ))}
      {parts.links.map((s, i) => (
        <mesh key={`l${i}`} geometry={kit[CHASSIS_PARTS.link]?.geometry} material={mat} {...s} />
      ))}
      {parts.axles.map((c, a) => (
        <group key={`a${a}`} position={c}>
          <mesh geometry={kit[CHASSIS_PARTS.housing]?.geometry} material={mat} scale={[h.x * 2, h.y * 2, h.z * 2]} />
          <mesh geometry={kit[names.diff]?.geometry} material={mat} scale={diff} />
          <mesh geometry={kit[CHASSIS_PARTS.link]?.geometry} material={mat} rotation-z={Math.PI / 2} scale={[0.035, solid.track, 0.035]} />
          {[-1, 1].map((side) => (
            <mesh
              key={side}
              geometry={kit[CHASSIS_PARTS.springSeat]?.geometry}
              material={mat}
              position={[side * solid.springSpacing, solid.seatY / 2, 0]}
              scale={[0.15, solid.seatY + 0.04, 0.15]}
            />
          ))}
        </group>
      ))}
      {solid.fuel.tanks.map((t, i) => (
        <mesh
          key={`t${i}`}
          geometry={kit[t.shape === 'box' ? CHASSIS_PARTS.tankBox : CHASSIS_PARTS.tankDrum]?.geometry}
          material={mat}
          position={[t.center.x, t.center.y, t.center.z]}
          scale={[t.size.x, t.size.y, t.size.z]}
        />
      ))}
      {parts.wheels.map((w, i) => {
        const c = parts.axles[w.axle]!
        return <mesh key={`w${i}`} geometry={tire} material={wheelMat} position={[c.x + w.mount.x, c.y + w.mount.y, c.z + w.mount.z]} renderOrder={1} />
      })}
    </group>
  )
}
