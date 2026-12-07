import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { BufferAttribute, BufferGeometry, CylinderGeometry, DoubleSide, Matrix4, Quaternion, TorusGeometry, Vector3, type Group, type InstancedMesh, type Mesh } from 'three'
import type { Vec3 } from '@/game/core/math'
import { TRAILER_UNITS } from '@/game/trailer'
import { VEHICLE_UNITS, type VehicleUnitId } from '@/game/vehicle'
import { MAX_CABLE_POINTS, anchorPoint, cableShape, strapRing, type Anchor } from '@/game/winch'
import { trailerWinches, vehicleWinches } from '@/state/winchStore'
import { trailerViews } from '@/scene/trailer/trailerViews'
import { metal } from './materials'
import { trailerSpecs, vehicleSpecs } from '@/state/liveSpecs'

/** Drawn cable radius, in meters: thicker than a real one so it reads from the chase camera. */
const CABLE_RADIUS = 0.018
/** Recovery strap: a band this far off the anchor's surface, this wide. */
const STRAP_GAP = 0.025
const STRAP_WIDTH = 0.08
/** Shackle joining the cable hook to the strap. */
const SHACKLE_RADIUS = 0.06
const UP = new Vector3(0, 1, 0)
const X = new Vector3(1, 0, 0)

/** Every winch of the fleet, the trailers' too, one drawing slot each. */
const slots = [
  ...VEHICLE_UNITS.flatMap((id) => (vehicleSpecs[id].winches ?? []).map((_, index) => ({ id, index, trailer: false }))),
  ...TRAILER_UNITS.flatMap((id) => (trailerSpecs[id].winches ?? []).map((_, index) => ({ id, index, trailer: true }))),
]

/** Band hugging the anchor at the strap height: its ring, `STRAP_WIDTH` tall, relative to the anchor's position. */
const strapGeometry = (anchor: Anchor): BufferGeometry => {
  const ring = strapRing(anchor, STRAP_GAP)
  const n = ring.length / 2
  const positions = new Float32Array(n * 6)
  const indices: number[] = []
  for (let i = 0; i < n; i++) {
    positions.set([ring[2 * i]!, -STRAP_WIDTH / 2, ring[2 * i + 1]!, ring[2 * i]!, STRAP_WIDTH / 2, ring[2 * i + 1]!], i * 6)
    const j = (i + 1) % n
    indices.push(2 * i, 2 * j, 2 * i + 1, 2 * i + 1, 2 * j, 2 * j + 1)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(positions, 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

interface Props {
  chassisRefs: Record<VehicleUnitId, RefObject<Group | null>>
  groundAt: (x: number, z: number) => number
}

/**
 * Every hooked cable: from the rendered fairlead, over the ground, sagging with its slack (see
 * `cableShape`), and at its end a strap hugging the anchor with a shackle (only the shackle on a tow point). The cables and shackles
 * are two instanced meshes; each strap is rebuilt only when its winch hooks another anchor.
 */
export const WinchCables = ({ chassisRefs, groundAt }: Props) => {
  const cables = useRef<InstancedMesh>(null)
  const shackles = useRef<InstancedMesh>(null)
  const straps = useRef<(Mesh | null)[]>([])
  const strapOf = useRef<(Anchor | null)[]>(slots.map(() => null))

  const res = useMemo(
    () => ({
      cableGeo: new CylinderGeometry(1, 1, 1, 5, 1, true),
      cableMat: metal('#8c8f94', 0.35),
      // Seen from both sides: the band is open, and its inside shows past a boulder's edges.
      strapMat: Object.assign(metal('#e8742a', 0.8), { side: DoubleSide }),
      shackleGeo: new TorusGeometry(SHACKLE_RADIUS, 0.014, 5, 10),
      shackleMat: metal('#c9ccd1', 0.3),
    }),
    [],
  )
  useEffect(
    () => () => {
      for (const v of Object.values(res)) v.dispose()
      for (const m of straps.current) m?.geometry.dispose()
    },
    [res],
  )

  const scratch = useMemo(
    () => ({
      pts: Array.from({ length: MAX_CABLE_POINTS }, (): Vec3 => ({ x: 0, y: 0, z: 0 })),
      end: { x: 0, y: 0, z: 0 } as Vec3,
      a: new Vector3(),
      dir: new Vector3(),
      mount: new Vector3(),
      tow: new Vector3(),
      m: new Matrix4(),
      q: new Quaternion(),
      s: new Vector3(),
    }),
    [],
  )

  useFrame(() => {
    const mesh = cables.current
    const shackleMesh = shackles.current
    if (!mesh || !shackleMesh) return
    const { pts, end, a, dir, mount, tow, m, q, s } = scratch
    let n = 0
    let hooks = 0
    slots.forEach(({ id, index, trailer }, slot) => {
      const winch = trailer ? trailerWinches[id as keyof typeof trailerWinches][index] : vehicleWinches[id as VehicleUnitId][index]
      const chassis = trailer ? trailerViews[id as keyof typeof trailerViews] : chassisRefs[id as VehicleUnitId].current
      const anchor = winch?.anchor ?? null
      const strap = straps.current[slot]
      const carrier = anchor?.carrier
      // Strap: rebuilt when the cable moves to another anchor, hidden while unhooked or on a tow point (the shackle takes it).
      if (strap && strapOf.current[slot] !== anchor) {
        strapOf.current[slot] = anchor
        strap.geometry.dispose()
        if (anchor && !carrier) {
          strap.geometry = strapGeometry(anchor)
          strap.position.set(anchor.position.x, anchor.position.y, anchor.position.z)
        }
        strap.visible = anchor !== null && !carrier
      }
      if (!winch || !anchor || !chassis) return
      const { x, y, z } = winch.spec.mount
      // Rendered chassis pose (interpolated), not the physics one: the cable stays on the bumper.
      const from = chassis.localToWorld(mount.set(x, y, z))
      // On a tow point: the towed vehicle's rendered pose too, so the shackle stays in its ring.
      const towed = carrier ? chassisRefs[carrier.vehicle as VehicleUnitId]?.current : null
      if (carrier && towed) {
        towed.localToWorld(tow.set(carrier.mount.x, carrier.mount.y, carrier.mount.z))
        end.x = tow.x
        end.y = tow.y
        end.z = tow.z
      } else anchorPoint(anchor, from, end)
      const count = cableShape(from, end, winch.length, groundAt, pts)
      for (let i = 0; i < count - 1; i++) {
        const p0 = pts[i]!
        const p1 = pts[i + 1]!
        dir.set(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z)
        const len = dir.length()
        q.setFromUnitVectors(UP, dir.divideScalar(len || 1))
        a.set(p0.x + p1.x, p0.y + p1.y, p0.z + p1.z).multiplyScalar(0.5)
        mesh.setMatrixAt(n++, m.compose(a, q, s.set(CABLE_RADIUS, len, CABLE_RADIUS)))
      }
      // Shackle at the cable end, along its last piece.
      const last = pts[count - 2]!
      dir.set(end.x - last.x, end.y - last.y, end.z - last.z).normalize()
      q.setFromUnitVectors(X, dir)
      a.set(end.x, end.y, end.z).addScaledVector(dir, -SHACKLE_RADIUS)
      shackleMesh.setMatrixAt(hooks++, m.compose(a, q, s.set(1, 1, 1)))
    })
    if (n > 0 || mesh.count > 0) {
      mesh.count = n
      shackleMesh.count = hooks
      mesh.instanceMatrix.needsUpdate = true
      shackleMesh.instanceMatrix.needsUpdate = true
    }
  })

  return (
    <>
      <instancedMesh ref={cables} args={[res.cableGeo, res.cableMat, slots.length * MAX_CABLE_POINTS]} count={0} frustumCulled={false} />
      <instancedMesh ref={shackles} args={[res.shackleGeo, res.shackleMat, slots.length]} count={0} frustumCulled={false} />
      {slots.map((slot, i) => (
        <mesh
          key={`${slot.id}-${slot.index}`}
          ref={(el) => void (straps.current[i] = el)}
          material={res.strapMat}
          visible={false}
        />
      ))}
    </>
  )
}
