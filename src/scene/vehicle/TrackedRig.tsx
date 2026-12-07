import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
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
import { beltLoop, beltPointCount, buildWheelSpecs, loadColor, onHouse, partOnHouse, totalMass, type Ignition, type Slew, type TrackedSpec, type TrackedVehicle, type VehicleDamage, type VehicleSim } from '@/game/vehicle'
import { ChassisFrame, RAIL_X } from './ChassisFrame'
import { BayEdges, EngineXrayView, paintEngine } from './Driveline'
import { SlewGroup } from './SlewGroup'
import { TrackDriveParts } from './TrackDriveParts'
import { TIRE_SHADE } from './Wheel'
import { SPRING_COLOR, ghost, metal } from './materials'
import { placeBetween } from './suspensionLayout'
import { createLinkGeometry, createSpringGeometry } from './vehicleGeometry'

/** Time constant (s) the belt's lower run eases over a log between road wheels with. */
const BELT_EASE = 0.06
/** Belt thickness and grouser pitch, in meters. */
const BELT_THICKNESS = 0.06
const PITCH = 0.18
/** Road wheels cover this share of the belt's width (a pair of tires each side of the guide horns). */
const ROAD_WHEEL_WIDTH = 0.7
/** Trailing arms, inboard of the road wheels: pivot on the hull this far ahead of the hub, above it. */
const ARM_LEAD = 0.4
const ARM_RADIUS = 0.04
const SPINDLE_RADIUS = 0.035
/** Torsion bars: radius, and how far across the hull each reaches (share of the arm plane's half width). */
const BAR_RADIUS = 0.03
const BAR_REACH = 0.85
/** Torsion dampers: radius, share of the arm they grip, and their top's height above the hubs at rest. */
const DAMPER_RADIUS = 0.045
const DAMPER_AT = 0.6
const DAMPER_RISE = 0.35
/** Bogie beams and rigid track frames: radius; frames reach this far ahead of the front road wheel. */
const BEAM_RADIUS = 0.06
const FRAME_NOSE = 0.15
/** Oscillating frames: the pivot shaft's and the equalizer's pins' radius, the pins' length along the bar's axis. */
const PIN_RADIUS = 0.08
const PIN_LENGTH = 0.22
/** The frames' hinge bosses on the pivot shaft: radius and width. */
const BOSS_RADIUS = 0.13
const BOSS_WIDTH = 0.16
/** Welded frames: the car body's cross beams, this far in from the frames' ends. */
const WELD_INSET = 0.6
/** Block from the frame's rail out over each spring: height, length, and overhang past the spring. */
const BRACKET_HEIGHT = 0.08
const BRACKET_LENGTH = 0.14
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
  /** A slewing house's swing: the engine, its bay and the drive parts over the ring turn with it. */
  slew: Slew | null
}

/**
 * Simulated (opaque): road wheels at their hubs, rolling; the belts around them, the sprockets and the
 * idlers, running at the belts' speed (the tread scrolls); and each suspension's own parts: coil springs
 * under brackets; torsion arms, their bars across the hull and their dampers; bogie beams on their sprung
 * pivots (or torsion arms); rigid track frames hinged at the rear, the equalizer bar across their noses, the
 * idlers riding them; the drive's components (see `TrackDriveParts`).
 * Reading aids (see-through): frame and center of mass (see `ChassisFrame`), coil trailing arms, the engine
 * compartment and the engine, lit by the ignition (see `paintEngine`). One draw call per part kind, no per-frame
 * allocation: the belts' vertices are rewritten in place.
 */
export const TrackedRig = ({ spec, sim, ignition, damage, slew }: Props) => {
  const wheels = useMemo(() => buildWheelSpecs(spec), [spec])
  const axleCount = spec.axles.length
  const points = beltPointCount(axleCount)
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
      // White: each road wheel's instance color shows its load, as a tire's does (see `loadColor`).
      wheelMat: new MeshStandardMaterial({ color: '#ffffff', roughness: 0.7, flatShading: true }),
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
  const partsRef = useRef<InstancedMesh>(null)
  const beltRefs = [useRef<Mesh>(null), useRef<Mesh>(null)]
  const tmp = useMemo(
    () => ({
      dummy: new Object3D(),
      a: new Vector3(),
      b: new Vector3(),
      hub: new Vector3(),
      color: new Color(),
      staticLoad: (totalMass(spec) * 9.81) / (axleCount * 2),
      loop: new Float32Array(points * 2),
      along: new Float32Array(points),
      /** Per side (0 left), per axle: the road wheels' hubs, chassis space. */
      hubY: [new Float32Array(axleCount), new Float32Array(axleCount)],
      hubZ: [new Array<number>(axleCount).fill(0), new Array<number>(axleCount).fill(0)],
      /** Per side, the belt touches (z, y per road wheel; see `TrackedVehicle.beltTouch`). */
      touch: [new Float32Array(axleCount * 2).fill(NaN), new Float32Array(axleCount * 2).fill(NaN)],
      /** Per side, each gap's eased belt rise (see `beltLoop`). */
      lift: [new Float32Array(axleCount), new Float32Array(axleCount)],
      /** Per side: the idler, moved with a rigid frame. */
      idlers: [{ ...spec.idler }, { ...spec.idler }],
      /** Belt travel per side, in meters, and the drums' spin angles. */
      travel: [0, 0],
      engine: -1,
      first: true,
    }),
    [points, axleCount, spec],
  )

  useFrame(({ clock }, delta) => {
    tmp.engine = paintEngine(assets.engineMat, ignition, damage, clock.elapsedTime, tmp.engine)
    const s = sim.current as TrackedVehicle | null
    const roads = wheelsRef.current
    const drums = drumsRef.current
    const arms = armsRef.current
    const springs = springsRef.current
    const spindles = spindlesRef.current
    const brackets = bracketsRef.current
    const parts = partsRef.current
    if (!s || !roads || !drums || !arms || !springs || !spindles || !brackets || !parts) return
    // Parked and asleep: nothing moved since the last frame (drawn once first).
    if (s.chassis.isSleeping() && !tmp.first) return
    tmp.first = false
    const { dummy, a, b, hub, loop, along, hubY, hubZ, idlers, touch, lift } = tmp
    const half = spec.track / 2
    // Spring and arm plane, inboard of the road wheels.
    const inner = spec.springSpacing
    const susp = spec.suspension
    // Road wheels' hub height at rest, chassis space.
    const restY = s.groundY + spec.wheelRadius
    let nArms = 0
    let nSprings = 0
    let nBrackets = 0
    let nParts = 0
    const place = (mesh: InstancedMesh, i: number, radius: number): void => {
      placeBetween(a, b, radius, dummy)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
    }
    // A block from the frame's rail out over a spring or a damper, fixed to the hull.
    const bracket = (side: number, y: number, z: number): void => {
      const outer = inner + BRACKET_OVERHANG
      dummy.position.set((side * (RAIL_X + outer)) / 2, y, z)
      dummy.quaternion.identity()
      dummy.scale.set(outer - RAIL_X, BRACKET_HEIGHT, BRACKET_LENGTH)
      dummy.updateMatrix()
      brackets.setMatrixAt(nBrackets++, dummy.matrix)
    }
    wheels.forEach((w, i) => {
      const state = s.wheelStates[i]!
      s.hubLocal(i, hub)
      const k = w.side < 0 ? 0 : 1
      hubY[k]![w.axle] = hub.y
      hubZ[k]![w.axle] = hub.z
      touch[k]![w.axle * 2] = s.beltTouch?.[i * 2] ?? NaN
      touch[k]![w.axle * 2 + 1] = s.beltTouch?.[i * 2 + 1] ?? NaN
      dummy.position.copy(hub)
      dummy.rotation.set(state.rotation, 0, 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      roads.setMatrixAt(i, dummy.matrix)
      const [r, g, bl] = loadColor(state.load / tmp.staticLoad, state.inContact)
      roads.setColorAt(i, tmp.color.setRGB(r * TIRE_SHADE, g * TIRE_SHADE, bl * TIRE_SHADE))
      const x = w.side * inner
      // Stub axle from the arm (or beam, or frame) out to the road wheel's hub.
      a.set(x, hub.y, hub.z)
      b.copy(hub)
      place(spindles, i, SPINDLE_RADIUS)
      if (susp.kind === 'coil' && !spec.bogies) {
        // The simulated spring: from its mount on the hull straight down to the arm at hub height.
        a.set(x, w.mount.y, w.mount.z)
        b.set(x, hub.y, w.mount.z)
        place(springs, nSprings++, 1)
        bracket(w.side, w.mount.y, w.mount.z)
        // Trailing arm (reading aid): from its pivot on the hull, ahead, back to the hub.
        b.set(x, hub.y, hub.z)
        a.set(x, w.mount.y, w.mount.z - ARM_LEAD)
        place(arms, nArms++, ARM_RADIUS)
      } else if (susp.kind === 'torsion' && !spec.bogies) {
        // The arm's pivot on the hull, ahead of and above the hub at rest; the arm swings the hub about it.
        const c = Math.cos(susp.armAngle)
        const sn = Math.sin(susp.armAngle)
        const z = spec.axles[w.axle]!.z
        const py = restY + sn * susp.armLength
        const pz = z - c * susp.armLength
        a.set(x, py, pz)
        b.set(x, hub.y, hub.z)
        place(parts, nParts++, ARM_RADIUS)
        // The torsion bar, across the hull to its anchor on the far side (each side's bar beside the other's).
        b.set(-x * BAR_REACH, py, pz)
        place(parts, nParts++, BAR_RADIUS)
        if (susp.damped.includes(w.axle)) {
          // Damper: from a bracket on the hull down to the arm, part way to the hub.
          a.set(x, py + (hub.y - py) * DAMPER_AT, pz + (hub.z - pz) * DAMPER_AT)
          b.set(x, restY + DAMPER_RISE, pz + (z - pz) * DAMPER_AT)
          place(parts, nParts++, DAMPER_RADIUS)
          bracket(w.side, b.y, b.z)
        }
      }
    })
    if (spec.bogies) {
      // One beam per pair of road wheels and side, rocking on a pivot sprung under the hull.
      for (let k = 0; k < axleCount; k++) {
        const side = k % 2
        const pair = (k - side) / 2
        const x = (side === 0 ? -1 : 1) * inner
        const front = pair * 2
        const zMid = (hubZ[side]![front]! + hubZ[side]![front + 1]!) / 2
        a.set(x, hubY[side]![front]!, hubZ[side]![front]!)
        b.set(x, hubY[side]![front + 1]!, hubZ[side]![front + 1]!)
        place(parts, nParts++, BEAM_RADIUS)
        const pivotY = (hubY[side]![front]! + hubY[side]![front + 1]!) / 2
        if (susp.kind === 'torsion') {
          // The beam rocks on the end of a torsion arm, its bar across the hull.
          const c = Math.cos(susp.armAngle)
          const sn = Math.sin(susp.armAngle)
          const rest = (spec.axles[front]!.z + spec.axles[front + 1]!.z) / 2
          const py = restY + sn * susp.armLength
          const pz = rest - c * susp.armLength
          a.set(x, py, pz)
          b.set(x, pivotY, zMid)
          place(parts, nParts++, ARM_RADIUS)
          b.set(-x * BAR_REACH, py, pz)
          place(parts, nParts++, BAR_RADIUS)
          if (susp.damped.includes(front)) {
            a.set(x, py + (pivotY - py) * DAMPER_AT, pz + (zMid - pz) * DAMPER_AT)
            b.set(x, restY + DAMPER_RISE, pz + (rest - pz) * DAMPER_AT)
            place(parts, nParts++, DAMPER_RADIUS)
            bracket(side === 0 ? -1 : 1, b.y, b.z)
          }
        } else {
          const top = spec.mountHeight
          a.set(x, top, zMid)
          b.set(x, top - s.pivotLength[k]!, zMid)
          place(springs, nSprings++, 1)
          bracket(side === 0 ? -1 : 1, top, zMid)
        }
      }
    }
    if (susp.kind === 'rigid') {
      const oscillating = susp.maxAngle > 0
      // Each side's track frame. Oscillating: hinged at the rear on the pivot shaft, its nose held by the
      // equalizer bar across the front. Welded: from the first road wheel to the last, tied by cross beams.
      const zFront = spec.axles[0]!.z - (oscillating ? FRAME_NOSE : 0)
      const zRear = oscillating ? susp.pivotZ : spec.axles[spec.axles.length - 1]!.z
      const sin = Math.sin(s.frameAngle)
      const lift = (side: number, z: number): number => -side * (susp.pivotZ - z) * sin
      for (const side of [-1, 1]) {
        const x = side * inner
        a.set(x, restY + lift(side, zFront), zFront)
        b.set(x, restY + lift(side, zRear), zRear)
        place(parts, nParts++, BEAM_RADIUS)
        const k = side < 0 ? 0 : 1
        idlers[k]!.y = spec.idler.y + lift(side, spec.idler.z)
      }
      if (oscillating) {
        // The equalizer bar rocks on a pin in the hull's middle, its ends pinned to the frames' noses
        // (each pin along the vehicle, the bar's swing axis); the frames turn on bosses on the pivot shaft.
        const pin = (x: number, y: number): void => {
          a.set(x, y, zFront - PIN_LENGTH / 2)
          b.set(x, y, zFront + PIN_LENGTH / 2)
          place(parts, nParts++, PIN_RADIUS)
        }
        a.set(-inner, restY + lift(-1, zFront), zFront)
        b.set(inner, restY + lift(1, zFront), zFront)
        place(parts, nParts++, BEAM_RADIUS)
        pin(0, restY)
        for (const side of [-1, 1]) pin(side * inner, restY + lift(side, zFront))
        a.set(-inner, restY, susp.pivotZ)
        b.set(inner, restY, susp.pivotZ)
        place(parts, nParts++, PIN_RADIUS)
        for (const side of [-1, 1]) {
          a.set(side * inner - BOSS_WIDTH / 2, restY, susp.pivotZ)
          b.set(side * inner + BOSS_WIDTH / 2, restY, susp.pivotZ)
          place(parts, nParts++, BOSS_RADIUS)
        }
      } else {
        for (const z of [zFront + WELD_INSET, zRear - WELD_INSET]) {
          a.set(-inner, restY, z)
          b.set(inner, restY, z)
          place(parts, nParts++, BEAM_RADIUS)
        }
      }
    }
    roads.instanceMatrix.needsUpdate = true
    if (roads.instanceColor) roads.instanceColor.needsUpdate = true
    spindles.instanceMatrix.needsUpdate = true
    for (const [mesh, count] of [
      [arms, nArms],
      [springs, nSprings],
      [brackets, nBrackets],
      [parts, nParts],
    ] as const) {
      mesh.count = count
      mesh.instanceMatrix.needsUpdate = true
    }

    for (let side = 0; side < 2; side++) {
      const x = (side === 0 ? -1 : 1) * half
      const speed = s.trackSpeed?.[side] ?? 0
      tmp.travel[side]! += speed * delta
      // Sprocket and idler turn with their belt.
      for (const [k, drum] of [
        [0, spec.sprocket],
        [1, spec.idler],
      ] as const) {
        dummy.position.set(x, k === 1 ? idlers[side]!.y : drum.y, drum.z)
        dummy.rotation.set(-tmp.travel[side]! / drum.radius, 0, 0)
        dummy.scale.set(1, drum.radius, drum.radius)
        dummy.updateMatrix()
        drums.setMatrixAt(side * 2 + k, dummy.matrix)
      }
      // The belt's underside on the ground contact, under the road wheels resting on its inside.
      const idlerFront = spec.idler.z < spec.sprocket.z
      beltLoop(idlerFront ? idlers[side]! : spec.sprocket, idlerFront ? spec.sprocket : idlers[side]!, hubZ[side]!, hubY[side]!, spec.wheelRadius - BELT_THICKNESS, BELT_THICKNESS / 2, loop, along, touch[side], lift[side], 1 - Math.exp(-delta / BELT_EASE))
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
      {slew ? (
        <>
          <TrackDriveParts spec={spec} sim={sim} engineMat={assets.engineMat} only={(p) => !partOnHouse(slew.ring, p)} />
          <SlewGroup slew={slew}>
            <TrackDriveParts spec={spec} sim={sim} engineMat={assets.engineMat} only={(p) => partOnHouse(slew.ring, p)} />
          </SlewGroup>
          {/* The engine and its bay ride on the house when over the ring (an excavator's), else stay (under a turret). */}
          <SlewGroup slew={slew} fixed={!onHouse(slew.ring, e.y)}>
            <BayEdges bay={{ center: bay.center, size: [bay.size.x, bay.size.y, bay.size.z] }} box={assets.box} />
            <mesh geometry={assets.engine} material={assets.engineMat} position={[e.x, e.y, e.z]} renderOrder={1} />
            <EngineXrayView ignition={ignition} damage={damage} geometry={assets.engine} position={[e.x, e.y, e.z]} />
          </SlewGroup>
        </>
      ) : (
        <>
          <TrackDriveParts spec={spec} sim={sim} engineMat={assets.engineMat} />
          <BayEdges bay={{ center: bay.center, size: [bay.size.x, bay.size.y, bay.size.z] }} box={assets.box} />
          <mesh geometry={assets.engine} material={assets.engineMat} position={[e.x, e.y, e.z]} renderOrder={1} />
          <EngineXrayView ignition={ignition} damage={damage} geometry={assets.engine} position={[e.x, e.y, e.z]} />
        </>
      )}
      <instancedMesh ref={bracketsRef} args={[assets.box, assets.bracketMat, wheels.length]} frustumCulled={false} />
      <instancedMesh ref={wheelsRef} args={[assets.roadWheel, assets.wheelMat, wheels.length]} frustumCulled={false} />
      <instancedMesh ref={drumsRef} args={[assets.drum, assets.drumMat, 4]} frustumCulled={false} />
      <instancedMesh ref={armsRef} args={[assets.link, assets.armMat, wheels.length]} frustumCulled={false} renderOrder={1} />
      <instancedMesh ref={springsRef} args={[assets.spring, assets.springMat, wheels.length]} frustumCulled={false} />
      <instancedMesh ref={partsRef} args={[assets.link, assets.bracketMat, wheels.length * 3 + 6]} frustumCulled={false} />
      <instancedMesh ref={spindlesRef} args={[assets.link, assets.spindleMat, wheels.length]} frustumCulled={false} />
      {assets.belts.map((g, side) => (
        <mesh key={side} ref={beltRefs[side]} geometry={g} material={assets.beltMats[side]} frustumCulled={false} />
      ))}
    </>
  )
}
