import { Stats } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'
import { Physics } from '@react-three/rapier'
import { Suspense } from 'react'
import { useDebugStore } from '@/state/debugStore'
import { Lighting } from './environment/Lighting'
import { World } from './world/World'

export const GameCanvas = () => {
  const showColliders = useDebugStore((s) => s.showColliders)
  const showStats = useDebugStore((s) => s.showStats)

  return (
    <Canvas
      dpr={[1, 1.5]}
      camera={{ fov: 70, near: 0.1, far: 1200 }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
    >
      <Lighting />
      <Suspense fallback={null}>
        {/* Negative priority: physics and interpolation run before every other frame callback. */}
        <Physics debug={showColliders} updatePriority={-50}>
          <World />
        </Physics>
      </Suspense>
      {showStats && <Stats />}
    </Canvas>
  )
}
