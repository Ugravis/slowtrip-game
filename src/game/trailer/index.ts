export {
  BALL_HEIGHT,
  COMBINED_HOOK_OFFSET,
  DRAWBAR_HEIGHT_REACH,
  FIFTH_WHEEL_STEP,
  HITCH_KINDS,
  KINGPIN_HEIGHT_REACH,
  REACH,
  accepts,
  bedLoadable,
  couplingGap,
  hitchFor,
  hitchPoint,
  isFifthWheel,
  usableHitches,
  type CouplerKind,
  type CouplerSpec,
  type HitchKind,
  type Hitches,
  type HitchSpec,
} from './hitch'
export { COUPLING_SPEED, STOPPED_SPEED, alignToHitch, canCouple, drawbarSetting, canUncouple, nearestCoupler, trailerBrake, trailerPedal, type CouplerCandidate, type Pose } from './coupling'
export { createCouplingJoint, type JointApi } from './joint'
export { Trailer, type Tractor } from './trailer'
export {
  TRAILERS,
  TRAILER_IDS,
  couplerLoad,
  wheelShare,
  slideDepth,
  stepRampBox,
  type CarrierSpec,
  type StepRampSpec,
  type RampSpec,
  type TrailerDefinition,
  type TrailerId,
  type TrailerLook,
  type TrailerSpec,
} from './trailerConfig'
export {
  onDeck,
  followTrailer,
  measureDrops,
  releaseVehicle,
  strapPoints,
  strapVehicle,
  type DeckProbe,
  type Placement,
  type StrapPoint,
  type StrappableSim,
  type StrappedVehicle,
} from './carrier'
export { MIN_RAMP_ANGLE, RAMP_TIME, Ramps, fitRampAngle, rampPose, type GroundProbe, type RampCollider, type RampPhase, type RampPose } from './ramps'
export { TRAILER_UNITS, isTrailerUnit, perTrailer, trailerModelOf, trailerNumber, trailerUnit, type TrailerUnitId } from './units'
