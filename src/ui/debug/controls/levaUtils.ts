/** Leva calls onChange on mount too; we only react to real edits. */
export interface LevaChangeContext {
  initial: boolean
}

export const onEdit =
  <T>(apply: (value: T) => void) =>
  (value: T, _path: string, context: LevaChangeContext): void => {
    if (!context.initial) apply(value)
  }
