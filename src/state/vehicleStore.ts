import { create } from 'zustand'
import { inputManager } from '@/game/input'
import { isDriving } from './playerStore'
import { fleetOf, loadMap } from './mapStorage'
import type { Tipper } from '@/game/mechanism'
import {
  DEFAULT_DRIVETRAIN,
  FuelTank,
  Beacon,
  Ignition,
  Slew,
  VehicleDamage,
  NOMINAL_PRESSURE,
  VEHICLES,
  VEHICLE_IDS,
  createTelemetry,
  crankTimeFor,
  createTipper,
  hasWorkMode,
  swingRingOf,
  totalMass,
  type DrivetrainState,
  type VehicleId,
  type VehicleTelemetry,
} from '@/game/vehicle'

/** Driver toggles of one vehicle; the drivetrain settings are set from the Drivetrain panel. */
export interface VehicleToggles extends DrivetrainState {
  /** Parking brake: engaged at start, toggled with P, forced on when leaving the vehicle. */
  handbrake: boolean
  /** Headlights, toggled with L. */
  lights: boolean
  /** Target tire pressure, in bar, set from the Tire pressure panel; the tires reach it at the inflation rate. */
  tirePressure: number
  /** Rear axles counter-steer (vehicles with rear steering only), set from the Drivetrain panel. */
  rearSteer: boolean
  /**
   * A's mode (vehicles with a slewing ring or a dump bed only): the work mode of a `work` ring (the tracks hold, Q / D
   * swing the house) or of a dump bed (the tracks hold, Z / S tip it), the lock of a `camera` ring (the turret holds
   * instead of following the camera).
   */
  workMode: boolean
}

/** Headlights stay on when the driver leaves; past this many lit vehicles, the oldest one goes dark (each casts two spot lights). */
export const MAX_LIT_VEHICLES = 3

/** Driver-facing state: which vehicle is driven, and each vehicle's toggles. */
interface VehicleState {
  active: VehicleId
  /** The vehicles the open map holds, in Tab order: the active one is always among them. */
  fleet: readonly VehicleId[]
  /** Another map opens: its fleet, and the active vehicle moves into it if it was not there. */
  setFleet: (ids: readonly VehicleId[]) => void
  vehicles: Record<VehicleId, VehicleToggles>
  /** Incremented to put the active vehicle back on its wheels where it stands (R). */
  /** Vehicles with their headlights on, oldest first; at most `MAX_LIT_VEHICLES`. */
  litOrder: VehicleId[]
  uprightToken: number
  /** Incremented with a target to move the active vehicle there (test lab station picker). */
  teleport: { token: number; x: number; z: number; yaw: number }
  toggleHandbrake: () => void
  toggleLights: () => void
  /** Driving / work mode of the active vehicle; nothing without a slewing house or a dump bed. */
  toggleWorkMode: () => void
  setDrivetrain: (patch: Partial<DrivetrainState>) => void
  setTirePressure: (bar: number) => void
  setRearSteer: (on: boolean) => void
  /** Next vehicle (Tab), or previous one (Shift+Tab, `step` -1); the one left behind gets its parking brake and its engine stops. */
  switchVehicle: (step?: 1 | -1) => void
  /** Take the wheel of `id` (E); the one left behind gets its parking brake and its engine stops. */
  setActive: (id: VehicleId) => void
  /** Leaving the driver's seat (E): parking brake on, engine off. */
  park: () => void
  /** Parking brake of any vehicle, driven or not: the remote control of a vehicle tied to the active one by a cable. */
  setHandbrake: (id: VehicleId, on: boolean) => void
  requestUpright: () => void
  requestTeleport: (x: number, z: number, yaw: number) => void
}

/** The vehicle the driver leaves: parking brake on, engine off. */
/** The vehicle driven when a fleet first opens: the solid axle pick-up, its drawn one on the world. */
const startOf = (ids: readonly VehicleId[]): VehicleId => (['solidAxle', 'pickup'] as const).find((id) => ids.includes(id)) ?? ids[0]!

const leave = (s: VehicleState) => {
  vehicleIgnition[s.active].stop()
  return patchActive(s, () => ({ handbrake: true }))
}

const patchActive = (s: VehicleState, patch: (v: VehicleToggles) => Partial<VehicleToggles>) => ({
  vehicles: { ...s.vehicles, [s.active]: { ...s.vehicles[s.active], ...patch(s.vehicles[s.active]) } },
})

export const useVehicleStore = create<VehicleState>()((set) => ({
  active: startOf(fleetOf(loadMap())),
  fleet: fleetOf(loadMap()),
  setFleet: (ids) => set((s) => (ids.includes(s.active) ? { fleet: ids } : { ...leave(s), fleet: ids, active: startOf(ids) })),
  vehicles: Object.fromEntries(VEHICLE_IDS.map((id) => [id, { handbrake: true, lights: false, tirePressure: NOMINAL_PRESSURE, rearSteer: true, workMode: false, ...DEFAULT_DRIVETRAIN, allWheelDrive: VEHICLES[id].spec.driveline.allWheelDriveAtStart === true }])) as Record<
    VehicleId,
    VehicleToggles
  >,
  litOrder: [],
  uprightToken: 0,
  teleport: { token: 0, x: 0, z: 0, yaw: 0 },
  toggleHandbrake: () => set((s) => patchActive(s, (v) => ({ handbrake: !v.handbrake }))),
  toggleLights: () =>
    set((s) => {
      const on = !s.vehicles[s.active].lights
      const vehicles = { ...s.vehicles, [s.active]: { ...s.vehicles[s.active], lights: on } }
      const litOrder = s.litOrder.filter((id) => id !== s.active)
      if (on) litOrder.push(s.active)
      while (litOrder.length > MAX_LIT_VEHICLES) {
        const oldest = litOrder.shift()!
        vehicles[oldest] = { ...vehicles[oldest], lights: false }
      }
      return { vehicles, litOrder }
    }),
  toggleWorkMode: () => set((s) => (hasWorkMode(VEHICLES[s.active].spec) ? patchActive(s, (v) => ({ workMode: !v.workMode })) : s)),
  setDrivetrain: (patch) => set((s) => patchActive(s, () => patch)),
  setTirePressure: (bar) => set((s) => patchActive(s, () => ({ tirePressure: bar }))),
  setRearSteer: (on) => set((s) => patchActive(s, () => ({ rearSteer: on }))),
  switchVehicle: (step = 1) =>
    set((s) => {
      const n = s.fleet.length
      const next = s.fleet[(s.fleet.indexOf(s.active) + step + n) % n]!
      return { ...leave(s), active: next }
    }),
  setActive: (id) => set((s) => ({ ...leave(s), active: id })),
  park: () => set(leave),
  setHandbrake: (id, on) => set((s) => ({ vehicles: { ...s.vehicles, [id]: { ...s.vehicles[id], handbrake: on } } })),
  requestUpright: () => set((s) => ({ uprightToken: s.uprightToken + 1 })),
  requestTeleport: (x, z, yaw) => set((s) => ({ teleport: { token: s.teleport.token + 1, x, z, yaw } })),
}))

/**
 * Readouts of the active vehicle, written every physics step; polled by the HUD outside React renders.
 * Kept across hot updates: modules still holding the previous object would freeze the readouts.
 */
export const vehicleTelemetry: VehicleTelemetry = import.meta.hot?.data.telemetry ?? createTelemetry()
if (import.meta.hot) import.meta.hot.data.telemetry = vehicleTelemetry

/**
 * Each vehicle's fuel, full at start. Mutated every physics step, so kept out of React state;
 * the HUD polls it through the telemetry. Kept across hot updates like the telemetry.
 */
export const vehicleFuel: Record<VehicleId, FuelTank> =
  import.meta.hot?.data.fuel ?? (Object.fromEntries(VEHICLE_IDS.map((id) => [id, new FuelTank(VEHICLES[id].spec.fuel)])) as Record<VehicleId, FuelTank>)
if (import.meta.hot) import.meta.hot.data.fuel = vehicleFuel

/**
 * Each vehicle's engine switch, off at start: the driver starts it (I held), longer for heavier vehicles. Stepped with the
 * physics, so kept out of React state like the fuel; the HUD polls it.
 */
export const vehicleIgnition: Record<VehicleId, Ignition> =
  import.meta.hot?.data.ignition ?? (Object.fromEntries(VEHICLE_IDS.map((id) => [id, new Ignition(crankTimeFor(totalMass(VEHICLES[id].spec)))])) as Record<VehicleId, Ignition>)
if (import.meta.hot) import.meta.hot.data.ignition = vehicleIgnition

/**
 * Each vehicle's beacons, dark at start; null without any. Follow the engine every physics step (see `Beacon`), so kept
 * out of React state like the ignition; the renderer and the quick menu poll them. Kept across hot updates.
 */
export const vehicleBeacon: Record<VehicleId, Beacon | null> =
  import.meta.hot?.data.beacon ?? (Object.fromEntries(VEHICLE_IDS.map((id) => [id, VEHICLES[id].spec.beacons?.length ? new Beacon() : null])) as Record<VehicleId, Beacon | null>)
if (import.meta.hot) import.meta.hot.data.beacon = vehicleBeacon

/**
 * Each vehicle's damage, intact at start. Raised by crashes every physics step, so kept out of React
 * state like the fuel; the HUD polls it through the telemetry. Kept across hot updates.
 */
export const vehicleDamage: Record<VehicleId, VehicleDamage> =
  import.meta.hot?.data.damage ?? (Object.fromEntries(VEHICLE_IDS.map((id) => [id, new VehicleDamage(VEHICLES[id].spec.damageCapacity)])) as Record<VehicleId, VehicleDamage>)
if (import.meta.hot) import.meta.hot.data.damage = vehicleDamage

/**
 * Each slewing vehicle's house swing, facing ahead at start; null without a slewing ring. Stepped with the physics
 * and read by the renderer every frame, so kept out of React state like the fuel. Kept across hot updates.
 */
export const vehicleSlew: Record<VehicleId, Slew | null> =
  import.meta.hot?.data.slew ??
  (Object.fromEntries(
    VEHICLE_IDS.map((id) => {
      const ring = swingRingOf(VEHICLES[id].spec)
      return [id, ring && new Slew(ring)]
    }),
  ) as Record<VehicleId, Slew | null>)
if (import.meta.hot) import.meta.hot.data.slew = vehicleSlew

/**
 * Each vehicle's dump bed, down at start; null without one. Stepped with the physics and read by the renderer every
 * frame, like the slew. Kept across hot updates.
 */
export const vehicleTipper: Record<VehicleId, Tipper | null> =
  import.meta.hot?.data.tipper ?? (Object.fromEntries(VEHICLE_IDS.map((id) => [id, createTipper(VEHICLES[id].spec)])) as Record<VehicleId, Tipper | null>)
if (import.meta.hot) import.meta.hot.data.tipper = vehicleTipper

const offAction = inputManager.onAction((action) => {
  // Vehicle keys only work from the driver's seat.
  if (!isDriving()) return
  const s = useVehicleStore.getState()
  if (action === 'toggleHandbrake') s.toggleHandbrake()
  else if (action === 'toggleLights') s.toggleLights()
  else if (action === 'toggleWorkMode') s.toggleWorkMode()
  else if (action === 'switchVehicle') s.switchVehicle()
  else if (action === 'previousVehicle') s.switchVehicle(-1)
  else if (action === 'resetVehicle') s.requestUpright()
})
// A hot update registers a fresh listener: drop this one, or every key would toggle twice.
import.meta.hot?.dispose(offAction)
