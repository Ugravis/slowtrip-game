import { useT, type MessageKey } from '@/i18n'
import { useInteractStore } from '@/state/interactStore'
import { zoneIcon } from './zoneIcon'
import './InteractPrompt.css'

/** Driving: what the interactive zone in reach offers, and the key held to use it. */
export const ZonePrompt = ({ touch }: { touch: boolean }) => {
  const t = useT()
  const prompt = useInteractStore((s) => s.prompt)
  const usable = useInteractStore((s) => s.usable)
  if (!prompt) return null
  const text = t(`interact.${prompt}` as MessageKey)
  return (
    <div className={`interact-prompt interact-prompt--zone ${touch ? 'is-touch' : ''}`}>
      {usable && !touch && <kbd>E</kbd>}
      {usable && touch && `${zoneIcon(prompt)} `}
      {text}
    </div>
  )
}
