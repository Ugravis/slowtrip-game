import { useDebugStore } from '@/state/debugStore'

/** Height reference only: a 1.80 m tall mannequin standing on its origin. */
const PARTS: { position: [number, number, number]; size: [number, number, number] }[] = [
  { position: [-0.1, 0.43, 0], size: [0.14, 0.86, 0.16] }, // left leg
  { position: [0.1, 0.43, 0], size: [0.14, 0.86, 0.16] }, // right leg
  { position: [0, 1.17, 0], size: [0.42, 0.62, 0.22] }, // torso
  { position: [-0.28, 1.13, 0], size: [0.1, 0.66, 0.12] }, // left arm
  { position: [0.28, 1.13, 0], size: [0.1, 0.66, 0.12] }, // right arm
  { position: [0, 1.52, 0], size: [0.1, 0.08, 0.1] }, // neck
]
const HEAD_RADIUS = 0.12
const HEAD_CENTER_Y = 1.8 - HEAD_RADIUS

export const HumanSilhouette = ({ position }: { position: [number, number, number] }) => {
  const wireframe = useDebugStore((s) => s.wireframe)
  const material = <meshLambertMaterial color="#e2572b" wireframe={wireframe} />

  return (
    <group position={position}>
      {PARTS.map((p, i) => (
        <mesh key={i} position={p.position}>
          <boxGeometry args={p.size} />
          {material}
        </mesh>
      ))}
      <mesh position-y={HEAD_CENTER_Y}>
        <icosahedronGeometry args={[HEAD_RADIUS, 1]} />
        {material}
      </mesh>
    </group>
  )
}
