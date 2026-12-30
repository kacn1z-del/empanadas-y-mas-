import { useEffect, useState } from 'react'
import { collection, onSnapshot } from 'firebase/firestore'
import { db } from './firebase'
import { useAuth } from './hooks/useAuth'
import useNewOrderSound from './hooks/useNewOrderSound'
import LoginScreen from './components/LoginScreen'
import Sidebar from './components/Sidebar'
import TopBar from './components/TopBar'
import MetricCard from './components/MetricCard'
import OrdersTable from './components/OrdersTable'
import RestaurantsPanel from './components/RestaurantsPanel'
import RidersPanel from './components/RidersPanel'
import UsersPanel from './components/UsersPanel'
import CargarMenuPanel from './components/CargarMenuPanel'
import MenuImportPanel from './components/MenuImportPanel'
import CategoryOrderEditor from './components/CategoryOrderEditor'
import MenuEditor from './components/MenuEditor'
import InventoryPanel from './components/InventoryPanel'
import LowStockBanner from './components/LowStockBanner'
import FloorPlanPanel from './components/FloorPlanPanel'
import CashClosingPanel from './components/CashClosingPanel'
import TopProductsChart from './components/TopProductsChart'
import PhoneOrderPanel from './components/PhoneOrderPanel'
import StaffPanel from './components/StaffPanel'
import CocinaView from './components/CocinaView'
import BebidasView from './components/BebidasView'
import InstallPrompt from './components/InstallPrompt'
import { NOMBRE_CORTO, ROLES } from './negocio'
import './App.css'

const NOMBRE_APP = `${NOMBRE_CORTO} Admin`

// Las reglas de Firestore exigen sesión: se escucha recién cuando hay rol.
function useCollectionCount(name, enabled) {
  const [count, setCount] = useState(null)
  useEffect(() => {
    if (!enabled) return
    const unsub = onSnapshot(
      collection(db, name),
      (snapshot) => setCount(snapshot.size),
      () => setCount(null)
    )
    return () => unsub()
  }, [name, enabled])
  return count
}

export default function App() {
  const { user, role, nombre, loading, errorPerfil, isAdmin, isCocina, isBebidas, logout } = useAuth()
  const [section, setSection] = useState('resumen')
  const [firestoreConnected, setFirestoreConnected] = useState(true)
  const [browserOnline, setBrowserOnline] = useState(navigator.onLine)
  const [showPhoneOrder, setShowPhoneOrder] = useState(false)

  useNewOrderSound(!!user && !!role && role !== 'mesero')

  useEffect(() => {
    const goOnline = () => setBrowserOnline(true)
    const goOffline = () => setBrowserOnline(false)
    window.addEventListener('online', goOnline)
    window.addEventListener('offline', goOffline)
    return () => {
      window.removeEventListener('online', goOnline)
      window.removeEventListener('offline', goOffline)
    }
  }, [])

  const connected = browserOnline && firestoreConnected

  const enPanel = role === 'admin' || role === 'invitado'
  const ordersCount = useCollectionCount('orders', enPanel)
  const restaurantsCount = useCollectionCount('restaurants', enPanel)
  const usersCount = useCollectionCount('users', enPanel)

  if (loading) {
    return <div className="login-screen"><p style={{ color: '#fbf4ea' }}>Cargando…</p></div>
  }

  // Un rol mal escrito ("Admin", "admin " con espacio) no tiene permisos en las
  // reglas: se avisa acá en vez de abrir un panel vacío.
  if (user && !Object.hasOwn(ROLES, role ?? '')) {
    return (
      <div className="login-screen">
        <div className="login-screen__card">
          <h1 className="login-screen__title">Cuenta sin permiso</h1>
          <p className="login-screen__subtitle">
            {role
              ? `El rol de esta cuenta está guardado como "${role}" y no es válido. Tiene que ser: ${Object.keys(ROLES).join(', ')}, en minúscula y sin espacios.`
              : `La cuenta ${user.email} existe, pero no tiene ficha en Equipo. Un administrador tiene que crearla ahí con el mismo usuario.`}
          </p>
          <button className="btn-primary" onClick={logout}>Salir</button>
        </div>
      </div>
    )
  }

  if (!user) {
    return (
      <>
        <InstallPrompt appName={NOMBRE_APP} />
        <LoginScreen aviso={errorPerfil} />
      </>
    )
  }

  if (role === 'mesero') {
    window.location.replace('/meseros/')
    return null
  }

  if (isCocina) {
    return (
      <>
        <InstallPrompt appName={NOMBRE_APP} />
        <CocinaView nombre={nombre} onLogout={logout} />
      </>
    )
  }

  if (isBebidas) {
    return (
      <>
        <InstallPrompt appName={NOMBRE_APP} />
        <BebidasView nombre={nombre} onLogout={logout} />
      </>
    )
  }

  const activeSection = section === 'equipo' && !isAdmin ? 'resumen' : section

  return (
    <div className="app-shell">
      <InstallPrompt appName={NOMBRE_APP} />
      <div className="canopy canopy--one" aria-hidden="true" />
      <div className="canopy canopy--two" aria-hidden="true" />

      <Sidebar
        active={activeSection}
        onNavigate={setSection}
        isAdmin={isAdmin}
        nombre={nombre}
        onLogout={logout}
      />

      <div className="app-main">
        <TopBar section={activeSection} connected={connected} nombre={nombre} onLogout={logout} />

        <LowStockBanner />

        <main className="app-content">
          {activeSection === 'resumen' && (
            <>
              <div className="metrics-grid">
                <MetricCard
                  label="Pedidos totales"
                  value={ordersCount ?? '—'}
                  hint="Desde que abrió el sistema"
                />
                <MetricCard
                  label="Restaurantes"
                  value={restaurantsCount ?? '—'}
                  hint="Locales registrados"
                  tone="mint"
                />
                <MetricCard
                  label="Usuarios"
                  value={usersCount ?? '—'}
                  hint="Clientes registrados"
                  tone="amber"
                />
              </div>

              <section className="section-block">
                <h2 className="section-block__title">Pedidos recientes</h2>
                <OrdersTable onConnectionChange={setFirestoreConnected} isAdmin={isAdmin} />
              </section>
            </>
          )}

          {activeSection === 'salon' && (
            <section className="section-block">
              <h2 className="section-block__title">Distribución del salón</h2>
              <FloorPlanPanel />
            </section>
          )}

          {activeSection === 'pedidos' && (
            <section className="section-block">
              <div className="section-block__head">
                <h2 className="section-block__title">Todos los pedidos</h2>
                <button className="btn-primary" onClick={() => setShowPhoneOrder((v) => !v)}>
                  {showPhoneOrder ? 'Cancelar' : '+ Pedido telefónico'}
                </button>
              </div>
              {showPhoneOrder && (
                <PhoneOrderPanel
                  onCreated={() => setShowPhoneOrder(false)}
                  onCancel={() => setShowPhoneOrder(false)}
                />
              )}
              <OrdersTable onConnectionChange={setFirestoreConnected} isAdmin={isAdmin} />
            </section>
          )}

          {activeSection === 'caja' && (
            <section className="section-block">
              <h2 className="section-block__title">Cierre de caja y estadísticas</h2>
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(400px, 100%), 1fr))',
                gap: '24px',
                marginTop: '16px'
              }}>
                <CashClosingPanel />
                <TopProductsChart />
              </div>
            </section>
          )}

          {activeSection === 'restaurantes' && (
            <section className="section-block">
              <h2 className="section-block__title">Restaurantes registrados</h2>
              <RestaurantsPanel />
            </section>
          )}

          {activeSection === 'repartidores' && (
            <section className="section-block">
              <h2 className="section-block__title">Repartidores en línea</h2>
              <RidersPanel />
            </section>
          )}

          {activeSection === 'usuarios' && (
            <section className="section-block">
              <h2 className="section-block__title">Usuarios registrados</h2>
              <UsersPanel />
            </section>
          )}

          {activeSection === 'menu' && (
            <section className="section-block">
              <h2 className="section-block__title">Administrar menú</h2>
              {!isAdmin && (
                <p className="readonly-banner">
                  Modo solo lectura — pedile a un administrador que haga cambios en el menú.
                </p>
              )}
              {isAdmin && <CargarMenuPanel />}
              {isAdmin && <MenuImportPanel />}
              {isAdmin && <div style={{ height: '20px' }} />}
              {isAdmin && <CategoryOrderEditor />}
              {isAdmin && <div style={{ height: '20px' }} />}
              <MenuEditor isAdmin={isAdmin} />
            </section>
          )}

          {activeSection === 'inventario' && (
            <section className="section-block">
              <h2 className="section-block__title">Inventario de productos</h2>
              {!isAdmin && (
                <p className="readonly-banner">
                  Modo solo lectura — pedile a un administrador que haga cambios en el inventario.
                </p>
              )}
              <InventoryPanel isAdmin={isAdmin} />
            </section>
          )}

          {activeSection === 'equipo' && isAdmin && (
            <section className="section-block">
              <h2 className="section-block__title">Usuarios del equipo</h2>
              <StaffPanel />
            </section>
          )}
        </main>
      </div>
    </div>
  )
}
