import { useFrame, useThree } from '@react-three/fiber'
import { useRapier, type RapierRigidBody } from '@react-three/rapier'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { BoxGeometry, DoubleSide, EdgesGeometry, LineBasicMaterial, MeshBasicMaterial, MeshStandardMaterial, type BufferGeometry, type Group, type Mesh } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { DOOR_COLLIDER_GROUPS, DOOR_SOLVER_GROUPS } from '@/game/physics/groups'
import { LEAF_THICKNESS, floorPlates, leafBox, leafPose, type FurnitureKind, type InteriorBox, type InteriorSpec, type LeafPose } from '@/game/interior'
import type { Doors } from '@/game/interior'
import { useFitStore } from '@/state/fitStore'
import type { TrailerUnitId } from '@/game/trailer'
import type { VehicleUnitId } from '@/game/vehicle'
import { interiorDoors, type InteriorHost } from '@/state/interiorStore'
import { metal } from './materials'

const MAX_DT = 0.1
const ease = (t: number): number => t * t * (3 - 2 * t)

/** One geometry out of boxes: a single draw call. */
const mergeBoxes = (boxes: readonly InteriorBox[]): BufferGeometry => {
  const parts = boxes.map((b) => new BoxGeometry(b.size.x, b.size.y, b.size.z).translate(b.center.x, b.center.y, b.center.z))
  const merged = mergeGeometries(parts)!
  for (const p of parts) p.dispose()
  return merged
}

const FURNITURE_KINDS: FurnitureKind[] = ['wood', 'fabric', 'steel', 'hob']

/** How the leaves look: like the body they close (its see-through shell, a caravan's walls). */
export interface LeafLook {
  color: string
  opacity: number
}

/** The see-through body shell's look (see `ShellBoxes`). */
export const SHELL_LEAF: LeafLook = { color: '#9fc4dc', opacity: 0.1 }

/** The room's geometries and materials, built once per spec and leaf look, disposed with them. */
const useInteriorResources = (spec: InteriorSpec, leafLook: LeafLook) => {
  const res = useMemo(() => {
    const materials: Record<FurnitureKind, MeshStandardMaterial> = {
      // Birch plywood.
      wood: new MeshStandardMaterial({ color: '#e3cfa8', roughness: 0.8 }),
      fabric: new MeshStandardMaterial({ color: '#8b97a3', roughness: 1 }),
      steel: metal('#b4bbc3', 0.3),
      hob: metal('#1e2024', 0.4),
    }
    // One merged mesh per material; the seats that fold into a bed and the bed they fold into apart.
    const furnitureOf = (mode: 'day' | 'night' | undefined) =>
      FURNITURE_KINDS.flatMap((kind) => {
        const boxes = spec.furniture.filter((f) => f.kind === kind && f.mode === mode)
        return boxes.length ? [{ geometry: mergeBoxes(boxes), material: materials[kind] }] : []
      })
    const furniture = furnitureOf(undefined)
    const day = furnitureOf('day')
    const night = furnitureOf('night')
    // Each fixture door in its pivot's frame: across +X from the pivot, turned to its closed heading.
    const fixtures = (spec.fixtures ?? []).map((f) => {
      const length = Math.hypot(f.end.x - f.pivot.x, f.end.z - f.pivot.z)
      const panel = new BoxGeometry(length, f.top - f.bottom, 0.03).translate(length / 2, (f.top + f.bottom) / 2, 0)
      return { fixture: f, panel, edges: new EdgesGeometry(panel), closed: Math.atan2(-(f.end.z - f.pivot.z), f.end.x - f.pivot.x) }
    })
    const floor = mergeBoxes(floorPlates(spec))
    const floorMat = new MeshStandardMaterial({ color: '#77736c', roughness: 0.95 })
    // Each leaf in its pivot's frame: across +X from the pivot edge.
    const leaves = spec.openings.flatMap((o, opening) =>
      o.leaves.map((leaf) => {
        const width = leaf.to - leaf.from
        const panel = new BoxGeometry(width, o.top - o.bottom, LEAF_THICKNESS).translate(width / 2, (o.top + o.bottom) / 2, 0)
        const w = leaf.window
        return {
          opening,
          leaf,
          panel,
          edges: new EdgesGeometry(panel),
          glass: w ? new BoxGeometry(w.width, w.height, LEAF_THICKNESS + 0.012).translate(width / 2, w.y, 0) : null,
        }
      }),
    )
    const leafMats = {
      fill: new MeshStandardMaterial({ color: leafLook.color, transparent: true, opacity: leafLook.opacity, depthWrite: false, roughness: 0.2, side: DoubleSide }),
      edge: new LineBasicMaterial({ color: '#e8f4ff', transparent: true, opacity: 0.55, depthWrite: false }),
      // The caravan's window glass.
      glass: metal('#2a3440', 0.2),
    }
    // What each switch lights up: unlit color, no light cast (a light would cost every material a recompile).
    const glows = (spec.switches ?? []).map((s) => ({ geometry: mergeBoxes(s.glow), material: new MeshBasicMaterial({ color: s.color }) }))
    return { materials, furniture, day, night, fixtures, floor, floorMat, leaves, leafMats, glows }
  }, [spec, leafLook])
  useEffect(
    () => () => {
      for (const f of res.furniture) f.geometry.dispose()
      for (const m of Object.values(res.materials)) m.dispose()
      res.floor.dispose()
      res.floorMat.dispose()
      for (const l of res.leaves) {
        l.panel.dispose()
        l.edges.dispose()
        l.glass?.dispose()
      }
      for (const m of Object.values(res.leafMats)) m.dispose()
      for (const g of res.glows) {
        g.geometry.dispose()
        g.material.dispose()
      }
    },
    [res],
  )
  return res
}

type Resources = ReturnType<typeof useInteriorResources>

/** The room's meshes: floor, furniture, glows, door leaves. Their owner moves leaves and glows in place. */
interface MeshRefs {
  leaves: RefObject<(Group | null)[]>
  glows: RefObject<(Mesh | null)[]>
  fixtures: RefObject<(Group | null)[]>
  day: RefObject<Group | null>
  night: RefObject<Group | null>
}

const InteriorMeshes = ({ res, refs, floorY }: { res: Resources; refs: MeshRefs; floorY: number }) => (
    <group>
      <mesh geometry={res.floor} material={res.floorMat} />
      {res.furniture.map((f, i) => (
        <mesh key={i} geometry={f.geometry} material={f.material} />
      ))}
      <group ref={refs.day}>
        {res.day.map((f, i) => (
          <mesh key={i} geometry={f.geometry} material={f.material} />
        ))}
      </group>
      <group ref={refs.night} visible={false} scale-y={0.001} position-y={floorY}>
        {res.night.map((f, i) => (
          <mesh key={i} geometry={f.geometry} material={f.material} />
        ))}
      </group>
      {res.fixtures.map((f, i) => (
        <group key={i} ref={(g) => void (refs.fixtures.current[i] = g)} position={[f.fixture.pivot.x, 0, f.fixture.pivot.z]} rotation-y={f.closed}>
          <mesh geometry={f.panel} material={res.leafMats.fill} renderOrder={2} />
          <lineSegments geometry={f.edges} material={res.leafMats.edge} renderOrder={3} />
        </group>
      ))}
      {res.glows.map((g, i) => (
        <mesh key={i} ref={(m) => void (refs.glows.current[i] = m)} geometry={g.geometry} material={g.material} visible={false} />
      ))}
      {res.leaves.map((l, i) => (
        <group key={i} ref={(g) => void (refs.leaves.current[i] = g)}>
          {l.glass && <mesh geometry={l.glass} material={res.leafMats.glass} />}
          <mesh geometry={l.panel} material={res.leafMats.fill} renderOrder={2} />
          <lineSegments geometry={l.edges} material={res.leafMats.edge} renderOrder={3} />
        </group>
      ))}
    </group>
)

/** Fixture doors swing; the seats sink as the bed comes up, both scaled about the floor. */
const placeExtras = (res: Resources, refs: MeshRefs, doors: Doors, floor: number): void => {
  res.fixtures.forEach((f, i) => {
    const g = refs.fixtures.current[i]
    if (g) g.rotation.y = f.closed + f.fixture.swing * ease(doors.fixtureProgress[i]!)
  })
  const n = ease(doors.nightProgress)
  const fold = (g: Group | null, k: number) => {
    if (!g) return
    g.visible = k > 0.02
    g.scale.y = Math.max(k, 0.001)
    g.position.y = floor * (1 - Math.max(k, 0.001))
  }
  fold(refs.day.current, 1 - n)
  fold(refs.night.current, n)
}

/** Cabinetry color: set on the shared wood material, no rebuild. */
const useWoodColor = (res: Resources, color: string): void => {
  useEffect(() => {
    res.materials.wood.color.set(color)
  }, [res, color])
}

const useMeshRefs = (): MeshRefs => ({
  leaves: useRef<(Group | null)[]>([]),
  glows: useRef<(Mesh | null)[]>([]),
  fixtures: useRef<(Group | null)[]>([]),
  day: useRef<Group | null>(null),
  night: useRef<Group | null>(null),
})

/**
 * A room in a vehicle or a trailer: its floor, its furniture (one merged mesh per material), and the
 * door leaves moved by their `Doors`, transforms set in place (no re-render). Each leaf is a collider
 * on `body` only the walker bumps into: it solves no contact (see `DOOR_COLLIDER_GROUPS`).
 */
export const InteriorView = ({
  id,
  spec,
  body,
  leafLook = SHELL_LEAF,
}: {
  id: InteriorHost
  spec: InteriorSpec
  body: RefObject<RapierRigidBody | null>
  leafLook?: LeafLook
}) => {
  const doors = interiorDoors[id]!
  const { world, rapier } = useRapier()
  const refs = useMeshRefs()
  const leafRefs = refs.leaves
  const colliders = useRef<ReturnType<typeof world.createCollider>[] | null>(null)
  const shown = useRef<number[]>([])
  const glowRefs = refs.glows
  const res = useInteriorResources(spec, leafLook)
  const woodColor = useFitStore((s) => (id in s.vehicles ? s.vehicles[id as VehicleUnitId].furnitureColor : s.trailers[id as TrailerUnitId].furnitureColor))
  useWoodColor(res, woodColor)
  // A new room (a layout): its extras placed on the first frame.
  const extrasPlaced = useRef(false)
  useEffect(() => {
    extrasPlaced.current = false
  }, [res])
  useEffect(
    () => () => {
      // Gone already when the body went first (its colliders with it).
      for (const c of colliders.current ?? []) if (world.getCollider(c.handle)) world.removeCollider(c, false)
      colliders.current = null
    },
    [world, res],
  )

  const pose = useMemo<LeafPose>(() => ({ x: 0, z: 0, rotY: 0, width: 0 }), [])
  const box = useMemo(() => ({ x: 0, y: 0, z: 0, rotY: 0 }), [])
  useFrame((_, delta) => {
    // The leaves' colliders, once the body exists: placed by the first pass below.
    if (!colliders.current && body.current) {
      const b = body.current
      colliders.current = res.leaves.map(({ leaf, opening }) => {
        const o = spec.openings[opening]!
        const desc = rapier.ColliderDesc.cuboid((leaf.to - leaf.from) / 2, (o.top - o.bottom) / 2, LEAF_THICKNESS / 2)
          .setDensity(0)
          .setCollisionGroups(DOOR_COLLIDER_GROUPS)
          .setSolverGroups(DOOR_SOLVER_GROUPS)
        return world.createCollider(desc, b)
      })
      shown.current = []
    }
    doors.step(Math.min(delta, MAX_DT))
    if (doors.moving || !extrasPlaced.current) {
      placeExtras(res, refs, doors, spec.floor)
      extrasPlaced.current = true
    }
    glowRefs.current.forEach((g, i) => {
      if (g) g.visible = doors.on[i]!
    })
    res.leaves.forEach((l, i) => {
      const p = doors.progress[l.opening]!
      if (shown.current[i] === p) return
      shown.current[i] = p
      const o = spec.openings[l.opening]!
      leafPose(spec, o, l.leaf, p, pose)
      const g = leafRefs.current[i]
      if (g) {
        g.position.set(pose.x, 0, pose.z)
        g.rotation.y = pose.rotY
      }
      const c = colliders.current?.[i]
      if (!c) return
      leafBox(o, pose, box)
      c.setTranslationWrtParent({ x: box.x, y: box.y, z: box.z })
      c.setRotationWrtParent({ x: 0, y: Math.sin(box.rotY / 2), z: 0, w: Math.cos(box.rotY / 2) })
    })
  })

  return <InteriorMeshes res={res} refs={refs} floorY={spec.floor} />
}

/**
 * The same room for the garage's showroom: no physics, its own `Doors` (the garage opens and closes
 * them without touching the game's). Asks a frame while a door moves: the showroom renders on demand.
 */
export const InteriorModel = ({ spec, doors, woodColor, leafLook = SHELL_LEAF }: { spec: InteriorSpec; doors: Doors; woodColor: string; leafLook?: LeafLook }) => {
  const invalidate = useThree((s) => s.invalidate)
  const refs = useMeshRefs()
  const shown = useRef<number[]>([])
  const res = useInteriorResources(spec, leafLook)
  useWoodColor(res, woodColor)
  const pose = useMemo<LeafPose>(() => ({ x: 0, z: 0, rotY: 0, width: 0 }), [])
  // Leaves and glows as the doors stand: each frame asked (a door moves, a switch flips), set in place.
  const place = useMemo(
    () => () => {
      refs.glows.current.forEach((g, i) => {
        if (g) g.visible = doors.on[i]!
      })
      placeExtras(res, refs, doors, spec.floor)
      res.leaves.forEach((l, i) => {
        const p = doors.progress[l.opening]!
        if (shown.current[i] === p) return
        shown.current[i] = p
        leafPose(spec, spec.openings[l.opening]!, l.leaf, p, pose)
        const g = refs.leaves.current[i]
        if (g) {
          g.position.set(pose.x, 0, pose.z)
          g.rotation.y = pose.rotY
        }
      })
    },
    [res, spec, doors, pose, refs],
  )
  // New meshes, new leaves: placed at once, before the first frame.
  useEffect(() => {
    shown.current = []
    place()
    invalidate()
  }, [place, invalidate])
  useFrame((_, delta) => {
    const moving = doors.moving
    if (moving) doors.step(Math.min(delta, MAX_DT))
    place()
    if (moving) invalidate()
  })
  return <InteriorMeshes res={res} refs={refs} floorY={spec.floor} />
}
