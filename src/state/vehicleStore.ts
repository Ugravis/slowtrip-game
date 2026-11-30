import { create } from 'zustand'
import { inputManager } from '@/game/input'
import { DEFAULT_DRIVETRAIN, NOMINAL_PRESSURE, VEHICLE_IDS, createTelemetry, type DrivetrainState, type VehicleId } from '@/game/vehicle'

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
}

/** Driver-facing state: which vehicle is driven, and each vehicle's toggles. */
interface VehicleState {
  active: VehicleId
  vehicles: Record<VehicleId, VehicleToggles>
  /** Incremented to put the active vehicle back on its wheels where it stands (R). */
  uprightToken: number
  /** Incremented with a target to move the active vehicle there (test lab station picker). */
  teleport: { token: number; x: number; z: number; yaw: number }
  toggleHandbrake: () => void
  toggleLights: () => void
  setDrivetrain: (patch: Partial<DrivetrainState>) => void
  setTirePressure: (bar: number) => void
  setRearSteer: (on: boolean) => void
  /** Next vehicle (Tab); the one left behind gets its parking brake. */
  switchVehicle: () => void
  requestUpright: () => void
  requestTeleport: (x: number, z: number, yaw: number) => void
}

const patchActive = (s: VehicleState, patch: (v: VehicleToggles) => Partial<VehicleToggles>) => ({
  vehicles: { ...s.vehicles, [s.active]: { ...s.vehicles[s.active], ...patch(s.vehicles[s.active]) } },
})

export const useVehicleStore = create<VehicleState>()((set) => ({
  active: VEHICLE_IDS[0]!,
  vehicles: Object.fromEntries(VEHICLE_IDS.map((id) => [id, { handbrake: true, lights: false, tirePressure: NOMINAL_PRESSURE, rearSteer: false, ...DEFAULT_DRIVETRAIN }])) as Record<
    VehicleId,
    VehicleToggles
  >,
  uprightToken: 0,
  teleport: { token: 0, x: 0, z: 0, yaw: 0 },
  toggleHandbrake: () => set((s) => patchActive(s, (v) => ({ handbrake: !v.handbrake }))),
  toggleLights: () => set((s) => patchActive(s, (v) => ({ lights: !v.lights }))),
  setDrivetrain: (patch) => set((s) => patchActive(s, () => patch)),
  setTirePressure: (bar) => set((s) => patchActive(s, () => ({ tirePressure: bar }))),
  setRearSteer: (on) => set((s) => patchActive(s, () => ({ rearSteer: on }))),
  switchVehicle: () =>
    set((s) => {
      const next = VEHICLE_IDS[(VEHICLE_IDS.indexOf(s.active) + 1) % VEHICLE_IDS.length]!
      return { ...patchActive(s, () => ({ handbrake: true })), active: next }
    }),
  requestUpright: () => set((s) => ({ uprightToken: s.uprightToken + 1 })),
  requestTeleport: (x, z, yaw) => set((s) => ({ teleport: { token: s.teleport.token + 1, x, z, yaw } })),
}))

/** Readouts of the active vehicle, written every physics step; polled by the HUD outside React renders. */
export const vehicleTelemetry = createTelemetry()

inputManager.onAction((action) => {
  const s = useVehicleStore.getState()
  if (action === 'toggleHandbrake') s.toggleHandbrake()
  else if (action === 'toggleLights') s.toggleLights()
  else if (action === 'switchVehicle') s.switchVehicle()
  else s.requestUpright()
})
