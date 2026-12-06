import { useFrame } from '@react-three/fiber'
import { Suspense, useEffect, useMemo, useRef, type RefObject } from 'react'
import { InstancedMesh, Object3D, Vector3, type Group } from 'three'
import { buildWheelSpecs, frameRails, totalMass, type SolidAxleSpec, type VehicleSim } from '@/game/vehicle'
import { CHASSIS_PARTS, KitGeometries, type KitGeometry } from '@/scene/parts/partsKit'
import { RAIL_X } from './ChassisFrame'
import { ANCHOR_COLOR, SPRING_COLOR, ghost, metal } from './materials'
import { placeBetween } from './suspensionLayout'
import { createLinkGeometry, createRimGeometry, createSpringGeometry, createTireGeometry } from './vehicleGeometry'
import { ModelWheel } from './ModelWheel'
import { Wheel, updateWheel, useWheelHandles } from './Wheel'

/**
 * One axle body, rendered inside it: its colliders (housing box, differential
 * ball), the rigid beam joining the two hubs, the spring seats, and the wheels: the body model's wheel
 * when there is one (`model`), the drawn one meanwhile or else. `kit`: the kit's housing, beam and seats, without
 * the spring anchors (reading aids).
 */
export const SolidAxleAssembly = ({
  spec,
  axle,
  sim,
  model,
  kit = false,
}: {
  spec: SolidAxleSpec
  model?: string
  kit?: boolean
  axle: number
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
  const handles = useWheelHandles(wheels.length, spec.wheelRadius, spec.wheelWidth)
  const staticLoad = (totalMass(spec) * 9.81) / (spec.axles.length * 2)
  const h = spec.housingHalfExtents

  useFrame(() => {
    const s = sim.current
    // Asleep: parked, nothing moved since the last frame.
    if (!s || s.chassis.isSleeping()) return
    wheels.forEach((_, i) => updateWheel(handles[i]!, s.wheelStates[axle * 2 + i]!, staticLoad))
  })

  return (
    <group>
      <KitGeometries use={kit} names={AXLE_PARTS}>
        {(k) => (
          <>
            {k ? (
              <mesh geometry={k.geometry.housing} material={k.material} scale={[h.x * 2, h.y * 2, h.z * 2]} />
            ) : (
              <mesh material={assets.housing}>
                <boxGeometry args={[h.x * 2, h.y * 2, h.z * 2]} />
              </mesh>
            )}
            {/* The differential ball (a collider): the driveline's kit differential stands for it on a drawn vehicle. */}
            {!k && (
              <mesh material={assets.housing}>
                <sphereGeometry args={[spec.diffRadius, 14, 10]} />
              </mesh>
            )}
            {/* The beam: both hubs belong to this one rigid body. */}
            {k ? (
              <mesh geometry={k.geometry.link} material={k.material} rotation-z={Math.PI / 2} scale={[0.035, spec.track, 0.035]} />
            ) : (
              <mesh material={assets.housing} rotation-z={Math.PI / 2}>
                <cylinderGeometry args={[0.035, 0.035, spec.track, 8]} />
              </mesh>
            )}
            {/* Spring seats welded on the beam, where the simulated spring pushes on the axle. */}
            {[-1, 1].map((side) => (
              <group key={side} position={[side * spec.springSpacing, 0, 0]}>
                {k ? (
                  <mesh
                    geometry={k.geometry.seat}
                    material={k.material}
                    position-y={spec.seatY / 2}
                    scale={[0.15, spec.seatY + 0.04, 0.15]}
                  />
                ) : (
                  <>
                    <mesh material={assets.housing} position-y={spec.seatY / 2}>
                      <boxGeometry args={[0.15, spec.seatY + 0.04, 0.15]} />
                    </mesh>
                    <mesh material={assets.anchor} position-y={spec.seatY}>
                      <sphereGeometry args={[0.035, 10, 8]} />
                    </mesh>
                  </>
                )}
              </group>
            ))}
          </>
        )}
      </KitGeometries>
      {wheels.map((w, i) => (
        <group key={w.side} position={[w.mount.x, w.mount.y, w.mount.z]}>
          {model ? (
            <Suspense fallback={<Wheel tire={assets.tire} rim={assets.rim} rimMaterial={assets.rimMat} handles={handles[i]!} />}>
              <ModelWheel url={model} handles={handles[i]!} mirror={w.side < 0} />
            </Suspense>
          ) : (
            <Wheel tire={assets.tire} rim={assets.rim} rimMaterial={assets.rimMat} handles={handles[i]!} />
          )}
        </group>
      ))}
    </group>
  )
}

const AXLE_PARTS = {
  housing: CHASSIS_PARTS.housing,
  link: CHASSIS_PARTS.link,
  seat: CHASSIS_PARTS.springSeat,
}

/** Spring top (chassis) and seat (axle) of each coil-over, exactly where the sim applies its force. */
export const springAnchors = (spec: SolidAxleSpec) =>
  buildWheelSpecs(spec).map((w) => ({
    axle: w.axle,
    top: new Vector3(w.side * spec.springSpacing, spec.springTopY, spec.axles[w.axle]!.z),
    seat: new Vector3(w.side * spec.springSpacing, spec.seatY, 0),
  }))

/** A see-through link between a chassis point and an axle point (reading aid, not simulated). */
interface GhostLink {
  axle: number
  chassis: Vector3
  onAxle: Vector3
}

/**
 * How the axle is located: two trailing links and a panhard rod per axle. The
 * simulation does this with a joint (heave and roll free), so they are see-through.
 */
export const ghostLinks = (spec: SolidAxleSpec): GhostLink[] => {
  const railY = frameRails(spec).y
  return spec.axles.flatMap(({ z }, axle) => {
    const inward = z < 0 ? 1 : -1
    return [
      ...[-1, 1].map((side) => ({
        axle,
        chassis: new Vector3(side * RAIL_X, railY, z + inward * 1.0),
        onAxle: new Vector3(side * 0.45, -0.06, 0),
      })),
      { axle, chassis: new Vector3(RAIL_X, railY, z + inward * 0.15), onAxle: new Vector3(-0.55, 0.05, 0) },
    ]
  })
}

/** The coil-overs and the locating links, in world space: they span the chassis and an axle body. */
export const SolidAxleSprings = ({ kit = false, ...props }: SolidAxleSpringsProps & { kit?: boolean }) => (
  <KitGeometries use={kit} names={SPRING_PARTS}>
    {(k) => <SolidAxleSpringsView {...props} kit={k} />}
  </KitGeometries>
)

const SPRING_PARTS = { coil: CHASSIS_PARTS.coil, link: CHASSIS_PARTS.link }

interface SolidAxleSpringsProps {
  spec: SolidAxleSpec
  sim: RefObject<VehicleSim | null>
  chassisRef: RefObject<Group | null>
  axleRefs: RefObject<Group | null>[]
}

const SolidAxleSpringsView = ({
  spec,
  sim,
  chassisRef,
  axleRefs,
  kit,
}: SolidAxleSpringsProps & {
  kit?: KitGeometry<keyof typeof SPRING_PARTS>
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
  const tmp = useMemo(
    () => ({
      dummy: new Object3D(),
      a: new Vector3(),
      b: new Vector3(),
      placed: false,
    }),
    [],
  )

  useFrame(() => {
    const chassis = chassisRef.current
    const axles = axleRefs.map((r) => r.current)
    const mesh = meshRef.current
    const linkMesh = linksRef.current
    if (!chassis || axles.some((a) => !a) || !mesh || !linkMesh) return
    // Parked and asleep: nothing moved since the last frame (placed once: a remount, the kit loaded, starts empty).
    if (tmp.placed && sim.current?.chassis.isSleeping()) return
    tmp.placed = true
    chassis.updateWorldMatrix(true, false)
    for (const a of axles) a!.updateWorldMatrix(true, false)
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
      {/* The kit's coils and links, in its own colors (a drawn vehicle has no reading aids). */}
      <instancedMesh ref={meshRef} args={[kit?.geometry.coil ?? assets.spring, kit ? kit.material : assets.material, anchors.length]} frustumCulled={false} />
      <instancedMesh
        ref={linksRef}
        args={[kit?.geometry.link ?? assets.link, kit ? kit.material : assets.ghostMat, links.length]}
        frustumCulled={false}
        renderOrder={kit ? 0 : 1}
      />
    </>
  )
}
