/** Obstacle repeated along the lab track. */
export type LabObstacleKind = 'step' | 'bump' | 'wave' | 'mogul' | 'log' | 'rock' | 'ramp' | 'ditch' | 'trench'
export const LAB_OBSTACLE_KINDS: readonly LabObstacleKind[] = ['step', 'bump', 'wave', 'mogul', 'log', 'rock', 'ramp', 'ditch', 'trench']

/** Which half of the lane each obstacle covers. alternate: left, right, left… (cross-axle when the pitch is the wheelbase). */
export type LabSide = 'both' | 'left' | 'right' | 'alternate'
export const LAB_SIDES: readonly LabSide[] = ['both', 'left', 'right', 'alternate']

export interface LabConfig {
  kind: LabObstacleKind
  /** Rise (step, bump, wave, mogul, ramp), diameter (log), rock height or depth (ditch, trench), in meters. */
  height: number
  /**
   * Plateau (step), whole bump, wavelength (wave), mogul diameter, one slope (ramp),
   * spread of a rock pile or ditch / trench width, in meters. Unused by the log.
   */
  length: number
  /** Start-to-start distance between the first two obstacles, in meters. Raised to fit the obstacle when too short. */
  pitch: number
  /** Added to the pitch after every obstacle, in meters: obstacles spread out down the track. */
  growth: number
  /** Added to the height after every obstacle, in meters: obstacles grow down the track, up to `LAB_MAX_HEIGHT`. */
  sizeGrowth: number
  side: LabSide
}

export interface LabParamRange {
  min: number
  max: number
  step: number
}

export type LabNumericParam = 'height' | 'length' | 'pitch' | 'growth' | 'sizeGrowth'

export const LAB_LIMITS: Record<LabNumericParam, LabParamRange> = {
  height: { min: 0.05, max: 1.5, step: 0.05 },
  length: { min: 0.2, max: 20, step: 0.1 },
  pitch: { min: 0.5, max: 60, step: 0.5 },
  growth: { min: 0, max: 5, step: 0.1 },
  sizeGrowth: { min: 0, max: 0.1, step: 0.005 },
}

/** Tallest (or deepest) an obstacle grows with `sizeGrowth`, in meters. */
export const LAB_MAX_HEIGHT = 2

/** Sizes picked when switching to a kind: both growths and the side are kept. */
export const LAB_KIND_DEFAULTS: Record<LabObstacleKind, Pick<LabConfig, 'height' | 'length' | 'pitch'>> = {
  step: { height: 0.3, length: 2, pitch: 15 },
  bump: { height: 0.2, length: 3, pitch: 12 },
  wave: { height: 0.1, length: 1, pitch: 1 },
  mogul: { height: 0.4, length: 3, pitch: 6 },
  log: { height: 0.3, length: 1, pitch: 8 },
  rock: { height: 0.4, length: 2, pitch: 5 },
  ramp: { height: 1, length: 6, pitch: 30 },
  ditch: { height: 0.5, length: 3, pitch: 12 },
  trench: { height: 0.4, length: 0.8, pitch: 10 },
}

export const DEFAULT_LAB_CONFIG: LabConfig = { kind: 'step', ...LAB_KIND_DEFAULTS.step, growth: 0, sizeGrowth: 0, side: 'both' }

/** The log's size is its diameter alone. */
export const usesLength = (kind: LabObstacleKind): boolean => kind !== 'log'

const clamp = (v: number, { min, max }: LabParamRange): number => Math.min(max, Math.max(min, v))

/** Config with every value inside `LAB_LIMITS`. */
export const clampLabConfig = (c: LabConfig): LabConfig => ({
  ...c,
  height: clamp(c.height, LAB_LIMITS.height),
  length: clamp(c.length, LAB_LIMITS.length),
  pitch: clamp(c.pitch, LAB_LIMITS.pitch),
  growth: clamp(c.growth, LAB_LIMITS.growth),
  sizeGrowth: clamp(c.sizeGrowth, LAB_LIMITS.sizeGrowth),
})
