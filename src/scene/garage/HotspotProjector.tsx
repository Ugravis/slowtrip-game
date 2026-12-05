import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import { Vector3 } from 'three'
import { useGarageStore } from '@/state/garageStore'

/** The dots' DOM elements, in `hotspots` order: the overlay registers them, the projector moves them. */
export const hotspotElements: (HTMLElement | null)[] = []

/**
 * Slides each dot's button to where its body point is on screen, once per rendered frame (the showroom
 * renders on demand: nothing runs while the player reads). Written straight to the elements, no re-render.
 */
export const HotspotProjector = () => {
  const p = useMemo(() => new Vector3(), [])
  useFrame(({ camera, size }) => {
    // The camera has just been moved: its matrices are only refreshed at render, after this.
    camera.updateMatrixWorld()
    const spots = useGarageStore.getState().hotspots
    for (let i = 0; i < spots.length; i++) {
      const el = hotspotElements[i]
      if (!el) continue
      const w = spots[i]!.world
      p.set(w.x, w.y, w.z).project(camera)
      // Behind the camera: hidden.
      el.style.display = p.z > 1 ? 'none' : ''
      el.style.transform = `translate(${((p.x + 1) / 2) * size.width}px, ${((1 - p.y) / 2) * size.height}px) translate(-50%, -50%)`
    }
  })
  return null
}
