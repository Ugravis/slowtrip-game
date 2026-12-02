import { useEffect, useMemo, useRef } from 'react'
import { BoxGeometry, EdgesGeometry, LineBasicMaterial, MeshStandardMaterial, type Mesh } from 'three'
import type { VehicleId } from '@/game/vehicle'
import { useCargoStore, vehicleCargo } from '@/state/cargoStore'

const LOAD_COLOR = '#c9a46a'
/** The load sits this much inside the shell, so both faces never overlap. */
const INSET = 0.97

/**
 * The load bay, its edges only, with the load filling it from the floor up like fuel in a tank (see
 * `CargoHold.share`). One mesh scaled when the hold changes: no geometry rebuilt, nothing per frame.
 */
export const CargoBayView = ({ id }: { id: VehicleId }) => {
  const hold = vehicleCargo[id]
  const bay = hold.bay
  const revision = useCargoStore((s) => s.revision)
  const load = useRef<Mesh>(null)

  const res = useMemo(() => {
    if (!bay) return null
    const h = bay.halfExtents
    const box = new BoxGeometry(h.x * 2, h.y * 2, h.z * 2)
    // Edges only: the empty bay hides nothing of the vehicle.
    const shell = new EdgesGeometry(box)
    box.dispose()
    return {
      shell,
      load: new BoxGeometry(h.x * 2 * INSET, h.y * 2 * INSET, h.z * 2 * INSET),
      shellMat: new LineBasicMaterial({ color: LOAD_COLOR, transparent: true, opacity: 0.8 }),
      // Denser than the shell: the load weighs on the simulation and must read at a glance.
      loadMat: new MeshStandardMaterial({ color: LOAD_COLOR, roughness: 0.8, transparent: true, opacity: 0.75, depthWrite: false }),
    }
  }, [bay])

  useEffect(
    () => () => {
      if (res) for (const r of Object.values(res)) r.dispose()
    },
    [res],
  )

  useEffect(() => {
    const m = load.current
    if (!m || !bay) return
    const s = Math.max(hold.share, 0.001)
    m.visible = hold.share > 0
    m.scale.y = s
    // Keep the load on the bay floor.
    m.position.set(bay.center.x, bay.center.y - ((1 - s) * bay.halfExtents.y * 2 * INSET) / 2, bay.center.z)
  }, [hold, bay, revision])

  if (!bay || !res) return null
  const c = bay.center
  return (
    <group>
      <lineSegments geometry={res.shell} material={res.shellMat} position={[c.x, c.y, c.z]} />
      <mesh ref={load} geometry={res.load} material={res.loadMat} renderOrder={1} />
    </group>
  )
}
