import { useDebugStore } from '@/state/debugStore'

const WATER_COLOR = '#3f86b5'

export const Water = ({ level, size }: { level: number; size: number }) => {
  const wireframe = useDebugStore((s) => s.wireframe)
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={level}>
      <planeGeometry args={[size, size]} />
      <meshLambertMaterial color={WATER_COLOR} transparent opacity={0.78} wireframe={wireframe} />
    </mesh>
  )
}
