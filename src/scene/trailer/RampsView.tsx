import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { BoxGeometry, type Group } from 'three'
import { rampPose, stepRampBox, type CarrierSpec, type RampPose, type Trailer } from '@/game/trailer'
import type { BodyVolume } from '@/game/vehicle'
import { metal } from '@/scene/vehicle/materials'
import { DECK_COLOR, PLATE_LIFT } from './TrailerParts'

const pose: RampPose = { tilt: 0, slide: 0, drop: 0 }

/**
 * A carrier's ramps, one per wheel track, drawn where its `Ramps` put them each frame (no React
 * render): stowed (upright, or slid under the deck), moving, or resting on the ground. And its fixed
 * step ramps, if any.
 */
export const RampsView = ({ spec, body, trailer }: { spec: CarrierSpec; body: readonly BodyVolume[]; trailer: RefObject<Trailer<unknown> | null> }) => {
  const r = spec.ramps
  // Slid under the deck: one deck depth and a ramp's thickness down.
  const deck = body[spec.deck[spec.deck.length - 1]!]!
  const depth = deck.halfExtents.y * 2 + r.thickness
  const geometry = useMemo(() => new BoxGeometry(r.width, r.thickness, r.length).translate(0, -r.thickness / 2, r.length / 2), [r.width, r.thickness, r.length])
  const steps = spec.steps
  const step = useMemo(() => {
    if (!steps) return null
    const b = stepRampBox(steps)
    // Drawn like the plates it joins: its top on theirs, a little into them at both ends (no gap).
    return { ...b, y: b.y + PLATE_LIFT, geometry: new BoxGeometry(steps.width, steps.thickness, b.halfLength * 2 + 0.03) }
  }, [steps])
  const material = useMemo(() => metal('#8d949c', 0.45), [])
  // The step ramps are part of the floor: its color.
  const floor = useMemo(() => metal(DECK_COLOR, 0.8), [])
  useEffect(
    () => () => {
      geometry.dispose()
      step?.geometry.dispose()
      material.dispose()
      floor.dispose()
    },
    [geometry, step, material, floor],
  )
  const tilts = useRef<(Group | null)[]>([])

  useFrame(() => {
    const ramps = trailer.current?.ramps
    if (!ramps) return
    rampPose(r.kind, ramps.progress, ramps.angle, pose)
    for (let i = 0; i < r.lanes.length; i++) {
      const g = tilts.current[i]
      if (!g) continue
      g.rotation.x = pose.tilt
      g.position.set(r.lanes[i]!, r.hinge.y - pose.drop * depth, r.hinge.z + pose.slide * r.length)
    }
  })

  return (
    <group>
      {r.lanes.map((x, i) => (
        <group
          key={i}
          ref={(g) => {
            tilts.current[i] = g
          }}
          position={[x, r.hinge.y, r.hinge.z]}
        >
          <mesh geometry={geometry} material={material} />
        </group>
      ))}
      {steps &&
        step &&
        steps.lanes.map((x, i) => <mesh key={`step-${i}`} geometry={step.geometry} material={floor} position={[x, step.y, step.z]} rotation-x={step.tilt} />)}
    </group>
  )
}
