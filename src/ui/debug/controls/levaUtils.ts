/** Leva calls onChange on mount too; we only react to real edits. */
export interface LevaChangeContext {
  initial: boolean
  /** The edit came from the panel, not from a `set` call. */
  fromPanel: boolean
}

export const onEdit =
  <T>(apply: (value: T) => void) =>
  (value: T, _path: string, context: LevaChangeContext): void => {
    if (!context.initial) apply(value)
  }

/** Like `onEdit`, for inputs the game also writes back (see `useVehicleControls`): only the panel's own edits apply. */
export const onPanelEdit =
  <T>(apply: (value: T) => void) =>
  (value: T, _path: string, context: LevaChangeContext): void => {
    if (!context.initial && context.fromPanel) apply(value)
  }
