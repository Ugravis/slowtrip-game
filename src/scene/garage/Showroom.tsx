import { ContactShadows } from '@react-three/drei'
import { Canvas, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { MeshStandardMaterial } from 'three'
import { SKY_COLOR } from '@/scene/environment/Lighting'
import { resetSkyReflection } from '@/scene/vehicle/paintReflection'
import { GRID_TILE, createGridTexture } from '@/scene/world/testLab/labTextures'
import { useFitStore } from '@/state/fitStore'
import { useGarageStore } from '@/state/garageStore'
import { useVehicleStore } from '@/state/vehicleStore'
import { HotspotProjector } from './HotspotProjector'
import { SHOWROOM_FOV, ShowroomCamera } from './ShowroomCamera'
import { ShowroomTrailer, ShowroomVehicle } from './ShowroomBody'

/** The lab's floor and sky, as in the game. */
const FLOOR_COLOR = '#8f9296'
const FLOOR_RADIUS = 60
/** The floor fades into the sky between these distances: no visible edge. */
const FOG = { near: 25, far: 58 }

/** The lab's gridded floor: a disc, one texture repeated (a meter grid, bold every 10 m). */
const Floor = () => {
  const material = useMemo(() => {
    const map = createGridTexture()
    map.repeat.set((FLOOR_RADIUS * 2) / GRID_TILE, (FLOOR_RADIUS * 2) / GRID_TILE)
    return new MeshStandardMaterial({ color: FLOOR_COLOR, map, roughness: 0.95 })
  }, [])
  useEffect(
    () => () => {
      material.map?.dispose()
      material.dispose()
    },
    [material],
  )
  return (
    <mesh rotation-x={-Math.PI / 2} material={material}>
      <circleGeometry args={[FLOOR_RADIUS, 48]} />
    </mesh>
  )
}

/** Compiles every shader before the first frame shows: the view appears whole, not in jolts. */
const Ready = ({ onReady }: { onReady: () => void }) => {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    let live = true
    let frame = 0
    void gl
      .compileAsync(scene, camera)
      .catch(() => {})
      .then(() => {
        if (!live) return
        invalidate()
        // Shown once that frame is on screen.
        frame = requestAnimationFrame(() => (frame = requestAnimationFrame(() => live && onReady())))
      })
    return () => {
      live = false
      cancelAnimationFrame(frame)
    }
  }, [gl, scene, camera, invalidate, onReady])
  return null
}

/** A frame for every change the showroom shows: a fit, the lights (switched, or lit for a lamp option). */
const RedrawOnChange = () => {
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    const offs = [
      useFitStore.subscribe(() => invalidate()),
      useVehicleStore.subscribe(() => invalidate()),
      useGarageStore.subscribe((s, prev) => (s.lit !== prev.lit || s.focus !== prev.focus) && invalidate()),
    ]
    return () => offs.forEach((off) => off())
  }, [invalidate])
  return null
}

/**
 * The garage's own 3D view: the vehicle (or its trailer) alone on a neutral floor, in a canvas of its
 * own that exists only while the garage is open. It renders on demand; the game's canvas, paused,
 * renders nothing meanwhile.
 */
export const Showroom = ({ onReady }: { onReady: () => void }) => {
  const vehicle = useGarageStore((s) => s.vehicle)
  const trailer = useGarageStore((s) => s.trailer)
  const tab = useGarageStore((s) => s.tab)
  // The game's canvas, paused, left its hour's reflection: the showroom is always in daylight.
  useEffect(resetSkyReflection, [])
  if (!vehicle) return null
  return (
    // offsetSize: sized from layout, not the opening animation's scaled box.
    <Canvas frameloop="demand" dpr={[1, 1.5]} camera={{ fov: SHOWROOM_FOV, near: 0.1, far: 200 }} gl={{ antialias: true }} resize={{ offsetSize: true }}>
      <color attach="background" args={[SKY_COLOR]} />
      <fog attach="fog" args={[SKY_COLOR, FOG.near, FOG.far]} />
      <hemisphereLight args={['#dbeeff', '#5b4a32', 0.9]} />
      <directionalLight position={[6, 10, 4]} intensity={1.8} />
      <directionalLight position={[-6, 4, -6]} intensity={0.4} />
      <Floor />
      <ContactShadows position={[0, 0.01, 0]} scale={16} opacity={0.45} blur={2.2} far={3} resolution={512} />
      {tab === 'trailer' && trailer ? <ShowroomTrailer id={trailer} vehicle={vehicle} /> : <ShowroomVehicle id={vehicle} />}
      <ShowroomCamera />
      <HotspotProjector />
      <RedrawOnChange />
      <Ready onReady={onReady} />
    </Canvas>
  )
}
