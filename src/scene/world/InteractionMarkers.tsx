import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, type RefObject } from 'react'
import { BufferAttribute, BufferGeometry, PointsMaterial, Vector3, type Group } from 'three'
import { wallPoint, type InteriorSpec } from '@/game/interior'
import { driverEye } from '@/game/player'
import { VEHICLE_UNITS, bodyBounds, type VehicleUnitId } from '@/game/vehicle'
import { trailerViews } from '@/scene/trailer/trailerViews'
import { interactionSystem } from '@/state/interactStore'
import { INTERIOR_HOSTS, interiorOf } from '@/state/interiorStore'
import { vehicleSpecs } from '@/state/liveSpecs'

/** More than any map holds: zones, two doors a vehicle, the rooms' doorways, switches and helms. */
const CAPACITY = 512
/** Switches and the helm: about hand height above the floor, in meters. */
const HAND_HEIGHT = 1.1

/** Driver's and passenger's door of each vehicle, chassis space: the body's sides, level with the driver's eyes. */
const VEHICLE_DOORS = Object.fromEntries(
  VEHICLE_UNITS.map((id) => {
    const b = bodyBounds(vehicleSpecs[id])
    const eye = driverEye(vehicleSpecs[id])
    return [id, [new Vector3(b.min.x, eye.y - 0.4, eye.z), new Vector3(b.max.x, eye.y - 0.4, eye.z)]]
  }),
) as Record<VehicleUnitId, Vector3[]>

/** Each room's interactions, chassis space: doorways (their middle, on the outer face), switches, helm. */
const roomPoints = (spec: InteriorSpec): Vector3[] => {
  const out = { x: 0, z: 0 }
  const points = spec.openings.map((o) => {
    wallPoint(spec, o.wall, (o.from + o.to) / 2, 0, out)
    return new Vector3(out.x, (o.bottom + o.top) / 2, out.z)
  })
  for (const s of spec.switches ?? []) points.push(new Vector3(s.at.x, spec.floor + HAND_HEIGHT, s.at.z))
  if (spec.helm) points.push(new Vector3(spec.helm.x, spec.floor + HAND_HEIGHT, spec.helm.z))
  return points
}

/** Per room spec: a garage layout swaps the spec, its points follow. */
const ROOM_POINTS = new WeakMap<InteriorSpec, Vector3[]>()
const pointsOf = (spec: InteriorSpec): Vector3[] => {
  let points = ROOM_POINTS.get(spec)
  if (!points) ROOM_POINTS.set(spec, (points = roomPoints(spec)))
  return points
}

/**
 * Dev view: a white dot, same size at any distance and seen through walls, on every interaction. One
 * draw call, positions rewritten each frame (they ride on moving vehicles); mounted only while shown.
 */
export const InteractionMarkers = ({ chassisRefs }: { chassisRefs: Record<VehicleUnitId, RefObject<Group | null>> }) => {
  const { geometry, material, positions, p } = useMemo(() => {
    const positions = new Float32Array(CAPACITY * 3)
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(positions, 3))
    const material = new PointsMaterial({ color: 0xffffff, size: 7, sizeAttenuation: false, depthTest: false, depthWrite: false })
    return { geometry, material, positions, p: new Vector3() }
  }, [])
  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
    },
    [geometry, material],
  )

  useFrame(() => {
    let n = 0
    const push = (v: { x: number; y: number; z: number }): void => {
      if (n >= CAPACITY) return
      positions[n * 3] = v.x
      positions[n * 3 + 1] = v.y
      positions[n * 3 + 2] = v.z
      n++
    }
    for (const zone of interactionSystem.all) push(zone.center)
    for (const id of VEHICLE_UNITS) {
      const chassis = chassisRefs[id].current
      if (!chassis) continue
      chassis.updateWorldMatrix(true, false)
      for (const d of VEHICLE_DOORS[id]) push(p.copy(d).applyMatrix4(chassis.matrixWorld))
    }
    for (const id of INTERIOR_HOSTS) {
      const chassis = id in chassisRefs ? chassisRefs[id as VehicleUnitId].current : trailerViews[id as keyof typeof trailerViews]
      if (!chassis) continue
      chassis.updateWorldMatrix(true, false)
      for (const local of pointsOf(interiorOf(id)!)) push(p.copy(local).applyMatrix4(chassis.matrixWorld))
    }
    geometry.setDrawRange(0, n)
    geometry.attributes.position!.needsUpdate = true
  })

  // Always drawn: the positions move every frame, the bounding sphere would go stale.
  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={999} />
}
