import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { Analytics } from '@vercel/analytics/react'
import { Capacitor } from '@capacitor/core'
import App from './App.jsx'
import { AuthProvider } from './contexts/AuthContext.jsx'
import '@fontsource/dm-serif-display/400.css'
import '@fontsource-variable/inter'
import './index.css'
import { UiProvider } from './components/ui.jsx'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <AuthProvider>
        <UiProvider>
          <App />
        </UiProvider>
      </AuthProvider>
      {/* Native iOS build has no /_vercel/insights endpoint */}
      {!Capacitor.isNativePlatform() && <Analytics />}
    </BrowserRouter>
  </React.StrictMode>
)
