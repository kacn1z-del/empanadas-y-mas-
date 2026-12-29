import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import { configurado } from './firebase'
import { NOMBRE } from './negocio'
import './index.css'
import './App.css'

function FaltaFirebase() {
  return (
    <div className="login-screen">
      <div className="login-screen__card">
        <h1 className="login-screen__title">{NOMBRE}</h1>
        <p className="login-screen__subtitle">
          Falta conectar la base de datos. Los pasos están en el archivo README.md del proyecto.
        </p>
      </div>
    </div>
  )
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>{configurado ? <App /> : <FaltaFirebase />}</React.StrictMode>
)

// Necesario para poder instalar la página como app.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('/sw.js').catch((err) => console.error('Service worker:', err))
}
