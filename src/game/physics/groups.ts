/** Collision group of loose props (traffic cones): pushed by bodies, ignored by axles and wheel probes. */
export const PROP_GROUP = 3

/** Collision group of solid axle housings: the wheel probes sweep right past them. */
export const AXLE_GROUP = 2

/**
 * Wheel probe query groups: everything but props and axles. A wheel landing on a
 * cone tip reads as an instant 1 m step and launches the vehicle; an axle housing
 * sits inside its own wheels.
 */
export const WHEEL_QUERY_GROUPS = ((0xffff << 16) | (0xffff & ~(1 << PROP_GROUP) & ~(1 << AXLE_GROUP))) >>> 0

/** Collision group of the walker's capsule. */
export const WALKER_GROUP = 4

/**
 * The walker's capsule generates no contact (empty filter): nothing pushes it, it pushes
 * nothing, and the wheel probes ignore it. Its character controller does the colliding.
 */
export const WALKER_COLLIDER_GROUPS = (1 << WALKER_GROUP) << 16

/** Character controller query groups: everything but props (cones are walked through) and itself. */
export const WALKER_QUERY_GROUPS = ((1 << 16) | (0xffff & ~(1 << PROP_GROUP) & ~(1 << WALKER_GROUP))) >>> 0
