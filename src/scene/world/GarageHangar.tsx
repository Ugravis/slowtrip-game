import { CuboidCollider, RigidBody } from '@react-three/rapier'
import { useEffect, useMemo } from 'react'
import { BoxGeometry, type BufferGeometry } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { GarageZone } from '@/game/interact'
import { STATIC_COLLIDER_GROUPS } from '@/game/physics/groups'
import type { LabGarage } from '@/game/world/testLab'
import { metal } from '@/scene/vehicle/materials'
import { openGarage } from '@/state/garageActions'
import { interactionSystem } from '@/state/interactStore'
import { TOOLBOX, TOOLBOX_COLOR, toolboxParts } from './RepairShop'

/** Steel post half side, in meters. */
const POST = 0.12
/** Portal frames along the hangar. */
const PORTALS = 4
/** Ridge height above the eaves, and roof overhang past the posts. */
const RIDGE = 1.3
const OVERHANG = 0.6
const ROOF_THICKNESS = 0.06
/** Corrugated cladding under the eaves, on both long sides: its depth below them. */
const CLADDING = 1.1
/** Props on the floor along the +X side, just outside the posts (the lane stays clear): offset from the side and half extents. */
const SIDE_GAP = 0.7
const CARTONS = [
  { dx: 0, dz: -2.2, h: { x: 0.35, y: 0.3, z: 0.3 } },
  { dx: 0.1, dz: -1.4, h: { x: 0.3, y: 0.25, z: 0.35 } },
  { dx: 0.75, dz: -1.9, h: { x: 0.25, y: 0.2, z: 0.25 } },
]
const TOOLBOX_DZ = -0.4

const box = (w: number, h: number, d: number, x: number, y: number, z: number, rotZ = 0): BufferGeometry => {
  const g = new BoxGeometry(w, h, d)
  if (rotZ) g.rotateZ(rotZ)
  return g.translate(x, y, z)
}

/**
 * Open agricultural hangar: steel portal frames under a gable roof, cladding under the eaves, open at
 * both ends and below the cladding; three cartons and a tool box on the floor beside it. Registers its
 * garage zone while mounted. Four draw calls; a collider per post and per prop (the roof is out of reach).
 */
export const GarageHangar = ({ hangar }: { hangar: LabGarage }) => {
  const { center: c, width, length, height } = hangar

  useEffect(() => interactionSystem.add(new GarageZone(hangar.id, c, openGarage)), [hangar, c])

  const posts = useMemo(() => {
    const out: { x: number; z: number }[] = []
    for (let i = 0; i < PORTALS; i++) {
      const z = c.z - length / 2 + (length * i) / (PORTALS - 1)
      for (const sx of [-1, 1]) out.push({ x: c.x + sx * (width / 2 + POST), z })
    }
    return out
  }, [c, width, length])

  // Three cartons and a tool box on the floor, beside the hangar.
  const props = useMemo(() => {
    const x = c.x + width / 2 + POST * 2 + SIDE_GAP
    return {
      cartons: CARTONS.map(({ dx, dz, h }) => ({ h, x: x + dx, y: c.y + h.y, z: c.z + dz })),
      toolbox: { x, y: c.y + TOOLBOX.y, z: c.z + TOOLBOX_DZ },
    }
  }, [c, width])

  const res = useMemo(() => {
    const halfSpan = width / 2 + POST * 2
    const steel: BufferGeometry[] = []
    for (const p of posts) steel.push(box(POST * 2, height, POST * 2, p.x, c.y + height / 2, p.z))
    // Tie beam and rafters of each portal, eave purlins along both sides.
    const slope = Math.atan2(RIDGE, halfSpan)
    const rafter = Math.hypot(halfSpan, RIDGE)
    for (let i = 0; i < PORTALS; i++) {
      const z = posts[i * 2]!.z
      steel.push(box(halfSpan * 2, 0.16, 0.12, c.x, c.y + height, z))
      for (const sx of [-1, 1]) steel.push(box(rafter, 0.16, 0.12, c.x + (sx * halfSpan) / 2, c.y + height + RIDGE / 2, z, -sx * slope))
    }
    for (const sx of [-1, 1]) steel.push(box(0.12, 0.14, length, c.x + sx * halfSpan, c.y + height, c.z))
    // Roof panels from the eaves (with the overhang) to the ridge, and the cladding.
    const roofRun = Math.hypot(halfSpan + OVERHANG, RIDGE + (OVERHANG * RIDGE) / halfSpan)
    const roof: BufferGeometry[] = []
    for (const sx of [-1, 1]) {
      const midX = c.x + (sx * (halfSpan + OVERHANG)) / 2
      const midY = c.y + height + RIDGE / 2 - (OVERHANG * RIDGE) / halfSpan / 2 + 0.1
      roof.push(box(roofRun, ROOF_THICKNESS, length + OVERHANG * 2, midX, midY, c.z, -sx * slope))
      roof.push(box(0.04, CLADDING, length, c.x + sx * (halfSpan + 0.02), c.y + height - CLADDING / 2, c.z))
    }
    const cartons = props.cartons.map((p) => box(p.h.x * 2, p.h.y * 2, p.h.z * 2, p.x, p.y, p.z))
    const tools = toolboxParts(props.toolbox)
    const geometries = { steel: mergeGeometries(steel)!, roof: mergeGeometries(roof)!, cartons: mergeGeometries(cartons)!, tools: mergeGeometries(tools)! }
    for (const g of [...steel, ...roof, ...cartons, ...tools]) g.dispose()
    return {
      ...geometries,
      steelMat: metal('#8a9096', 0.55),
      roofMat: metal('#7d3b2c', 0.8),
      cartonMat: metal('#b48a58', 0.95),
      toolMat: metal(TOOLBOX_COLOR, 0.4),
    }
  }, [c, width, length, height, posts, props])

  useEffect(
    () => () => {
      for (const v of Object.values(res)) v.dispose()
    },
    [res],
  )

  return (
    <group>
      <mesh geometry={res.steel} material={res.steelMat} />
      <mesh geometry={res.roof} material={res.roofMat} />
      <mesh geometry={res.cartons} material={res.cartonMat} />
      <mesh geometry={res.tools} material={res.toolMat} />
      <RigidBody type="fixed" colliders={false} collisionGroups={STATIC_COLLIDER_GROUPS}>
        {posts.map((p, i) => (
          <CuboidCollider key={i} args={[POST, height / 2, POST]} position={[p.x, c.y + height / 2, p.z]} />
        ))}
        {props.cartons.map((p, i) => (
          <CuboidCollider key={`c${i}`} args={[p.h.x, p.h.y, p.h.z]} position={[p.x, p.y, p.z]} />
        ))}
        <CuboidCollider args={[TOOLBOX.x, TOOLBOX.y, TOOLBOX.z]} position={[props.toolbox.x, props.toolbox.y, props.toolbox.z]} />
      </RigidBody>
    </group>
  )
}
