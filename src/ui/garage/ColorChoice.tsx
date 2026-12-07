import { Pipette } from 'lucide-react'
import { useT } from '@/i18n'

interface Props {
  value: string
  palette: readonly string[]
  /** Factory color: the first swatch, marked as such. */
  factory: string
  onChange: (color: string) => void
  label: string
  /** No swatch picked (the color comes from elsewhere, the body's): `value` only seeds the free picker. */
  idle?: boolean
}

/** Lamp color: preset swatches, then a free picker for any other color. */
export const ColorChoice = ({ value, palette, factory, onChange, label, idle = false }: Props) => {
  const t = useT()
  const current = idle ? '' : value.toLowerCase()
  const custom = !idle && !palette.some((c) => c.toLowerCase() === current)
  return (
    <div className="garage__colors" role="radiogroup" aria-label={label}>
      {palette.map((c) => (
        <button
          key={c}
          role="radio"
          aria-checked={c.toLowerCase() === current}
          className={`garage__swatch ${c.toLowerCase() === current ? 'is-on' : ''}`}
          style={{ background: c }}
          title={c === factory ? t('garage.color.factory') : c}
          aria-label={c === factory ? t('garage.color.factory') : c}
          onClick={() => onChange(c)}
        />
      ))}
      <label className={`garage__swatch garage__swatch--custom ${custom ? 'is-on' : ''}`} title={t('garage.color.custom')} style={custom ? { background: value } : undefined}>
        <input type="color" value={value} aria-label={t('garage.color.custom')} onChange={(e) => onChange(e.currentTarget.value)} />
        <Pipette size={13} aria-hidden />
      </label>
    </div>
  )
}
