# Donde Armando · Empanadas y algo más

Sistema del local en una sola página:

| Quién | Dónde entra | Qué ve |
|---|---|---|
| Administrador / Invitado | `/` | Pedidos, salón, caja, menú, inventario, equipo |
| Cocina | `/` | Solo la comida pendiente |
| Bebidas | `/` | Solo las bebidas pendientes |
| Meseros | `/meseros/` | Mesas, toma de pedidos y cobro |

Cocina y bebidas entran por la misma dirección que el admin: el sistema abre la pantalla según el rol de la cuenta.

## Ponerlo a funcionar

1. **Firebase**: en console.firebase.google.com, crear un proyecto **nuevo** (no usar el de otro negocio).
   - *Authentication* → activar **Correo electrónico/contraseña**.
   - *Firestore Database* → crear la base en modo producción.
   - *Firestore → Reglas* → pegar el contenido de `firestore.rules` y publicar.
   - *Configuración del proyecto → Tus apps → Web* → copiar los datos a `src/firebase-config.js`.
     Si la base no se llama `(default)`, cambiar también `DATABASE_ID`.
2. **Primer administrador**:
   - *Authentication → Agregar usuario*: correo `TU-USUARIO@staff.empanadasymas.local` y una contraseña. Copiar el UID.
   - *Firestore* → colección `staff`, documento con ese UID como ID, y los campos de texto `nombre` y `rol` = `admin`.
   - Se entra escribiendo solo `TU-USUARIO`.
3. **Vercel**: importar el repositorio y agregar la variable `FIREBASE_SERVICE_ACCOUNT_JSON`
   (Firebase → Configuración → Cuentas de servicio → Generar clave privada; se pega el JSON completo).
   Esa clave es secreta: nunca va en el código.
4. Desde **Equipo**, crear las cuentas de meseros, cocina y bebidas.
5. Desde **Menú**, cargar los platos.

## Cosas que se cambian fácil

`src/negocio.js`: nombre, mesas del salón, cupos de llevar/express y fotos (Cloudinary).

Un plato sale en Bebidas si su **categoría** tiene una palabra como bebida, refresco, batido, café o jugo
(`src/lib/categoriasBebida.js`). Todo lo demás va a Cocina.

Si el plato tiene **receta**, los ingredientes se descuentan del inventario al enviarlo a cocina desde Meseros.
Los pedidos telefónicos los descuentan al entregarse o cobrarse.

## No incluido

- Factura electrónica de Hacienda: necesita la cédula, el certificado y los datos de este negocio.
- Página para clientes y tarjeta de cliente frecuente.
