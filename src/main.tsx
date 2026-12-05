import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { routeOf } from '@/app/routes'

// Each page in its own chunk: the blueprints never load the game's 3D engine.
const Page =
  routeOf(window.location.pathname) === 'blueprints'
    ? lazy(() => import('@/ui/blueprints/BlueprintsPage').then((m) => ({ default: m.BlueprintsPage })))
    : lazy(() => import('@/app/App').then((m) => ({ default: m.App })))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={null}>
      <Page />
    </Suspense>
  </StrictMode>,
)
