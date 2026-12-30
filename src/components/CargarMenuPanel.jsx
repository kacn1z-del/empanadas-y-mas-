import { useEffect, useState } from 'react'
import { collection, doc, getDoc, getDocs, onSnapshot, writeBatch } from 'firebase/firestore'
import { db } from '../firebase'
import { CATEGORIAS_INICIALES, MENU_INICIAL } from '../data/menuInicial'
import { normalizarTexto } from '../lib/categoriasBebida'

const faltantes = (snap) => {
  const existentes = new Set(snap.docs.map((d) => normalizarTexto(d.data().nombre)))
  return MENU_INICIAL.filter((p) => !existentes.has(normalizarTexto(p.nombre)))
}

// Carga el menú impreso de una vez. Solo agrega lo que falta: nunca cambia un
// plato que ya existe, así que no pisa precios corregidos a mano.
export default function CargarMenuPanel() {
  const [pendientes, setPendientes] = useState(null)
  const [cargando, setCargando] = useState(false)
  const [mensaje, setMensaje] = useState(null)

  useEffect(
    () => onSnapshot(collection(db, 'Menu'), (snap) => setPendientes(faltantes(snap).length), (err) => setMensaje(err.message)),
    []
  )

  const cargar = async () => {
    if (!window.confirm(`¿Agregar ${pendientes} platos al menú?`)) return
    setCargando(true)
    setMensaje(null)
    try {
      const platos = faltantes(await getDocs(collection(db, 'Menu')))
      const ordenRef = doc(db, 'Config', 'categoryOrder')
      const batch = writeBatch(db)
      platos.forEach((p) => batch.set(doc(collection(db, 'Menu')), p))
      // El orden de las categorías se pone igual al impreso, si nadie lo ha elegido.
      if (!(await getDoc(ordenRef)).exists()) batch.set(ordenRef, { orden: CATEGORIAS_INICIALES })
      await batch.commit()
      setMensaje(`Listo: se agregaron ${platos.length} platos.`)
    } catch (err) {
      setMensaje('No se pudo cargar el menú: ' + err.message)
    } finally {
      setCargando(false)
    }
  }

  if (!pendientes && !mensaje) return null

  return (
    <div className="panel import-panel" style={{ marginBottom: '20px' }}>
      <div className="import-panel__body">
        <h3>Menú del local</h3>
        {mensaje && <p>{mensaje}</p>}
        {pendientes > 0 && (
          <>
            <p>
              Hay {pendientes} platos del menú impreso que todavía no están en el sistema. Los que ya existen no se
              cambian.
            </p>
            <div className="import-panel__actions">
              <button className="btn-primary" onClick={cargar} disabled={cargando}>
                {cargando ? 'Cargando…' : `Cargar menú (${pendientes} platos)`}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
