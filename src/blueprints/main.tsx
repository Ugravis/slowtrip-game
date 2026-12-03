import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@/state/themeStorage'
import { BlueprintsPage } from '@/ui/blueprints/BlueprintsPage'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BlueprintsPage />
  </StrictMode>,
)
