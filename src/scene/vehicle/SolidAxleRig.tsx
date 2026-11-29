import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { InstancedMesh, Object3D, Vector3, type Group } from 'three'
import { buildWheelSpecs, totalMass, type SolidAxleSpec, type VehicleSim } from '@/game/vehicle'
import { RAIL_X, RAIL_Y } from './ChassisFrame'
import { ANCHOR_COLOR, SPRING_COLOR, ghost, metal } from './materials'
import { placeBetween } from './suspensionLayout'
import { createLinkGeometry, createRimGeometry, createSpringGeometry, createTireGeometry } from './vehicleGeometry'
import { Wheel, updateWheel, useWheelHandles } from './Wheel'

/**
 * One axle body, rendered inside it: its colliders (housing box, differential
 * ball), the rigid beam joining the two hubs, the spring seats, and the wheels.
 */
export const SolidAxleAssembly = ({
  spec,
  axle,
  sim,
}: {
  spec: SolidAxleSpec
  axle: 0 | 1
  sim: RefObject<VehicleSim | null>
}) => {
  const wheels = useMemo(() => buildWheelSpecs(spec).filter((w) => w.axle === axle), [spec, axle])
  const assets = useMemo(
    () => ({
      tire: createTireGeometry(spec.wheelRadius, spec.wheelWidth),
      rim: createRimGeometry(spec.wheelRadius, spec.wheelWidth),
      rimMat: metal('#bfc4c9', 0.35),
      housing: metal('#55606c'),
      anchor: metal(ANCHOR_COLOR),
    }),
    [spec],
  )
  useEffect(
    () => () => {
      for (const a of Object.values(assets)) a.dispose()
    },
    [assets],
  )
  const handles = useWheelHandles(wheels.length)
  const staticLoad = (totalMass(spec) * 9.81) / 4
  const h = spec.housingHalfExtents

  useFrame(() => {
    const s = sim.current
    if (!s) return
    wheels.forEach((_, i) => updateWheel(handles[i]!, s.wheelStates[axle * 2 + i]!, staticLoad))
  })

  return (
    <group>
      <mesh material={assets.housing}>
        <boxGeometry args={[h.x * 2, h.y * 2, h.z * 2]} />
      </mesh>
      <mesh material={assets.housing}>
        <sphereGeometry args={[spec.diffRadius, 14, 10]} />
      </mesh>
      {/* The beam: both hubs belong to this one rigid body. */}
      <mesh material={assets.housing} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.035, 0.035, spec.track, 8]} />
      </mesh>
      {/* Spring seats welded on the beam, where the simulated spring pushes on the axle. */}
      {[-1, 1].map((side) => (
        <group key={side} position={[side * spec.springSpacing, 0, 0]}>
          <mesh material={assets.housing} position-y={spec.seatY / 2}>
            <boxGeometry args={[0.15, spec.seatY + 0.04, 0.15]} />
          </mesh>
          <mesh material={assets.anchor} position-y={spec.seatY}>
            <sphereGeometry args={[0.035, 10, 8]} />
          </mesh>
        </group>
      ))}
      {wheels.map((w, i) => (
        <group key={w.side} position={[w.mount.x, w.mount.y, w.mount.z]}>
          <Wheel side={w.side} tire={assets.tire} rim={assets.rim} rimMaterial={assets.rimMat} handles={handles[i]!} />
        </group>
      ))}
    </group>
  )
}

/** Spring top (chassis) and seat (axle) of each coil-over, exactly where the sim applies its force. */
export const springAnchors = (spec: SolidAxleSpec) =>
  buildWheelSpecs(spec).map((w) => ({
    axle: w.axle,
    top: new Vector3(w.side * spec.springSpacing, spec.springTopY, w.axle === 0 ? -spec.wheelBase / 2 : spec.wheelBase / 2),
    seat: new Vector3(w.side * spec.springSpacing, spec.seatY, 0),
  }))

/** A see-through link between a chassis point and an axle point (reading aid, not simulated). */
interface GhostLink {
  axle: 0 | 1
  chassis: Vector3
  onAxle: Vector3
}

/**
 * How the axle is located: two trailing links and a panhard rod per axle. The
 * simulation does this with a joint (heave and roll free), so they are see-through.
 */
const ghostLinks = (spec: SolidAxleSpec): GhostLink[] =>
  ([0, 1] as const).flatMap((axle) => {
    const z = axle === 0 ? -spec.wheelBase / 2 : spec.wheelBase / 2
    const inward = axle === 0 ? 1 : -1
    return [
      ...[-1, 1].map((side) => ({
        axle,
        chassis: new Vector3(side * RAIL_X, RAIL_Y, z + inward * 1.0),
        onAxle: new Vector3(side * 0.45, -0.06, 0),
      })),
      { axle, chassis: new Vector3(RAIL_X, RAIL_Y, z + inward * 0.15), onAxle: new Vector3(-0.55, 0.05, 0) },
    ]
  })

/** The four coil-overs and the locating links, in world space: they span the chassis and an axle body. */
export const SolidAxleSprings = ({
  spec,
  chassisRef,
  axleRefs,
}: {
  spec: SolidAxleSpec
  chassisRef: RefObject<Group | null>
  axleRefs: [RefObject<Group | null>, RefObject<Group | null>]
}) => {
  const anchors = useMemo(() => springAnchors(spec), [spec])
  const links = useMemo(() => ghostLinks(spec), [spec])
  const assets = useMemo(
    () => ({ spring: createSpringGeometry(), link: createLinkGeometry(), material: metal(SPRING_COLOR, 0.4), ghostMat: ghost() }),
    [],
  )
  useEffect(
    () => () => {
      for (const a of Object.values(assets)) a.dispose()
    },
    [assets],
  )
  const meshRef = useRef<InstancedMesh>(null)
  const linksRef = useRef<InstancedMesh>(null)
  const tmp = useMemo(() => ({ dummy: new Object3D(), a: new Vector3(), b: new Vector3() }), [])

  useFrame(() => {
    const chassis = chassisRef.current
    const axles = [axleRefs[0].current, axleRefs[1].current]
    const mesh = meshRef.current
    const linkMesh = linksRef.current
    if (!chassis || !axles[0] || !axles[1] || !mesh || !linkMesh) return
    chassis.updateWorldMatrix(true, false)
    axles[0].updateWorldMatrix(true, false)
    axles[1].updateWorldMatrix(true, false)
    anchors.forEach((s, i) => {
      tmp.a.copy(s.top).applyMatrix4(chassis.matrixWorld)
      tmp.b.copy(s.seat).applyMatrix4(axles[s.axle]!.matrixWorld)
      placeBetween(tmp.a, tmp.b, 1, tmp.dummy)
      tmp.dummy.updateMatrix()
      mesh.setMatrixAt(i, tmp.dummy.matrix)
    })
    links.forEach((l, i) => {
      tmp.a.copy(l.chassis).applyMatrix4(chassis.matrixWorld)
      tmp.b.copy(l.onAxle).applyMatrix4(axles[l.axle]!.matrixWorld)
      placeBetween(tmp.a, tmp.b, 0.03, tmp.dummy)
      tmp.dummy.updateMatrix()
      linkMesh.setMatrixAt(i, tmp.dummy.matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
    linkMesh.instanceMatrix.needsUpdate = true
  })

  return (
    <>
      <instancedMesh ref={meshRef} args={[assets.spring, assets.material, anchors.length]} frustumCulled={false} />
      <instancedMesh ref={linksRef} args={[assets.link, assets.ghostMat, links.length]} frustumCulled={false} renderOrder={1} />
    </>
  )
}
