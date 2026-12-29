import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.jsx'
import PinGate from './components/PinGate.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <PinGate>
        {({ lock }) => <App lockApp={lock} />}
      </PinGate>
    </BrowserRouter>
  </StrictMode>,
)
