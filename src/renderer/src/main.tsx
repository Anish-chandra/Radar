import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import OverlayView from './components/OverlayView'
import RegionSelectView from './components/RegionSelectView'
import './styles.css'

const params = new URLSearchParams(window.location.search)
const mode = params.get('mode')

const root =
  mode === 'overlay' ? <OverlayView /> : mode === 'region' ? <RegionSelectView /> : <App />

createRoot(document.getElementById('root')!).render(<StrictMode>{root}</StrictMode>)
