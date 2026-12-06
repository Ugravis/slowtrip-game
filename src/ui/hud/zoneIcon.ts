/** Touch icon of the action button for a zone prompt; the pump's by default. */
export const zoneIcon = (prompt: string | null): string =>
  prompt === 'openCargo' || prompt === 'closeCargo' ? '📦' : prompt === 'openGarage' ? '🔧' : '⛽'

/** Touch icon of what E does on foot (see `FootTarget`): a door, a fixture, the wheel. */
export const footIcon = (kind: 'door' | 'switch' | 'fixture' | 'convert' | 'helm' | 'bodyDoor'): string =>
  kind === 'door' || kind === 'fixture' || kind === 'bodyDoor' ? '🚪' : kind === 'switch' ? '💡' : kind === 'convert' ? '🛏️' : '🛞'
