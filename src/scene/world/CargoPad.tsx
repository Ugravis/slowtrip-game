import { CuboidCollider, RigidBody } from '@react-three/rapier'
import { useEffect, useMemo } from 'react'
import { BoxGeometry, Color, Float32BufferAttribute, MeshStandardMaterial, type BufferGeometry } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { CargoSite, GOODS, type GoodId } from '@/game/cargo'
import { CargoZone } from '@/game/interact'
import type { LabCargoSite } from '@/game/world/testLab'
import { interactionSystem } from '@/state/interactStore'
import { STATIC_COLLIDER_GROUPS } from '@/game/physics/groups'

const PALLET = '#a7865a'
const LOG = '#6e4a2c'
const STONE = '#7d7f80'
const SIGN = '#c9b27a'

type Half = { x: number; y: number; z: number }
/** A prop part, pad space: X right of the heading, Z back (see `toWorld`). */
interface Part {
  h: Half
  x: number
  y: number
  z: number
  color: string
}
/** Collider of a prop group, pad space. */
interface Block {
  h: Half
  x: number
  y: number
  z: number
}

const colored = ({ h, x, y, z, color }: Part): BufferGeometry => {
  const g = new BoxGeometry(h.x * 2, h.y * 2, h.z * 2).translate(x, y, z)
  const c = new Color(color)
  const n = g.getAttribute('position').count
  const colors = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3)
  g.setAttribute('color', new Float32BufferAttribute(colors, 3))
  return g
}

/** Pallet at (x, z) on the floor, a stack of one good's packages on it. */
const palletStack = (good: GoodId, x: number, z: number, parts: Part[], blocks: Block[]): void => {
  parts.push({ h: { x: 0.6, y: 0.07, z: 0.5 }, x, y: 0.07, z, color: PALLET })
  const pkg = { x: 0.27, y: 0.2, z: 0.22 }
  const layers = 3
  for (let iy = 0; iy < layers; iy++)
    for (const dx of [-0.29, 0.29])
      for (const dz of [-0.24, 0.24]) parts.push({ h: pkg, x: x + dx, y: 0.14 + pkg.y * (2 * iy + 1) + 0.01 * iy, z: z + dz, color: GOODS[good].color })
  const top = 0.14 + layers * (pkg.y * 2 + 0.01)
  blocks.push({ h: { x: 0.6, y: top / 2, z: 0.5 }, x, y: top / 2, z })
}

/** Depot: one pallet stack per supplied good, in a row along the pad's right side. */
const depotProps = (site: LabCargoSite, parts: Part[], blocks: Block[]): void => {
  const x = site.width / 2 + 2
  site.supplies.forEach((good, i) => palletStack(good, x, (i - (site.supplies.length - 1) / 2) * 1.8, parts, blocks))
}

/** Refuge: a woodpile, a fire ring and a signpost on the pad's right side. No building. */
const refugeProps = (site: LabCargoSite, parts: Part[], blocks: Block[]): void => {
  const x = site.width / 2 + 2
  // Woodpile: logs crosswise, three rows high.
  for (let row = 0; row < 3; row++) for (let i = 0; i < 6 - row; i++) parts.push({ h: { x: 0.5, y: 0.12, z: 0.12 }, x, y: 0.12 + row * 0.24, z: -3 + (i - (5 - row) / 2) * 0.26, color: LOG })
  blocks.push({ h: { x: 0.5, y: 0.36, z: 0.8 }, x, y: 0.36, z: -3 })
  // Fire ring: stones around a few logs.
  const ring = { x: x + 0.5, z: 2.5 }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    parts.push({ h: { x: 0.14, y: 0.1, z: 0.14 }, x: ring.x + Math.cos(a) * 0.7, y: 0.1, z: ring.z + Math.sin(a) * 0.7, color: STONE })
  }
  parts.push({ h: { x: 0.35, y: 0.06, z: 0.06 }, x: ring.x, y: 0.06, z: ring.z, color: LOG }, { h: { x: 0.06, y: 0.06, z: 0.35 }, x: ring.x, y: 0.15, z: ring.z, color: LOG })
  // Signpost at the pad's far corner.
  const post = { x: site.width / 2 + 0.8, z: -site.length / 2 + 1 }
  parts.push({ h: { x: 0.06, y: 0.9, z: 0.06 }, x: post.x, y: 0.9, z: post.z, color: LOG }, { h: { x: 0.6, y: 0.2, z: 0.03 }, x: post.x, y: 1.55, z: post.z + 0.08, color: SIGN })
  blocks.push({ h: { x: 0.08, y: 0.9, z: 0.08 }, x: post.x, y: 0.9, z: post.z })
}

/**
 * Loading / unloading pad: registers its zone while mounted, draws its props as one merged,
 * vertex-colored mesh (one draw call) and gives them one static body.
 */
export const CargoPad = ({ site }: { site: LabCargoSite }) => {
  const { place } = site

  useEffect(() => {
    const cargo = new CargoSite({ id: site.id, supplies: site.supplies, accepts: site.accepts })
    return interactionSystem.add(new CargoZone(cargo, { x: place.x, y: 0, z: place.z }))
  }, [site, place])

  const { geometry, material, blocks } = useMemo(() => {
    const parts: Part[] = []
    const blocks: Block[] = []
    if (site.kind === 'depot') depotProps(site, parts, blocks)
    else refugeProps(site, parts, blocks)
    const pieces = parts.map(colored)
    const geometry = mergeGeometries(pieces)!
    for (const p of pieces) p.dispose()
    return { geometry, material: new MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), blocks }
  }, [site])

  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
    },
    [geometry, material],
  )

  return (
    <>
      <mesh geometry={geometry} material={material} position={[place.x, 0, place.z]} rotation={[0, place.yaw, 0]} />
      <RigidBody type="fixed" colliders={false} collisionGroups={STATIC_COLLIDER_GROUPS} position={[place.x, 0, place.z]} rotation={[0, place.yaw, 0]}>
        {blocks.map((b, i) => (
          <CuboidCollider key={i} args={[b.h.x, b.h.y, b.h.z]} position={[b.x, b.y, b.z]} />
        ))}
      </RigidBody>
    </>
  )
}
