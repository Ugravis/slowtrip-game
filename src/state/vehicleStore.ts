import { create } from 'zustand'
import { inputManager } from '@/game/input'
import { VEHICLE_IDS, createTelemetry, type VehicleId } from '@/game/vehicle'

export interface VehicleToggles {
  /** Parking brake: engaged at start, toggled with P, forced on when leaving the vehicle. */
  handbrake: boolean
  /** Headlights, toggled with L. */
  lights: boolean
}

/** Driver-facing state: which vehicle is driven, and each vehicle's toggles. */
interface VehicleState {
  active: VehicleId
  vehicles: Record<VehicleId, VehicleToggles>
  /** Incremented to put the active vehicle back on its wheels where it stands (R). */
  uprightToken: number
  toggleHandbrake: () => void
  toggleLights: () => void
  /** Next vehicle (Tab); the one left behind gets its parking brake. */
  switchVehicle: () => void
  requestUpright: () => void
}

const patchActive = (s: VehicleState, patch: (v: VehicleToggles) => Partial<VehicleToggles>) => ({
  vehicles: { ...s.vehicles, [s.active]: { ...s.vehicles[s.active], ...patch(s.vehicles[s.active]) } },
})

export const useVehicleStore = create<VehicleState>()((set) => ({
  active: VEHICLE_IDS[0]!,
  vehicles: Object.fromEntries(VEHICLE_IDS.map((id) => [id, { handbrake: true, lights: false }])) as Record<
    VehicleId,
    VehicleToggles
  >,
  uprightToken: 0,
  toggleHandbrake: () => set((s) => patchActive(s, (v) => ({ handbrake: !v.handbrake }))),
  toggleLights: () => set((s) => patchActive(s, (v) => ({ lights: !v.lights }))),
  switchVehicle: () =>
    set((s) => {
      const next = VEHICLE_IDS[(VEHICLE_IDS.indexOf(s.active) + 1) % VEHICLE_IDS.length]!
      return { ...patchActive(s, () => ({ handbrake: true })), active: next }
    }),
  requestUpright: () => set((s) => ({ uprightToken: s.uprightToken + 1 })),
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
