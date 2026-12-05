import { useFrame } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  DoubleSide,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
  type Mesh,
} from 'three'
import { beltLoop, beltPointCount, buildWheelSpecs, type Ignition, type TrackedSpec, type TrackedVehicle, type VehicleDamage, type VehicleSim } from '@/game/vehicle'
import { ChassisFrame, RAIL_X } from './ChassisFrame'
import { BayEdges, paintEngine } from './Driveline'
import { SPRING_COLOR, ghost, metal } from './materials'
import { placeBetween } from './suspensionLayout'
import { createLinkGeometry, createSpringGeometry } from './vehicleGeometry'

/** Belt thickness and grouser pitch, in meters. */
const BELT_THICKNESS = 0.06
const PITCH = 0.18
/** Road wheels cover this share of the belt's width (a pair of tires each side of the guide horns). */
const ROAD_WHEEL_WIDTH = 0.7
/** Trailing arms, inboard of the road wheels: pivot on the hull this far ahead of the hub, above it. */
const ARM_LEAD = 0.4
const ARM_RADIUS = 0.04
const SPINDLE_RADIUS = 0.035
/** Bracket holding a spring and its arm's pivot under the frame: thickness, and overhang past them. */
const BRACKET_THICKNESS = 0.06
const BRACKET_OVERHANG = 0.06
/** Tread texture: one grouser per `PITCH`, drawn on a few pixels. */
const TREAD_PIXELS = 32

/** The frame's own brackets are drawn here, one draw call for all (see `bracketsRef`). */
const NO_ANCHORS: Vector3[] = []

const createTread = (): CanvasTexture => {
  const canvas = document.createElement('canvas')
  canvas.width = 8
  canvas.height = TREAD_PIXELS
  const g = canvas.getContext('2d')!
  g.fillStyle = '#2b2b2b'
  g.fillRect(0, 0, 8, TREAD_PIXELS)
  g.fillStyle = '#4a4a46'
  g.fillRect(0, 0, 8, TREAD_PIXELS * 0.35)
  const t = new CanvasTexture(canvas)
  t.wrapS = t.wrapT = RepeatWrapping
  t.colorSpace = SRGBColorSpace
  return t
}

/**
 * One belt as a closed box section around its loop: four vertices per loop point (outer then inner
 * face, left then right edge), quads between consecutive points. Positions are rewritten every frame.
 */
const createBeltGeometry = (points: number): BufferGeometry => {
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(points * 4 * 3), 3))
  g.setAttribute('uv', new BufferAttribute(new Float32Array(points * 4 * 2), 2))
  const index: number[] = []
  for (let i = 0; i < points - 1; i++) {
    const a = i * 4
    const b = a + 4
    // Outer face (0-1), inner face (2-3), left wall (0-2), right wall (1-3).
    for (const [p, q] of [
      [0, 1],
      [3, 2],
      [2, 0],
      [1, 3],
    ] as const)
      index.push(a + p, b + p, a + q, a + q, b + p, b + q)
  }
  g.setIndex(index)
  return g
}

interface Props {
  spec: TrackedSpec
  sim: RefObject<VehicleSim | null>
  ignition: Ignition
  damage: VehicleDamage
}

/**
 * Simulated (opaque): road wheels at their hubs, rolling; the belts around them, the sprockets and the
 * idlers, running at the belts' speed (the tread scrolls); springs, under brackets on the frame.
 * Reading aids (see-through): frame and center of mass (see `ChassisFrame`), trailing arms, the engine
 * compartment and the engine, lit by the ignition (see `paintEngine`). One draw call per part kind, no per-frame
 * allocation: the belts' vertices are rewritten in place.
 */
export const TrackedRig = ({ spec, sim, ignition, damage }: Props) => {
  const wheels = useMemo(() => buildWheelSpecs(spec), [spec])
  const roadZ = useMemo(() => spec.axles.map((a) => a.z), [spec])
  const points = beltPointCount(roadZ.length)
  const assets = useMemo(() => {
    const tread = createTread()
    const treads = [tread, tread.clone()]
    return {
      // The road wheels ride on the belt: their tread is the belt's thickness above the ground contact.
      roadWheel: new CylinderGeometry(spec.wheelRadius - BELT_THICKNESS, spec.wheelRadius - BELT_THICKNESS, spec.wheelWidth * ROAD_WHEEL_WIDTH, 10).rotateZ(Math.PI / 2),
      spring: createSpringGeometry(5, 0.07, 0.014),
      springMat: metal(SPRING_COLOR, 0.4),
      spindleMat: metal('#55606c'),
      // Unit-radius drums, scaled per instance: sprockets and idlers.
      drum: new CylinderGeometry(1, 1, spec.wheelWidth * 0.5, 12).rotateZ(Math.PI / 2),
      link: createLinkGeometry(),
      engine: new BoxGeometry(spec.engine.size.x, spec.engine.size.y, spec.engine.size.z),
      box: new BoxGeometry(1, 1, 1),
      bracketMat: metal('#4b5560'),
      belts: [createBeltGeometry(points), createBeltGeometry(points)],
      treads,
      beltMats: treads.map((map) => new MeshStandardMaterial({ map, roughness: 0.9, flatShading: true, side: DoubleSide })),
      wheelMat: new MeshStandardMaterial({ color: '#3a3d40', roughness: 0.7, flatShading: true }),
      drumMat: metal('#5b636b', 0.45),
      armMat: ghost(),
      engineMat: ghost('#2a2f34'),
    }
  }, [spec, points])
  useEffect(
    () => () => {
      for (const a of Object.values(assets)) {
        if (Array.isArray(a)) for (const x of a) x.dispose()
        else a.dispose()
      }
    },
    [assets],
  )
  const wheelsRef = useRef<InstancedMesh>(null)
  const drumsRef = useRef<InstancedMesh>(null)
  const armsRef = useRef<InstancedMesh>(null)
  const springsRef = useRef<InstancedMesh>(null)
  const spindlesRef = useRef<InstancedMesh>(null)
  const bracketsRef = useRef<InstancedMesh>(null)
  const beltRefs = [useRef<Mesh>(null), useRef<Mesh>(null)]
  const tmp = useMemo(
    () => ({
      dummy: new Object3D(),
      a: new Vector3(),
      b: new Vector3(),
      loop: new Float32Array(points * 2),
      along: new Float32Array(points),
      hubs: new Float32Array(roadZ.length),
      /** Belt travel per side, in meters, and the drums' spin angles. */
      travel: [0, 0],
      engine: -1,
      first: true,
    }),
    [points, roadZ.length],
  )

  // Brackets from the frame's rail out over each spring and back over its arm's pivot: fixed to the hull.
  useLayoutEffect(() => {
    const mesh = bracketsRef.current
    if (!mesh) return
    const dummy = new Object3D()
    const inner = RAIL_X
    const outer = spec.springSpacing + BRACKET_OVERHANG
    wheels.forEach((w, i) => {
      const back = w.mount.z + BRACKET_OVERHANG
      const front = w.mount.z - ARM_LEAD - BRACKET_OVERHANG
      dummy.position.set((w.side * (inner + outer)) / 2, w.mount.y, (back + front) / 2)
      dummy.scale.set(outer - inner, BRACKET_THICKNESS, back - front)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
  }, [spec, wheels])

  useFrame(({ clock }, delta) => {
    tmp.engine = paintEngine(assets.engineMat, ignition, damage, clock.elapsedTime, tmp.engine)
    const s = sim.current as TrackedVehicle | null
    const roads = wheelsRef.current
    const drums = drumsRef.current
    const arms = armsRef.current
    const springs = springsRef.current
    const spindles = spindlesRef.current
    if (!s || !roads || !drums || !arms || !springs || !spindles) return
    // Parked and asleep: nothing moved since the last frame (drawn once first).
    if (s.chassis.isSleeping() && !tmp.first) return
    tmp.first = false
    const { dummy, a, b, loop, along, hubs } = tmp
    const half = spec.track / 2
    // Spring and arm plane, inboard of the road wheels.
    const inner = spec.springSpacing
    const place = (mesh: InstancedMesh, i: number, radius: number): void => {
      placeBetween(a, b, radius, dummy)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
    }
    wheels.forEach((w, i) => {
      const state = s.wheelStates[i]!
      const hubY = w.mount.y - state.suspensionLength
      dummy.position.set(w.mount.x, hubY, w.mount.z)
      dummy.rotation.set(state.rotation, 0, 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      roads.setMatrixAt(i, dummy.matrix)
      const x = w.side * inner
      // The simulated spring: from its mount on the hull straight down to the arm at hub height.
      a.set(x, w.mount.y, w.mount.z)
      b.set(x, hubY, w.mount.z)
      place(springs, i, 1)
      // Stub axle from the arm out to the road wheel's hub.
      a.set(w.mount.x, hubY, w.mount.z)
      place(spindles, i, SPINDLE_RADIUS)
      // Trailing arm (reading aid): from its pivot on the hull, ahead, back to the hub.
      a.set(x, w.mount.y, w.mount.z - ARM_LEAD)
      place(arms, i, ARM_RADIUS)
    })
    roads.instanceMatrix.needsUpdate = true
    arms.instanceMatrix.needsUpdate = true
    springs.instanceMatrix.needsUpdate = true
    spindles.instanceMatrix.needsUpdate = true

    for (let side = 0; side < 2; side++) {
      const x = (side === 0 ? -1 : 1) * half
      const speed = s.trackSpeed?.[side] ?? 0
      tmp.travel[side]! += speed * delta
      // Sprocket (rear) and idler (front) turn with their belt.
      for (const [k, drum] of [
        [0, spec.sprocket],
        [1, spec.idler],
      ] as const) {
        dummy.position.set(x, drum.y, drum.z)
        dummy.rotation.set(-tmp.travel[side]! / drum.radius, 0, 0)
        dummy.scale.set(1, drum.radius, drum.radius)
        dummy.updateMatrix()
        drums.setMatrixAt(side * 2 + k, dummy.matrix)
      }
      for (let r = 0; r < roadZ.length; r++) hubs[r] = wheels[r * 2 + side]!.mount.y - s.wheelStates[r * 2 + side]!.suspensionLength
      // The belt's underside on the ground contact, under the road wheels resting on its inside.
      beltLoop(spec.idler, spec.sprocket, roadZ, hubs, spec.wheelRadius - BELT_THICKNESS, BELT_THICKNESS / 2, loop, along)
      const geometry = assets.belts[side]!
      const pos = geometry.getAttribute('position') as BufferAttribute
      const uv = geometry.getAttribute('uv') as BufferAttribute
      const p = pos.array as Float32Array
      const t = uv.array as Float32Array
      const w = spec.wheelWidth / 2
      for (let i = 0; i < points; i++) {
        // Outward normal of the loop at this point (the loop runs clockwise seen from the left).
        const prev = i === 0 ? points - 2 : i - 1
        const next = i === points - 1 ? 1 : i + 1
        let nz = loop[next * 2 + 1]! - loop[prev * 2 + 1]!
        let ny = -(loop[next * 2]! - loop[prev * 2]!)
        const l = Math.hypot(nz, ny) || 1
        nz /= l
        ny /= l
        const z = loop[i * 2]!
        const y = loop[i * 2 + 1]!
        const o = BELT_THICKNESS / 2
        const v = along[i]! / PITCH
        for (let c = 0; c < 4; c++) {
          const out = c < 2 ? o : -o
          const k = (i * 4 + c) * 3
          p[k] = x + (c % 2 === 0 ? -w : w)
          p[k + 1] = y + ny * out
          p[k + 2] = z + nz * out
          t[(i * 4 + c) * 2] = c % 2
          t[(i * 4 + c) * 2 + 1] = v
        }
      }
      pos.needsUpdate = true
      uv.needsUpdate = true
      geometry.computeBoundingSphere()
      assets.treads[side]!.offset.y = tmp.travel[side]! / PITCH
    }
    drums.instanceMatrix.needsUpdate = true
  })

  const { center: e, bay } = spec.engine
  return (
    <>
      <ChassisFrame spec={spec} anchors={NO_ANCHORS} />
      <BayEdges bay={{ center: bay.center, size: [bay.size.x, bay.size.y, bay.size.z] }} box={assets.box} />
      <instancedMesh ref={bracketsRef} args={[assets.box, assets.bracketMat, wheels.length]} frustumCulled={false} />
      <instancedMesh ref={wheelsRef} args={[assets.roadWheel, assets.wheelMat, wheels.length]} frustumCulled={false} />
      <instancedMesh ref={drumsRef} args={[assets.drum, assets.drumMat, 4]} frustumCulled={false} />
      <instancedMesh ref={armsRef} args={[assets.link, assets.armMat, wheels.length]} frustumCulled={false} renderOrder={1} />
      <instancedMesh ref={springsRef} args={[assets.spring, assets.springMat, wheels.length]} frustumCulled={false} />
      <instancedMesh ref={spindlesRef} args={[assets.link, assets.spindleMat, wheels.length]} frustumCulled={false} />
      {assets.belts.map((g, side) => (
        <mesh key={side} ref={beltRefs[side]} geometry={g} material={assets.beltMats[side]} frustumCulled={false} />
      ))}
      <mesh geometry={assets.engine} material={assets.engineMat} position={[e.x, e.y, e.z]} renderOrder={1} />
    </>
  )
}
