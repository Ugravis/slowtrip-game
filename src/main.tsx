import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { routeOf } from '@/app/routes'

// Each page in its own chunk: the blueprints and the home page never load the game's 3D engine.
const PAGES = {
  game: () => import('@/app/App').then((m) => ({ default: m.App })),
  blueprints: () => import('@/ui/blueprints/BlueprintsPage').then((m) => ({ default: m.BlueprintsPage })),
  home: () => import('@/ui/home/HomePage').then((m) => ({ default: m.HomePage })),
  parts: () => import('@/ui/parts/PartsPage').then((m) => ({ default: m.PartsPage })),
  paint: () => import('@/ui/parts/PaintPage').then((m) => ({ default: m.PaintPage })),
}
const Page = lazy(PAGES[routeOf(window.location.pathname)])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={null}>
      <Page />
    </Suspense>
  </StrictMode>,
)
