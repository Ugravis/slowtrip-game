import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import {
  BoxGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  type InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  type Group,
  type Mesh,
  TorusGeometry,
  Vector3,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Vec3 } from '@/game/core/math'
import { createDriverPose, seatBoxes, steeringWheelAngle, updateDriverPose, type CockpitSpec, type DriverPose, type VehicleUnitId, type VehicleParts, type VehicleSim } from '@/game/vehicle'
import { KitPart, WithKit, seatParts, steeringWheelPart } from '@/scene/parts/partsKit'
import { useDebugStore } from '@/state/debugStore'
import { vehicleSpecs } from '@/state/liveSpecs'
import { usePlayerStore } from '@/state/playerStore'
import { useVehicleStore } from '@/state/vehicleStore'
import { HeadUpDisplay } from './HeadUpDisplay'
import { metal } from './materials'

const RIM_TUBE = 0.016
const HUB_RADIUS = 0.045

/** Rim, hub and three spokes (three, nine and six o'clock) in one mesh, facing +Z. */
const createSteeringWheelGeometry = (radius: number) => {
  const rim = new TorusGeometry(radius, RIM_TUBE, 6, 28)
  const hub = new CylinderGeometry(HUB_RADIUS, HUB_RADIUS, 0.05, 12).rotateX(Math.PI / 2)
  const spokes = [0, Math.PI, -Math.PI / 2].map((a) => {
    const len = radius - HUB_RADIUS
    return new BoxGeometry(len, 0.03, 0.012)
      .translate(HUB_RADIUS + len / 2, 0, 0)
      .rotateZ(a)
  })
  const parts = [rim, hub, ...spokes].map((g) => (g.index ? g.toNonIndexed() : g))
  const merged = mergeGeometries(parts)!
  for (const g of [rim, hub, ...spokes, ...parts]) g.dispose()
  return merged
}

/** Cushion, seat back and base, in one mesh. */
const createSeatGeometry = (c: CockpitSpec) => {
  const parts = seatBoxes(c).map((b) =>
    new BoxGeometry(b.size.x, b.size.y, b.size.z).rotateX(b.tilt).translate(b.center.x, b.center.y, b.center.z).toNonIndexed(),
  )
  const merged = mergeGeometries(parts)!
  for (const g of parts) g.dispose()
  return merged
}

/** One box per body segment, between two joints: [from, to, width, depth, overshoot at both ends]. */
type Segment = [(p: DriverPose, c: CockpitSpec) => Vec3, (p: DriverPose) => Vec3, number, number, number]
const SEGMENTS: Segment[] = [
  [(_, c) => c.hip, (p) => p.shoulderCenter, 0.38, 0.22, 0.06],
  ...[0, 1].flatMap((i): Segment[] => [
    [(p) => p.hip[i]!, (p) => p.knee[i]!, 0.15, 0.15, 0.04],
    [(p) => p.knee[i]!, (p) => p.ankle[i]!, 0.11, 0.11, 0.03],
    [(p) => p.ankle[i]!, (p) => p.toe[i]!, 0.1, 0.07, 0.03],
    [(p) => p.shoulder[i]!, (p) => p.elbow[i]!, 0.1, 0.1, 0.03],
    [(p) => p.elbow[i]!, (p) => p.grip[i]!, 0.07, 0.07, 0.05],
  ]),
  // Neck last: hidden with the head when the camera sits in it.
  [(p) => p.shoulderCenter, (p) => p.neck, 0.1, 0.1, 0.05],
]
const HEAD_RADIUS = 0.11
const HEAD_FROM_NECK = new Vector3(0, 0.13, -0.02)

const X = new Vector3(1, 0, 0)
const Z = new Vector3(0, 0, 1)

interface Props {
  id: VehicleUnitId
  cockpit: CockpitSpec
  sim: RefObject<VehicleSim | null>
  /** A drawn vehicle's kit parts: its steering wheel and seat instead of the game's. */
  parts?: VehicleParts
  /** The garage shows the head-up display, seen from the driver's eyes. */
  hudPreview?: boolean
}

/**
 * Driver's seat, steering wheel, turning with the lead axle times the steering ratio, and the seated driver (the
 * player's mannequin) in the vehicle being driven, hands on the rim; head and neck hidden from the
 * driver's own eyes. Two draw calls for the driver, one for the wheel, one for the seat.
 */
export const CockpitView = ({ id, cockpit: c, sim, parts, hudPreview = false }: Props) => {
  // The driver's seat, then the passengers' (kit only): each fitted at its hip, a bench widened.
  const seats = useMemo(
    () => [
      { variant: parts?.seat, boxes: seatBoxes(c) },
      ...(parts?.passengers ?? []).map((p) => ({
        variant: p.seat,
        boxes: seatBoxes({ ...c, hip: p.hip }).map((b) => ({ ...b, size: { ...b.size, x: p.width ?? b.size.x } })),
      })),
    ],
    [c, parts],
  )
  const wireframe = useDebugStore((s) => s.wireframe)
  // The head-up display, only in the driver's own view.
  const inCockpit = usePlayerStore((s) => s.mode === 'driving' && s.vehicleView === 'cockpit')
  const isActive = useVehicleStore((s) => s.active === id)
  const playerCamera = useDebugStore((s) => s.cameraMode === 'player')
  const assets = useMemo(
    () => ({
      wheel: createSteeringWheelGeometry(c.wheel.radius),
      seat: createSeatGeometry(c),
      seatMat: new MeshLambertMaterial({ color: '#3a3f46' }),
      box: new BoxGeometry(1, 1, 1),
      head: new IcosahedronGeometry(HEAD_RADIUS, 1),
      wheelMat: metal('#2b2e33', 0.7),
      skin: new MeshLambertMaterial({ color: '#e2572b' }),
    }),
    [c],
  )
  useEffect(
    () => () => {
      for (const a of Object.values(assets)) a.dispose()
    },
    [assets],
  )
  useEffect(() => {
    assets.skin.wireframe = wireframe
  }, [assets, wireframe])

  const spinRef = useRef<Group>(null)
  const bodyRef = useRef<InstancedMesh>(null)
  const headRef = useRef<Mesh>(null)
  const state = useMemo(
    () => ({
      pose: createDriverPose(),
      turn: NaN,
      seated: false,
      m: new Matrix4(),
      a: new Vector3(),
      b: new Vector3(),
      axis: new Vector3(),
      side: new Vector3(),
      front: new Vector3(),
      along: new Vector3(),
    }),
    [],
  )

  useFrame(() => {
    const turn = steeringWheelAngle(c.wheel, sim.current?.steering.lead ?? 0)
    const spin = spinRef.current
    if (spin) spin.rotation.z = -turn
    const body = bodyRef.current
    const head = headRef.current
    if (!body || !head) return
    const { mode, vehicleView } = usePlayerStore.getState()
    const seated = mode === 'driving' && useVehicleStore.getState().active === id
    // The garage's head-up display preview looks from the driver's eyes too.
    const ownEyes = seated && ((vehicleView === 'cockpit' && useDebugStore.getState().cameraMode === 'player') || hudPreview)
    body.visible = seated
    head.visible = seated && !ownEyes
    // In the driver's own view, drawn after the head-up display (drawn over the cab): the hands stay in front of it.
    if (assets.skin.transparent !== ownEyes) {
      assets.skin.transparent = ownEyes
      body.renderOrder = ownEyes ? 3 : 0
    }
    body.count = ownEyes ? SEGMENTS.length - 1 : SEGMENTS.length
    // The pose only changes with the wheel: no work while it holds still.
    if (!seated || (state.seated && turn === state.turn)) {
      state.seated = seated
      return
    }
    state.seated = true
    state.turn = turn
    const p = updateDriverPose(c, turn, state.pose)
    for (let i = 0; i < SEGMENTS.length; i++) {
      const [from, to, width, depth, over] = SEGMENTS[i]!
      const f = from(p, c)
      const t = to(p)
      state.a.set(f.x, f.y, f.z)
      state.b.set(t.x, t.y, t.z)
      const axis = state.axis.subVectors(state.b, state.a)
      const length = axis.length() + over * 2
      axis.normalize()
      // Width across the car where it can be, else along it.
      const ref = Math.abs(axis.x) > 0.9 ? Z : X
      const side = state.side.copy(ref).addScaledVector(axis, -ref.dot(axis)).normalize()
      const front = state.front.crossVectors(side, axis)
      state.m.makeBasis(side.multiplyScalar(width), state.along.copy(axis).multiplyScalar(length), front.multiplyScalar(depth))
      state.m.setPosition(state.a.add(state.b).multiplyScalar(0.5))
      body.setMatrixAt(i, state.m)
    }
    body.instanceMatrix.needsUpdate = true
    body.computeBoundingSphere()
    head.position.set(p.neck.x, p.neck.y, p.neck.z).add(HEAD_FROM_NECK)
  })

  return (
    <group>
      <WithKit use={parts !== undefined} fallback={<mesh geometry={assets.seat} material={assets.seatMat} />}>
        {seats.flatMap(({ variant, boxes }, s) =>
          variant
            ? boxes.map((b, i) => (
                <KitPart
                  key={`${s}-${i}`}
                  name={seatParts(variant)[i]!}
                  position={[b.center.x, b.center.y, b.center.z]}
                  rotation={[b.tilt, 0, 0]}
                  scale={[b.size.x, b.size.y, b.size.z]}
                />
              ))
            : [],
        )}
      </WithKit>
      <group position={[c.wheel.center.x, c.wheel.center.y, c.wheel.center.z]} rotation-x={-c.wheel.tilt}>
        <group ref={spinRef}>
          <WithKit use={parts !== undefined} fallback={<mesh geometry={assets.wheel} material={assets.wheelMat} />}>
            {parts && <KitPart name={steeringWheelPart(parts.steeringWheel)} scale={c.wheel.radius} />}
          </WithKit>
        </group>
      </group>
      <instancedMesh ref={bodyRef} args={[assets.box, assets.skin, SEGMENTS.length]} visible={false} />
      <mesh ref={headRef} geometry={assets.head} material={assets.skin} visible={false} />
      {((inCockpit && isActive && playerCamera) || hudPreview) && <HeadUpDisplay id={id} cockpit={c} anchor={vehicleSpecs[id].hud} preview={hudPreview} />}
    </group>
  )
}
