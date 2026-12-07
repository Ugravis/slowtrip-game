import type { Vec3 } from '@/game/core/math'
import { TRAILER_UNITS } from '@/game/trailer'
import { TrailerBody } from './TrailerBody'

/** Every trailer, parked in its slot behind the fleet. */
export const TrailerFleet = ({ spawn, groundAt }: { spawn: Vec3; groundAt: (x: number, z: number) => number }) => (
  <>
    {TRAILER_UNITS.map((id) => (
      <TrailerBody key={id} id={id} spawn={spawn} groundAt={groundAt} />
    ))}
  </>
)
