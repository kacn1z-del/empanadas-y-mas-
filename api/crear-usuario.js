// POST { usuario, nombre, password, rol } — crea una cuenta del equipo.
import { soloAdmin } from '../lib/admin.js'
import { ROLES, correoDeStaff } from '../src/negocio.js'

export default soloAdmin(async ({ req, res, auth, db }) => {
  const { usuario, nombre, rol } = req.body || {}
  // Sin espacios a los lados: los agrega el teclado del celular sin que se note.
  const password = String(req.body?.password || '').trim()
  if (!usuario || !nombre || !password || !rol) {
    return res.status(400).json({ error: 'Faltan datos (usuario, nombre, contraseña y rol)' })
  }
  if (!Object.hasOwn(ROLES, rol)) return res.status(400).json({ error: 'Ese rol no existe' })
  if (password.length < 6) {
    return res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres' })
  }

  const email = correoDeStaff(usuario)
  let uid
  try {
    ;({ uid } = await auth.createUser({ email, password, displayName: nombre }))
  } catch (err) {
    if (err.code !== 'auth/email-already-exists') throw err
    // La cuenta ya está en Firebase. Si le falta la ficha (se creó desde la
    // consola, por ejemplo) se completa; si ya la tiene, no se toca.
    uid = (await auth.getUserByEmail(email)).uid
    if ((await db.doc(`staff/${uid}`).get()).exists) throw err
    await auth.updateUser(uid, { password, displayName: nombre })
  }
  await db.doc(`staff/${uid}`).set({ nombre, email, rol, createdAt: new Date().toISOString() })
  return res.status(200).json({ ok: true, uid, email })
})
