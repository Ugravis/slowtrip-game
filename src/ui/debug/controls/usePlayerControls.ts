import { button, useControls } from 'leva'
import { useDebugStore } from '@/state/debugStore'
import { onEdit } from './levaUtils'

export const usePlayerControls = (): void => {
  const { fly, setFly, requestRespawn } = useDebugStore.getState()

  useControls('Fly camera', {
    speed: { value: fly.speed, min: 1, max: 60, step: 1, onChange: onEdit<number>((speed) => setFly({ speed })) },
    boost: {
      value: fly.boostMultiplier,
      min: 1,
      max: 15,
      step: 0.5,
      label: 'shift x',
      onChange: onEdit<number>((boostMultiplier) => setFly({ boostMultiplier })),
    },
    Respawn: button(requestRespawn),
  })
}
