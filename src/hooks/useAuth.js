import { useEffect, useState } from 'react'
import { browserLocalPersistence, onAuthStateChanged, setPersistence, signOut } from 'firebase/auth'
import { doc, onSnapshot } from 'firebase/firestore'
import { auth, db } from '../firebase'

// Lee la sesión de Firebase y, si hay alguien logueado, su rol (guardado en
// la colección "staff"):
//   'admin'    — control total.
//   'mesero'   — solo usa la página /meseros/.
//   'invitado' — cajero: ver pedidos, cobrarlos, crear pedidos
//                telefónicos y hacer cierres de caja, pero no eliminar
//                pedidos ni editar menú/inventario.
//   'cocina'   — pantalla de cocina: solo ve pedidos con comida pendiente y
//                los marca "Preparado", nada más.
//   'bebidas'  — pantalla hermana de cocina, pero para bebidas: solo ve
//                pedidos con bebida pendiente y los marca "Preparado".
export function useAuth() {
  const [user, setUser] = useState(null)
  const [role, setRole] = useState(null)
  const [nombre, setNombre] = useState(null)
  const [loading, setLoading] = useState(true)
  const [errorPerfil, setErrorPerfil] = useState(null)

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (firebaseUser) => {
      if (firebaseUser) setLoading(true)
      setUser(firebaseUser)
      if (!firebaseUser) {
        setRole(null)
        setNombre(null)
        setLoading(false)
      }
    })
    return () => unsubAuth()
  }, [])

  useEffect(() => {
    if (!user) return
    setLoading(true)
    const unsubStaff = onSnapshot(
      doc(db, 'staff', user.uid),
      { includeMetadataChanges: true },
      (snap) => {
        // Con mala señal Firestore contesta primero "no existe" desde la copia
        // local. Eso no es una respuesta: se espera la del servidor.
        if (!snap.exists() && snap.metadata.fromCache) return
        setErrorPerfil(null)
        setRole(snap.exists() ? snap.data().rol : null)
        setNombre(snap.exists() ? snap.data().nombre : null)
        setLoading(false)
      },
      (err) => {
        // Se cierra la sesión para poder entrar de nuevo con la misma cuenta.
        console.error('No se pudo leer el perfil:', err)
        setErrorPerfil('No se pudo leer tu cuenta. Entrá de nuevo.')
        setRole(null)
        signOut(auth)
      }
    )
    return () => unsubStaff()
  }, [user])

  // Las tablets de cocina y bebidas quedan con la sesión abierta aunque se cierre
  // la app. El panel admin no: se cierra solo, porque ahí está la caja.
  useEffect(() => {
    if (role !== 'cocina' && role !== 'bebidas') return
    setPersistence(auth, browserLocalPersistence).catch((err) => console.error('Sesión:', err))
  }, [role])

  return {
    user,
    role, // 'admin' | 'invitado' | 'cocina' | 'bebidas' | null (null mientras carga o si no tiene perfil de staff)
    nombre,
    loading,
    errorPerfil,
    isAdmin: role === 'admin',
    isCocina: role === 'cocina',
    isBebidas: role === 'bebidas',
    logout: () => signOut(auth),
  }
}
