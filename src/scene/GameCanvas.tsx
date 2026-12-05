import { Stats } from '@react-three/drei'
import { Canvas, useThree } from '@react-three/fiber'
import { Physics } from '@react-three/rapier'
import { Suspense, useEffect } from 'react'
import { useDebugStore } from '@/state/debugStore'
import { useGarageStore } from '@/state/garageStore'
import { Lighting } from './environment/Lighting'
import { World } from './world/World'

/** While the garage is open the game renders nothing: its window, opaque, covers it; the showroom has its own canvas. */
const FreezeInGarage = ({ paused }: { paused: boolean }) => {
  const setFrameloop = useThree((s) => s.setFrameloop)
  useEffect(() => {
    if (!paused) return
    setFrameloop('never')
    return () => setFrameloop('always')
  }, [paused, setFrameloop])
  return null
}

export const GameCanvas = () => {
  const showColliders = useDebugStore((s) => s.showColliders)
  const showStats = useDebugStore((s) => s.showStats)
  // The garage pauses the game: no physics step, so no drive loop, fuel burn or zone either.
  const paused = useGarageStore((s) => s.phase !== 'closed')

  return (
    <Canvas
      dpr={[1, 1.5]}
      camera={{ fov: 70, near: 0.1, far: 1200 }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
    >
      <Lighting />
      <FreezeInGarage paused={paused} />
      <Suspense fallback={null}>
        {/* Negative priority: physics and interpolation run before every other frame callback. */}
        <Physics debug={showColliders} updatePriority={-50} paused={paused}>
          <World />
        </Physics>
      </Suspense>
      {showStats && <Stats />}
    </Canvas>
  )
}
