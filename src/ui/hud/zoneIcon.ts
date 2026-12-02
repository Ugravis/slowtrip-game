/** Touch icon of the action button for a zone prompt; the pump's by default. */
export const zoneIcon = (prompt: string | null): string => (prompt === 'openCargo' || prompt === 'closeCargo' ? '📦' : '⛽')
