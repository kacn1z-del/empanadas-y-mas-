// Orden de los platos dentro de una categoría: el del menú impreso ("orden") y,
// los agregados a mano, después y por nombre.
export function compararPlatos(a, b) {
  const orden = (a.orden ?? Infinity) - (b.orden ?? Infinity)
  return orden && !Number.isNaN(orden) ? orden : (a.nombre || '').localeCompare(b.nombre || '')
}
