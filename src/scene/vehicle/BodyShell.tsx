import { useEffect, useMemo, type ComponentProps } from 'react'
import { ConvexHullCollider, CuboidCollider } from '@react-three/rapier'
import { BoxGeometry, EdgesGeometry, LineBasicMaterial, MeshStandardMaterial, Vector3, type BufferGeometry } from 'three'
import { ConvexGeometry } from 'three-stdlib'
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
      volumes.map(({ halfExtents: h, center, hull }) => {
        // A hull is drawn as itself, about its box's center like a box.
        const box: BufferGeometry = hull
          ? new ConvexGeometry(hull.map((p) => new Vector3(p.x - center.x, p.y - center.y, p.z - center.z)))
          : new BoxGeometry(h.x * 2, h.y * 2, h.z * 2)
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

/** One collider per body volume, massless (mass and inertia come from the spec): a cuboid, or its convex hull. */
export const bodyColliderArgs = (spec: VehicleSpec) =>
  spec.body.map(({ halfExtents: h, center: c, hull }) => ({
    args: [h.x, h.y, h.z] as [number, number, number],
    position: [c.x, c.y, c.z] as [number, number, number],
    // About the volume's center, like a box: moving or tilting the collider works the same for both.
    hull: hull ? new Float32Array(hull.flatMap((p) => [p.x - c.x, p.y - c.y, p.z - c.z])) : null,
  }))

type ColliderProps = Omit<ComponentProps<typeof CuboidCollider>, 'args' | 'position'>

/** A body volume's collider, from `bodyColliderArgs`: its hull when it has one, else its box; centered on the volume. */
export const BodyCollider = ({ volume, ...props }: { volume: ReturnType<typeof bodyColliderArgs>[number] } & ColliderProps) =>
  volume.hull ? (
    <ConvexHullCollider args={[volume.hull]} position={volume.position} {...props} />
  ) : (
    <CuboidCollider args={volume.args} position={volume.position} {...props} />
  )
