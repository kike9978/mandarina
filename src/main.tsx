import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.tsx'
import { AppStateProvider } from './state/AppState'
import { DebugDrawer } from './components/DebugDrawer'
import { ReviewReminders } from './components/ReviewReminders'
import { UpdateBanner } from './components/UpdateBanner'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AppStateProvider>
        <App />
        <DebugDrawer />
        <ReviewReminders />
        <UpdateBanner />
      </AppStateProvider>
    </BrowserRouter>
  </StrictMode>,
)
