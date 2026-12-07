import { useThree } from '@react-three/fiber'
import { useEffect, useImperativeHandle, useMemo, useRef, type Ref } from 'react'
import { AdditiveBlending, BufferAttribute, BufferGeometry, ShaderMaterial, type Group, type Mesh, type MeshBasicMaterial, type Points, type Vector3 } from 'three'
import { buildStars, type Sky } from '@/game/climate'

const STAR_COUNT = 1200
/** Inside the camera's far plane. */
const RADIUS = 900

export interface SkyBodiesHandle {
  update: (sky: Sky, eye: Vector3) => void
}

const VERTEX = /* glsl */ `
attribute vec3 color;
attribute float size;
uniform float uPixelRatio;
varying vec3 vColor;
void main() {
  vColor = color;
  gl_PointSize = size * uPixelRatio;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`
const FRAGMENT = /* glsl */ `
uniform float uOpacity;
varying vec3 vColor;
void main() {
  float d = length(gl_PointCoord - 0.5);
  gl_FragColor = vec4(vColor, uOpacity * (1.0 - smoothstep(0.3, 0.5, d)));
  #include <colorspace_fragment>
}
`

const createStarField = () => {
  const { directions, colors, sizes } = buildStars(STAR_COUNT)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(directions.map((v) => v * RADIUS), 3))
  geometry.setAttribute('color', new BufferAttribute(colors, 3))
  geometry.setAttribute('size', new BufferAttribute(sizes, 1))
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { uOpacity: { value: 0 }, uPixelRatio: { value: 1 } },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  })
  return { geometry, material }
}

/** Sun, moon and stars, carried along with the camera: at most three draw calls. */
export const SkyBodies = ({ ref }: { ref: Ref<SkyBodiesHandle> }) => {
  const group = useRef<Group>(null)
  const stars = useRef<Points>(null)
  const sun = useRef<Mesh>(null)
  const moon = useRef<Mesh>(null)
  const dpr = useThree((s) => s.viewport.dpr)
  const field = useMemo(createStarField, [])
  useEffect(
    () => () => {
      field.geometry.dispose()
      field.material.dispose()
    },
    [field],
  )
  useEffect(() => {
    field.material.uniforms.uPixelRatio!.value = dpr
  }, [field, dpr])

  useImperativeHandle(ref, () => ({
    update: ({ night, sunDir, sunColor }, eye) => {
      if (!group.current || !stars.current || !sun.current || !moon.current) return
      group.current.position.copy(eye)
      stars.current.visible = night > 0.01
      field.material.uniforms.uOpacity!.value = night
      // Both stay up a little past the horizon, the terrain hiding them as they sink.
      sun.current.visible = sunDir.y > -0.05
      sun.current.position.copy(sunDir).multiplyScalar(RADIUS)
      ;(sun.current.material as MeshBasicMaterial).color.copy(sunColor)
      moon.current.visible = sunDir.y < 0.05
      moon.current.position.copy(sunDir).multiplyScalar(-RADIUS)
    },
  }))

  return (
    <group ref={group}>
      <points ref={stars} geometry={field.geometry} material={field.material} frustumCulled={false} visible={false} />
      <mesh ref={sun} visible={false}>
        <sphereGeometry args={[26, 16, 12]} />
        <meshBasicMaterial fog={false} toneMapped={false} />
      </mesh>
      <mesh ref={moon} visible={false}>
        <sphereGeometry args={[18, 16, 12]} />
        <meshBasicMaterial color="#e8ecf5" fog={false} toneMapped={false} />
      </mesh>
    </group>
  )
}
