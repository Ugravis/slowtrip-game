import { useT } from '@/i18n'
import { usePlayerStore } from '@/state/playerStore'
import './InteractPrompt.css'

/** On foot: names the vehicle E gets in, plus a crosshair. */
export const InteractPrompt = ({ touch }: { touch: boolean }) => {
  const t = useT()
  const nearby = usePlayerStore((s) => s.nearby)
  return (
    <>
      <div className="crosshair" />
      {nearby && (
        <div className="interact-prompt">
          {touch ? t('interact.tapIn') : <><kbd>A</kbd> {t('interact.getIn')}</>} · {t(`vehicle.${nearby}`)}
        </div>
      )}
    </>
  )
}
