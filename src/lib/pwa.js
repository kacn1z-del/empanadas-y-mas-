// Registra el service worker, que hace instalable la página. En la primera
// visita los archivos se bajan antes de que él esté activo, así que se guardan
// aquí: la app recién instalada también abre sin internet.
export function activarApp() {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return
  navigator.serviceWorker
    .register('/sw.js')
    .then(() => navigator.serviceWorker.ready)
    .then(async () => {
      const propios = performance
        .getEntriesByType('resource')
        .map((r) => r.name)
        .filter((u) => u.startsWith(location.origin) && !u.includes('/api/'))
      const [nombre] = (await caches.keys()).filter((k) => k.startsWith('empanadas-')).slice(-1)
      if (!nombre) return
      const cache = await caches.open(nombre)
      await Promise.all([...new Set([location.pathname, ...propios])].map((u) => cache.add(u).catch(() => {})))
    })
    .catch((err) => console.error('Service worker:', err))
}
