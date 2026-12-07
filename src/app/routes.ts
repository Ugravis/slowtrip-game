/** The site's pages, served by one React app: the game at the root, the blueprints, the home page and the 3D asset debug pages beside it. */
const BASE = import.meta.env.BASE_URL

export const GAME_PATH = BASE
export const BLUEPRINTS_PATH = `${BASE}blueprints`
export const HOME_PATH = `${BASE}home`
/** Dev pages checking the 3D assets: the parts kit, and which palette key each face reads. */
export const ASSETS_DEBUG_PATH = `${BASE}debug/3d-assets`
export const PARTS_PATH = `${ASSETS_DEBUG_PATH}/parts`
export const PAINT_PATH = `${ASSETS_DEBUG_PATH}/paint`

export type Route = 'game' | 'blueprints' | 'home' | 'parts' | 'paint'

const ROUTES: Record<string, Route> = { [BLUEPRINTS_PATH]: 'blueprints', [HOME_PATH]: 'home', [PARTS_PATH]: 'parts', [PAINT_PATH]: 'paint' }

/** The page for a location's path; a trailing slash is ignored, anything unknown is the game. */
export const routeOf = (path: string): Route => {
  const page = path.replace(/\/+$/, '')
  return ROUTES[page] ?? 'game'
}
