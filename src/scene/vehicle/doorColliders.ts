import { useFrame } from '@react-three/fiber'
import type { RapierCollider } from '@react-three/rapier'
import { useMemo, useRef } from 'react'
import { doorPoint, doorRotation, type DoorSet, type VehicleSpec } from '@/game/vehicle'

/**
 * Body volumes that swing with a door (`BodyVolume.door`, a tailgate): their colliders follow the door's
 * turn about its hinge. Returns the ref setter for collider `i` (all of them, indexed like `spec.body`).
 */
export const useDoorColliders = (spec: VehicleSpec, doors: DoorSet | undefined) => {
  const refs = useRef<(RapierCollider | null)[]>([])
  const moving = useMemo(
    () =>
      spec.body.flatMap((v, i) => {
        const d = spec.doors?.findIndex((door) => door.id === v.door) ?? -1
        return doors && d >= 0 ? [{ i, d, center: v.center }] : []
      }),
    [spec, doors],
  )
  const tmp = useMemo(() => ({ at: { x: 0, y: 0, z: 0 }, q: { x: 0, y: 0, z: 0, w: 1 }, last: moving.map(() => -1) }), [moving])
  useFrame(() => {
    if (!doors) return
    moving.forEach(({ i, d, center }, k) => {
      const c = refs.current[i]
      const angle = doors.angle(d)
      if (!c || angle === tmp.last[k]) return
      tmp.last[k] = angle
      const door = spec.doors![d]!
      c.setTranslationWrtParent(doorPoint(door, angle, center, tmp.at))
      c.setRotationWrtParent(doorRotation(door, angle, tmp.q))
    })
  })
  return (i: number) => (c: RapierCollider | null) => {
    refs.current[i] = c
  }
}
