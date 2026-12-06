import { useFrame } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import { BoxGeometry, CylinderGeometry, InstancedMesh, Object3D, Quaternion, Vector3, type Material } from 'three'
import { buildTrackDriveLayout, type TrackDrivePart, type TrackedSpec, type TrackedVehicle, type VehicleSim } from '@/game/vehicle'
import { BLUE, FINAL_DRIVE, SHAFT_AXIS, createShaftMaterial, createStripeTexture } from './Driveline'
import { ghost, metal } from './materials'
import { placeBetween } from './suspensionLayout'

/** Groups drawn alike, each one draw call: see `TrackDriveParts`. */
type Group = 'engine' | 'hose' | 'gearbox' | 'transfer' | 'final' | 'shaft'
const GROUP_OF: Record<TrackDrivePart['layer'], Group> = {
  engine: 'engine',
  hydraulic: 'hose',
  gearbox: 'gearbox',
  transfer: 'transfer',
  differential: 'final',
  propshaft: 'shaft',
  halfShaft: 'shaft',
}
/** Shafts turn faster than the sprockets by the final drives' ratio; the propshaft faster still. */
const PROP_RATIO = 1.5

/**
 * A tracked vehicle's drive components (see `buildTrackDriveLayout`), drawn as the wheeled vehicles'
 * same parts: the pump and the travel motors in the engine's own material (they light up with it), blue
 * hoses, the gearbox see-through, the transfer box and final drives blue, the shafts striped and turning
 * with the tracks. Fixed to the chassis (or to a slewing house): placed once; only the shafts spin. `only`: draw
 * just the parts it keeps (a slewing house's, or the rest); keep it stable, it is read once per spec.
 */
export const TrackDriveParts = ({
  spec,
  sim,
  engineMat,
  only,
}: {
  spec: TrackedSpec
  sim: RefObject<VehicleSim | null>
  engineMat: Material
  only?: (p: TrackDrivePart) => boolean
}) => {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const parts = useMemo(() => buildTrackDriveLayout(spec).filter((p) => !only || only(p)), [spec])
  const groups = useMemo(() => {
    const g: Record<Group, TrackDrivePart[]> = { engine: [], hose: [], gearbox: [], transfer: [], final: [], shaft: [] }
    for (const p of parts) g[GROUP_OF[p.layer]].push(p)
    return g
  }, [parts])
  const assets = useMemo(() => {
    const stripes = createStripeTexture()
    return {
      box: new BoxGeometry(1, 1, 1),
      drum: new CylinderGeometry(1, 1, 1, 14),
      rod: new CylinderGeometry(1, 1, 1, 10),
      stripes,
      shaftMat: createShaftMaterial(stripes),
      hoseMat: metal(BLUE, 0.6),
      blueMat: metal(BLUE, 0.45),
      gearboxMat: ghost('#2a2f34'),
    }
  }, [])
  useEffect(
    () => () => {
      for (const a of Object.values(assets)) a.dispose()
    },
    [assets],
  )
  const refs = {
    engine: useRef<InstancedMesh>(null),
    hose: useRef<InstancedMesh>(null),
    gearbox: useRef<InstancedMesh>(null),
    transfer: useRef<InstancedMesh>(null),
    final: useRef<InstancedMesh>(null),
    shaft: useRef<InstancedMesh>(null),
  }
  const tmp = useMemo(() => ({ dummy: new Object3D(), a: new Vector3(), b: new Vector3(), spin: new Quaternion(), travel: [0, 0] }), [])

  const place = (mesh: InstancedMesh, i: number, p: TrackDrivePart, angle = 0): void => {
    const { dummy, a, b, spin } = tmp
    dummy.quaternion.identity()
    if (p.shape === 'box') {
      dummy.position.set(p.center.x, p.center.y, p.center.z)
      dummy.scale.set(p.size.x, p.size.y, p.size.z)
    } else if (p.shape === 'cylinder') {
      dummy.position.set(p.center.x, p.center.y, p.center.z)
      dummy.rotation.set(p.axis === 'z' ? Math.PI / 2 : 0, 0, p.axis === 'x' ? Math.PI / 2 : 0)
      dummy.scale.set(p.radius, p.length, p.radius)
    } else {
      a.set(p.from.x, p.from.y, p.from.z)
      b.set(p.to.x, p.to.y, p.to.z)
      placeBetween(a, b, p.radius, dummy)
      if (angle !== 0) dummy.quaternion.multiply(spin.setFromAxisAngle(SHAFT_AXIS, angle))
    }
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
  }

  useLayoutEffect(() => {
    for (const g of Object.keys(groups) as Group[]) {
      const mesh = refs[g].current
      if (!mesh) continue
      groups[g].forEach((p, i) => place(mesh, i, p))
      mesh.instanceMatrix.needsUpdate = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups])

  useFrame((_, delta) => {
    const s = sim.current as TrackedVehicle | null
    const mesh = refs.shaft.current
    if (!s || !mesh || groups.shaft.length === 0 || s.chassis.isSleeping()) return
    const { travel } = tmp
    for (let side = 0; side < 2; side++) travel[side]! += (s.trackSpeed?.[side] ?? 0) * delta
    const turn = (side: number): number => (travel[side]! / spec.sprocket.radius) * FINAL_DRIVE
    groups.shaft.forEach((p, i) => place(mesh, i, p, p.spin === 'both' ? ((turn(0) + turn(1)) / 2) * PROP_RATIO : turn(p.spin === 1 ? 1 : 0)))
    mesh.instanceMatrix.needsUpdate = true
  })

  const mesh = (g: Group, geometry: BoxGeometry | CylinderGeometry, material: Material, ghostly = false) =>
    groups[g].length > 0 && (
      <instancedMesh ref={refs[g]} args={[geometry, material, groups[g].length]} frustumCulled={false} renderOrder={ghostly ? 1 : 0} />
    )
  return (
    <>
      {mesh('engine', assets.drum, engineMat, true)}
      {mesh('hose', assets.rod, assets.hoseMat)}
      {mesh('gearbox', assets.box, assets.gearboxMat, true)}
      {mesh('transfer', assets.box, assets.blueMat)}
      {mesh('final', assets.drum, assets.blueMat)}
      {mesh('shaft', assets.rod, assets.shaftMat)}
    </>
  )
}
