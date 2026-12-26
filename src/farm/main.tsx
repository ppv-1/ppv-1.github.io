import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'
import { App } from './App.tsx'
import { farmAudio } from './ui/audio/index.ts'

// The DEV handle for playtests; this branch and the module are removed from a production build (FU-AC-23).
if (import.meta.env.DEV) void import('./ui/dev.ts')

const root = document.getElementById('root')
if (!root) throw new Error('Missing #root element in farm/index.html')

farmAudio.listen(window, document)

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
