import { useEffect, useMemo, useRef } from 'react'
import { Edges } from '@react-three/drei'
import { BoxGeometry, MeshStandardMaterial, type Mesh } from 'three'
import type { CargoHold } from '@/game/cargo'
import { bedLoadable } from '@/game/trailer'
import type { VehicleUnitId } from '@/game/vehicle'
import { useCargoStore } from '@/state/cargoStore'
import { trailerOf, useTrailerStore } from '@/state/trailerStore'
import { BOX_EDGE_WIDTH } from './materials'
import { trailerSpecs } from '@/state/liveSpecs'

const LOAD_COLOR = '#c9a46a'
/** The load sits this much inside the shell, so both faces never overlap. */
const INSET = 0.97

/**
 * The load bay, its edges only, with the load filling it from the floor up like fuel in a tank (see
 * `CargoHold.share`). One mesh scaled when the hold changes: no geometry rebuilt, nothing per frame.
 * A `vehicle`'s bay taken by a gooseneck trailer's ball shows no edges: nothing goes in.
 */
export const CargoBayView = ({ hold, vehicle }: { hold: CargoHold; vehicle?: VehicleUnitId }) => {
  const bay = hold.bay
  // Re-read on every coupling change (the store publishes them).
  const locked = useTrailerStore(() => {
    const towed = vehicle ? trailerOf(vehicle) : null
    return towed !== null && !bedLoadable(trailerSpecs[towed].coupler.kind)
  })
  const revision = useCargoStore((s) => s.revision)
  const load = useRef<Mesh>(null)

  const res = useMemo(() => {
    if (!bay) return null
    const h = bay.halfExtents
    return {
      // Edges only: the empty bay hides nothing of the vehicle.
      shell: new BoxGeometry(h.x * 2, h.y * 2, h.z * 2),
      load: new BoxGeometry(h.x * 2 * INSET, h.y * 2 * INSET, h.z * 2 * INSET),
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
      <group position={[c.x, c.y, c.z]}>
        {!locked && <Edges geometry={res.shell} color={LOAD_COLOR} lineWidth={BOX_EDGE_WIDTH} transparent opacity={0.8} />}
      </group>
      <mesh ref={load} geometry={res.load} material={res.loadMat} renderOrder={1} />
    </group>
  )
}
