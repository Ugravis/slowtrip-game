import type { VehicleId } from '@/game/vehicle'

/** Drawn bodies (glTF, chassis space): they replace the see-through collider shell. Others keep the shell. */
export const BODY_MODELS: Partial<Record<VehicleId, string>> = {
  pickup: `${import.meta.env.BASE_URL}models/pickup.glb`,
}

/** A model's wheel, at its origin with the outer face toward +X: the tire (squashed and load-tinted by the rig) and the rim. */
export const WHEEL_TIRE = 'wheel_tire'
export const WHEEL_RIM = 'wheel_rim'
export const WHEEL_PARTS = [WHEEL_TIRE, WHEEL_RIM] as const
