import { useNames } from '@/ui/useNames'
import { useT, type MessageKey } from '@/i18n'
import { usePlayerStore } from '@/state/playerStore'
import { footIcon } from './zoneIcon'
import './InteractPrompt.css'

/**
 * On foot: what E does, one action only. A door, a switch or the wheel from inside comes first; else the
 * vehicle in reach, to get in. When both are there, the other one waits in the quick menu (X). Plus a
 * crosshair on touch (with a mouse, `Crosshair` draws it while the mouse is captured).
 */
export const InteractPrompt = ({ touch }: { touch: boolean }) => {
  const t = useT()
  const names = useNames()
  const nearby = usePlayerStore((s) => s.nearby)
  const target = usePlayerStore((s) => s.target)
  const action =
    target?.kind === 'door'
      ? `${t(target.open ? 'interact.closeDoor' : 'interact.openDoor')} · ${t(`door.${target.opening}` as MessageKey)}`
      : target?.kind === 'switch'
        ? `${t(target.on ? 'interact.switchOff' : 'interact.switchOn')} · ${t(`fixture.${target.fixture}` as MessageKey)}`
        : target?.kind === 'fixture' || target?.kind === 'bodyDoor'
          ? `${t(target.open ? 'interact.closeDoor' : 'interact.openDoor')} · ${t(`door.${target.door}` as MessageKey)}`
          : target?.kind === 'convert'
            ? t(target.night ? 'interact.foldSeats' : 'interact.foldBed')
            : target
          ? t('interact.takeWheel')
          : null
  return (
    <>
      {touch && <div className="crosshair" />}
      {action ? (
        <div className="interact-prompt">
          {touch ? `${footIcon(target!.kind)} ` : <kbd>E</kbd>}
          {action}
        </div>
      ) : (
        nearby && (
          <div className="interact-prompt">
            {touch ? t('interact.tapIn') : <><kbd>E</kbd> {t('interact.getIn')}</>} · {names.vehicle(nearby)}
          </div>
        )
      )}
      {action && nearby && (
        <div className="interact-prompt interact-prompt--second">
          {touch ? '☰ ' : <kbd>X</kbd>}
          {t('interact.moreOptions')}
        </div>
      )}
    </>
  )
}
