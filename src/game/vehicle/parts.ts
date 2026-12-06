import type { Vec3 } from '@/game/core/math'

/**
 * The shared parts kit's variants, drawn once in Blender (`parts.blend`, built by
 * `tools/blender/slowtrip_kit_build.py`, exported to `public/models/parts.glb`) and used by every drawn
 * (prod) vehicle: the spec picks a variant, the code places and drives it (a steering wheel turns, a beacon
 * lens flashes, a differential shows its lock). A vehicle without `parts` keeps the parts the game draws.
 * Parts with a single variant (hitches, winch, tow points, gearbox, transfer case, differentials) come with
 * `parts` itself.
 */
export type SteeringWheelPart = 'modern3' | 'truck2'
export type SeatPart = 'bucket' | 'bench'
export type BeaconPart = 'dome' | 'bar'
export type EnginePart = 'v8' | 'inline'

/** A passenger seat, fitted like the driver's (`seatBoxes`) at its own hip point; `width` for a bench. */
export interface PassengerSeat {
  seat: SeatPart
  hip: Vec3
  width?: number
}

export interface VehicleParts {
  steeringWheel: SteeringWheelPart
  seat: SeatPart
  engine: EnginePart
  beacon?: BeaconPart
  /** Every other seat: the body model has none, the kit draws them all. */
  passengers?: PassengerSeat[]
}
