import { useGLTF } from '@react-three/drei'
import { Suspense, useMemo, type ReactNode } from 'react'
import type { BufferGeometry, Material, Mesh } from 'three'
import type { HitchKind } from '@/game/trailer'
import type { BeaconPart, EnginePart, SeatPart, SteeringWheelPart } from '@/game/vehicle'
import { prepareModelMaterial } from '@/scene/vehicle/BodyModel'
import { usePaintMaterials } from '@/scene/vehicle/VehiclePaint'

/**
 * The shared parts kit (Blender `parts.blend`, built by `tools/blender/slowtrip_kit_build.py`): one node per
 * part, named `<family>_<part>[_<variant>]`, game chassis axes. Anchored parts sit on their attach point at
 * real size; fitted parts fill the unit box and are scaled to a box the game computes.
 */
export const PARTS_URL = `${import.meta.env.BASE_URL}models/parts.glb`

/** Unit rim radius, facing the driver (+Z): scaled by the spec's radius. */
export const steeringWheelPart = (variant: SteeringWheelPart) => `cockpit_steer_${variant}`
/** Fitted to the seat's boxes (`seatBoxes`): cushion, back, base. */
export const seatParts = (variant: SeatPart) => ['cushion', 'back', 'base'].map((p) => `cockpit_seat_${variant}_${p}`)
/** Anchored on the coupling point, the vehicle toward -Z. Fifth wheels: two pieces (`FIFTH_WHEEL`). */
export const hitchPart = (kind: HitchKind) => `hitch_${kind}`
/** Anchored on the fairlead, drum inboard: built for a front winch (+Z inboard). */
export const WINCH_PART = 'recovery_winch'
/** Anchored on the ring, standing out toward +Z: turned to its face by the game. */
export const towPointPart = (road: boolean) => (road ? 'recovery_tow_eye' : 'recovery_tow_dring')
/** Anchored on the base, lens up: the game flashes the lens. */
export const beaconParts = (variant: BeaconPart) => ({
  base: `beacon_${variant}_base`,
  lens: `beacon_${variant}_lens`,
})
/** Fitted to the driveline layout's boxes; drawn with the game's materials (their color shows a state). */
export const mechParts = (engine: EnginePart) => ({
  engine: `mech_engine_${engine}`,
  sump: 'mech_sump',
  gearbox: 'mech_gearbox',
  transferCase: 'mech_transfer',
  diff: 'mech_diff',
})

/** Fitted to the shafts the driveline places (unit cylinder along Y, cylindrical UVs for the game's stripes). */
export const MECH_SHAFT = 'mech_shaft'
/** Frame, solid axle, springs and links, fuel tanks: fitted to the boxes the game computes (coil: unit height only). */
export const CHASSIS_PARTS = {
  rail: 'chassis_rail',
  crossmember: 'chassis_crossmember',
  bracket: 'chassis_bracket',
  housing: 'chassis_axle_housing',
  springSeat: 'chassis_spring_seat',
  coil: 'chassis_coil',
  link: 'chassis_link',
  tankBox: 'chassis_tank_box',
  tankDrum: 'chassis_tank_drum',
} as const
/** Fifth wheel: the plate anchored on the coupling point (its top), the riser fitted under it. */
export const FIFTH_WHEEL = {
  plate: 'hitch_fifth_plate',
  riser: 'hitch_fifth_riser',
} as const

/** The kit's node meshes, by name, their palette material ready (nearest filtering). */
export const useKit = (): Record<string, Mesh> => {
  const { nodes } = useGLTF(PARTS_URL)
  return useMemo(() => {
    const meshes: Record<string, Mesh> = {}
    for (const [name, node] of Object.entries(nodes)) {
      const mesh = node as Mesh
      if (!mesh.isMesh) continue
      prepareModelMaterial(mesh.material as Material)
      meshes[name] = mesh
    }
    return meshes
  }, [nodes])
}

interface KitPartProps {
  name: string
  position?: readonly [number, number, number]
  rotation?: readonly [number, number, number]
  scale?: number | readonly [number, number, number]
  /** The game's own material (a part whose color shows a state); the vehicle's paint, or else the kit's palette, otherwise. */
  material?: Material
  /** Drawn when the kit has no such part. */
  fallback?: ReactNode
}

/** One kit part; its fallback (or nothing) if the kit has no such part. */
export const KitPart = ({ name, position, rotation, scale = 1, material, fallback = null }: KitPartProps) => {
  const mesh = useKit()[name]
  const paint = usePaintMaterials()
  if (!mesh) return <>{fallback}</>
  return <mesh geometry={mesh.geometry} material={material ?? paint?.palette ?? mesh.material} position={position} rotation={rotation} scale={scale} />
}

/** Kit parts while the kit loads or when `use` is off: the game's own drawing (`fallback`) instead. */
export const WithKit = ({ use, fallback, children }: { use: boolean; fallback: ReactNode; children: ReactNode }) =>
  use ? <Suspense fallback={fallback}>{children}</Suspense> : <>{fallback}</>

/** Kit geometries by key, and the palette material: the vehicle's paint, or else the kit's own. */
export interface KitGeometry<K extends string> {
  geometry: Partial<Record<K, BufferGeometry>>
  material: Material
}

const LoadedKit = <K extends string>({ names, children }: { names: Record<K, string>; children: (kit?: KitGeometry<K>) => ReactNode }) => {
  const kit = useKit()
  const paint = usePaintMaterials()
  const value = useMemo(() => {
    const geometry: Partial<Record<K, BufferGeometry>> = {}
    for (const key of Object.keys(names) as K[]) geometry[key] = kit[names[key]]?.geometry
    const any = Object.values(kit)[0]
    return any ? { geometry, material: paint?.palette ?? (any.material as Material) } : undefined
  }, [kit, names, paint])
  return <>{children(value)}</>
}

/**
 * Draws `children` with the kit's geometries once it is loaded and `use` is on; without them (the game's own
 * shapes) while it loads and otherwise. For views that keep their own placement and per-frame updates.
 */
export const KitGeometries = <K extends string>({
  use,
  names,
  children,
}: {
  use: boolean
  names: Record<K, string>
  children: (kit?: KitGeometry<K>) => ReactNode
}) =>
  use ? (
    <Suspense fallback={<>{children()}</>}>
      <LoadedKit names={names}>{children}</LoadedKit>
    </Suspense>
  ) : (
    <>{children()}</>
  )
