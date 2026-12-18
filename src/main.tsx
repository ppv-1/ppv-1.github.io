import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'
import { App } from './App.tsx'

// Dev-only hooks; this branch is removed from a production build.
if (import.meta.env.DEV) void import('./ui/dev.ts')

const root = document.getElementById('root')
if (!root) throw new Error('Missing #root element in index.html')

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
