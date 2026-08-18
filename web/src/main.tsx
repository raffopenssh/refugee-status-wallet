import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { registerSW } from './offline.ts'
import { scrubUrl } from './link.ts'

// Read-and-forget the credentials in the URL before anything else runs (link.ts
// captured them at import time). Doing it here, not in a component, means the
// address bar is clean before the first paint -- so a screenshot, a shoulder, the
// browser's history and the service worker's cache never see a rejoin key or a
// share code, and a reload cannot re-send one.
scrubUrl()

registerSW()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
