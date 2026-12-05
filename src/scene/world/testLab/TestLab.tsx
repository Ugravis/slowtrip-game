import { ConvexHullCollider, RigidBody, TrimeshCollider, useRapier } from '@react-three/rapier'
import { useEffect, useMemo } from 'react'
import { DoubleSide, MeshBasicMaterial, MeshStandardMaterial } from 'three'
import { buildBlockMesh, type TestLabLayout } from '@/game/world/testLab'
import { useDebugStore } from '@/state/debugStore'
import { FuelPump } from '../FuelPump'
import { CargoPad } from '../CargoPad'
import { RepairShop } from '../RepairShop'
import { GarageHangar } from '../GarageHangar'
import { LabAnchorCandidates } from './LabAnchorCandidates'
import { LabBollards } from './LabBollards'
import { LabCones } from './LabCones'
import { LabWood } from './LabWood'
import { blockGeometry, labelsGeometry, markingsGeometry, rockGeometry } from './labGeometry'
import { GRID_TILE, createGridTexture, createLabelAtlas } from './labTextures'
import { STATIC_COLLIDER_GROUPS } from '@/game/physics/groups'

/** Paint sits on top of the floor and blocks without z-fighting. */
const PAINT = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }

/** Flat greybox map with vehicle test obstacles. Static geometry is merged: a handful of draw calls. */
export const TestLab = ({ layout }: { layout: TestLabLayout }) => {
  const wireframe = useDebugStore((s) => s.wireframe)
  const showAnchorCandidates = useDebugStore((s) => s.showAnchorCandidates)
  const { size } = layout
  const floor = layout.floor ?? { minX: -size / 2, maxX: size / 2, minZ: -size / 2, maxZ: size / 2 }
  const floorW = floor.maxX - floor.minX
  const floorL = floor.maxZ - floor.minZ
  const floorX = (floor.minX + floor.maxX) / 2
  const floorZ = (floor.minZ + floor.maxZ) / 2

  const res = useMemo(() => {
    const grid = createGridTexture()
    const floorGrid = grid.clone()
    floorGrid.repeat.set(floorW / GRID_TILE, floorL / GRID_TILE)
    const atlas = createLabelAtlas(layout.labels.map((l) => l.text))
    const mesh = buildBlockMesh(layout.blocks)
    return {
      grid,
      floorGrid,
      atlas: atlas.texture,
      trimesh: [mesh.positions, mesh.indices] as [Float32Array, Uint32Array],
      blocks: blockGeometry(mesh),
      rocks: rockGeometry(layout.rocks),
      markings: markingsGeometry(layout.segments, layout.rings),
      labels: labelsGeometry(layout.labels, atlas.rects),
      floorMat: new MeshStandardMaterial({ color: '#8f9296', map: floorGrid, roughness: 0.95 }),
      blockMat: new MeshStandardMaterial({ map: grid, vertexColors: true, roughness: 0.85, side: DoubleSide }),
      rockMat: new MeshStandardMaterial({ color: '#6f6a62', roughness: 1, flatShading: true }),
      paintMat: new MeshBasicMaterial({ color: '#f4f4f4', opacity: 0.85, side: DoubleSide, ...PAINT }),
      labelMat: new MeshBasicMaterial({ map: atlas.texture, ...PAINT }),
    }
  }, [layout, floorW, floorL])

  useEffect(
    () => () => {
      for (const v of Object.values(res)) if (v && 'dispose' in v) v.dispose()
    },
    [res],
  )

  // The floor is an infinite plane at y = 0, past the painted edges too. One huge cuboid there made the
  // walker's shape casts centimeters off (it sank into the floor and bobbed, or fell through near the origin).
  const { world, rapier } = useRapier()
  useEffect(() => {
    const plane = world.createCollider(new rapier.ColliderDesc(new rapier.HalfSpace({ x: 0, y: 1, z: 0 })).setCollisionGroups(STATIC_COLLIDER_GROUPS))
    return () => {
      if (world.getCollider(plane.handle)) world.removeCollider(plane, false)
    }
  }, [world, rapier])

  useEffect(() => {
    for (const m of [res.floorMat, res.blockMat, res.rockMat]) m.wireframe = wireframe
  }, [res, wireframe])

  return (
    <>
      <mesh rotation-x={-Math.PI / 2} position={[floorX, 0, floorZ]} material={res.floorMat}>
        <planeGeometry args={[floorW, floorL]} />
      </mesh>
      <mesh geometry={res.blocks} material={res.blockMat} />
      <mesh geometry={res.rocks} material={res.rockMat} />
      <mesh geometry={res.markings} material={res.paintMat} renderOrder={1} />
      <mesh geometry={res.labels} material={res.labelMat} renderOrder={2} />
      <RigidBody type="fixed" colliders={false} collisionGroups={STATIC_COLLIDER_GROUPS}>
        <TrimeshCollider args={res.trimesh} />
        {layout.rocks.map((r, i) => (
          <ConvexHullCollider key={i} args={[r.points]} position={[r.center.x, r.center.y, r.center.z]} />
        ))}
      </RigidBody>
      <LabWood wood={layout.wood} />
      <LabCones positions={layout.cones} />
      <LabBollards bollards={layout.bollards} anchors={layout.anchors} />
      {showAnchorCandidates && <LabAnchorCandidates candidates={layout.anchorCandidates} />}
      {layout.pumps.map((p) => (
        <FuelPump key={p.id} pump={p} />
      ))}
      {layout.repairBays.map((b) => (
        <RepairShop key={b.id} bay={b} />
      ))}
      {layout.garages.map((g) => (
        <GarageHangar key={g.id} hangar={g} />
      ))}
      {layout.cargoSites.map((s) => (
        <CargoPad key={s.id} site={s} />
      ))}
    </>
  )
}
