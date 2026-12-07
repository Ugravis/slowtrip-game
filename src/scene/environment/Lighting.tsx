import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { Color, type DirectionalLight, type FogExp2, type HemisphereLight } from 'three'
import { advanceHour, createSky, sampleSky } from '@/game/climate'
import { climateClock, useClimateStore } from '@/state/climateStore'
import { useDebugStore } from '@/state/debugStore'
import { SKY_REFLECTION } from '@/scene/vehicle/paintReflection'
import { SkyBodies, type SkyBodiesHandle } from './SkyBodies'

/** Fixed daylight sky of the scenes without a clock (garage showroom). */
export const SKY_COLOR = '#b4d3e6'

/** Longest step the clock takes in one frame: coming back from a pause or a hidden tab does not jump it. */
const MAX_STEP = 0.1

/** Sky, lights and atmospheric haze, following the hour. Haze, sun, moon and stars are off in map view so the whole map stays readable. */
export const Lighting = () => {
  const fog = useDebugStore((s) => s.fog)
  const mapView = useDebugStore((s) => s.cameraMode === 'map')
  const sky = useMemo(createSky, [])
  const background = useRef<Color>(null)
  const haze = useRef<FogExp2>(null)
  const hemi = useRef<HemisphereLight>(null)
  const light = useRef<DirectionalLight>(null)
  const bodies = useRef<SkyBodiesHandle>(null)

  useFrame(({ camera }, delta) => {
    const { season, cycleMinutes, paused } = useClimateStore.getState()
    if (!paused) climateClock.hour = advanceHour(climateClock.hour, Math.min(delta, MAX_STEP), cycleMinutes)
    sampleSky(climateClock.hour, season, sky)
    background.current?.copy(sky.sky)
    haze.current?.color.copy(sky.sky)
    if (hemi.current) {
      hemi.current.color.copy(sky.hemiColor)
      hemi.current.intensity = sky.hemiIntensity
    }
    if (light.current) {
      light.current.position.copy(sky.lightDir)
      light.current.color.copy(sky.lightColor)
      light.current.intensity = sky.lightIntensity
    }
    SKY_REFLECTION.skyHorizon.value.copy(sky.sky)
    SKY_REFLECTION.skyZenith.value.copy(sky.zenith)
    SKY_REFLECTION.skyGround.value.copy(sky.ground)
    bodies.current?.update(sky, camera.position)
  })

  return (
    <>
      <color ref={background} attach="background" args={['#000000']} />
      {fog.enabled && !mapView && <fogExp2 ref={haze} attach="fog" args={['#000000', fog.density]} />}
      <hemisphereLight ref={hemi} args={['#dbeeff', '#5b4a32', 0.9]} />
      <directionalLight ref={light} />
      {!mapView && <SkyBodies ref={bodies} />}
    </>
  )
}
