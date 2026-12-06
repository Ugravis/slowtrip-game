import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { CylinderGeometry, Quaternion, Vector3, type Group, type Mesh } from 'three'
import type { Vec3 } from '@/game/core/math'
import { distance, ramClosedLength, ramStageOffset, ramTubeRadius, type RamSpec } from '@/game/mechanism'
import { metal } from './materials'

const BARREL = metal('#2b3035', 0.6)
const ROD = metal('#d5d9dd', 0.15)
const PIN = metal('#8a9096', 0.4)
const UP = new Vector3(0, 1, 0)

/**
 * A ram drawn between its pins, its tubes (barrel first) slid out of each other evenly: kinematics only. `rodAt`
 * writes where the rod's pin is now (the frame the barrel's pin is fixed to): read every frame, redrawn only when it
 * moved. Pins across X, as the parts the ram joins hinge.
 */
export const HydraulicRam = ({ spec, rodAt }: { spec: RamSpec; rodAt: (out: Vec3) => Vec3 }) => {
  const closed = useMemo(() => ramClosedLength(spec), [spec])
  const res = useMemo(() => {
    const tubes = Array.from({ length: spec.stages }, (_, i) => new CylinderGeometry(ramTubeRadius(spec, i), ramTubeRadius(spec, i), closed, 16))
    const r = ramTubeRadius(spec, spec.stages - 1)
    // A pin a little wider than the tube it goes through.
    const pin = new CylinderGeometry(r * 0.6, r * 0.6, spec.radius * 2 + 0.08, 10).rotateZ(Math.PI / 2)
    return { tubes, pin }
  }, [spec, closed])
  useEffect(
    () => () => {
      res.tubes.forEach((g) => g.dispose())
      res.pin.dispose()
    },
    [res],
  )
  const body = useRef<Group>(null)
  const tubes = useRef<(Mesh | null)[]>([])
  const rodPin = useRef<Mesh>(null)
  const scratch = useMemo(() => ({ rod: { x: NaN, y: NaN, z: NaN }, last: { x: NaN, y: NaN, z: NaN }, dir: new Vector3(), q: new Quaternion() }), [])

  useFrame(() => {
    const g = body.current
    if (!g) return
    const rod = rodAt(scratch.rod)
    const l = scratch.last
    if (rod.x === l.x && rod.y === l.y && rod.z === l.z) return
    l.x = rod.x
    l.y = rod.y
    l.z = rod.z
    const length = distance(spec.base, rod)
    scratch.dir.set(rod.x - spec.base.x, rod.y - spec.base.y, rod.z - spec.base.z).divideScalar(length)
    g.quaternion.copy(scratch.q.setFromUnitVectors(UP, scratch.dir))
    const offset = ramStageOffset(closed, length, spec.stages)
    tubes.current.forEach((m, i) => m?.position.setY(i * offset + closed / 2))
    rodPin.current?.position.set(rod.x, rod.y, rod.z)
  })

  const { base } = spec
  return (
    <group>
      <group ref={body} position={[base.x, base.y, base.z]}>
        {res.tubes.map((geo, i) => (
          <mesh
            key={i}
            ref={(m) => {
              tubes.current[i] = m
            }}
            geometry={geo}
            material={i === 0 ? BARREL : ROD}
            position-y={closed / 2}
          />
        ))}
      </group>
      <mesh geometry={res.pin} material={PIN} position={[base.x, base.y, base.z]} />
      <mesh ref={rodPin} geometry={res.pin} material={PIN} />
    </group>
  )
}
