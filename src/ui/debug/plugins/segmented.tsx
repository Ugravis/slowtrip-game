import { Components, createPlugin, useInputContext } from 'leva/plugin'

/** `selected`, not `value`: leva hands only `input.value` to custom plugins that have one. */
interface SegmentedInput {
  selected: string
  options: string[]
}
interface SegmentedSettings {
  options: string[]
}

type LevaComponent = React.ComponentType<React.PropsWithChildren<{ input?: boolean }>>
const Row = Components.Row as LevaComponent
const Label = Components.Label as LevaComponent

/** Row of buttons where the selected one is highlighted with the accent color. */
const Segmented = () => {
  const { label, value, settings, onUpdate } = useInputContext<{ value: string; settings: SegmentedSettings }>()
  return (
    <Row input>
      <Label>{label}</Label>
      <div style={{ display: 'flex', gap: 4 }}>
        {settings.options.map((option) => {
          const active = option === value
          return (
            <button
              key={option}
              type="button"
              onClick={() => onUpdate(option)}
              style={{
                // Sized by its text, never wrapped: "Test lab" stays on one line.
                flex: '1 1 auto',
                padding: '0 4px',
                whiteSpace: 'nowrap',
                height: 'var(--leva-sizes-rowHeight)',
                border: 'none',
                borderRadius: 'var(--leva-radii-sm)',
                cursor: 'pointer',
                font: 'inherit',
                color: active ? 'var(--leva-colors-highlight3)' : 'var(--leva-colors-highlight2)',
                background: active ? 'var(--leva-colors-accent2)' : 'var(--leva-colors-elevation3)',
              }}
            >
              {option}
            </button>
          )
        })}
      </div>
    </Row>
  )
}

export const segmented = createPlugin<SegmentedInput, string, SegmentedSettings>({
  normalize: ({ selected, options }: SegmentedInput) => ({ value: selected, settings: { options } }),
  component: Segmented,
})
