import { useDebugStore } from '@/state/debugStore'

export const SKY_COLOR = '#b4d3e6'

/** Sky, lights and atmospheric haze. Haze is off in map view so the whole map stays readable. */
export const Lighting = () => {
  const fog = useDebugStore((s) => s.fog)
  const mapView = useDebugStore((s) => s.cameraMode === 'map')

  return (
    <>
      <color attach="background" args={[SKY_COLOR]} />
      {fog.enabled && !mapView && <fogExp2 attach="fog" args={[SKY_COLOR, fog.density]} />}
      <hemisphereLight args={['#dbeeff', '#5b4a32', 0.9]} />
      <directionalLight position={[120, 200, 80]} intensity={1.8} />
    </>
  )
}
