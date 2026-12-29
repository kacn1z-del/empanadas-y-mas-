import { signInWithEmailAndPassword } from 'firebase/auth'
import { auth } from '../firebase'
import { correoDeStaff } from '../negocio'

// El teclado del celular suele dejar un espacio al final. Se prueba la
// contraseña tal cual y, si no coincide, sin esos espacios.
export async function entrarConUsuario(usuario, password) {
  const correo = correoDeStaff(usuario)
  try {
    return await signInWithEmailAndPassword(auth, correo, password)
  } catch (err) {
    const limpia = password.trim()
    const noCoincide = ['auth/invalid-credential', 'auth/wrong-password'].includes(err.code)
    if (!noCoincide || limpia === password) throw err
    return signInWithEmailAndPassword(auth, correo, limpia)
  }
}
