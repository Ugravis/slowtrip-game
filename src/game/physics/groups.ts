/** Collision group of loose props (traffic cones): pushed by bodies, ignored by axles and wheel rays. */
export const PROP_GROUP = 3

/**
 * Wheel ray query groups: everything but props. A ray landing on a cone tip
 * reads as an instant 1 m step and launches the vehicle.
 */
export const WHEEL_RAY_GROUPS = ((0xffff << 16) | (0xffff & ~(1 << PROP_GROUP))) >>> 0
