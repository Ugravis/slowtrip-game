export {
  VEHICLES,
  VEHICLE_IDS,
  hullVolume,
  type BodyHull,
  DEV_IDS,
  PROD_IDS,
  tierOf,
  prodOf,
  axleRestOffset,
  bodyBounds,
  buildWheelSpecs,
  totalMass,
  type ArticulationSpec,
  type AxleLayout,
  type BodyVolume,
  type IndependentSpec,
  type TrackedSpec,
  type TrackWheel,
  type TrackSuspension,
  type BogieSpec,
  type SolidAxleSpec,
  type VehicleCategory,
  type VehicleDefinition,
  type VehicleId,
  type VehicleSpec,
  type VehicleTuning,
  type VehicleUse,
  type VehicleTier,
  type WheelSpec,
} from './vehicleConfig'
export { DOOR_SWING_TIME, DoorSet, FLAP_HOLD, FuelFlap, doorPoint, doorRotation, driverDoor, type FuelFlapSpec, type VehicleDoorSpec } from './doors'
export { HEAD_LAMP, LAMP_X, LAMP_Y, lampLayout, type LampBox, type LampLayout } from './lampLayout'
export { DIFF_DROP, RAIL_X, armPivotY, buildDrivelineLayout, buildFrameLayout, frameRails, type Box, type DrivelineLayout, type FrameLayout } from './drivelineLayout'
export { computeDrive, steerToward, type DriveCommand, type DriveInput } from './driveLogic'
export { factorySpringScales } from './suspension'
export {
  DEFAULT_DRIVETRAIN,
  Drivetrain,
  distributeDrive,
  isAxleDriven,
  type DriveLimit,
  type DrivelineSpec,
  type DrivetrainState,
} from './drivetrain'
export { Gearbox, REVERSE, gearTopSpeed, pickGear, torqueFactor, type GearboxSpec, type GearTuning } from './gearbox'
export { BOTTOM_OUT, BREAKING_HIT, DAMAGE_PER_ENERGY, DEFAULT_CAPACITY, FAILING_DAMAGE, KNOCK, MAX_HIT, VehicleDamage } from './damage'
export { Ignition, crankDisplay, crankGlow, crankTimeFor } from './ignition'
export { DrivelineXray, EngineXray, FuelXray, XrayPulse } from './xray'
export { BEACON_SPEED, Beacon, beaconFlash } from './beacon'
export { Slew, angleDelta, headingToward, onHouse, partOnHouse, pivotZOf, slewControlOf, swingPoint, swingRingOf, volumeOnHouse, type SlewControl, type SwingRing } from './slew'
export { createTipper, hasWorkMode } from './workMode'
export { Parking } from './parking'
export { REAR_STEER_LOCK_SPEED, Steering, ackermannAngle, curvatureFor, fixedTurnCenter } from './steering'
export {
  BODY,
  EYE_FROM_NECK,
  cockpitEye,
  cockpitWindowX,
  createDriverPose,
  neckPivot,
  rimPoint,
  seatBoxes,
  steeringWheelAngle,
  updateDriverPose,
  type CockpitSpec,
  type DriverPose,
  type SeatBox,
  type SteeringWheelSpec,
} from './cockpit'
export {
  HUD_ASPECT,
  HUD_FUEL_CELLS,
  HUD_BUTTON_SIZE,
  HUD_SIDE_WIDTH,
  HUD_WIDTH,
  hudArcs,
  hudButtonAt,
  hudHalfAngle,
  hudDriveReadout,
  hudLayout,
  hudReadout,
  hudTerrainReadout,
  sameReadout,
  type HudAnchor,
  type HudArc,
  type HudDriveReadout,
  type HudInput,
  type HudLayout,
  type HudReadout,
  type HudTerrainReadout,
} from './hud'
export { attitudeOf, gradePercent, headingOf, rotateForward } from './attitude'
export { IndependentVehicle } from './independentVehicle'
export { ArticulatedVehicle, createIndependentSim, isArticulated, onFrontFrame } from './articulatedVehicle'
export { TrackedVehicle } from './trackedVehicle'
export { HydrostaticDrive, mixTracks, type HydrostaticSpec } from './hydrostatic'
export { buildTrackDriveLayout, type TrackDriveLayer, type TrackDrivePart } from './trackDriveLayout'
export { MechanicalTrackDrive, type MechanicalTrackSpec, type TrackDrive } from './trackDrive'
export { ARC_POINTS, beltLoop, beltPointCount, trackEnds } from './trackLayout'
export { SolidAxleVehicle, type RapierApi } from './solidAxleVehicle'
export { createTelemetry, loadColor, rgbToCss, writeTelemetry, type VehicleTelemetry, type WheelTelemetry } from './telemetry'
export type { VehicleSim, WheelState } from './types'
export { FUEL_TIME_SCALE, FuelTank, MAX_FILL_TIME, optionFactor, REFUEL_TIME_SCALE, burnFuel, fuelFlow, type FuelLoad, type FuelSpec, type TankVolume } from './fuel'
export { ODOMETER_MIN_SPEED, Odometer, averageFlow, sumTrips, tripOf, type Trip } from './odometer'
export type { WheelProbeApi } from './wheelProbe'
export { FLEET_SPAWN, PROD_SPAWN, buildSpawnLayout, placeLayout, footprint, spawnSlot, trailerSlot, type SpawnLayout, type SpawnSlot, type TrailerSlot } from './spawnLayout'
export {
  MAX_PRESSURE,
  MIN_PRESSURE,
  NOMINAL_PRESSURE,
  PRESSURE_PRESETS,
  ROAD_ROLLING,
  approachPressure,
  tireEffect,
  type PressurePreset,
  type TireEffect,
} from './tirePressure'
export { LEVELING, NO_HITCH_LOAD, applyChassisMass, chassisMass, levelSprings, withPointLoad, type HitchLoad, type MassProperties } from './payload'
export type { BeaconPart, EnginePart, PassengerSeat, SeatPart, SteeringWheelPart, VehicleParts } from './parts'
export { PROD_UNITS, VEHICLE_UNITS, isVehicleUnit, modelOf, perVehicle, unitNumber, vehicleUnit, type UnitNumber, type VehicleUnitId } from './units'
