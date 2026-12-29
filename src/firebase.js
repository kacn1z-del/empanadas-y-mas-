import { initializeApp } from 'firebase/app'
import { connectFirestoreEmulator, initializeFirestore, persistentLocalCache, persistentSingleTabManager } from 'firebase/firestore'
import { getDatabase } from 'firebase/database'
import { connectAuthEmulator, getAuth } from 'firebase/auth'
import { DATABASE_ID, firebaseConfig } from './firebase-config'

// Con VITE_EMULADOR=1 se usa el emulador local de Firebase (para pruebas).
const EMULADOR = import.meta.env.VITE_EMULADOR === '1'
const config = EMULADOR ? { apiKey: 'demo', projectId: 'demo-empanadas', appId: 'demo' } : firebaseConfig

export const configurado = Boolean(config.apiKey && config.projectId)

export let db = null
export let auth = null
// Opcional: solo si el proyecto tiene Realtime Database (ubicación de repartidores).
export let realtimeDB = null

if (configurado) {
  const app = initializeApp(config)
  // Caché persistente: sin internet se siguen viendo los pedidos y los cambios
  // quedan en cola hasta que vuelva la señal. El long polling automático evita
  // que la conexión en vivo se quede colgada con mala señal.
  // Una pestaña por conexión: en el modo de varias pestañas, una sola pide los
  // datos de todas, y si tiene otra cuenta abierta (o ninguna) Firestore rechaza
  // la lectura. Con dos pestañas, la segunda trabaja sin copia en el dispositivo.
  db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentSingleTabManager() }),
    experimentalAutoDetectLongPolling: true,
  }, DATABASE_ID)
  auth = getAuth(app)
  if (config.databaseURL) realtimeDB = getDatabase(app)
  if (EMULADOR) {
    connectFirestoreEmulator(db, '127.0.0.1', 8080)
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  }
}

// Firestore no resuelve las escrituras mientras no hay conexión, aunque el dato
// ya quedó guardado en el dispositivo. Sin conexión no se espera la promesa,
// para que la pantalla no se quede pegada.
export async function writeAndContinue(promise) {
  if (navigator.onLine) {
    await promise
    return { queued: false }
  }
  promise.catch(() => {})
  return { queued: true }
}
