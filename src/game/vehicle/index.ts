export {
  VEHICLES,
  VEHICLE_IDS,
  axleRestOffset,
  bodyBounds,
  buildWheelSpecs,
  totalMass,
  type IndependentSpec,
  type SolidAxleSpec,
  type VehicleId,
  type VehicleSpec,
  type VehicleTuning,
  type WheelSpec,
} from './vehicleConfig'
export { computeDrive, steerToward, type DriveCommand, type DriveInput } from './driveLogic'
export { attitudeOf, gradePercent, headingOf, rotateForward } from './attitude'
export { IndependentVehicle, type RayApi } from './independentVehicle'
export { SolidAxleVehicle, type RapierApi } from './solidAxleVehicle'
export { createTelemetry, loadColor, rgbToCss, writeTelemetry, type VehicleTelemetry, type WheelTelemetry } from './telemetry'
export type { VehicleSim, WheelState } from './types'
