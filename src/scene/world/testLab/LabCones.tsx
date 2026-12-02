import { ConeCollider, InstancedRigidBodies, interactionGroups, type InstancedRigidBodyProps } from '@react-three/rapier'
import { useMemo } from 'react'
import type { Vec3 } from '@/game/core/math'
import { PROP_GROUP, WHEEL_GROUP } from '@/game/physics/groups'
import { useDebugStore } from '@/state/debugStore'
import { useVehicleStore } from '@/state/vehicleStore'

const HEIGHT = 1
const RADIUS = 0.2
/** ~4 kg, 1 m highway cone: tall enough for the body to hit it, light enough to be knocked aside. */
const DENSITY = 4 / ((Math.PI * RADIUS * RADIUS * HEIGHT) / 3)
/** Floor (0), chassis (1) and other cones; never the solid axles (2), which would pin them into the floor. */
// Pushed by bodies and wheels too.
const GROUPS = interactionGroups([PROP_GROUP], [0, 1, PROP_GROUP, WHEEL_GROUP])

/** Knockable traffic cones, one instanced draw call. Put back in place on respawn and on station restart. */
export const LabCones = ({ positions }: { positions: Vec3[] }) => {
  const respawnToken = useDebugStore((s) => s.respawnToken)
  const teleportToken = useVehicleStore((s) => s.teleport.token)
  const instances = useMemo(
    (): InstancedRigidBodyProps[] =>
      positions.map((p, i) => ({ key: i, position: [p.x, p.y + HEIGHT / 2, p.z] })),
    [positions],
  )
  const colliders = useMemo(() => [<ConeCollider key="cone" args={[HEIGHT / 2, RADIUS]} density={DENSITY} collisionGroups={GROUPS} />], [])

  return (
    <InstancedRigidBodies key={`${respawnToken}-${teleportToken}`} instances={instances} colliders={false} colliderNodes={colliders}>
      <instancedMesh args={[undefined, undefined, positions.length]} frustumCulled={false}>
        <coneGeometry args={[RADIUS, HEIGHT, 12]} />
        <meshStandardMaterial color="#ff5a14" roughness={0.6} />
      </instancedMesh>
    </InstancedRigidBodies>
  )
}
