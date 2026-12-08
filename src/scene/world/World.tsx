import { createRef, useCallback, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import type { Group } from 'three'
import type { Vec3 } from '@/game/core/math'
import { FLEET_SPAWN, PROD_SPAWN, VEHICLE_UNITS, type SpawnLayout, type VehicleUnitId } from '@/game/vehicle'
import { LAB_TREES, WORLD_TREES } from '@/game/climate'
import { sampleHeight } from '@/game/world/terrain'
import { LAB_START, buildLab } from '@/game/world/lab'
import { getTestLab, labHeightAt } from '@/game/world/testLab'
import { HumanSilhouette } from '@/scene/actors/HumanSilhouette'
import { ChaseCamera } from '@/scene/player/ChaseCamera'
import { CockpitCamera } from '@/scene/player/CockpitCamera'
import { FlyCamera } from '@/scene/player/FlyCamera'
import { HeldItem } from '@/scene/player/HeldItem'
import { InputBinding } from '@/scene/player/InputBinding'
import { MapCamera } from '@/scene/player/MapCamera'
import { Walker } from '@/scene/player/Walker'
import { VehicleFleet } from '@/scene/vehicle/VehicleFleet'
import { TrailerFleet } from '@/scene/trailer/TrailerFleet'
import { TowBarLayer } from '@/scene/vehicle/TowBarLayer'
import { WinchLayer } from '@/scene/vehicle/WinchLayer'
import { useDebugStore } from '@/state/debugStore'
import { useLabStore } from '@/state/labStore'
import { usePauseStore } from '@/state/pauseStore'
import { ParkingSigns } from './ParkingSigns'
import { SpawnMarker } from './SpawnMarker'
import { Terrain } from './Terrain'
import { TestLab } from './testLab/TestLab'
import { Trees } from './Trees'
import { useTerrain } from './useTerrain'
import { Water } from './Water'
import { InteractionMarkers } from './InteractionMarkers'

interface ActorsProps {
  spawn: Vec3
  groundAt: (x: number, z: number) => number
  size: number
  /** One vehicle, the active one, standing on the spawn: no parking. */
  solo?: boolean
  /** The parking zones the map holds (none `solo`); trailers only park with the test vehicles' one. */
  layouts?: readonly SpawnLayout[]
}

/** The test maps: every vehicle, the drawn ones in their own zone beside the test ones. */
const ALL_LAYOUTS = [FLEET_SPAWN, PROD_SPAWN]
/** The world: only the drawn vehicles. */
const PROD_LAYOUTS = [PROD_SPAWN]

/** Everything that lives on any map: vehicles, walker, input and cameras. */
const ActorsBody = ({ spawn, groundAt, size, solo = false, layouts = ALL_LAYOUTS }: ActorsProps) => {
  const cameraMode = useDebugStore((s) => s.cameraMode)
  const showInteractions = useDebugStore((s) => s.showInteractionPoints)
  const chassisRefs = useMemo(
    () => Object.fromEntries(VEHICLE_UNITS.map((id) => [id, createRef<Group>()])) as Record<VehicleUnitId, RefObject<Group | null>>,
    [],
  )

  return (
    <>
      {!solo &&
        layouts.map((layout, i) => (
          <group key={i}>
            <SpawnMarker center={spawn} layout={layout} />
            <ParkingSigns center={spawn} layout={layout} />
            <HumanSilhouette position={[spawn.x + layout.silhouette.x, spawn.y, spawn.z + layout.silhouette.z]} />
          </group>
        ))}
      <VehicleFleet spawn={spawn} groundAt={groundAt} chassisRefs={chassisRefs} solo={solo} />
      {/* After the vehicles: each step, a trailer reads the brakes its tractor just set. */}
      {!solo && layouts.includes(FLEET_SPAWN) && <TrailerFleet spawn={spawn} groundAt={groundAt} />}
      <WinchLayer chassisRefs={chassisRefs} groundAt={groundAt} />
      <TowBarLayer chassisRefs={chassisRefs} />
      <InputBinding />
      <ChaseCamera chassisRefs={chassisRefs} groundAt={groundAt} />
      <CockpitCamera chassisRefs={chassisRefs} />
      <Walker chassisRefs={chassisRefs} groundAt={groundAt} />
      <FlyCamera />
      <HeldItem />
      {showInteractions && <InteractionMarkers chassisRefs={chassisRefs} />}
      {cameraMode === 'map' && <MapCamera size={size} />}
    </>
  )
}

/** A restart builds every actor anew (fresh bodies at the spawn); the map itself stays. */
const Actors = (props: ActorsProps) => {
  const run = usePauseStore((s) => s.run)
  return <ActorsBody key={run} {...props} />
}

const TerrainMap = () => {
  const terrain = useTerrain()
  // Water hides lake beds, which the biome overlay needs to show.
  const biomeView = useDebugStore((s) => s.biomeView)
  const { map } = terrain
  const groundAt = useCallback((x: number, z: number) => sampleHeight(map, x, z), [map])
  // Only the drawn vehicles: their zone, not the test one, stands on the spawn point.
  const spawn = useMemo(() => ({ x: map.spawn.x - PROD_SPAWN.origin.x, y: map.spawn.y, z: map.spawn.z - PROD_SPAWN.origin.z }), [map.spawn])

  return (
    <>
      <Terrain data={terrain} />
      {biomeView === 'off' && <Water level={terrain.config.waterLevel} size={map.size} />}
      <Trees spots={WORLD_TREES} origin={map.spawn} groundAt={groundAt} />
      <Actors spawn={spawn} groundAt={groundAt} size={map.size} layouts={PROD_LAYOUTS} />
    </>
  )
}

const TestLabMap = () => {
  const layout = getTestLab()
  const groundAt = useCallback((x: number, z: number) => labHeightAt(layout, x, z), [layout])

  return (
    <>
      <TestLab layout={layout} />
      <Trees spots={LAB_TREES} groundAt={groundAt} />
      <Actors spawn={layout.spawn} groundAt={groundAt} size={layout.size} />
    </>
  )
}

/** Stable: a new spawn object would send the vehicle back to it. */
const LAB_SPAWN: Vec3 = { x: LAB_START.x, y: 0, z: LAB_START.z }

const LabMap = () => {
  const config = useLabStore((s) => s.config)
  const layout = useMemo(() => buildLab(config), [config])
  // A new groundAt would send the whole fleet back to the spawn: keep one, reading the current track.
  const current = useRef(layout)
  useLayoutEffect(() => {
    current.current = layout
  }, [layout])
  const groundAt = useCallback((x: number, z: number) => labHeightAt(current.current, x, z), [])

  return (
    <>
      <TestLab layout={layout} />
      <Actors spawn={LAB_SPAWN} groundAt={groundAt} size={layout.size} solo />
    </>
  )
}

export const World = () => {
  const map = useDebugStore((s) => s.map)
  if (map === 'testLab') return <TestLabMap />
  return map === 'lab' ? <LabMap /> : <TerrainMap />
}
