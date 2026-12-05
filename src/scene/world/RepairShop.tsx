import { CuboidCollider, RigidBody } from '@react-three/rapier'
import { useEffect, useMemo } from 'react'
import { BoxGeometry, type BufferGeometry } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { RepairZone } from '@/game/interact'
import type { LabRepairBay } from '@/game/world/testLab'
import { metal } from '@/scene/vehicle/materials'
import { interactionSystem } from '@/state/interactStore'
import { STATIC_COLLIDER_GROUPS } from '@/game/physics/groups'

/** Half extents, in meters. A 20 ft shipping container, lying along Z. */
const CONTAINER = { x: 1.22, y: 1.3, z: 3.03 }
/** Gap between the pad's edge and the container. */
const CONTAINER_GAP = 1.5
/** Wooden crates south of the container: offset from its south end and half extents. */
const CRATES = [
  { dx: -0.3, dz: 1.2, h: { x: 0.6, y: 0.4, z: 0.5 } },
  { dx: 0.8, dz: 1.4, h: { x: 0.45, y: 0.45, z: 0.45 } },
  { dx: 0.2, dz: 2.5, h: { x: 0.5, y: 0.35, z: 0.4 } },
]
/** Tool box on the first crate: half extents, and its color. */
export const TOOLBOX = { x: 0.3, y: 0.14, z: 0.15 }
export const TOOLBOX_COLOR = '#d23c2c'

const box = (h: { x: number; y: number; z: number }, x: number, y: number, z: number): BufferGeometry =>
  new BoxGeometry(h.x * 2, h.y * 2, h.z * 2).translate(x, y, z)

/** The tool box and its handle, centered at `t`. */
export const toolboxParts = (t: { x: number; y: number; z: number }): BufferGeometry[] => [
  box(TOOLBOX, t.x, t.y, t.z),
  box({ x: 0.2, y: 0.03, z: 0.02 }, t.x, t.y + TOOLBOX.y + 0.05, t.z),
]

/**
 * Open-air repair pad: a parts container and a few crates beside it, a tool box on one of them.
 * Registers its zone while mounted. Each material's parts are merged: three draw calls, and one
 * static body with a collider per prop.
 */
export const RepairShop = ({ bay }: { bay: LabRepairBay }) => {
  const { center: c, width } = bay

  useEffect(() => interactionSystem.add(new RepairZone(bay.id, c)), [bay, c])

  const layout = useMemo(() => {
    const container = { x: c.x + width / 2 + CONTAINER_GAP + CONTAINER.x, y: c.y + CONTAINER.y, z: c.z }
    const south = container.z + CONTAINER.z
    const crates = CRATES.map(({ dx, dz, h }) => ({ h, x: container.x + dx, y: c.y + h.y, z: south + dz }))
    const first = crates[0]!
    const toolbox = { x: first.x, y: first.y + first.h.y + TOOLBOX.y, z: first.z }
    return { container, crates, toolbox }
  }, [c, width])

  const res = useMemo(() => {
    const { container: k, crates, toolbox: t } = layout
    // Container body, plus door bars on its south end and corrugation ribs along both sides.
    const steelParts = [box(CONTAINER, k.x, k.y, k.z)]
    for (const s of [-0.4, 0.4]) steelParts.push(box({ x: 0.03, y: CONTAINER.y * 0.9, z: 0.03 }, k.x + s, k.y, k.z + CONTAINER.z + 0.03))
    for (let i = -5; i <= 5; i++) for (const s of [-1, 1]) steelParts.push(box({ x: 0.03, y: CONTAINER.y * 0.95, z: 0.05 }, k.x + s * (CONTAINER.x + 0.03), k.y, k.z + i * 0.5))
    const crateParts = crates.map((cr) => box(cr.h, cr.x, cr.y, cr.z))
    // Tool box and its handle.
    const toolParts = toolboxParts(t)
    const geometries = {
      container: mergeGeometries(steelParts)!,
      crates: mergeGeometries(crateParts)!,
      toolbox: mergeGeometries(toolParts)!,
    }
    for (const p of [...steelParts, ...crateParts, ...toolParts]) p.dispose()
    return {
      ...geometries,
      containerMat: metal('#2f6b4f', 0.7),
      crateMat: metal('#9a7445', 0.9),
      toolMat: metal(TOOLBOX_COLOR, 0.4),
    }
  }, [layout])

  useEffect(
    () => () => {
      for (const v of Object.values(res)) v.dispose()
    },
    [res],
  )

  const { container: k, crates, toolbox: t } = layout
  return (
    <group>
      <mesh geometry={res.container} material={res.containerMat} />
      <mesh geometry={res.crates} material={res.crateMat} />
      <mesh geometry={res.toolbox} material={res.toolMat} />
      <RigidBody type="fixed" colliders={false} collisionGroups={STATIC_COLLIDER_GROUPS}>
        <CuboidCollider args={[CONTAINER.x, CONTAINER.y, CONTAINER.z]} position={[k.x, k.y, k.z]} />
        {crates.map((cr, i) => (
          <CuboidCollider key={i} args={[cr.h.x, cr.h.y, cr.h.z]} position={[cr.x, cr.y, cr.z]} />
        ))}
        <CuboidCollider args={[TOOLBOX.x, TOOLBOX.y, TOOLBOX.z]} position={[t.x, t.y, t.z]} />
      </RigidBody>
    </group>
  )
}
