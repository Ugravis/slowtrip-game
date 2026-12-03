import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { InstancedMesh, Object3D, Vector3 } from 'three'
import { buildWheelSpecs, frameRails, totalMass, type IndependentSpec, type VehicleSim, type WheelSpec } from '@/game/vehicle'
import { ChassisFrame, RAIL_X } from './ChassisFrame'
import { SPRING_COLOR, ghost, metal } from './materials'
import { placeBetween } from './suspensionLayout'
import { createLinkGeometry, createRimGeometry, createSpringGeometry, createTireGeometry } from './vehicleGeometry'
import { Wheel, updateWheel, useWheelHandles } from './Wheel'

/** Wheel carrier (upright) lateral position, between the spring and the tire. */
const UPRIGHT_X = 0.645
const UPRIGHT_UP = 0.15
const UPRIGHT_DOWN = 0.13
/** Lower arm frame pivots hang below the rails. */
/** Lower arm pivots below the rail's center line. */
const LOWER_PIVOT_DROP = 0.24
const ARM_SPREAD = 0.2
const SPINDLE_RADIUS = 0.03
const ARM_RADIUS = 0.025

/** Per corner: spring top anchor on the chassis (fixed) and the carrier's spring seat. */
const springTop = (spec: IndependentSpec, w: WheelSpec): Vector3 =>
  new Vector3(w.side * spec.springSpacing, w.mount.y, w.mount.z)

interface Props {
  spec: IndependentSpec
  sim: RefObject<VehicleSim | null>
}

/**
 * Simulated (opaque): per corner, the coil-over from its chassis anchor down to the
 * wheel carrier, parallel to the wheel's travel (its length is the simulated
 * suspension length), the spindle to the hub, and the wheel.
 * Reading aids (see-through): frame, upright and the two wishbones guiding it.
 */
export const IndependentRig = ({ spec, sim }: Props) => {
  const wheels = useMemo(() => buildWheelSpecs(spec), [spec])
  const tops = useMemo(() => wheels.map((w) => springTop(spec, w)), [spec, wheels])
  const railY = useMemo(() => frameRails(spec).y, [spec])
  const assets = useMemo(
    () => ({
      link: createLinkGeometry(),
      spring: createSpringGeometry(),
      tire: createTireGeometry(spec.wheelRadius, spec.wheelWidth),
      rim: createRimGeometry(spec.wheelRadius, spec.wheelWidth),
      springMat: metal(SPRING_COLOR, 0.4),
      rimMat: metal('#bfc4c9', 0.35),
      spindleMat: metal('#55606c'),
      ghostMat: ghost(),
    }),
    [spec],
  )
  useEffect(
    () => () => {
      for (const a of Object.values(assets)) a.dispose()
    },
    [assets],
  )
  const springsRef = useRef<InstancedMesh>(null)
  const spindlesRef = useRef<InstancedMesh>(null)
  const armsRef = useRef<InstancedMesh>(null)
  const handles = useWheelHandles(wheels.length, spec.wheelRadius, spec.wheelWidth)
  const tmp = useMemo(
    () => ({
      dummy: new Object3D(),
      hub: new Vector3(),
      seat: new Vector3(),
      top: new Vector3(),
      bottom: new Vector3(),
      pivot: new Vector3(),
    }),
    [],
  )
  const staticLoad = (totalMass(spec) * 9.81) / wheels.length

  useFrame(() => {
    const s = sim.current
    const springs = springsRef.current
    const spindles = spindlesRef.current
    const arms = armsRef.current
    if (!s || !springs || !spindles || !arms) return
    // Parked and asleep: nothing moved since the last frame.
    if (s.chassis.isSleeping()) return
    const { dummy, hub, seat, top, bottom, pivot } = tmp
    const set = (mesh: InstancedMesh, i: number, a: Vector3, b: Vector3, radius: number): void => {
      placeBetween(a, b, radius, dummy)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
    }
    const lowerY = railY - LOWER_PIVOT_DROP
    let arm = 0
    wheels.forEach((w, i) => {
      const state = s.wheelStates[i]!
      const hubY = w.mount.y - state.suspensionLength
      hub.set(w.mount.x, hubY, w.mount.z)
      seat.set(w.side * spec.springSpacing, hubY, w.mount.z)
      set(springs, i, tops[i]!, seat, 1)
      set(spindles, i, seat, hub, SPINDLE_RADIUS)

      top.set(w.side * UPRIGHT_X, hubY + UPRIGHT_UP, w.mount.z)
      bottom.set(w.side * UPRIGHT_X, hubY - UPRIGHT_DOWN, w.mount.z)
      set(arms, arm++, bottom, top, ARM_RADIUS)
      for (const dz of [-ARM_SPREAD, ARM_SPREAD]) {
        set(arms, arm++, pivot.set(w.side * RAIL_X, railY, w.mount.z + dz), top, ARM_RADIUS)
        set(arms, arm++, pivot.set(w.side * RAIL_X, lowerY, w.mount.z + dz), bottom, ARM_RADIUS)
      }
      // Drop bracket from the rail to the lower arm pivots.
      set(arms, arm++, top.set(w.side * RAIL_X, railY, w.mount.z), pivot.set(w.side * RAIL_X, lowerY, w.mount.z), 0.04)

      handles[i]!.pivot?.position.copy(hub)
      updateWheel(handles[i]!, state, staticLoad)
    })
    springs.instanceMatrix.needsUpdate = true
    spindles.instanceMatrix.needsUpdate = true
    arms.instanceMatrix.needsUpdate = true
  })

  return (
    <>
      <ChassisFrame spec={spec} anchors={tops} />
      <instancedMesh ref={springsRef} args={[assets.spring, assets.springMat, wheels.length]} frustumCulled={false} />
      <instancedMesh ref={spindlesRef} args={[assets.link, assets.spindleMat, wheels.length]} frustumCulled={false} />
      <instancedMesh
        ref={armsRef}
        args={[assets.link, assets.ghostMat, wheels.length * 6]}
        frustumCulled={false}
        renderOrder={1}
      />
      {wheels.map((_, i) => (
        <Wheel key={i} tire={assets.tire} rim={assets.rim} rimMaterial={assets.rimMat} handles={handles[i]!} />
      ))}
    </>
  )
}
