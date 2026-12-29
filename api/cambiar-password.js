// POST { uid, password } — cambia la contraseña de una cuenta del equipo.
import { soloAdmin } from '../lib/admin.js'

export default soloAdmin(async ({ req, res, auth }) => {
  const { uid } = req.body || {}
  const password = String(req.body?.password || '').trim()
  if (!uid || !password) return res.status(400).json({ error: 'Faltan datos (cuenta y contraseña)' })
  if (password.length < 6) {
    return res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres' })
  }
  await auth.updateUser(uid, { password })
  return res.status(200).json({ ok: true })
})
