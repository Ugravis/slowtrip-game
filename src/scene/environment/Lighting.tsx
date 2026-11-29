export const SKY_COLOR = '#a9d2ec'

export const Lighting = () => (
  <>
    <color attach="background" args={[SKY_COLOR]} />
    <fog attach="fog" args={[SKY_COLOR, 180, 650]} />
    <hemisphereLight args={['#dbeeff', '#5b4a32', 0.9]} />
    <directionalLight position={[120, 200, 80]} intensity={1.8} />
  </>
)
