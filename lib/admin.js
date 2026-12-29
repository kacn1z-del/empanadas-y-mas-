import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { DATABASE_ID } from '../src/firebase-config.js'

function iniciar() {
  if (getApps().length) return getApps()[0]
  if (process.env.FIRESTORE_EMULATOR_HOST) return initializeApp({ projectId: 'demo-empanadas' })
  if (!process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    throw new Error('Falta la variable FIREBASE_SERVICE_ACCOUNT_JSON en Vercel')
  }
  return initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON)) })
}

// Envuelve una función de /api: solo POST y solo para administradores.
export function soloAdmin(accion) {
  return async (req, res) => {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST')
      return res.status(405).json({ error: 'Método no permitido' })
    }
    const token = (req.headers.authorization || '').replace(/^Bearer /, '')
    if (!token) return res.status(401).json({ error: 'Falta iniciar sesión' })

    try {
      const app = iniciar()
      const auth = getAuth(app)
      const db = getFirestore(app, DATABASE_ID)

      let uid
      try {
        uid = (await auth.verifyIdToken(token)).uid
      } catch {
        return res.status(401).json({ error: 'La sesión venció. Volvé a entrar.' })
      }
      const staff = await db.doc(`staff/${uid}`).get()
      if (staff.data()?.rol !== 'admin') {
        return res.status(403).json({ error: 'Solo un administrador puede hacer esto' })
      }
      return await accion({ req, res, auth, db })
    } catch (err) {
      console.error(err)
      const error = err.code === 'auth/email-already-exists' ? 'Ya existe una cuenta con ese usuario' : err.message
      return res.status(500).json({ error })
    }
  }
}
