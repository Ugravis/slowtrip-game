import { Edges } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { Suspense, useEffect, useMemo, useRef, type RefObject } from 'react'
import {
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  InstancedMesh,
  Matrix4,
  type Mesh,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
  type BufferGeometry,
  type Material,
  type Group,
} from 'three'
import {
  DIFF_DROP,
  buildDrivelineLayout,
  buildWheelSpecs,
  crankGlow,
  DrivelineXray,
  EngineXray,
  type Box,
  type EnginePart,
  type Ignition, type VehicleDamage, type VehicleSim, type VehicleSpec } from '@/game/vehicle'
import type { Vec3 } from '@/game/core/math'
import { BOX_EDGE_WIDTH, XRAY_DRIVE, XRAY_ENGINE, XRAY_OPACITY, XRAY_RENDER_ORDER, XRAY_SHELL, XRAY_SHELL_COLOR, ghost, metal, showXray, xray } from './materials'
import { MECH_SHAFT, mechParts, useKit } from '@/scene/parts/partsKit'
import { usePaintMaterials } from './VehiclePaint'
import { placeBetween } from './suspensionLayout'

export const BLUE = '#2a6fdb'
/** Engine output reaching this part. Shafts: white keeps the blue/white stripes as they are. */
export const DRIVEN_SHAFT = new Color('#ffffff')
export const DRIVEN_PART = new Color(BLUE)
/** Disconnected from the engine (2WD front axle, etc.): dimmed, and the shafts stop. */
export const IDLE = new Color('#6b7076')
/** Differential locked. */
export const LOCKED = new Color('#d23c2c')
/** Engine block: stopped, cranking (pulses brighter as it nears starting), running, broken. */
const ENGINE_OFF = new Color('#2a2f34')
/** Cranking and running alike: green, the engine is good; red, broken. */
const ENGINE_GOOD = new Color('#3cc85a')
const ENGINE_BROKEN = new Color('#e03a2a')
const ENGINE_OPACITY = 0.28
const ENGINE_LIT_OPACITY = 0.55

/**
 * Shows the ignition on an engine block's material: glowing while it cranks, green running, red
 * broken, dark off. `last` is the state last drawn (see the return): unchanged, nothing is repainted.
 * Returns the state drawn: -1 off, 2 running, 3 broken, else the crank progress.
 */
export const paintEngine = (m: MeshStandardMaterial, ignition: Ignition, damage: VehicleDamage, time: number, last: number): number => {
  const crank = ignition.progress
  const broken = damage.broken
  const engine = ignition.on ? 2 : crank > 0 ? crank : broken ? 3 : -1
  if (engine === last && crank <= 0) return last
  if (crank > 0) {
    const k = crankGlow(crank, time)
    // A broken engine cranks in red: it will not catch.
    const lit = broken ? ENGINE_BROKEN : ENGINE_GOOD
    m.color.lerpColors(ENGINE_OFF, lit, k)
    m.emissive.copy(lit).multiplyScalar(k * 0.6)
    m.opacity = ENGINE_OPACITY + (ENGINE_LIT_OPACITY - ENGINE_OPACITY) * k
  } else if (ignition.on) {
    m.color.copy(ENGINE_GOOD)
    m.emissive.copy(ENGINE_GOOD).multiplyScalar(0.3)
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
  return engine
}

const XRAY_NEUTRAL = new Color(XRAY_SHELL_COLOR)
/** Engine x-ray opacity at full show: neutral as the drive parts, a bit more solid green or red. */
const ENGINE_XRAY_NEUTRAL = XRAY_OPACITY * XRAY_SHELL
const ENGINE_XRAY_LIT = ENGINE_XRAY_NEUTRAL * 1.5

/**
 * Shows the ignition on an engine x-ray's color: green while it cranks (red broken), flickering with the starter,
 * green running, red broken, else the drive parts' neutral look. Returns its opacity at full show (see `showXray`).
 */
const paintEngineXray = (m: MeshStandardMaterial, ignition: Ignition, damage: VehicleDamage, time: number): number => {
  const lit = ignition.progress > 0 || ignition.on || damage.broken
  m.color.copy(!lit ? XRAY_NEUTRAL : damage.broken && !ignition.on ? ENGINE_BROKEN : ENGINE_GOOD)
  if (!lit) return ENGINE_XRAY_NEUTRAL
  return ignition.progress > 0 ? ENGINE_XRAY_LIT * crankGlow(1, time) : ENGINE_XRAY_LIT
}

/** Engine compartment edges drawn this far inside its box, in meters: clear of the body's own edges. */
const BAY_INSET = 0.02

/** The engine compartment: blue edges only, for its proportions; inset so they never meet the body's. */
export const BayEdges = ({ bay, box }: { bay: Box; box: BoxGeometry }) => (
  <group position={[bay.center.x, bay.center.y, bay.center.z]} scale={bay.size.map((v) => v - 2 * BAY_INSET) as [number, number, number]}>
    <Edges geometry={box} color={BLUE} lineWidth={BOX_EDGE_WIDTH} />
  </group>
)

export const PROP_RADIUS = 0.035
const HALF_SHAFT_RADIUS = 0.028
const DIFF_SIZE = 0.22
/** Axle (ring and pinion) ratio: the propshaft turns this much faster than the wheels. */
export const FINAL_DRIVE = 4
/** Helical stripes per meter of shaft, and around it. */
const STRIPES_PER_M = 5
const STRIPES_AROUND = 2
export const SHAFT_AXIS = new Vector3(0, 1, 0)
/** Instances a road car does not have (propshafts, an undriven axle's parts) collapse to nothing. */
const HIDDEN = new Matrix4().makeScale(0, 0, 0)

/** One diagonal blue band on white: tiled on a cylinder it winds into a helix. */
export const createStripeTexture = (): CanvasTexture => {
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
export const createShaftMaterial = (map: CanvasTexture): MeshStandardMaterial => {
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
 * driven axle, half-shafts straight from it, no transfer case nor propshafts. Placement: `buildDrivelineLayout`.
 */
/** Kit geometries for the driveline's boxes (fitted to them): see `mechParts`. */
type DrivelineGeometry = Record<keyof ReturnType<typeof mechParts> | 'shaft', BufferGeometry | undefined>

type DrivelineProps = {
  spec: VehicleSpec
  sim: RefObject<VehicleSim | null>
  /** The vehicle's engine switch: the engine block glows while it cranks and runs. */
  ignition: Ignition
  /** The vehicle's damage: a broken engine shows red. */
  damage: VehicleDamage
  chassisRef: RefObject<Group | null>
  axleRefs?: RefObject<Group | null>[]
  /** Under a drawn body: the bay outline is not drawn (the kit's engine is, for the see-through body). */
  covered?: boolean
}

/** The kit's mechanical parts on the driveline's boxes, in the vehicle's paint (or the kit's colors): no state shown (ignition, drive, locks). */
const KitDriveline = ({ engine, ...props }: DrivelineProps & { engine: EnginePart }) => {
  const kit = useKit()
  const geometry = useMemo(() => {
    const names = { ...mechParts(engine), shaft: MECH_SHAFT }
    return Object.fromEntries(Object.entries(names).map(([k, n]) => [k, kit[n]?.geometry])) as DrivelineGeometry
  }, [kit, engine])
  const material = usePaintMaterials()?.palette ?? (kit[MECH_SHAFT]?.material as Material | undefined)
  return <DrivelineView {...props} geometry={geometry} material={material} />
}

/**
 * Engine, gearbox, transfer case, shafts and differentials. A drawn vehicle's `engine` variant: the kit's parts
 * instead of boxes (the boxes while the kit loads).
 */
export const Driveline = ({ engine, ...props }: DrivelineProps & { engine?: EnginePart }) =>
  engine ? (
    <Suspense fallback={<DrivelineView {...props} />}>
      <KitDriveline {...props} engine={engine} />
    </Suspense>
  ) : (
    <DrivelineView {...props} />
  )

const DrivelineView = ({
  spec,
  sim,
  chassisRef,
  axleRefs,
  ignition,
  damage,
  covered = false,
  geometry,
  material,
}: DrivelineProps & { geometry?: DrivelineGeometry; material?: Material }) => {
  const wheels = useMemo(() => buildWheelSpecs(spec), [spec])
  const axleCount = spec.axles.length
  // Instances: one propshaft per axle, the half-shafts, then the gearbox output shaft.
  const inputShaft = axleCount + wheels.length
  // Solid axles: a cube just enclosing the differential ball, so its color shows.
  const diffSize = spec.kind === 'solidAxle' ? spec.diffRadius * 2.1 : DIFF_SIZE
  const layout = useMemo(() => {
    const l = buildDrivelineLayout(spec)
    const v = (p: Vec3 | null): Vector3 | null => (p ? new Vector3(p.x, p.y, p.z) : null)
    // One input shaft at most: gearbox to transfer case, or engine to a transaxle.
    const input: [Vec3, Vec3] | null = l.gearboxOut && l.transferIn ? [l.gearboxOut, l.transferIn] : l.clutchShaft
    return { ...l, propFrom: v(l.propFrom), input: input ? ([v(input[0])!, v(input[1])!] as const) : null }
  }, [spec])
  // A drawn vehicle's kit parts: the kit's palette material on every part, no state colors.
  const kit = geometry !== undefined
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
      // Each axle's differential this frame, and whether it is drawn: propshafts chain between them.
      diffAt: spec.axles.map(() => new Vector3()),
      shown: spec.axles.map(() => false),
      hub: new Vector3(),
      state: '',
      // Spin angle per shaft instance, in radians: frozen while disengaged.
      angles: new Float64Array(inputShaft + 1),
      // Ignition state last drawn: -1 off, 2 running, 3 broken, else the crank progress.
      engine: -1,
      // Drawn once: a remount (the kit loaded) starts with empty instances, even parked.
      placed: false,
    }),
    [inputShaft, spec],
  )

  useFrame(({ clock }) => {
    // Engine block first: a vehicle is cranked from rest, before it moves.
    if (!kit) tmp.engine = paintEngine(assets.engineBlock, ignition, damage, clock.elapsedTime, tmp.engine)
    const s = sim.current
    const shafts = shaftsRef.current
    const diffs = diffsRef.current
    const chassis = chassisRef.current
    if (!s || !shafts || !diffs || !chassis) return
    // Parked and asleep: nothing moved since the last frame.
    if (tmp.placed && s.chassis.isSleeping()) return
    tmp.placed = true
    const { dummy, spin, toChassis, diffAt, shown, hub, angles } = tmp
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
      const diff = diffAt[a]!
      shown[a] = false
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
      shown[a] = true

      if (driven) {
        // Wheels turn the other way round the shaft axis than `rotation` counts: sign only matters visually.
        const wheelMean = -(s.wheelStates[li]!.rotation + s.wheelStates[li + 1]!.rotation) / 2
        angles[a] = wheelMean * FINAL_DRIVE
        propSum += angles[a]!
        propCount++
      }

      for (const [k, w] of [l, r].entries()) {
        const i = li + k
        const inst = axleCount + i
        if (group) hub.set(w.mount.x, w.mount.y, w.mount.z).applyMatrix4(group.matrixWorld).applyMatrix4(toChassis)
        else hub.set(w.mount.x, w.mount.y - s.wheelStates[i]!.suspensionLength, w.mount.z)
        if (driven) angles[inst] = -s.wheelStates[i]!.rotation * w.side
        placeShaft(inst, diff, hub, HALF_SHAFT_RADIUS)
      }
    }
    // Propshafts, once every differential is placed: each from the gearbox or transfer case, or through
    // the axle ahead of it in the chain.
    if (layout.propFrom) {
      for (let a = 0; a < axleCount; a++) {
        if (!shown[a]) continue
        const from = layout.propSource[a]!
        placeShaft(a, from < 0 ? layout.propFrom : diffAt[from]!, diffAt[a]!, PROP_RADIUS)
      }
    }
    // Input shaft (gearbox to transfer case, or a mid engine's clutch shaft): the transfer case
    // reduction makes it turn faster than the propshafts in low range.
    if (propCount > 0) angles[inputShaft] = (propSum / propCount) * dt.rangeRatio
    if (layout.input) placeShaft(inputShaft, layout.input[0], layout.input[1], PROP_RADIUS * 1.3)
    else shafts.setMatrixAt(inputShaft, HIDDEN)
    shafts.instanceMatrix.needsUpdate = true
    diffs.instanceMatrix.needsUpdate = true

    // Colors only change with the driver's settings; the kit's parts keep their own.
    const state = `${dt.driven.join()}|${dt.diffLock}`
    if (kit || state === tmp.state) return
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

  const { engine, sump, bay, gearbox, transferCase } = layout
  const at = (b: Box) => [b.center.x, b.center.y, b.center.z] as const
  return (
    <group>
      {/* Under a drawn body: the kit's engine only, no bay outline. */}
      {!covered && <BayEdges bay={bay} box={assets.box} />}
      {(!covered || kit) && (
        <>
          <mesh geometry={geometry?.engine ?? assets.box} material={material ?? assets.engineBlock} position={at(engine)} scale={engine.size} renderOrder={1} />
          {sump && <mesh geometry={geometry?.sump ?? assets.box} material={material ?? assets.engineBlock} position={at(sump)} scale={sump.size} renderOrder={1} />}
        </>
      )}
      <mesh geometry={geometry?.gearbox ?? assets.box} material={material ?? assets.engine} position={at(gearbox)} scale={gearbox.size} renderOrder={1} />
      {transferCase && (
        <mesh geometry={geometry?.transferCase ?? assets.box} material={material ?? assets.transferCase} position={at(transferCase)} scale={transferCase.size} />
      )}
      <instancedMesh ref={shaftsRef} args={[geometry?.shaft ?? assets.shaft, material ?? assets.shaftMat, inputShaft + 1]} frustumCulled={false} />
      <instancedMesh ref={diffsRef} args={[geometry?.diff ?? assets.box, material ?? assets.part, axleCount]} frustumCulled={false} />
      <DrivelineXrayView
        sim={sim}
        ignition={ignition}
        damage={damage}
        layout={layout}
        geometry={geometry}
        box={assets.box}
        shaftGeometry={geometry?.shaft ?? assets.shaft}
        shaftsRef={shaftsRef}
        diffsRef={diffsRef}
        axleCount={axleCount}
        inputShaft={inputShaft}
      />
    </group>
  )
}

type DrivelineXrayProps = Pick<DrivelineProps, 'sim' | 'ignition' | 'damage'> & {
  layout: Pick<ReturnType<typeof buildDrivelineLayout>, 'engine' | 'sump' | 'transferCase'>
  geometry?: DrivelineGeometry
  box: BoxGeometry
  shaftGeometry: BufferGeometry
  /** The driveline's own shafts and differentials: where their x-rays stand. */
  shaftsRef: RefObject<InstancedMesh | null>
  diffsRef: RefObject<InstancedMesh | null>
  axleCount: number
  inputShaft: number
}

/** Copies instance `i`'s matrix from `from` to `to` when `shown`, else collapses it. */
const copyInstance = (to: InstancedMesh, from: InstancedMesh, i: number, shown: boolean): void => {
  if (shown) to.instanceMatrix.array.set(from.instanceMatrix.array.subarray(i * 16, i * 16 + 16), i * 16)
  else to.setMatrixAt(i, HIDDEN)
}

/**
 * The driveline's parts seen through the body and the dashboard, briefly, when the driver works them (see
 * `DrivelineXray`): the engine as it cranks, in the ignition's colors, as one shape; the drive parts a setting
 * changes, in the fuel tank's shell look, as one shape too. Hidden the rest of the time: no draw call.
 */
const DrivelineXrayView = ({ sim, ignition, damage, layout, geometry, box, shaftGeometry, shaftsRef, diffsRef, axleCount, inputShaft }: DrivelineXrayProps) => {
  const engineRef = useRef<Group>(null)
  const transferRef = useRef<Mesh>(null)
  const shaftsX = useRef<InstancedMesh>(null)
  const diffsX = useRef<InstancedMesh>(null)
  const res = useMemo(() => ({ state: new DrivelineXray(), engine: xray(XRAY_SHELL_COLOR, XRAY_ENGINE), drive: xray(XRAY_SHELL_COLOR, XRAY_DRIVE), primed: false }), [])
  useEffect(
    () => () => {
      res.engine.dispose()
      res.drive.dispose()
    },
    [res],
  )

  useFrame(({ clock }, delta) => {
    const s = sim.current
    const engine = engineRef.current
    const transfer = transferRef.current
    const shafts = shaftsX.current
    const diffs = diffsX.current
    const mainShafts = shaftsRef.current
    const mainDiffs = diffsRef.current
    if (!s || !engine || !shafts || !diffs || !mainShafts || !mainDiffs) return
    const x = res.state
    const dt = s.drivetrain
    x.update(delta, ignition, dt.effectiveState)
    const { primed } = res
    res.primed = true
    const opacity = x.engine.level > 0 ? paintEngineXray(res.engine, ignition, damage, clock.elapsedTime) : 0
    showXray(engine, res.engine, x.engine.level, primed, opacity)
    // One look for every drive part: the strongest setting shown sets it, each part shows with its own.
    const drive = x.drive
    res.drive.opacity = XRAY_OPACITY * XRAY_SHELL * drive
    if (transfer) transfer.visible = x.transferCase > 0 || !primed
    shafts.visible = diffs.visible = drive > 0 || !primed
    if (drive <= 0) return
    // Where the driveline's own parts stand this frame: a half-shaft moves with its wheel.
    for (let a = 0; a < axleCount; a++) {
      const shown = x.axle(dt.driven[a * 2]!) > 0
      copyInstance(shafts, mainShafts, a, x.propshafts > 0)
      copyInstance(shafts, mainShafts, axleCount + a * 2, shown)
      copyInstance(shafts, mainShafts, axleCount + a * 2 + 1, shown)
      copyInstance(diffs, mainDiffs, a, shown)
    }
    // The gearbox's shaft to the transfer case: with the transfer case.
    copyInstance(shafts, mainShafts, inputShaft, x.transferCase > 0)
    shafts.instanceMatrix.needsUpdate = true
    diffs.instanceMatrix.needsUpdate = true
  })

  const { engine, sump, transferCase } = layout
  const at = (b: Box) => [b.center.x, b.center.y, b.center.z] as const
  return (
    <>
      <group ref={engineRef}>
        <mesh geometry={geometry?.engine ?? box} material={res.engine} position={at(engine)} scale={engine.size} renderOrder={XRAY_RENDER_ORDER} />
        {sump && <mesh geometry={geometry?.sump ?? box} material={res.engine} position={at(sump)} scale={sump.size} renderOrder={XRAY_RENDER_ORDER} />}
      </group>
      {transferCase && (
        <mesh
          ref={transferRef}
          geometry={geometry?.transferCase ?? box}
          material={res.drive}
          position={at(transferCase)}
          scale={transferCase.size}
          renderOrder={XRAY_RENDER_ORDER}
        />
      )}
      <instancedMesh ref={shaftsX} args={[shaftGeometry, res.drive, inputShaft + 1]} frustumCulled={false} renderOrder={XRAY_RENDER_ORDER} />
      <instancedMesh ref={diffsX} args={[geometry?.diff ?? box, res.drive, axleCount]} frustumCulled={false} renderOrder={XRAY_RENDER_ORDER} />
    </>
  )
}

/** An engine block seen through the body as it cranks, in the ignition's colors (see `EngineXray`): a vehicle without a `Driveline` (tracked, articulated). */
export const EngineXrayView = ({
  ignition,
  damage,
  geometry,
  position,
  scale = 1,
}: Pick<DrivelineProps, 'ignition' | 'damage'> & {
  geometry: BufferGeometry
  position: readonly [number, number, number]
  scale?: number | readonly [number, number, number]
}) => {
  const ref = useRef<Mesh>(null)
  const res = useMemo(() => ({ state: new EngineXray(), material: xray(XRAY_SHELL_COLOR, XRAY_ENGINE), primed: false }), [])
  useEffect(() => () => res.material.dispose(), [res])
  useFrame(({ clock }, delta) => {
    const mesh = ref.current
    if (!mesh) return
    const level = res.state.step(delta, ignition)
    const opacity = level > 0 ? paintEngineXray(res.material, ignition, damage, clock.elapsedTime) : 0
    showXray(mesh, res.material, level, res.primed, opacity)
    res.primed = true
  })
  return <mesh ref={ref} geometry={geometry} material={res.material} position={position} scale={scale} renderOrder={XRAY_RENDER_ORDER} />
}
