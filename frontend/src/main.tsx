import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import AuthGate from './components/AuthGate.tsx'
import { getAccessToken, handleRedirect } from './api'

const signInError = await handleRedirect()
const isSignedIn = !!(await getAccessToken())

const root = document.getElementById('root')
if (!root) throw new Error('Missing #root element')

createRoot(root).render(
  <StrictMode>
    <AuthGate isSignedIn={isSignedIn} signInError={signInError}>
      <App />
    </AuthGate>
  </StrictMode>,
)
