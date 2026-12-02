import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import {
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
  type Group,
} from 'three'
import { buildWheelSpecs, crankGlow, type Ignition, type VehicleDamage, type VehicleSim, type VehicleSpec } from '@/game/vehicle'
import { RAIL_Y } from './ChassisFrame'
import { ghost, metal } from './materials'
import { placeBetween } from './suspensionLayout'

const BLUE = '#2a6fdb'
/** Engine output reaching this part. Shafts: white keeps the blue/white stripes as they are. */
const DRIVEN_SHAFT = new Color('#ffffff')
const DRIVEN_PART = new Color(BLUE)
/** Disconnected from the engine (2WD front axle, etc.): dimmed, and the shafts stop. */
const IDLE = new Color('#6b7076')
/** Differential locked. */
const LOCKED = new Color('#d23c2c')
/** Engine block: stopped, cranking (pulses brighter as it nears starting), running, broken. */
const ENGINE_OFF = new Color('#2a2f34')
const ENGINE_CRANK = new Color('#f0a030')
const ENGINE_RUN = new Color(BLUE)
const ENGINE_BROKEN = new Color('#e03a2a')
const ENGINE_OPACITY = 0.28
const ENGINE_LIT_OPACITY = 0.55

const PROP_RADIUS = 0.035
const HALF_SHAFT_RADIUS = 0.028
/** Independent suspension: the differential hangs from the frame, a little above the static hubs. */
const DIFF_DROP = 0.42
const DIFF_SIZE = 0.22
/** Axle (ring and pinion) ratio: the propshaft turns this much faster than the wheels. */
const FINAL_DRIVE = 4
/** Helical stripes per meter of shaft, and around it. */
const STRIPES_PER_M = 5
const STRIPES_AROUND = 2
const SHAFT_AXIS = new Vector3(0, 1, 0)
/** Instances a road car does not have (propshafts, an undriven axle's parts) collapse to nothing. */
const HIDDEN = new Matrix4().makeScale(0, 0, 0)

/** Box size (x, y, z), in meters. */
type Size = [number, number, number]

/** One diagonal blue band on white: tiled on a cylinder it winds into a helix. */
const createStripeTexture = (): CanvasTexture => {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, size, size)
  ctx.fillStyle = BLUE
  // A band across the diagonal, wrapped at the corners so the tile repeats seamlessly.
  for (const o of [-size, 0, size]) {
    ctx.beginPath()
    ctx.moveTo(o, 0)
    ctx.lineTo(o + size / 2, 0)
    ctx.lineTo(o + size * 1.5, size)
    ctx.lineTo(o + size, size)
    ctx.closePath()
    ctx.fill()
  }
  const texture = new CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.colorSpace = SRGBColorSpace
  return texture
}

/**
 * Striped shaft material. The stripes are sized in meters, not per shaft: the vertex
 * shader scales the V coordinate by each instance's length (its matrix Y column).
 */
const createShaftMaterial = (map: CanvasTexture): MeshStandardMaterial => {
  const m = new MeshStandardMaterial({ map, roughness: 0.4, metalness: 0.2 })
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>
      #ifdef USE_INSTANCING
        vMapUv = vec2(vMapUv.x * ${STRIPES_AROUND.toFixed(1)}, vMapUv.y * length(instanceMatrix[1].xyz) * ${STRIPES_PER_M.toFixed(1)});
      #endif`,
    )
  }
  return m
}

/**
 * Engine, gearbox and transfer case, a propshaft to each axle's differential and
 * the half-shafts to the hubs, rendered in chassis space (mount inside the chassis
 * group). Driven shafts are blue/white striped and turn with their wheels (the
 * gearbox output faster in low range); disengaged ones are grey and stand still.
 * Locked differentials are red. `axleRefs` (solid axles): the axle groups the
 * differentials ride on. Road cars (`roadLayout`): engine and transaxle at the
 * driven axle, half-shafts straight from it, no transfer case nor propshafts.
 */
export const Driveline = ({
  spec,
  sim,
  chassisRef,
  axleRefs,
  ignition,
  damage,
}: {
  spec: VehicleSpec
  sim: RefObject<VehicleSim | null>
  /** The vehicle's engine switch: the engine block glows while it cranks and runs. */
  ignition: Ignition
  /** The vehicle's damage: a broken engine shows red. */
  damage: VehicleDamage
  chassisRef: RefObject<Group | null>
  axleRefs?: RefObject<Group | null>[]
}) => {
  const wheels = useMemo(() => buildWheelSpecs(spec), [spec])
  const axleCount = spec.axles.length
  // Instances: one propshaft per axle, the half-shafts, then the gearbox output shaft.
  const inputShaft = axleCount + wheels.length
  // Solid axles: a cube just enclosing the differential ball, so its color shows.
  const diffSize = spec.kind === 'solidAxle' ? spec.diffRadius * 2.1 : DIFF_SIZE
  const layout = useMemo(() => {
    if (spec.roadLayout) {
      const a = Math.max(0, spec.axles.findIndex((x) => x.driven))
      const z = spec.axles[a]!.z
      const y = wheels[a * 2]!.mount.y - DIFF_DROP
      const transverse = spec.roadLayout === 'transverse'
      const engineSize: Size = transverse ? [0.65, 0.45, 0.45] : [0.5, 0.42, 0.9]
      const gearboxSize: Size = transverse ? [0.3, 0.3, 0.35] : [0.3, 0.28, 0.4]
      return {
        transferCase: null,
        // Transverse: engine across, just ahead of the front axle, gearbox at its left end.
        // Mid: engine lengthwise ahead of the rear axle, transaxle behind the differential.
        engine: transverse ? new Vector3(0.1, y + 0.25, z - 0.1) : new Vector3(0, y + 0.2, z - 0.95),
        engineSize,
        gearbox: transverse ? new Vector3(-0.42, y + 0.05, z) : new Vector3(0, y, z + 0.3),
        gearboxSize,
        gearboxOut: null,
        propFrom: null,
      }
    }
    const zs = spec.axles.map((a) => a.z)
    const caseZ = zs.reduce((s, z) => s + z, 0) / zs.length
    const caseY = RAIL_Y - 0.2
    const gearboxOut = new Vector3(0, caseY, caseZ - 0.6 + 0.22)
    // Two-wheel drive only: no transfer case, the propshaft runs from the gearbox to the driven axle.
    const transferCase = spec.driveline.allWheelDrive ? new Vector3(0, caseY, caseZ) : null
    return {
      transferCase,
      gearbox: new Vector3(0, caseY + 0.05, caseZ - 0.6),
      gearboxOut: transferCase ? gearboxOut : null,
      propFrom: transferCase ?? gearboxOut,
      engine: new Vector3(0, caseY + 0.12, caseZ - 1.2),
      engineSize: [0.55, 0.45, 0.8] as Size,
      gearboxSize: [0.3, 0.3, 0.45] as Size,
    }
  }, [spec, wheels])
  const assets = useMemo(() => {
    const stripes = createStripeTexture()
    return {
      shaft: new CylinderGeometry(1, 1, 1, 12, 1),
      box: new BoxGeometry(1, 1, 1),
      stripes,
      shaftMat: createShaftMaterial(stripes),
      // White base: instance colors carry the state.
      part: metal('#ffffff', 0.45),
      transferCase: metal(BLUE, 0.45),
      // See-through: not simulated, and the front differential sits under it.
      engine: ghost('#2a2f34'),
      // Own material: its color shows the ignition state.
      engineBlock: ghost('#2a2f34'),
    }
  }, [])
  useEffect(
    () => () => {
      for (const a of Object.values(assets)) a.dispose()
    },
    [assets],
  )
  const shaftsRef = useRef<InstancedMesh>(null)
  const diffsRef = useRef<InstancedMesh>(null)
  const tmp = useMemo(
    () => ({
      dummy: new Object3D(),
      spin: new Quaternion(),
      toChassis: new Matrix4(),
      diff: new Vector3(),
      hub: new Vector3(),
      state: '',
      // Spin angle per shaft instance, in radians: frozen while disengaged.
      angles: new Float64Array(inputShaft + 1),
      // Ignition state last drawn: -1 off, 2 running, 3 broken, else the crank progress.
      engine: -1,
    }),
    [inputShaft],
  )

  useFrame(({ clock }) => {
    // Engine block first: a vehicle is cranked from rest, before it moves.
    const crank = ignition.progress
    const broken = damage.broken
    const engine = ignition.on ? 2 : crank > 0 ? crank : broken ? 3 : -1
    if (engine !== tmp.engine || crank > 0) {
      tmp.engine = engine
      const m = assets.engineBlock
      if (crank > 0) {
        const k = crankGlow(crank, clock.elapsedTime)
        // A broken engine cranks in red: it will not catch.
        const lit = broken ? ENGINE_BROKEN : ENGINE_CRANK
        m.color.lerpColors(ENGINE_OFF, lit, k)
        m.emissive.copy(lit).multiplyScalar(k * 0.6)
        m.opacity = ENGINE_OPACITY + (ENGINE_LIT_OPACITY - ENGINE_OPACITY) * k
      } else if (ignition.on) {
        m.color.copy(ENGINE_RUN)
        m.emissive.copy(ENGINE_RUN).multiplyScalar(0.3)
        m.opacity = ENGINE_LIT_OPACITY
      } else if (broken) {
        m.color.copy(ENGINE_BROKEN)
        m.emissive.copy(ENGINE_BROKEN).multiplyScalar(0.35)
        m.opacity = ENGINE_LIT_OPACITY
      } else {
        m.color.copy(ENGINE_OFF)
        m.emissive.setRGB(0, 0, 0)
        m.opacity = ENGINE_OPACITY
      }
    }
    const s = sim.current
    const shafts = shaftsRef.current
    const diffs = diffsRef.current
    const chassis = chassisRef.current
    if (!s || !shafts || !diffs || !chassis) return
    // Parked and asleep: nothing moved since the last frame.
    if (s.chassis.isSleeping()) return
    const { dummy, spin, toChassis, diff, hub, angles } = tmp
    const dt = s.drivetrain
    const axleGroups = axleRefs?.map((r) => r.current)
    if (axleGroups) {
      if (axleGroups.some((g) => !g)) return
      chassis.updateWorldMatrix(true, false)
      toChassis.copy(chassis.matrixWorld).invert()
    }
    const placeShaft = (i: number, a: Vector3, b: Vector3, radius: number): void => {
      placeBetween(a, b, radius, dummy)
      dummy.quaternion.multiply(spin.setFromAxisAngle(SHAFT_AXIS, angles[i]!))
      dummy.updateMatrix()
      shafts.setMatrixAt(i, dummy.matrix)
    }

    let propSum = 0
    let propCount = 0
    for (let a = 0; a < axleCount; a++) {
      const li = a * 2
      const l = wheels[li]!
      const r = wheels[li + 1]!
      const driven = dt.driven[li]!
      const group = axleGroups?.[a]
      if (!layout.transferCase) {
        if (!layout.propFrom || !l.driven) shafts.setMatrixAt(a, HIDDEN)
        if (!l.driven) {
          diffs.setMatrixAt(a, HIDDEN)
          shafts.setMatrixAt(axleCount + li, HIDDEN)
          shafts.setMatrixAt(axleCount + li + 1, HIDDEN)
          continue
        }
      }
      if (group) {
        group.updateWorldMatrix(true, false)
        diff.set(0, 0, 0).applyMatrix4(group.matrixWorld).applyMatrix4(toChassis)
      } else {
        diff.set(0, l.mount.y - DIFF_DROP, l.mount.z)
      }
      dummy.position.copy(diff)
      dummy.quaternion.identity()
      dummy.scale.setScalar(diffSize)
      dummy.updateMatrix()
      diffs.setMatrixAt(a, dummy.matrix)

      if (driven) {
        // Wheels turn the other way round the shaft axis than `rotation` counts: sign only matters visually.
        const wheelMean = -(s.wheelStates[li]!.rotation + s.wheelStates[li + 1]!.rotation) / 2
        angles[a] = wheelMean * FINAL_DRIVE
        propSum += angles[a]!
        propCount++
      }
      if (layout.propFrom) placeShaft(a, layout.propFrom, diff, PROP_RADIUS)

      for (const [k, w] of [l, r].entries()) {
        const i = li + k
        const inst = axleCount + i
        if (group) hub.set(w.mount.x, w.mount.y, w.mount.z).applyMatrix4(group.matrixWorld).applyMatrix4(toChassis)
        else hub.set(w.mount.x, w.mount.y - s.wheelStates[i]!.suspensionLength, w.mount.z)
        if (driven) angles[inst] = -s.wheelStates[i]!.rotation * w.side
        placeShaft(inst, diff, hub, HALF_SHAFT_RADIUS)
      }
    }
    // Gearbox output: the transfer case reduction makes it turn faster than the propshafts in low range.
    if (propCount > 0) angles[inputShaft] = (propSum / propCount) * dt.rangeRatio
    if (layout.transferCase && layout.gearboxOut) placeShaft(inputShaft, layout.gearboxOut, layout.transferCase, PROP_RADIUS * 1.3)
    else shafts.setMatrixAt(inputShaft, HIDDEN)
    shafts.instanceMatrix.needsUpdate = true
    diffs.instanceMatrix.needsUpdate = true

    // Colors only change with the driver's settings.
    const state = `${dt.driven.join()}|${dt.diffLock}`
    if (state === tmp.state) return
    tmp.state = state
    for (let a = 0; a < axleCount; a++) {
      const driven = dt.driven[a * 2]!
      const shaft = driven ? DRIVEN_SHAFT : IDLE
      shafts.setColorAt(a, shaft)
      shafts.setColorAt(axleCount + a * 2, shaft)
      shafts.setColorAt(axleCount + a * 2 + 1, shaft)
      diffs.setColorAt(a, !driven ? IDLE : dt.diffLock ? LOCKED : DRIVEN_PART)
    }
    shafts.setColorAt(inputShaft, DRIVEN_SHAFT)
    if (shafts.instanceColor) shafts.instanceColor.needsUpdate = true
    if (diffs.instanceColor) diffs.instanceColor.needsUpdate = true
  })

  const { engine, engineSize, gearbox, gearboxSize, transferCase } = layout
  return (
    <group>
      <mesh geometry={assets.box} material={assets.engineBlock} position={engine} scale={engineSize} renderOrder={1} />
      <mesh geometry={assets.box} material={assets.engine} position={gearbox} scale={gearboxSize} renderOrder={1} />
      {transferCase && <mesh geometry={assets.box} material={assets.transferCase} position={transferCase} scale={[0.32, 0.22, 0.26]} />}
      <instancedMesh ref={shaftsRef} args={[assets.shaft, assets.shaftMat, inputShaft + 1]} frustumCulled={false} />
      <instancedMesh ref={diffsRef} args={[assets.box, assets.part, axleCount]} frustumCulled={false} />
    </group>
  )
}
