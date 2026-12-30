// Menú impreso del local, para cargarlo de una vez desde Admin → Menú.
// Cada nombre tiene que ser único: el pedido agrupa los platos por nombre.
// Las categorías con "Bebidas" o "Batidos" salen en la pantalla de bebidas; las
// demás, en cocina.

const PROTEINAS = ['res', 'pollo', 'mexicana']
const conProteina = (nombre, precio, descripcion) =>
  PROTEINAS.map((p) => [`${nombre} (${p})`, precio, descripcion])

const POR_CATEGORIA = {
  Empanadas: [
    ['Empanada de papa', 1250],
    ['Empanada de frijol', 1250],
    ['Empanada de carne', 1350],
    ['Empanada de pinto', 1350],
    ['Empanada de queso', 1350],
    ['Empanada pizzera', 1350],
    ['Empanada de chicharrón', 1350],
    ['Empanada de carne mexicana', 1350],
  ],
  'Empanadas a tu gusto': [
    ['Empanada especial', 2000],
    ['Empanada arreglada', 1600],
    ['Empanada dos sabores', 1600],
    ['Empanada especial 2 sabores', 2350],
    ['Empanada dos sabores arreglada', 1950],
  ],
  Papas: [
    ['Cheesepapas', 2750],
    ['Salchipapas', 1500],
    ['Papas grandes', 1800],
    ['Papas pequeñas', 900],
    ['Papas arregladas', 2900],
  ],
  Rapiditas: [
    ['Yuca', 1300],
    ['Taco', 1600],
    ['Nachos', 2900],
    ['Carnosa', 1500],
    ['Enyucado', 1500],
    ['Doraditas', 1000],
    ['Taco jumbo', 1600],
    ['Aros de cebolla', 1750],
    ['Dados de queso', 1500],
    ['Ensalada sencilla', 1000],
    ['Canasta arreglada', 2200],
    ['Ensalada con carne', 1900],
    ['Enyucado arreglado', 1750],
  ],
  Alitas: [
    ['Alitas empanizadas', 900],
    ['Combo alitas', 3500, '3 alitas y papas'],
    ['Orden alitas', 2800, '2 alitas y papas'],
  ],
  'Con pan': [
    ['Panini carne y queso', 2200],
    ['Sandwich res', 2200],
    ['Sandwich mexicano', 2200],
    ['Sandwich pollo', 2200],
    ['Sandwich jamón y queso', 2000],
    ['Sandwich de salchichón', 2000],
  ],
  Hamburguesas: [
    ['Hamburguesa y papas', 2250],
    ['Hamburguesa de pollo y papas', 2500],
    ['Hamburguesa doble de res y papas', 3500],
    ['Hamburguesa doble de pollo y papas', 3850],
  ],
  'Con plátano': [
    ...conProteina('Patacones arreglados', 2900, 'Proteína, frijoles, lechuga, pico de gallo y salsas'),
    ...conProteina('Chalupa de patacón', 2200, 'Proteína, frijoles, lechuga, pico de gallo y salsas'),
    ...conProteina('Sandwich de patacón', 2500, 'Proteína, frijoles, jamón, queso, tomate, lechuga y salsas'),
    ['Plátano maduro con queso', 2000],
  ],
  'Platos fuertes': [
    ['Dedos de pescado', 3000, '7 dedos de pescado, papas y ensalada'],
    ...conProteina('Quesadilla con papas en gajo', 3200),
    ...conProteina('Burrito con papas', 3250),
    ['Chifrijo', 3200],
    ['Queso pinto', 2800, 'Costra de queso, salchichón, plátano maduro, huevo y pinto'],
    ['Pinto', 2500, 'Pinto, salchichón, plátano maduro, huevo, pan y natilla'],
  ],
  Costilla: [
    ['Kilo de costilla con tortillas', 8000, 'Costilla y tortillas'],
    ['Kilo de costilla con yuca', 10000, 'Costilla, yuca, tortillas y chilera'],
    ['Medio kilo de costilla con tortillas', 4500, 'Costilla y tortillas'],
    ['Medio kilo de costilla con yuca', 5000, 'Costilla, yuca, tortillas y chilera'],
    ['Boca de costilla con yuca', 3750, 'Costilla, tortillas y ensalada'],
  ],
  Chicharrón: [
    ['Boca de chicharrón', 3750, 'Chicharrón, papas y ensalada'],
    ['Medio kilo de chicharrón', 4500, 'Chicharrón, tortilla y chilera'],
    ['Kilo de chicharrón', 8000, 'Chicharrón, tortilla y chilera'],
  ],
  Combos: [
    ['Combo #1 hot dogs', 2000, '2 hot dogs y 1 Big Cola', '1 Big Cola'],
    ['Combo #2 hot dogs', 2600, '2 hot dogs, 2 Big Cola y papas', '2 Big Cola'],
    ['Combo #1 hamburguesas', 6000, '2 hamburguesas (res o pollo), papas y gaseosa 1.5 L', 'Gaseosa 1.5 L'],
    ['Combo #2 hamburguesas', 11000, '4 hamburguesas (res o pollo), papas y gaseosa retornable', 'Gaseosa retornable'],
    ['Combo hamburguesas y tacos', 15500, '4 hamburguesas (res o pollo), 4 tacos y gaseosa retornable', 'Gaseosa retornable'],
    ['Surtido de la casa', 14000, 'Salchichón, doraditas, dedos de pescado, chicharrón, tacos, alitas, papas, yuca, salsas, pico de gallo y chilera'],
  ],
  Adicionales: [
    ['Adicional pico de gallo', 400],
    ['Adicional queso frito', 600],
    ['Adicional huevo', 300],
    ['Adicional plátano maduro', 250],
    ['Adicional taza de salsa', 1350],
    ['Adicional salchichón', 500],
    ['Adicional ensalada de repollo', 400],
  ],
  'Bebidas naturales': [
    ['Fresco de cas', 800],
    ['Fresco de frutas', 1000],
    ['Horchata', 1000],
    ['Fresco de mora', 800],
    ['Crema de fresa', 1000],
    ['Crema de vainilla', 1000],
    ['Naranja zanahoria', 800],
    ['Jugo de naranja', 1000],
    ['Fresco de piña', 1000],
    ['Fresco de mango', 800],
    ['Fresco de chicle', 1000],
  ],
  'Bebidas calientes': [
    ['Café negro', 600],
    ['Café con leche', 700],
    ['Chocolate', 900],
    ['Aguadulce en leche', 900],
    ['Aguadulce en agua', 600],
  ],
  Batidos: [
    ['Batido de fresa', 1800],
    ['Batido de mora', 1800],
    ['Frozen capuchino', 1800],
    ['Batido de oreo', 1800],
    ['Frozen chocolate', 1800],
  ],
}

export const CATEGORIAS_INICIALES = Object.keys(POR_CATEGORIA)

export const MENU_INICIAL = Object.entries(POR_CATEGORIA).flatMap(([categoria, platos]) =>
  platos.map(([nombre, precio, descripcion = null, incluyeBebida = null]) => ({
    nombre, categoria, precio, descripcion, incluyeBebida, subcategoria: null, imagenUrl: null, disponible: true, receta: [],
  }))
).map((plato, orden) => ({ ...plato, orden }))
