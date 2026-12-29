import { useState } from 'react'
import { browserSessionPersistence, setPersistence, signInWithEmailAndPassword } from 'firebase/auth'
import { auth } from '../firebase'
import { LOCAL, NOMBRE, correoDeStaff } from '../negocio'
import { mensajeDeLogin } from '../lib/mensajeDeLogin'

export default function LoginScreen() {
  const [usuario, setUsuario] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!usuario.trim() || !password) return
    setLoading(true)
    setError(null)
    try {
      // La sesión del panel se cierra sola al cerrar el navegador.
      await setPersistence(auth, browserSessionPersistence)
      await signInWithEmailAndPassword(auth, correoDeStaff(usuario), password)
    } catch (err) {
      console.error('Error de login:', err.code, err.message)
      setError(mensajeDeLogin(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="login-screen">
      <div className="login-screen__card">
        <img className="login-screen__logo" src="/logo.png" alt="" />
        <p className="login-screen__local">{LOCAL}</p>
        <h1 className="login-screen__title">{NOMBRE}</h1>
        <p className="login-screen__subtitle">Panel de administración</p>
        <form onSubmit={handleSubmit} className="login-screen__form">
          <label>
            Usuario
            <input
              value={usuario}
              onChange={(e) => setUsuario(e.target.value)}
              placeholder="Tu usuario"
              autoCapitalize="none"
              autoCorrect="off"
              autoFocus
            />
          </label>
          <label>
            Contraseña
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
          </label>
          {error && <p className="login-screen__error">{error}</p>}
          <button type="submit" className="btn-primary" disabled={loading}>
            {loading ? 'Entrando…' : 'Entrar'}
          </button>
        </form>
      </div>
    </div>
  )
}
