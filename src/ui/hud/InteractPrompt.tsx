import { useT, type MessageKey } from '@/i18n'
import { usePlayerStore } from '@/state/playerStore'
import { footIcon } from './zoneIcon'
import './InteractPrompt.css'

/** On foot: names the vehicle A gets in, what E does (a door, the wheel from inside), plus a crosshair. */
export const InteractPrompt = ({ touch }: { touch: boolean }) => {
  const t = useT()
  const nearby = usePlayerStore((s) => s.nearby)
  const target = usePlayerStore((s) => s.target)
  const action =
    target?.kind === 'door'
      ? `${t(target.open ? 'interact.closeDoor' : 'interact.openDoor')} · ${t(`door.${target.opening}` as MessageKey)}`
      : target?.kind === 'switch'
        ? `${t(target.on ? 'interact.switchOff' : 'interact.switchOn')} · ${t(`fixture.${target.fixture}` as MessageKey)}`
        : target
          ? t('interact.takeWheel')
          : null
  return (
    <>
      <div className="crosshair" />
      {nearby && (
        <div className="interact-prompt">
          {touch ? t('interact.tapIn') : <><kbd>A</kbd> {t('interact.getIn')}</>} · {t(`vehicle.${nearby}`)}
        </div>
      )}
      {action && (
        <div className={`interact-prompt${nearby ? ' interact-prompt--second' : ''}`}>
          {touch ? `${footIcon(target!.kind)} ` : <kbd>E</kbd>}
          {action}
        </div>
      )}
    </>
  )
}
