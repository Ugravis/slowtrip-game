import { OrbitControls, PerspectiveCamera } from '@react-three/drei'
import { useEffect, useRef, type ComponentRef } from 'react'
import { Vector3, type PerspectiveCamera as ThreePerspectiveCamera } from 'three'

/** Starts high above the map, slightly tilted toward north (-Z up on screen). */
const START_HEIGHT_FACTOR = 1.25
const START_TILT_FACTOR = 0.15

/** Last map-view pose, restored when coming back to the map view. */
let savedPose: { position: Vector3; target: Vector3 } | null = null

/** Orbit camera over the whole map: drag to rotate, right-drag / two fingers to pan, wheel / pinch to zoom. */
export const MapCamera = ({ size }: { size: number }) => {
  const cameraRef = useRef<ThreePerspectiveCamera>(null)
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null)
  const initial = useRef(
    savedPose ?? {
      position: new Vector3(0, size * START_HEIGHT_FACTOR, size * START_TILT_FACTOR),
      target: new Vector3(0, 0, 0),
    },
  ).current

  useEffect(() => {
    // Free the mouse from the fly camera's pointer lock.
    if (document.pointerLockElement) document.exitPointerLock()
    // Captured now: React detaches refs before running this cleanup.
    const camera = cameraRef.current
    const controls = controlsRef.current
    return () => {
      if (camera && controls) savedPose = { position: camera.position.clone(), target: controls.target.clone() }
    }
  }, [])

  return (
    <>
      <PerspectiveCamera ref={cameraRef} makeDefault fov={50} near={1} far={size * 6} position={initial.position} />
      <OrbitControls
        ref={controlsRef}
        makeDefault
        target={initial.target}
        enableDamping
        minDistance={20}
        maxDistance={size * 2.5}
        maxPolarAngle={Math.PI * 0.48}
      />
    </>
  )
}
