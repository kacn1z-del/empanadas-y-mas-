import { MENU_INICIAL } from '../data/menuInicial'
import { normalizarTexto } from './categoriasBebida'

const DEL_MENU = new Map(MENU_INICIAL.filter((p) => p.incluyeBebida).map((p) => [normalizarTexto(p.nombre), p.incluyeBebida]))

// Bebida que trae un plato de cocina (ej. la gaseosa de un combo). Se edita en
// Admin → Menú; los platos cargados antes de que existiera el campo usan la del
// menú impreso.
export function bebidaIncluida(plato) {
  if (plato.incluyeBebida !== undefined) return plato.incluyeBebida || null
  return DEL_MENU.get(normalizarTexto(plato.nombre)) || null
}
