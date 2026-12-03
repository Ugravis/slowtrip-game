import { useEffect, useMemo } from 'react'
import { BoxGeometry, EdgesGeometry, LineBasicMaterial, MeshStandardMaterial } from 'three'
import { openingHoles, shellPanels, type InteriorSpec } from '@/game/interior'
import type { BodyVolume, VehicleSpec } from '@/game/vehicle'
import { createPanelGeometry } from './vehicleGeometry'

/**
 * The chassis colliders (`spec.body`), drawn as see-through volumes with outlined
 * edges: what you see is exactly what hits the terrain.
 */
export const BodyShell = ({ spec }: { spec: VehicleSpec }) => <ShellBoxes volumes={spec.body} interior={spec.interior} />

/**
 * Boxes drawn like the body shell: see-through, outlined edges. With an `interior`, one skin over all
 * the boxes instead: no fill between two of them (in the room), none over the doorways.
 */
export const ShellBoxes = ({ volumes, interior }: { volumes: readonly BodyVolume[]; interior?: InteriorSpec }) => {
  const skin = useMemo(() => (interior ? createPanelGeometry(shellPanels(volumes, openingHoles(interior))) : null), [volumes, interior])
  useEffect(() => () => skin?.dispose(), [skin])
  const parts = useMemo(
    () =>
      volumes.map(({ halfExtents: h, center }) => {
        const box = new BoxGeometry(h.x * 2, h.y * 2, h.z * 2)
        return { box, edges: new EdgesGeometry(box), center }
      }),
    [volumes],
  )
  const materials = useMemo(
    () => ({
      fill: new MeshStandardMaterial({ color: '#9fc4dc', transparent: true, opacity: 0.1, depthWrite: false, roughness: 0.2 }),
      edge: new LineBasicMaterial({ color: '#e8f4ff', transparent: true, opacity: 0.55, depthWrite: false }),
    }),
    [],
  )
  useEffect(
    () => () => {
      for (const p of parts) {
        p.box.dispose()
        p.edges.dispose()
      }
    },
    [parts],
  )
  useEffect(
    () => () => {
      materials.fill.dispose()
      materials.edge.dispose()
    },
    [materials],
  )

  return (
    <group>
      {parts.map((p, i) => (
        <group key={i} position={[p.center.x, p.center.y, p.center.z]}>
          {/* Drawn after opaque parts so the mechanics show through. */}
          {!skin && <mesh geometry={p.box} material={materials.fill} renderOrder={2} />}
          <lineSegments geometry={p.edges} material={materials.edge} renderOrder={3} />
        </group>
      ))}
      {skin && <mesh geometry={skin} material={materials.fill} renderOrder={2} />}
    </group>
  )
}

/** One cuboid collider per body volume, massless (mass and inertia come from the spec). */
export const bodyColliderArgs = (spec: VehicleSpec) =>
  spec.body.map(({ halfExtents: h, center: c }) => ({
    args: [h.x, h.y, h.z] as [number, number, number],
    position: [c.x, c.y, c.z] as [number, number, number],
  }))
