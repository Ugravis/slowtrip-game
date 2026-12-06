/** The site's pages, served by one React app: the game at the root, the blueprints, the home page and the parts kit (dev) beside it. */
const BASE = import.meta.env.BASE_URL

export const GAME_PATH = BASE
export const BLUEPRINTS_PATH = `${BASE}blueprints`
export const HOME_PATH = `${BASE}home`
export const PARTS_PATH = `${BASE}parts`

export type Route = 'game' | 'blueprints' | 'home' | 'parts'

/** The page for a location's path; a trailing slash is ignored, anything unknown is the game. */
export const routeOf = (path: string): Route => {
  const page = path.replace(/\/+$/, '')
  return page === BLUEPRINTS_PATH ? 'blueprints' : page === HOME_PATH ? 'home' : page === PARTS_PATH ? 'parts' : 'game'
}
