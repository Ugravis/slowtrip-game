/** The site's pages, served by one React app: the game at the root, the blueprints beside it. */
const BASE = import.meta.env.BASE_URL

export const GAME_PATH = BASE
export const BLUEPRINTS_PATH = `${BASE}blueprints`

export type Route = 'game' | 'blueprints'

/** The page for a location's path; a trailing slash is ignored, anything unknown is the game. */
export const routeOf = (path: string): Route => (path.replace(/\/+$/, '') === BLUEPRINTS_PATH ? 'blueprints' : 'game')
