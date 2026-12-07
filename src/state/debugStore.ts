import { create } from 'zustand'
import { fleetOf, loadMap, saveMap, type MapId } from './mapStorage'
import { useVehicleStore } from './vehicleStore'
import { loadSeed, saveSeed } from './seedStorage'
import { DEFAULT_FLY_SETTINGS, type FlySettings } from '@/game/player'
import { LEVELING, VEHICLES, VEHICLE_IDS, type VehicleId, type VehicleTuning } from '@/game/vehicle'
import { DEFAULT_TERRAIN_CONFIG, type TerrainConfig } from '@/game/world/terrain'

export interface FogSettings {
  enabled: boolean
  /** FogExp2 density: visibility drops to ~37% at 1 / density meters. */
  density: number
}

export interface ContourSettings {
  enabled: boolean
  /** Altitude between two lines, in meters. Every 5th line is drawn bolder. */
  step: number
}

type DebugFlag = 'wireframe' | 'showColliders' | 'showStats' | 'showAnchorCandidates' | 'showInteractionPoints' | 'bodyModel' | 'skyReflection'

/** player: chase camera behind the vehicle. fly: free-fly camera. map: orbit camera over the whole map. */
export type CameraMode = 'player' | 'fly' | 'map'
/** gradient: continuous biome noise. solid: one flat color per biome, hard borders. */
export type BiomeView = 'off' | 'gradient' | 'solid'
/** How drawn vehicles' body models show: see-through or hidden to look at the kit parts under them. */
export type BodyModelView = 'shown' | 'ghost' | 'hidden'

/** Dev-tool settings shared between the debug panel and the scene. */
interface DebugState {
  map: MapId
  terrain: TerrainConfig
  fly: FlySettings
  /** Live tuning per vehicle. */
  vehicle: Record<VehicleId, VehicleTuning>
  wireframe: boolean
  showColliders: boolean
  showStats: boolean
  /** Every prop considered as a winch anchor, colored by kept, dropped from a cluster, or too small. */
  showAnchorCandidates: boolean
  /** A white dot on every interaction: doors, switches, helms, vehicle doors, zones (fuel, repair, cargo). */
  showInteractionPoints: boolean
  bodyModel: BodyModelView
  /** Drawn vehicles' sky reflection (`paintReflection`); off takes it out of their shader. */
  skyReflection: boolean
  cameraMode: CameraMode
  biomeView: BiomeView
  fog: FogSettings
  contours: ContourSettings
  /** Incremented to request a camera and vehicle reset at the spawn point. */
  respawnToken: number
  /** Fuel use multiplier on top of `FUEL_TIME_SCALE` (0 = endless fuel). */
  fuelScale: number
  setFuelScale: (scale: number) => void
  /** Share of a load's extra sag the springs take back (see `levelSprings`). */
  leveling: number
  setLeveling: (leveling: number) => void
  setMap: (map: MapId) => void
  setTerrain: (patch: Partial<TerrainConfig>) => void
  setFly: (patch: Partial<FlySettings>) => void
  setVehicle: (id: VehicleId, patch: Partial<VehicleTuning>) => void
  setFlags: (patch: Partial<Pick<DebugState, DebugFlag>>) => void
  setCameraMode: (mode: CameraMode) => void
  setBiomeView: (view: BiomeView) => void
  setFog: (patch: Partial<FogSettings>) => void
  setContours: (patch: Partial<ContourSettings>) => void
  requestRespawn: () => void
}

export const useDebugStore = create<DebugState>()((set) => ({
  map: loadMap(),
  terrain: { ...DEFAULT_TERRAIN_CONFIG, seed: loadSeed() },
  fly: DEFAULT_FLY_SETTINGS,
  vehicle: Object.fromEntries(VEHICLE_IDS.map((id) => [id, VEHICLES[id].tuning])) as Record<VehicleId, VehicleTuning>,
  wireframe: false,
  showColliders: false,
  showStats: true,
  showAnchorCandidates: false,
  showInteractionPoints: false,
  bodyModel: 'shown',
  skyReflection: true,
  cameraMode: 'player',
  biomeView: 'off',
  fog: { enabled: true, density: 0.005 },
  contours: { enabled: false, step: 5 },
  respawnToken: 0,
  fuelScale: 1,
  setFuelScale: (fuelScale) => set({ fuelScale }),
  leveling: LEVELING,
  setLeveling: (leveling) => set({ leveling }),
  setMap: (map) => {
    useVehicleStore.getState().setFleet(fleetOf(map))
    set({ map })
  },
  setTerrain: (patch) => set((s) => ({ terrain: { ...s.terrain, ...patch } })),
  setFly: (patch) => set((s) => ({ fly: { ...s.fly, ...patch } })),
  setVehicle: (id, patch) => set((s) => ({ vehicle: { ...s.vehicle, [id]: { ...s.vehicle[id], ...patch } } })),
  setFlags: (patch) => set(patch),
  setCameraMode: (cameraMode) => set({ cameraMode }),
  setBiomeView: (biomeView) => set({ biomeView }),
  setFog: (patch) => set((s) => ({ fog: { ...s.fog, ...patch } })),
  setContours: (patch) => set((s) => ({ contours: { ...s.contours, ...patch } })),
  requestRespawn: () => set((s) => ({ respawnToken: s.respawnToken + 1 })),
}))

useDebugStore.subscribe((state, prev) => {
  if (state.terrain.seed !== prev.terrain.seed) saveSeed(state.terrain.seed)
  if (state.map !== prev.map) saveMap(state.map)
})
