import { VEHICLES } from '@/game/vehicle'
import { usePlayerStore } from '@/state/playerStore'
import './InteractPrompt.css'

/** On foot: names the vehicle E gets in, plus a crosshair. */
export const InteractPrompt = ({ touch }: { touch: boolean }) => {
  const nearby = usePlayerStore((s) => s.nearby)
  return (
    <>
      <div className="crosshair" />
      {nearby && (
        <div className="interact-prompt">
          {touch ? 'Tap 🚙 to get in' : <><kbd>E</kbd> Get in</>} · {VEHICLES[nearby].spec.name}
        </div>
      )}
    </>
  )
}
