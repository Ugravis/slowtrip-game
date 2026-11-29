import { DoubleSide } from 'three'
import type { Vec3 } from '@/game/core/math'

const LINE_WIDTH = 0.15
/** Lifts the ring off the ground to avoid z-fighting. */
const GROUND_OFFSET = 0.05

/** Flat ring outlining the spawn area. */
export const SpawnMarker = ({ center, radius }: { center: Vec3; radius: number }) => (
  <mesh position={[center.x, center.y + GROUND_OFFSET, center.z]} rotation-x={-Math.PI / 2}>
    <ringGeometry args={[radius - LINE_WIDTH / 2, radius + LINE_WIDTH / 2, 96]} />
    <meshBasicMaterial color="#ffffff" transparent opacity={0.75} side={DoubleSide} depthWrite={false} />
  </mesh>
)
