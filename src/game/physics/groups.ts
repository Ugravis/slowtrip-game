/** Collision group of loose props (traffic cones): pushed by bodies, ignored by axles and wheel probes. */
export const PROP_GROUP = 3

/** Collision group of door leaves (see `InteriorSpec`): what the walker bumps into, nothing else. */
export const DOOR_GROUP = 8

/** Collision group of solid axle housings: the wheel probes sweep right past them. */
export const AXLE_GROUP = 2

/** Collision group of trailers: bodies, stands. The wheel probes sweep right past them. */
export const TRAILER_GROUP = 5

/** Trailers collide with everything, like a vehicle chassis. */
export const TRAILER_COLLIDER_GROUPS = ((1 << TRAILER_GROUP) << 16) | 0xffff

/**
 * Collision group of vehicle carriers' decks and ramps: part of a trailer, but the wheel probes
 * drive on them (a vehicle backs up the ramps onto the deck).
 */
export const DECK_GROUP = 6

/** Decks collide with everything, like the rest of the trailer. */
export const DECK_COLLIDER_GROUPS = ((1 << DECK_GROUP) << 16) | 0xffff

/**
 * A vehicle strapped on a carrier no longer touches any trailer (its own deck first): `groups`
 * (a collider's) with trailers and decks taken out of its filter.
 */
export const strappedGroups = (groups: number): number => (groups & ~((1 << TRAILER_GROUP) | (1 << DECK_GROUP))) >>> 0

/** Collision group of vehicle bodies (chassis colliders). */
export const CHASSIS_GROUP = 1

/** Collision group of the wheels' solid cylinders (see `WheelColliders`). */
export const WHEEL_GROUP = 7

/**
 * Wheels hit vehicle bodies, other wheels, trailers, decks and props; never the static world, whose
 * ground the suspension sweeps carry them on (a solid wheel there would fight them).
 */
export const WHEEL_COLLIDER_GROUPS =
  (((1 << WHEEL_GROUP) << 16) | (1 << CHASSIS_GROUP) | (1 << WHEEL_GROUP) | (1 << TRAILER_GROUP) | (1 << DECK_GROUP) | (1 << PROP_GROUP)) >>> 0

/**
 * The static world (terrain, blocks, buildings): none of the groups a wheel hits (see
 * `WHEEL_COLLIDER_GROUPS`), so the wheels pass through it; it still collides with everything else.
 */
export const STATIC_COLLIDER_GROUPS = ((((0xffff & ~WHEEL_COLLIDER_GROUPS) & 0xffff) << 16) | 0xffff) >>> 0

/**
 * Wheel probe query groups: everything but props, axles, wheels, doors and trailers (decks excepted). A wheel landing on a
 * cone tip reads as an instant 1 m step and launches the vehicle; an axle housing
 * sits inside its own wheels; a tractor's drive wheels sit under the nose of its semitrailer.
 */
export const WHEEL_QUERY_GROUPS =
  ((0xffff << 16) | (0xffff & ~(1 << PROP_GROUP) & ~(1 << AXLE_GROUP) & ~(1 << TRAILER_GROUP) & ~(1 << WHEEL_GROUP) & ~(1 << DOOR_GROUP))) >>> 0

/**
 * Door leaves are in contact with whatever they touch, but solve no contact (`DOOR_SOLVER_GROUPS`):
 * nothing but the walker's character controller, which only queries, is stopped by them.
 */
export const DOOR_COLLIDER_GROUPS = ((1 << DOOR_GROUP) << 16) | 0xffff
export const DOOR_SOLVER_GROUPS = 0

/** Collision group of the walker's capsule. */
export const WALKER_GROUP = 4

/**
 * The walker's capsule generates no contact (empty filter): nothing pushes it, it pushes
 * nothing, and the wheel probes ignore it. Its character controller does the colliding.
 */
export const WALKER_COLLIDER_GROUPS = (1 << WALKER_GROUP) << 16

/** Character controller query groups: everything but props (cones are walked through) and itself. */
export const WALKER_QUERY_GROUPS = ((1 << 16) | (0xffff & ~(1 << PROP_GROUP) & ~(1 << WALKER_GROUP))) >>> 0
