export {
  BALL_HEIGHT,
  COMBINED_HOOK_OFFSET,
  DRAWBAR_HEIGHT_REACH,
  FIFTH_WHEEL_STEP,
  HITCH_KINDS,
  KINGPIN_HEIGHT_REACH,
  REACH,
  accepts,
  couplingGap,
  hitchPoint,
  isFifthWheel,
  type CouplerKind,
  type CouplerSpec,
  type HitchKind,
  type HitchSpec,
} from './hitch'
export { COUPLING_SPEED, STOPPED_SPEED, alignToHitch, canCouple, drawbarSetting, canUncouple, nearestCoupler, trailerBrake, trailerPedal, type CouplerCandidate, type Pose } from './coupling'
export { createCouplingJoint, type JointApi } from './joint'
export { Trailer, type Tractor } from './trailer'
export { TRAILERS, TRAILER_IDS, couplerLoad, wheelShare, type TrailerDefinition, type TrailerId, type TrailerLook, type TrailerSpec } from './trailerConfig'
