import { groundUnder, showroomMapping, type Pose } from '@/game/garage'
import type { VehicleSim } from '@/game/vehicle'
import { toWorld } from '@/game/vehicle/attitude'

const poseOf = (body: VehicleSim['chassis']): Pose => ({ p: { ...body.translation() }, q: { ...body.rotation() } })

/** Where each body of the vehicle stands on the showroom floor: the chassis first, then its axles. */
export const showroomPoses = (sim: VehicleSim): Pose[] => {
  const chassis = poseOf(sim.chassis)
  const hubs =
    sim.spec.kind === 'solidAxle'
      ? sim.bodies.slice(1).map((b) => b.translation().y)
      : sim.wheels.map((w, i) => toWorld(chassis.p, chassis.q, { x: w.mount.x, y: w.mount.y - sim.wheelStates[i]!.suspensionLength, z: w.mount.z }).y)
  const map = showroomMapping(chassis, groundUnder(hubs, sim.spec.wheelRadius))
  return sim.bodies.map((b) => map(poseOf(b)))
}

