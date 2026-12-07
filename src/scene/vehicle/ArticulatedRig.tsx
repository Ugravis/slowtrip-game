import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react'
import { BoxGeometry, CylinderGeometry, InstancedMesh, type Mesh, MeshStandardMaterial, Object3D, Quaternion, SphereGeometry, Vector3, type Group } from 'three'
import type { Vec3 } from '@/game/core/math'
import { distance } from '@/game/mechanism'
import { isArticulated, swingPoint, totalMass, type ArticulationSpec, type IndependentSpec, type Ignition, type VehicleDamage, type VehicleSim } from '@/game/vehicle'
import { BayEdges, DRIVEN_PART, DRIVEN_SHAFT, FINAL_DRIVE, IDLE, LOCKED, SHAFT_AXIS, createShaftMaterial, createStripeTexture, EngineXrayView, paintEngine } from './Driveline'
import { ANCHOR_COLOR, SPRING_COLOR, ghost, metal } from './materials'
import { placeBetween } from './suspensionLayout'
import { createRimGeometry, createSpringGeometry, createTireGeometry } from './vehicleGeometry'
import { Wheel, updateWheel, useWheelHandles } from './Wheel'

export type ArticulatedSpec = IndependentSpec & { articulation: ArticulationSpec }

/** Propshaft line under the hinge, chassis y: the double cardan sits on the hinge's axis there. */
const SHAFT_Y = -0.25
const PROP_RADIUS = 0.045
/** Axle housings, drawn like the solid axles' (see `SolidAxleAssembly`): box, differential ball, beam between the hubs. */
const HOUSING = { x: 0.62, y: 0.13, z: 0.13 }
const DIFF_RADIUS = 0.28
const BEAM_RADIUS = 0.05
/** Rear coil springs: seats on the beam above its center line, tops on the rear frame (chassis y). */
const SEAT_Y = 0.15
const SPRING_TOP_Y = 0.45
/** Colored drive box just enclosing the differential ball, as on the solid axles (see `Driveline`). */
const DIFF_SIZE = DIFF_RADIUS * 2.1
const CARDAN_SIZE = 0.13
/** Gearbox and torque converter under the cab, between the hinge and the engine; its outputs on its underside. */
const GEARBOX = { center: { x: 0, y: 0, z: 0.85 }, size: { x: 0.6, y: 0.6, z: 1.0 } }
const FRONT_OUTPUT: Vec3 = { x: 0, y: SHAFT_Y, z: 0.4 }
const REAR_OUTPUT: Vec3 = { x: 0, y: SHAFT_Y, z: 1.0 }
/** Hinge pins on the axis: upper and lower, from / to chassis y. */
const PINS = [
  [0.3, 0.5],
  [-0.12, 0.04],
] as const
const PIN_RADIUS = 0.07
/** Steering rams' barrel and rod each this share of the shortest pin-to-pin length: never past each other's pin. */
const RAM_TUBE = 0.97

const v3 = (p: Vec3, out = new Vector3()): Vector3 => out.set(p.x, p.y, p.z)

/**
 * The rear beam's locating links, see-through (not simulated), as on the solid axles: two trailing links forward to
 * the rear frame and a panhard rod across. `frame`: chassis space; `axle`: the beam's.
 */
const rearLinks = (z: number): { frame: Vector3; axle: Vector3 }[] => [
  ...[-1, 1].map((side) => ({ frame: new Vector3(side * 0.5, -0.1, z - 0.9), axle: new Vector3(side * 0.45, -0.08, 0) })),
  { frame: new Vector3(0.5, 0.05, z - 0.15), axle: new Vector3(-0.55, 0.05, 0) },
]

/** One rigid axle in its own frame (center at the origin): housing, differential ball and beam; on the rear one the spring seats, on the front one the blocks bolting it to its frame. */
const AxleBeam = ({
  track,
  spacing,
  sprung,
  housing,
  anchor,
}: {
  track: number
  spacing: number
  sprung: boolean
  housing: MeshStandardMaterial
  anchor: MeshStandardMaterial
}) => (
  <>
    <mesh material={housing}>
      <boxGeometry args={[HOUSING.x * 2, HOUSING.y * 2, HOUSING.z * 2]} />
    </mesh>
    <mesh material={housing}>
      <sphereGeometry args={[DIFF_RADIUS, 14, 10]} />
    </mesh>
    <mesh material={housing} rotation-z={Math.PI / 2}>
      <cylinderGeometry args={[BEAM_RADIUS, BEAM_RADIUS, track, 8]} />
    </mesh>
    {[-1, 1].map((side) =>
      sprung ? (
        <group key={side} position={[side * spacing, 0, 0]}>
          <mesh material={housing} position-y={SEAT_Y / 2}>
            <boxGeometry args={[0.18, SEAT_Y + 0.04, 0.18]} />
          </mesh>
          <mesh material={anchor} position-y={SEAT_Y}>
            <sphereGeometry args={[0.04, 10, 8]} />
          </mesh>
        </group>
      ) : (
        <mesh key={side} material={housing} position={[side * 0.45, HOUSING.y + 0.1, 0]}>
          <boxGeometry args={[0.22, 0.2, 0.3]} />
        </mesh>
      ),
    )}
  </>
)

/** Pin-to-pin length range of a steering ram over the hinge's travel (sampled up to 0.8 rad either way). */
const ramReach = (a: ArticulationSpec): { min: number; max: number } => {
  const p = { x: 0, y: 0, z: 0 }
  let min = Infinity
  let max = 0
  for (let k = -16; k <= 16; k++) {
    const l = distance(a.ram.base, swingPoint((k / 16) * 0.8, a.ram.rod, p, a.pivotZ))
    min = Math.min(min, l)
    max = Math.max(max, l)
  }
  return { min, max }
}

/** Children turning with the front frame about the hinge (chassis space inside); straight without an articulated sim. */
export const HingeGroup = ({ sim, pivotZ, children }: { sim: RefObject<VehicleSim | null>; pivotZ: number; children: ReactNode }) => {
  const ref = useRef<Group>(null)
  useFrame(() => {
    const s = sim.current
    if (ref.current && isArticulated(s)) ref.current.rotation.y = s.angle
  })
  return (
    <group ref={ref} position-z={pivotZ}>
      <group position-z={-pivotZ}>{children}</group>
    </group>
  )
}

interface Props {
  spec: ArticulatedSpec
  sim: RefObject<VehicleSim | null>
  ignition: Ignition
  damage: VehicleDamage
}

/**
 * The running gear of an articulated vehicle, chassis space (the rear frame's), drawn only: wheels, both rigid axles
 * like the solid axles' (the front one bolted to its frame, its hubs fixed; the rear one on coil springs, located by
 * see-through links), the hinge pins, the two steering
 * rams (one pushes as the other pulls), the engine and gearbox, and the propshafts with the double cardan on the
 * hinge's axis. Driven shafts are striped and turn; the differentials show the drive and the locks (see `Driveline`).
 */
export const ArticulatedRig = ({ spec, sim, ignition, damage }: Props) => {
  const a = spec.articulation
  const assets = useMemo(() => {
    const stripes = createStripeTexture()
    return {
      tire: createTireGeometry(spec.wheelRadius, spec.wheelWidth, 20),
      rim: createRimGeometry(spec.wheelRadius, spec.wheelWidth),
      link: new CylinderGeometry(1, 1, 1, 12, 1),
      box: new BoxGeometry(1, 1, 1),
      stripes,
      shaftMat: createShaftMaterial(stripes),
      rimMat: metal('#bfc4c9', 0.35),
      housing: metal('#55606c'),
      anchor: metal(ANCHOR_COLOR),
      spring: createSpringGeometry(6, 0.12, 0.024),
      springMat: metal(SPRING_COLOR, 0.4),
      linkMat: ghost(),
      steel: metal('#3a3f45', 0.5),
      chrome: metal('#d5d9dd', 0.15),
      part: metal('#ffffff', 0.45),
      gearbox: ghost('#2a2f34'),
      engineBlock: ghost('#2a2f34'),
      com: metal('#f0c419', 0.4),
      comBall: new SphereGeometry(0.07, 14, 10),
    }
  }, [spec])
  useEffect(
    () => () => {
      for (const x of Object.values(assets)) x.dispose()
    },
    [assets],
  )
  const handles = useWheelHandles(4, spec.wheelRadius, spec.wheelWidth)
  const comRef = useRef<Mesh>(null)
  const staticLoad = (totalMass(spec) * 9.81) / 4
  const tube = useMemo(() => ramReach(a).min * RAM_TUBE, [a])
  const shaftsRef = useRef<InstancedMesh>(null)
  const partsRef = useRef<InstancedMesh>(null)
  const springsRef = useRef<InstancedMesh>(null)
  const linksRef = useRef<InstancedMesh>(null)
  const frontAxleRef = useRef<Group>(null)
  const rearAxleRef = useRef<Group>(null)
  const links = useMemo(() => rearLinks(spec.axles[1]!.z), [spec])
  const barrelsRef = useRef<InstancedMesh>(null)
  const rodsRef = useRef<InstancedMesh>(null)
  const tmp = useMemo(
    () => ({
      dummy: new Object3D(),
      spin: new Quaternion(),
      hubs: [0, 1, 2, 3].map(() => new Vector3()),
      frontDiff: new Vector3(),
      rearDiff: new Vector3(),
      frontOut: v3(FRONT_OUTPUT),
      rearOut: v3(REAR_OUTPUT),
      cardan: new Vector3(0, SHAFT_Y, a.pivotZ),
      base: new Vector3(),
      rod: new Vector3(),
      dir: new Vector3(),
      end: new Vector3(),
      p: { x: 0, y: 0, z: 0 },
      top: new Vector3(),
      seat: new Vector3(),
      angles: new Float64Array(3),
      engine: -1,
      state: '',
    }),
    [a],
  )

  useFrame(({ clock }) => {
    tmp.engine = paintEngine(assets.engineBlock, ignition, damage, clock.elapsedTime, tmp.engine)
    const s = sim.current
    const com = s && isArticulated(s) ? s.centerOfMass : spec.centerOfMass
    comRef.current?.position.set(com.x, com.y, com.z)
    const shafts = shaftsRef.current
    const parts = partsRef.current
    const springs = springsRef.current
    const linkMesh = linksRef.current
    const frontAxle = frontAxleRef.current
    const rearAxle = rearAxleRef.current
    const barrels = barrelsRef.current
    const rods = rodsRef.current
    if (!isArticulated(s) || !shafts || !parts || !springs || !linkMesh || !frontAxle || !rearAxle || !barrels || !rods) return
    // Parked and asleep: nothing moved since the last frame.
    if (s.chassis.isSleeping()) return
    const { dummy, spin, hubs, frontDiff, rearDiff, angles } = tmp
    const place = (mesh: InstancedMesh, i: number, from: Vector3, to: Vector3, radius: number, turn = 0): void => {
      placeBetween(from, to, radius, dummy)
      if (turn !== 0) dummy.quaternion.multiply(spin.setFromAxisAngle(SHAFT_AXIS, turn))
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
    }

    // Wheels: the sim's mounts already swing with the front frame, and the front wheels point along it. The front
    // hubs stay where the frame holds them (only the tires squash); the rear ones ride the springs.
    for (let i = 0; i < 4; i++) {
      const m = s.wheels[i]!.mount
      const state = s.wheelStates[i]!
      hubs[i]!.set(m.x, m.y - (i < 2 ? s.frontLength : state.suspensionLength), m.z)
      handles[i]!.pivot?.position.copy(hubs[i]!)
      updateWheel(handles[i]!, state, staticLoad)
    }
    // Front axle: on its frame, frames in line inside the hinge group.
    frontAxle.position.set(0, spec.mountHeight - s.frontLength, spec.axles[0]!.z)
    // Rear beam: between its hubs, rolled with them; its springs and links from the rear frame.
    const roll = Math.atan2(hubs[3]!.y - hubs[2]!.y, hubs[3]!.x - hubs[2]!.x)
    rearAxle.position.addVectors(hubs[2]!, hubs[3]!).multiplyScalar(0.5)
    rearAxle.rotation.set(0, 0, roll)
    rearAxle.updateMatrix()
    for (let k = 0; k < 2; k++) {
      const side = k === 0 ? -1 : 1
      tmp.top.set(side * spec.springSpacing, SPRING_TOP_Y, spec.axles[1]!.z)
      tmp.seat.set(side * spec.springSpacing, SEAT_Y, 0).applyMatrix4(rearAxle.matrix)
      place(springs, k, tmp.top, tmp.seat, 1)
    }
    links.forEach((l, k) => place(linkMesh, k, l.frame, tmp.seat.copy(l.axle).applyMatrix4(rearAxle.matrix), 0.03))
    frontDiff.addVectors(hubs[0]!, hubs[1]!).multiplyScalar(0.5)
    rearDiff.addVectors(hubs[2]!, hubs[3]!).multiplyScalar(0.5)
    // Differentials, then the double cardan, turned with their frames.
    for (const [i, at, yaw] of [
      [0, frontDiff, s.angle],
      [1, rearDiff, 0],
    ] as const) {
      dummy.position.copy(at)
      dummy.rotation.set(0, yaw, 0)
      dummy.scale.setScalar(DIFF_SIZE)
      dummy.updateMatrix()
      parts.setMatrixAt(i, dummy.matrix)
    }
    dummy.position.copy(tmp.cardan)
    dummy.rotation.set(0, s.angle / 2, 0)
    dummy.scale.setScalar(CARDAN_SIZE)
    dummy.updateMatrix()
    parts.setMatrixAt(2, dummy.matrix)

    // Propshafts: gearbox to the rear axle, gearbox to the cardan, cardan to the front axle (swung with its frame).
    const dt = s.drivetrain
    const front = dt.driven[0]!
    const rearMean = -(s.wheelStates[2]!.rotation + s.wheelStates[3]!.rotation) / 2
    const frontMean = -(s.wheelStates[0]!.rotation + s.wheelStates[1]!.rotation) / 2
    angles[0] = rearMean * FINAL_DRIVE
    if (front) angles[1] = angles[2] = frontMean * FINAL_DRIVE
    place(shafts, 0, tmp.rearOut, rearDiff, PROP_RADIUS, angles[0])
    place(shafts, 1, tmp.frontOut, tmp.cardan, PROP_RADIUS, angles[1])
    place(shafts, 2, tmp.cardan, frontDiff, PROP_RADIUS, angles[2])

    // Steering rams, left then right: the barrel from its pin toward the rod's, the rod back from its own.
    for (let k = 0; k < 2; k++) {
      const side = k === 0 ? 1 : -1
      const p = tmp.p
      tmp.base.set(a.ram.base.x * side, a.ram.base.y, a.ram.base.z)
      swingPoint(s.angle, { x: a.ram.rod.x * side, y: a.ram.rod.y, z: a.ram.rod.z }, p, a.pivotZ)
      tmp.rod.set(p.x, p.y, p.z)
      tmp.dir.subVectors(tmp.rod, tmp.base).normalize()
      place(barrels, k, tmp.base, tmp.end.copy(tmp.base).addScaledVector(tmp.dir, tube), a.ram.radius)
      place(rods, k, tmp.end.copy(tmp.rod).addScaledVector(tmp.dir, -tube), tmp.rod, a.ram.radius * 0.55)
    }
    for (const m of [shafts, parts, springs, linkMesh, barrels, rods]) m.instanceMatrix.needsUpdate = true

    // Colors only change with the driver's settings.
    const state = `${front}|${dt.diffLock}`
    if (state === tmp.state) return
    tmp.state = state
    shafts.setColorAt(0, DRIVEN_SHAFT)
    shafts.setColorAt(1, front ? DRIVEN_SHAFT : IDLE)
    shafts.setColorAt(2, front ? DRIVEN_SHAFT : IDLE)
    parts.setColorAt(0, !front ? IDLE : dt.diffLock ? LOCKED : DRIVEN_PART)
    parts.setColorAt(1, dt.diffLock ? LOCKED : DRIVEN_PART)
    parts.setColorAt(2, front ? DRIVEN_PART : IDLE)
    if (shafts.instanceColor) shafts.instanceColor.needsUpdate = true
    if (parts.instanceColor) parts.instanceColor.needsUpdate = true
  })

  const { engine } = spec
  const bay = useMemo(() => ({ center: engine.bay.center, size: [engine.bay.size.x, engine.bay.size.y, engine.bay.size.z] as [number, number, number] }), [engine])
  const at = (b: { center: Vec3 }) => [b.center.x, b.center.y, b.center.z] as const
  return (
    <>
      {handles.map((h, i) => (
        <Wheel key={i} tire={assets.tire} rim={assets.rim} rimMaterial={assets.rimMat} handles={h} />
      ))}
      <BayEdges bay={bay} box={assets.box} />
      {/* The center of mass, which moves toward the side the front frame swings to. */}
      <mesh ref={comRef} geometry={assets.comBall} material={assets.com} position={at({ center: spec.centerOfMass })} />
      <mesh geometry={assets.box} material={assets.engineBlock} position={at(engine)} scale={[engine.size.x, engine.size.y, engine.size.z]} renderOrder={1} />
      <EngineXrayView ignition={ignition} damage={damage} geometry={assets.box} position={at(engine)} scale={[engine.size.x, engine.size.y, engine.size.z]} />
      <mesh geometry={assets.box} material={assets.gearbox} position={at(GEARBOX)} scale={[GEARBOX.size.x, GEARBOX.size.y, GEARBOX.size.z]} renderOrder={1} />
      {PINS.map(([from, to], i) => (
        <mesh key={i} geometry={assets.link} material={assets.steel} position={[0, (from + to) / 2, a.pivotZ]} scale={[PIN_RADIUS, to - from, PIN_RADIUS]} />
      ))}
      <HingeGroup sim={sim} pivotZ={a.pivotZ}>
        <group ref={frontAxleRef}>
          <AxleBeam track={spec.track} spacing={spec.springSpacing} sprung={false} housing={assets.housing} anchor={assets.anchor} />
        </group>
      </HingeGroup>
      <group ref={rearAxleRef} matrixAutoUpdate={false}>
        <AxleBeam track={spec.track} spacing={spec.springSpacing} sprung housing={assets.housing} anchor={assets.anchor} />
      </group>
      <instancedMesh ref={springsRef} args={[assets.spring, assets.springMat, 2]} frustumCulled={false} />
      <instancedMesh ref={linksRef} args={[assets.link, assets.linkMat, 3]} frustumCulled={false} renderOrder={1} />
      <instancedMesh ref={partsRef} args={[assets.box, assets.part, 3]} frustumCulled={false} />
      <instancedMesh ref={shaftsRef} args={[assets.link, assets.shaftMat, 3]} frustumCulled={false} />
      <instancedMesh ref={barrelsRef} args={[assets.link, assets.steel, 2]} frustumCulled={false} />
      <instancedMesh ref={rodsRef} args={[assets.link, assets.chrome, 2]} frustumCulled={false} />
    </>
  )
}
