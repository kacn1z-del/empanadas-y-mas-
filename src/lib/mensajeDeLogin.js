export function mensajeDeLogin(err) {
  switch (err.code) {
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-email':
      return 'El usuario o la contraseña no coinciden.'
    case 'auth/too-many-requests':
      return 'Demasiados intentos. Esperá unos minutos y probá de nuevo.'
    case 'auth/network-request-failed':
      return 'No hay conexión. Revisá el internet y probá de nuevo.'
    default:
      return `No se pudo entrar: ${err.message}`
  }
}
