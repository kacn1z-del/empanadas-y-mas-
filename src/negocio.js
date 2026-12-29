// Datos propios del negocio. Todo lo que cambia de un local a otro vive acá:
// el panel admin, la cocina, los meseros y las funciones de /api leen este archivo.
export const NOMBRE = 'Empanadas y algo más'
export const LOCAL = 'Donde Armando' // va encima del nombre, como en el logo
export const NOMBRE_CORTO = 'Empanadas'

// Dominio interno para las cuentas del equipo. No recibe correos: solo sirve
// para que cada quien entre con un usuario corto (ej. "maria").
export const DOMINIO_STAFF = 'staff.empanadasymas.local'

export function correoDeStaff(usuario) {
  const limpio = usuario.trim().toLowerCase()
  return limpio.includes('@') ? limpio : `${limpio}@${DOMINIO_STAFF}`
}

export const ROLES = {
  admin: 'Administrador',
  invitado: 'Invitado',
  mesero: 'Mesero',
  cocina: 'Cocina',
  bebidas: 'Bebidas',
}

// Plano del salón. Cada lista interna es un grupo de mesas que se dibuja junto.
// Para agregar o quitar mesas, solo se cambia esto.
export const LLEVAR = ['Llevar 1', 'Llevar 2', 'Llevar 3']
export const EXPRESS = ['Express 1', 'Express 2', 'Express 3']
export const PLANO = [
  { row: 'top', clusters: [['1', '2', '3', '4', '5']] },
  { row: 'mid', clusters: [['6', '7', '8', '9', '10']] },
  { row: 'bottom', clusters: [LLEVAR, EXPRESS] },
]

export function tipoDeMesa(mesa) {
  if (LLEVAR.includes(mesa)) return 'llevar'
  if (EXPRESS.includes(mesa)) return 'express'
  return 'salon'
}

export function colorDeMesa(mesa) {
  return { llevar: 'fp-item--llevar', express: 'fp-item--express', salon: 'fp-item--normal' }[tipoDeMesa(mesa)]
}

// "Mesa 4", pero "Llevar 1" (no "Mesa Llevar 1").
export function nombreDeMesa(mesa) {
  return tipoDeMesa(mesa) === 'salon' ? `Mesa ${mesa}` : mesa
}

// Fotos del menú (Cloudinary, subida "unsigned"). Mientras esté vacío, las
// fotos se agregan pegando un link.
export const CLOUDINARY = { cloudName: '', uploadPreset: '' }
