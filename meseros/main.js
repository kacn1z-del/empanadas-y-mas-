import { onAuthStateChanged, signOut } from 'firebase/auth'
import {
  collection, deleteDoc, doc, increment, onSnapshot, query, serverTimestamp, where, writeBatch,
} from 'firebase/firestore'
import { auth, configurado, db, writeAndContinue } from '../src/firebase'
import { actualizarPedido } from '../src/lib/actualizarPedido'
import { compararPlatos } from '../src/lib/ordenPlatos'
import { entrarConUsuario } from '../src/lib/entrar'
import { mensajeDeLogin } from '../src/lib/mensajeDeLogin'
import { esCategoriaBebida, normalizarTexto as normalizeText } from '../src/lib/categoriasBebida'
import { LOCAL, NOMBRE, NOMBRE_CORTO, PLANO, colorDeMesa, nombreDeMesa, tipoDeMesa } from '../src/negocio'

const ROLES_QUE_ATIENDEN = ['mesero', 'invitado', 'admin']

// Los nombres, notas y descripciones los escribe la gente: se escapan antes de
// meterlos en el HTML para que una comilla o un "<" no rompa la pantalla.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

function updateOnlineBanner() {
  const banner = document.getElementById('offline-banner');
  if (!banner) return; banner.classList.toggle('show', !navigator.onLine);
}
window.addEventListener('online', updateOnlineBanner);
window.addEventListener('offline', updateOnlineBanner);

(function () {
  const yaInstalada = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (yaInstalada || localStorage.getItem('empanadas-meseros-install-dismissed') === '1') return;
  const banner = document.getElementById('install-banner');
  if (!banner) return;
  function mostrar(html) {
    banner.innerHTML = html + '<button class="close-btn" id="install-close">✕</button>';
    banner.classList.add('show');
    document.getElementById('install-close').onclick = () => {
      localStorage.setItem('empanadas-meseros-install-dismissed', '1');
      banner.classList.remove('show');
    };
  }
  let deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); deferredPrompt = e;
    mostrar(`<span>📲 Instalá ${NOMBRE_CORTO} Meseros en este dispositivo</span><button class="install-btn" id="install-btn">Instalar</button>`);
    document.getElementById('install-btn').onclick = async () => {
      deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt = null; banner.classList.remove('show');
    };
  });
  const esIOS = /iphone|ipad|ipod/i.test(window.navigator.userAgent);
  if (esIOS) mostrar('<span>📲 Para instalar: tocá <strong>Compartir</strong> y después <strong>"Agregar a pantalla de inicio"</strong>.</span>');
})();

if ('serviceWorker' in navigator && import.meta.env.PROD) window.addEventListener('load', () => {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
});

const fmt = (v) => `₡${Number(v ?? 0).toLocaleString('es-CR')}`;

function esItemBebida(item) {
  if (item.categoria) return esCategoriaBebida(item.categoria);
  const delMenu = state.menuItems.find((m) => m.nombre === item.nombre);
  return esCategoriaBebida(delMenu?.categoria);
}

const root = document.getElementById('app');
let state = {
  mesero: '', uid: null, screen: 'cargando', loginError: null, entrando: false,
  menuItems: [], categoryOrder: [], openOrders: [], inventario: [],
  activeMesa: null, activeOrderId: null, pedidoExistente: null, draftItems: [],
  notes: '', category: null, menuSearch: '', cartOpen: false, paying: false, paymentMethod: 'efectivo', saving: false,
  toast: null, cobroMode: 'junto', splitPersonas: [], splitPersonaSeq: 0, splitAssignments: {}, activePersonaId: null,
};

const PERSONA_COLORS = ['#d9391f', '#3f9868', '#2b6cb0', '#a83279', '#b58900', '#6b46c1', '#0f9b8e', '#c2410c'];

function setState(patch) { state = { ...state, ...patch }; render(); }
function setStateQuiet(patch) { state = { ...state, ...patch }; }

// Todo se escucha recién después de entrar: las reglas de Firestore no dejan
// leer nada sin sesión.
let unsubsDatos = [];
function suscribirDatos() {
  desuscribirDatos();
  const patch = (p) => (state.paying ? setStateQuiet : setState)(p);
  const error = (que) => (err) => console.error(`No se pudo leer ${que}:`, err);
  unsubsDatos = [
    onSnapshot(collection(db, 'Menu'), (snap) => patch({ menuItems: snap.docs.map((d) => ({ id: d.id, ...d.data() })) }), error('el menú')),
    onSnapshot(collection(db, 'inventario'), (snap) => setStateQuiet({ inventario: snap.docs.map((d) => d.id) }), error('el inventario')),
    onSnapshot(doc(db, 'Config', 'categoryOrder'), (snap) => {
      patch({ categoryOrder: snap.exists() && Array.isArray(snap.data().orden) ? snap.data().orden : [] });
    }, error('el orden de categorías')),
  ];
  suscribirOpenOrders();
}
function desuscribirDatos() {
  unsubsDatos.forEach((u) => u()); unsubsDatos = [];
  if (unsubOpenOrders) { unsubOpenOrders(); unsubOpenOrders = null; }
}

// Escucha las mesas abiertas. Se vuelve a suscribir cuando la app regresa de
// segundo plano, cuando vuelve la señal, o si el listener da error, para que
// el celular no se quede con una lista vieja o incompleta mientras el admin
// (que sí está conectado) ve las órdenes.
let unsubOpenOrders = null;
function suscribirOpenOrders() {
  if (!state.uid) return;
  if (unsubOpenOrders) { try { unsubOpenOrders(); } catch { /* ya cerrado */ } }
  unsubOpenOrders = onSnapshot(query(collection(db, 'orders'), where('mesaAbierta', '==', true)), (snap) => {
    const openOrders = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    (state.paying ? setStateQuiet : setState)({ openOrders });
  }, (err) => {
    console.error('orders listener:', err);
    setTimeout(suscribirOpenOrders, 5000);
  });
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') suscribirOpenOrders(); });
window.addEventListener('online', suscribirOpenOrders);

function findOpenOrder(mesa) { return state.openOrders.find((o) => o.mesa === mesa) || null; }
function groupedMenu(items = state.menuItems) {
  const grouped = {};
  items.forEach((it) => { const cat = it.categoria || 'Otros'; grouped[cat] = grouped[cat] || []; grouped[cat].push(it); });
  Object.values(grouped).forEach((platos) => platos.sort(compararPlatos));
  return grouped;
}
function sortCategories(categories, customOrder) {
  const priority = (customOrder || []).map(normalizeText);
  return [...categories].sort((a, b) => {
    const ia = priority.indexOf(normalizeText(a)); const ib = priority.indexOf(normalizeText(b));
    if (ia === -1 && ib === -1) return a.localeCompare(b); if (ia === -1) return 1; if (ib === -1) return -1; return ia - ib;
  });
}

function groupBySubcategoria(platos) {
  const tieneSubcategorias = platos.some((p) => p.subcategoria);
  if (!tieneSubcategorias) return [{ subcategoria: null, platos }];
  const grupos = new Map();
  platos.forEach((p) => { const key = p.subcategoria || ''; if (!grupos.has(key)) grupos.set(key, []); grupos.get(key).push(p); });
  const entries = [...grupos.entries()];
  entries.sort(([a], [b]) => {
    if (a === '' && b === '') return 0; if (a === '') return -1; if (b === '') return 1;
    return a.localeCompare(b);
  });
  return entries.map(([subcategoria, items]) => ({ subcategoria: subcategoria || null, platos: items }));
}

function filteredMenuItems() {
  const term = normalizeText(state.menuSearch);
  if (!term) return state.menuItems;
  return state.menuItems.filter((it) => normalizeText(it.nombre).includes(term) || normalizeText(it.categoria).includes(term));
}

function draftTotal() { return state.draftItems.reduce((s, i) => s + i.precio * i.qty, 0); }
function draftCount() { return state.draftItems.reduce((s, i) => s + i.qty, 0); }

function openTable(mesa) {
  const existing = findOpenOrder(mesa);
  setState({
    screen: 'order', activeMesa: mesa, activeOrderId: existing ? existing.id : null, pedidoExistente: existing || null,
    draftItems: existing ? existing.items.map((i) => ({ ...i })) : [], notes: existing ? (existing.notes || '') : '',
    category: null, menuSearch: '', paying: false, ...resetSplitState(),
  });
}

function backToTables() {
  setState({ screen: 'tables', activeMesa: null, activeOrderId: null, draftItems: [], cartOpen: false, ...resetSplitState() });
}

function addToDraft(item) {
  const items = [...state.draftItems];
  const idx = items.findIndex((i) => i.nombre === item.nombre);
  if (idx >= 0) items[idx] = { ...items[idx], qty: items[idx].qty + 1 };
  else items.push({ nombre: item.nombre, precio: item.precio, categoria: item.categoria || null, qty: 1, nota: item.nota || '' });
  setState({ draftItems: items });
}

function changeQty(nombre, delta) {
  let items = state.draftItems.map((i) => i.nombre === nombre ? { ...i, qty: i.qty + delta } : i);
  items = items.filter((i) => i.qty > 0);
  setState({ draftItems: items });
}

function setItemNota(nombre, nota) {
  const items = state.draftItems.map((i) => (i.nombre === nombre ? { ...i, nota } : i));
  setState({ draftItems: items });
}

function resetSplitState() {
  return { cobroMode: 'junto', splitPersonas: [], splitPersonaSeq: 0, splitAssignments: {}, activePersonaId: null };
}

function getAssignments(nombre, qty) {
  const arr = (state.splitAssignments[nombre] || []).slice(0, qty);
  while (arr.length < qty) arr.push(null);
  return arr;
}

function setCobroMode(mode) {
  if (mode === 'dividir' && state.splitPersonas.length === 0) {
    setState({
      cobroMode: mode,
      splitPersonas: [{ id: 1, metodo: 'efectivo' }, { id: 2, metodo: 'efectivo' }],
      splitPersonaSeq: 2,
      activePersonaId: 1,
    });
  } else {
    setState({ cobroMode: mode });
  }
}

function addPersona() {
  if (state.splitPersonas.length >= 8) { setState({ toast: 'Máximo 8 personas' }); setTimeout(() => setState({ toast: null }), 2000); return; }
  const seq = state.splitPersonaSeq + 1;
  setState({ splitPersonas: [...state.splitPersonas, { id: seq, metodo: 'efectivo' }], splitPersonaSeq: seq, activePersonaId: seq });
}

function removePersona(id) {
  if (state.splitPersonas.length <= 2) { setState({ toast: 'Se necesitan al menos 2 personas' }); setTimeout(() => setState({ toast: null }), 2000); return; }
  const newAssignments = {};
  Object.keys(state.splitAssignments).forEach((nombre) => {
    newAssignments[nombre] = state.splitAssignments[nombre].map((pid) => (pid === id ? null : pid));
  });
  const newPersonas = state.splitPersonas.filter((p) => p.id !== id);
  setState({ splitPersonas: newPersonas, splitAssignments: newAssignments, activePersonaId: state.activePersonaId === id ? newPersonas[0].id : state.activePersonaId });
}

function setPersonaMetodo(id, metodo) {
  setState({ splitPersonas: state.splitPersonas.map((p) => (p.id === id ? { ...p, metodo } : p)) });
}

function assignUnit(nombre, qty, idx) {
  const arr = getAssignments(nombre, qty);
  const active = state.activePersonaId;
  arr[idx] = arr[idx] === active ? null : active;
  setState({ splitAssignments: { ...state.splitAssignments, [nombre]: arr } });
}

function personaTotal(personaId) {
  let total = 0;
  state.draftItems.forEach((it) => {
    getAssignments(it.nombre, it.qty).forEach((pid) => { if (pid === personaId) total += it.precio; });
  });
  return total;
}

function unassignedCount() {
  let count = 0;
  state.draftItems.forEach((it) => {
    getAssignments(it.nombre, it.qty).forEach((pid) => { if (pid === null) count++; });
  });
  return count;
}

// Fecha y hora de la comanda: si la mesa ya tiene pedido guardado, usa la hora
// en que se creó; si todavía es un borrador, usa la hora actual.
function fechaHoraComanda() {
  const orden = findOpenOrder(state.activeMesa);
  const creacion = orden?.createdAt?.toDate?.() ?? (orden?.createdAt ? new Date(orden.createdAt) : null);
  const fecha = creacion && !isNaN(creacion.getTime()) ? creacion : new Date();
  return fecha.toLocaleString('es-CR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function printReceipt() {
  if (state.draftItems.length === 0) return;
  const itemsHtml = state.draftItems.map((i) => `<div class="row"><span>${i.qty} × ${esc(i.nombre)}</span><span>${fmt(i.precio * i.qty)}</span></div>`).join('');
  const html = `<!doctype html><html lang="es"><head><meta charset="UTF-8"/><title>Recibo — ${NOMBRE}</title><style>@page{size:58mm auto;margin:0;}*{box-sizing:border-box;}body{font-family:-apple-system,Arial,sans-serif;color:#000;padding:3mm 2mm;width:54mm;margin:0 auto;}.center{text-align:center;}h1{font-size:13px;margin:2px 0;}.sub{font-size:9px;margin-bottom:8px;}.meta{font-size:9px;margin:2px 0;}.items{margin:8px 0;padding:6px 0;border-top:1px dashed #000;border-bottom:1px dashed #000;}.row{display:flex;justify-content:space-between;font-size:10px;margin-bottom:3px;gap:4px;}.total{display:flex;justify-content:space-between;font-weight:700;font-size:12px;margin-bottom:3px;}.payment{font-size:9px;text-align:center;margin-top:3px;}</style></head><body><div class="center"><p class="meta"><strong>${LOCAL}</strong></p><h1>${NOMBRE}</h1></div><p class="meta center">${nombreDeMesa(state.activeMesa)} · Mesero: ${esc(state.mesero)}</p><p class="meta center">${fechaHoraComanda()}</p><div class="items">${itemsHtml}</div><div class="total"><span>Total</span><span>${fmt(draftTotal())}</span></div><p class="payment">${state.paying ? 'Pago: ' + (state.cobroMode === 'dividir' ? 'Dividido' : state.paymentMethod) : ''}</p><script>window.onload = () => { window.print(); };<\/script></body></html>`;
  const printWindow = window.open('', '_blank');
  if (!printWindow) return;
  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
}

function sincronizarRondas(rondasPrevias, draftItems) {
  const rondas = rondasPrevias.map((r) => ({ ...r, items: r.items.map((i) => ({ ...i })) }));
  const totalEnRondas = new Map();
  rondas.forEach((r) => r.items.forEach((i) => { totalEnRondas.set(i.nombre, (totalEnRondas.get(i.nombre) || 0) + i.qty); }));
  const draftPorNombre = new Map(draftItems.map((i) => [i.nombre, i]));
  const nombres = new Set([...draftPorNombre.keys(), ...totalEnRondas.keys()]);
  const itemsNuevos = [];
  const bloqueados = [];
  nombres.forEach((nombre) => {
    const deseado = draftPorNombre.get(nombre)?.qty || 0;
    const actual = totalEnRondas.get(nombre) || 0;
    const diff = deseado - actual;
    if (diff > 0) { itemsNuevos.push({ ...draftPorNombre.get(nombre), qty: diff }); return; }
    if (diff < 0) {
      let porQuitar = -diff;
      const itemReal = draftPorNombre.get(nombre) || rondas.flatMap((r) => r.items).find((i) => i.nombre === nombre) || { nombre };
      const esBebida = esItemBebida(itemReal);
      for (const r of rondas) {
        if (porQuitar <= 0) break;
        if (esBebida ? r.bebidaIniciada : r.comidaIniciada) continue;
        const idx = r.items.findIndex((i) => i.nombre === nombre);
        if (idx === -1) continue;
        const aQuitar = Math.min(r.items[idx].qty, porQuitar);
        r.items[idx].qty -= aQuitar;
        porQuitar -= aQuitar;
      }
      if (porQuitar > 0) bloqueados.push(nombre);
    }
  });
  rondas.forEach((r) => { r.items = r.items.filter((i) => i.qty > 0); });
  return { rondas, itemsNuevos, bloqueados };
}

// Junta las cantidades de todas las rondas en una sola lista (el pedido
// completo de la mesa). Si el mesero tocó la nota de un plato en el borrador,
// se respeta esa nota.
function itemsDeRondas(rondas, draftItems = []) {
  const draftPorNombre = new Map(draftItems.map((i) => [i.nombre, i]));
  const mapa = new Map();
  rondas.forEach((r) => r.items.forEach((i) => {
    const previo = mapa.get(i.nombre);
    if (previo) { previo.qty += i.qty; return; }
    const delDraft = draftPorNombre.get(i.nombre);
    mapa.set(i.nombre, { ...i, ...(delDraft ? { nota: delDraft.nota ?? i.nota ?? '' } : {}) });
  }));
  return [...mapa.values()];
}

const avisar = (toast, ms = 2500) => { setState({ saving: false, toast }); setTimeout(() => setState({ toast: null }), ms); };

// Guarda la comanda SIN mandarla a cocina (estado "borrador"): la mesa queda
// ocupada y se puede seguir armando desde cualquier celular.
async function saveDraft() {
  if (state.draftItems.length === 0 || state.saving) return;
  setState({ saving: true });
  try {
    const comunes = { items: state.draftItems, total: draftTotal(), notes: state.notes.trim() || null, updatedAt: serverTimestamp() };
    const batch = writeBatch(db);
    let id = state.activeOrderId;
    if (id) batch.update(doc(db, 'orders', id), comunes);
    else {
      const ref = doc(collection(db, 'orders'));
      id = ref.id;
      batch.set(ref, { ...datosDeMesa(), ...comunes, status: 'borrador', mesaAbierta: true, rondas: [], createdAt: serverTimestamp() });
    }
    await writeAndContinue(batch.commit());
    setState({ activeOrderId: id, pedidoExistente: { rondas: [], status: 'borrador', ...pedidoActivo(), ...comunes, id } });
    avisar('💾 Guardado — todavía no se envió a cocina');
  } catch (e) {
    avisar('⚠️ No se pudo guardar: ' + e.message, 3500);
  }
}

function datosDeMesa() {
  return {
    mesa: String(state.activeMesa), tipo: tipoDeMesa(state.activeMesa), origen: 'salon', mesero: state.mesero,
    clientName: nombreDeMesa(state.activeMesa), restaurantName: NOMBRE,
  };
}

// Descuenta del inventario según la receta de cada plato (se configura en
// Admin → Menú). Va en el mismo batch que el pedido: o se guardan los dos o
// ninguno, y sin conexión queda en cola igual que el pedido.
function descontarReceta(batch, items) {
  const totales = new Map();
  items.forEach((item) => {
    const receta = state.menuItems.find((m) => m.nombre === item.nombre)?.receta || [];
    receta.forEach((r) => {
      if (!state.inventario.includes(r.inventarioId)) return;
      totales.set(r.inventarioId, (totales.get(r.inventarioId) || 0) + Number(r.cantidad || 0) * item.qty);
    });
  });
  totales.forEach((n, id) => batch.update(doc(db, 'inventario', id), { cantidad: increment(-n) }));
}

function pedidoActivo() {
  return state.openOrders.find((o) => o.id === state.activeOrderId) || state.pedidoExistente;
}

// Compara el borrador con las rondas ya enviadas y arma lo que hay que guardar.
function armarEnvio(existente) {
  let previas = existente?.rondas || [];
  if (existente && existente.status !== 'borrador' && previas.length === 0 && existente.items?.length) {
    // Pedido que no nació en esta app (ej. telefónico): una sola ronda.
    const iniciada = existente.status !== 'pending';
    previas = [{ id: 'unica', items: existente.items, comidaLista: !!existente.comidaLista, bebidaLista: !!existente.bebidaLista, comidaIniciada: iniciada, bebidaIniciada: iniciada, creadaEn: existente.createdAt || Date.now() }];
  }
  const { rondas, itemsNuevos, bloqueados } = sincronizarRondas(previas, state.draftItems);
  if (itemsNuevos.length > 0) rondas.push({ id: `r${Date.now()}`, items: itemsNuevos, comidaLista: false, bebidaLista: false, comidaIniciada: false, bebidaIniciada: false, creadaEn: Date.now() });
  const items = itemsDeRondas(rondas, state.draftItems);
  const payload = {
    items, rondas, total: items.reduce((s, i) => s + i.precio * i.qty, 0),
    notes: state.notes.trim() || null, stockDescontado: true, updatedAt: serverTimestamp(),
  };
  // Solo vuelve a "pendiente" si de verdad hay algo nuevo que preparar.
  if (itemsNuevos.length > 0) payload.status = 'pending';
  return { payload, itemsNuevos, bloqueados };
}

async function sendOrder() {
  if (state.draftItems.length === 0 || state.saving) return;
  setState({ saving: true });
  try {
    let r;
    const existente = state.activeOrderId ? pedidoActivo() : null;
    const ref = existente ? doc(db, 'orders', existente.id) : doc(collection(db, 'orders'));
    let queued;
    if (existente) {
      ({ queued } = await actualizarPedido(existente, (actual, tx) => {
        r = armarEnvio(actual);
        tx.update(ref, r.payload);
        descontarReceta(tx, actual.stockDescontado ? r.itemsNuevos : r.payload.items);
      }));
    } else {
      r = armarEnvio(null);
      const batch = writeBatch(db);
      batch.set(ref, { ...datosDeMesa(), ...r.payload, mesaAbierta: true, createdAt: serverTimestamp() });
      descontarReceta(batch, r.payload.items);
      ({ queued } = await writeAndContinue(batch.commit()));
    }
    const { payload, bloqueados } = r;

    // El borrador queda con el pedido completo, para comparar la próxima tanda.
    setState({
      activeOrderId: ref.id, draftItems: payload.items.map((i) => ({ ...i })),
      pedidoExistente: { ...existente, ...payload, id: ref.id, status: payload.status || existente?.status },
    });
    if (bloqueados.length > 0) avisar(`⚠️ ${bloqueados.join(', ')} ya se está preparando — no se pudo quitar desde acá, avisale directo a cocina.`, 4500);
    else avisar(queued ? 'Sin conexión — se enviará solo cuando vuelva la señal' : 'Pedido enviado a cocina', queued ? 3200 : 2200);
  } catch (err) {
    avisar('⚠️ No se pudo enviar: ' + err.message, 3500);
  }
}

async function closeTable() {
  if (!state.activeOrderId || state.saving) return;
  setState({ saving: true });
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'orders', state.activeOrderId), {
      status: 'delivered', mesaAbierta: false, paymentMethod: state.paymentMethod, total: draftTotal(),
      items: state.draftItems, stockDescontado: true, closedAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    if (!pedidoActivo()?.stockDescontado) descontarReceta(batch, state.draftItems);
    const { queued } = await writeAndContinue(batch.commit());
    setState({ saving: false, paying: false, ...resetSplitState(), toast: queued ? 'Sin conexión — se cerrará solo cuando vuelva la señal' : 'Mesa cerrada y cobrada' });
    setTimeout(() => { setState({ toast: null }); backToTables(); }, queued ? 1800 : 1200);
  } catch (err) {
    setState({ saving: false, toast: 'Error: ' + err.message });
    setTimeout(() => setState({ toast: null }), 3000);
  }
}

async function closeTableSplit() {
  if (!state.activeOrderId || state.saving) return;
  if (unassignedCount() > 0) return;
  setState({ saving: true });

  // Una orden por persona: cada cuenta tiene su propio tiquete o factura.
  const grupos = state.splitPersonas
    .map((p, idx) => {
      const items = state.draftItems.map((it) => {
        const qty = getAssignments(it.nombre, it.qty).filter((pid) => pid === p.id).length;
        return qty > 0 ? { nombre: it.nombre, precio: it.precio, qty } : null;
      }).filter(Boolean);
      return { persona: idx + 1, metodo: p.metodo, monto: personaTotal(p.id), items };
    })
    .filter((g) => g.monto > 0);

  if (grupos.length === 0) { setState({ saving: false }); return; }

  const multiple = grupos.length > 1;
  const grupoId = `cobro_${Date.now()}`;
  const armar = (g) => ({
    ...datosDeMesa(), status: 'delivered', mesaAbierta: false, stockDescontado: true,
    clientName: nombreDeMesa(state.activeMesa) + (multiple ? ` · Persona ${g.persona}` : ''),
    paymentMethod: g.metodo, total: g.monto, items: g.items,
    notes: state.notes.trim() || null, grupoCobro: multiple ? grupoId : null,
    rondas: [{ id: `r${Date.now()}_${g.persona}`, items: g.items, comidaLista: true, bebidaLista: true, comidaIniciada: true, bebidaIniciada: true, creadaEn: Date.now() }],
    closedAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });

  try {
    // La primera persona usa la orden de la mesa; las demás reciben una nueva,
    // cerrada y cobrada. Todo en un batch: no puede quedar cobrada a medias.
    const [primera, ...resto] = grupos;
    const batch = writeBatch(db);
    batch.update(doc(db, 'orders', state.activeOrderId), armar(primera));
    resto.forEach((g) => batch.set(doc(collection(db, 'orders')), { ...armar(g), createdAt: serverTimestamp() }));
    if (!pedidoActivo()?.stockDescontado) descontarReceta(batch, state.draftItems);
    const { queued: algunaEnCola } = await writeAndContinue(batch.commit());

    const toast = algunaEnCola
      ? 'Sin conexión — se cerrará solo cuando vuelva la señal'
      : (multiple ? `Mesa cerrada: ${grupos.length} cuentas separadas` : 'Mesa cerrada y cobrada');
    setState({ saving: false, paying: false, ...resetSplitState(), toast });
    setTimeout(() => { setState({ toast: null }); backToTables(); }, algunaEnCola ? 1800 : 1200);
  } catch (err) {
    setState({ saving: false, toast: 'Error: ' + err.message });
    setTimeout(() => setState({ toast: null }), 3000);
  }
}

async function deleteOrder() {
  if (!state.activeOrderId || state.saving) return;
  if (!window.confirm('¿Eliminar esta compra? No se podrá cobrar nada en esta mesa.')) return;
  setState({ saving: true });
  try {
    const { queued } = await writeAndContinue(deleteDoc(doc(db, 'orders', state.activeOrderId)));
    setState({ saving: false, cartOpen: false, toast: queued ? 'Sin conexión — se eliminará solo cuando vuelva la señal' : '🗑️ Compra eliminada' });
    setTimeout(() => { setState({ toast: null }); backToTables(); }, queued ? 1800 : 1200);
  } catch (err) {
    setState({ saving: false, toast: 'Error: ' + err.message });
    setTimeout(() => setState({ toast: null }), 3000);
  }
}

async function entrar(usuario, password) {
  setStateQuiet({ entrando: true, loginError: null });
  const btn = document.getElementById('mesero-go'); btn.disabled = true; btn.textContent = 'Entrando…';
  document.getElementById('login-error').textContent = '';
  try {
    await entrarConUsuario(usuario, password);
    setStateQuiet({ entrando: false });
  } catch (err) {
    setStateQuiet({ entrando: false });
    btn.disabled = false; btn.textContent = 'Empezar turno';
    document.getElementById('login-error').textContent = mensajeDeLogin(err);
  }
}

function logout() {
  if (window.confirm('¿Cerrar sesión?')) signOut(auth);
}

let unsubPerfil = null;
function iniciarSesiones() {
  onAuthStateChanged(auth, (user) => {
    if (unsubPerfil) { unsubPerfil(); unsubPerfil = null; }
    if (!user) return salir(null);
    // Se sigue escuchando el perfil: si el admin le quita el rol, sale solo.
    unsubPerfil = onSnapshot(doc(db, 'staff', user.uid), { includeMetadataChanges: true }, (snap) => {
      // "No existe" desde la copia local no es una respuesta: se espera al servidor.
      if (!snap.exists() && snap.metadata.fromCache) return;
      const perfil = snap.data();
      // Cocina y bebidas tienen su pantalla en la página principal.
      if (['cocina', 'bebidas'].includes(perfil?.rol)) { window.location.replace('/'); return; }
      if (!ROLES_QUE_ATIENDEN.includes(perfil?.rol)) {
        salir('Esta cuenta no tiene permiso de mesero. Pedile a un administrador que te cambie el rol.');
        signOut(auth);
        return;
      }
      const yaEstaba = state.uid === user.uid;
      // Un cambio de señal también avisa: sin datos nuevos no se redibuja, para
      // no borrar una nota a medio escribir.
      if (yaEstaba && state.mesero === perfil.nombre) return;
      setState({ uid: user.uid, mesero: perfil.nombre, loginError: null, screen: yaEstaba ? state.screen : 'tables' });
      if (!yaEstaba) suscribirDatos();
    }, (err) => {
      // Se cierra la sesión: Firebase no avisa si vuelve a entrar la misma
      // cuenta, y el botón se quedaría en "Entrando…".
      console.error(err);
      salir('No se pudo leer tu cuenta. Entrá de nuevo.');
      signOut(auth);
    });
  });
}

function salir(loginError) {
  desuscribirDatos();
  setState({ uid: null, mesero: '', screen: 'login', loginError: loginError ?? state.loginError, openOrders: [], activeMesa: null, activeOrderId: null, draftItems: [], notes: '', cartOpen: false, paying: false });
}

function render() {
  const screenEl = document.querySelector('.screen'); const sheetEl = document.getElementById('sheet');
  const screenScroll = screenEl ? screenEl.scrollTop : null; const sheetScroll = sheetEl ? sheetEl.scrollTop : null;
  const searchEl = document.getElementById('menu-search'); const searchFocused = searchEl && document.activeElement === searchEl;
  const searchCursor = searchFocused ? searchEl.selectionStart : null;
  if (state.screen === 'cargando') return;
  if (state.screen === 'login') renderLogin();
  else if (state.screen === 'tables') renderTables();
  else if (state.screen === 'order') renderOrder();
  if (screenScroll !== null) { const newScreenEl = document.querySelector('.screen'); if (newScreenEl) newScreenEl.scrollTop = screenScroll; }
  if (sheetScroll !== null) { const newSheetEl = document.getElementById('sheet'); if (newSheetEl) newSheetEl.scrollTop = sheetScroll; }
  if (searchFocused) { const newSearchEl = document.getElementById('menu-search'); if (newSearchEl) { newSearchEl.focus(); newSearchEl.setSelectionRange(searchCursor, searchCursor); } }
}

function renderLogin() {
  root.innerHTML = `<form class="login" id="login-form"><img class="login__img" src="/logo.png" alt="" /><div class="login__local">${LOCAL}</div><div class="login__logo">${NOMBRE}</div><div class="login__sub">Toma de pedidos — Meseros</div><input id="mesero-user" placeholder="Usuario" aria-label="Usuario" autocomplete="username" autocapitalize="none" autocorrect="off" /><input id="mesero-pass" type="password" placeholder="Contraseña" aria-label="Contraseña" autocomplete="current-password" /><p class="login__error" id="login-error" role="alert">${esc(state.loginError)}</p><button id="mesero-go">Empezar turno</button></form>`;
  document.getElementById('login-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const usuario = document.getElementById('mesero-user').value.trim(); const pass = document.getElementById('mesero-pass').value;
    if (usuario && pass) entrar(usuario, pass);
  });
}

function floorPlanItem(mesa) {
  const order = findOpenOrder(mesa);
  return `<button class="fp-item ${colorDeMesa(mesa)} ${order ? 'busy' : ''}" data-mesa="${mesa}">${mesa.toUpperCase()}${order ? `<small>${fmt(order.total)}</small>` : ''}</button>`;
}

function floorPlanCluster(mesas, extraClass = '') { return `<div class="fp-cluster ${extraClass}">${mesas.map(floorPlanItem).join('')}</div>`; }

function floorPlanGroup(group) {
  return `<div class="fp-row fp-row--${group.row}">${group.clusters.map((c) => floorPlanCluster(c)).join('')}</div>`;
}

function renderTables() {
  const items = PLANO.map(floorPlanGroup).join('');
  root.innerHTML = `<div class="topbar"><img class="topbar__img" src="/logo.png" alt="" /><div class="topbar__brand">${NOMBRE}</div><div class="topbar__spacer"></div><div class="topbar__mesero">${esc(state.mesero)}</div><button class="topbar__logout" id="logout-btn" title="Cerrar sesión">⎋</button></div><div class="screen"><div class="section-title">Salón</div><div class="fp-legend"><span><i class="free"></i>Libre</span><span><i class="busy"></i>Ocupada</span></div><div class="floor-plan-wrap"><div class="floor-plan">${items}</div></div></div>`;
  root.querySelectorAll('.fp-item').forEach((btn) => { btn.addEventListener('click', () => openTable(btn.dataset.mesa)); });
  document.getElementById('logout-btn').addEventListener('click', logout);
}

function slugify(text) { return normalizeText(text).replace(/[^a-z0-9]+/g, '-'); }

function renderOrder() {
  const searchTerm = state.menuSearch.trim(); const grouped = groupedMenu(filteredMenuItems()); const categories = sortCategories(Object.keys(grouped), state.categoryOrder);
  const hasMenu = state.menuItems.length > 0;
  root.innerHTML = `<div class="topbar"><button class="topbar__back" id="back-btn">← Mesas</button><div class="topbar__spacer"></div><div class="topbar__mesero">${esc(state.mesero)}</div><button class="cart-icon-btn" id="cart-icon">🧾 ${draftCount() > 0 ? `<span class="cart-icon-badge">${draftCount()}</span>` : ''}</button></div><div class="screen"><div class="menu-sticky-head"><div class="order-head"><h1>${nombreDeMesa(state.activeMesa)}</h1><span>${state.activeOrderId ? 'Pedido abierto' : 'Pedido nuevo'}</span></div>${!hasMenu ? '' : `<div class="menu-search-wrap"><input id="menu-search" class="menu-search" type="text" inputmode="search" placeholder="Buscar plato…" value="${esc(state.menuSearch)}" autocomplete="off" />${searchTerm ? `<button class="menu-search__clear" id="menu-search-clear">✕</button>` : ''}</div>${!searchTerm ? `<div class="cat-nav">${categories.map((c) => `<button class="cat-chip" data-jump="${slugify(c)}">${esc(c)}</button>`).join('')}</div>` : ''}`}</div>${!hasMenu ? `<div class="empty-hint">El menú todavía está vacío. Los platos se agregan en el panel admin, en Menú.</div>` : `${categories.length === 0 ? `<div class="empty-hint">No se encontraron platos para "${esc(searchTerm)}".</div>` : categories.map((cat) => { const grupos = groupBySubcategoria(grouped[cat]); return `<div class="menu-section" id="cat-${slugify(cat)}"><div class="menu-section__title">${esc(cat)}</div>${grupos.map((grupo) => `${grupo.subcategoria ? `<div class="menu-subcategory">${esc(grupo.subcategoria)}</div>` : ''}<div class="item-grid">${grupo.platos.map((it) => { const disponible = it.disponible !== false; const inCart = state.draftItems.find((d) => d.nombre === it.nombre); return `<button class="item-card ${!disponible ? 'unavailable' : ''}" data-item="${it.id}" ${!disponible ? 'disabled' : ''}>${inCart ? `<span class="item-card__badge">${inCart.qty}</span>` : ''}<div class="item-card__name">${esc(it.nombre)}</div><div class="item-card__price">${fmt(it.precio)}</div></button>`; }).join('')}</div>`).join('')}</div>`; }).join('')}`}</div>${draftCount() > 0 && !state.cartOpen ? `<div class="cart-bar" id="open-cart"><span><span class="count">${draftCount()}</span>Ver pedido</span><span>${fmt(draftTotal())}</span></div>` : ''}${state.cartOpen ? renderCartSheet() : ''}${state.toast ? `<div class="toast">${esc(state.toast)}</div>` : ''}`;
  document.getElementById('back-btn').addEventListener('click', backToTables);
  document.getElementById('cart-icon').addEventListener('click', () => setState({ cartOpen: true }));
  root.querySelectorAll('.cat-chip').forEach((b) => b.addEventListener('click', () => { document.getElementById('cat-' + b.dataset.jump)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }));
  root.querySelectorAll('.item-card').forEach((b) => { if (b.disabled) return; b.addEventListener('click', () => addToDraft(state.menuItems.find((m) => m.id === b.dataset.item))); });
  const openCart = document.getElementById('open-cart');
  if (openCart) openCart.addEventListener('click', () => setState({ cartOpen: true }));
  bindCartSheetEvents();
}

function renderCartSheet() {
  const paymentOptions = [{ key: 'efectivo', label: 'Efectivo' }, { key: 'sinpe', label: 'SINPE' }, { key: 'tarjeta', label: 'Tarjeta' }];
  return `<div class="sheet-overlay" id="sheet-overlay"><div class="sheet" id="sheet"><button class="close-x" id="sheet-close">✕</button><div class="sheet__handle"></div><h2>${nombreDeMesa(state.activeMesa)}</h2><p class="meta" style="margin:-4px 0 10px;color:var(--ink-400,#777);font-size:13px;">${fechaHoraComanda()}</p>${state.draftItems.length === 0 ? `<div class="empty-hint">Todavía no hay artículos. Cerrá esto y tocá un plato del menú para agregarlo.</div>` : ''}${state.draftItems.map((i) => `<div class="cart-row"><div class="cart-row__top"><div class="cart-row__name">${esc(i.nombre)}<small>${fmt(i.precio)} c/u</small></div><div class="qty-ctrl"><button data-dec="${encodeURIComponent(i.nombre)}">−</button><span>${i.qty}</span><button data-inc="${encodeURIComponent(i.nombre)}">+</button></div><div class="cart-row__sub">${fmt(i.precio * i.qty)}</div></div><input class="cart-row__note" data-note="${encodeURIComponent(i.nombre)}" placeholder="Agregar o quitar algo (ej: sin cebolla, extra queso)" value="${esc(i.nota)}" /></div>`).join('')}<textarea id="notes-input" placeholder="Notas para cocina (opcional)" rows="2">${esc(state.notes)}</textarea><div class="cart-total"><span>Total</span><span>${fmt(draftTotal())}</span></div>${state.draftItems.length > 0 ? `<div class="sheet-actions"><button class="btn-ghost" id="print-receipt">🖨️ Imprimir recibo</button></div>` : ''}${!state.paying ? `<div class="sheet-actions"><button class="btn-secondary" id="save-draft" ${state.draftItems.length === 0 || state.saving ? 'disabled' : ''}>💾 Guardar Comanda</button><button class="btn-primary" id="send-order" ${state.draftItems.length === 0 || state.saving ? 'disabled' : ''}>${state.saving ? 'Enviando…' : '📤 Enviar a Cocina'}</button></div>${state.activeOrderId ? `<div class="sheet-actions"><button class="btn-ghost" id="go-pay">Cobrar / cerrar mesa</button><button class="btn-ghost" id="delete-order" style="color:#c92f1c;" ${state.saving ? 'disabled' : ''}>🗑️ Eliminar compra</button></div>` : ''}` :`<div class="split-toggle"><button data-mode="junto" class="${state.cobroMode === 'junto' ? 'active' : ''}">Cobrar todo junto</button><button data-mode="dividir" class="${state.cobroMode === 'dividir' ? 'active' : ''}">Dividir entre varios</button></div>${state.cobroMode === 'junto' ? `<div class="section-title" style="margin-top:0">Método de pago</div><div class="pay-row">${paymentOptions.map((p) => `<button class="pay-chip ${state.paymentMethod === p.key ? 'active' : ''}" data-pay="${p.key}">${p.label}</button>`).join('')}</div><div class="sheet-actions"><button class="btn-ghost" id="cancel-pay">Cancelar</button><button class="btn-primary" id="confirm-pay" ${state.saving ? 'disabled' : ''}>${state.saving ? 'Cerrando…' : `Cobrar ${fmt(draftTotal())}`}</button></div>` : renderSplitUI(paymentOptions)}`}</div></div>`;
}

function renderSplitUI(paymentOptions) {
  const restantes = unassignedCount();
  return `<div class="split-hint">Elegí quién paga y tocá los platos que le tocan a esa persona.</div><div class="split-personas">${state.splitPersonas.map((p, idx) => `<button class="persona-chip ${state.activePersonaId === p.id ? 'active' : ''}" data-persona="${p.id}">${state.splitPersonas.length > 2 ? `<span class="persona-chip__remove" data-remove-persona="${p.id}">✕</span>` : ''}<span class="p-name"><span class="p-dot" style="background:${PERSONA_COLORS[idx % PERSONA_COLORS.length]}"></span>Persona ${idx + 1}</span><span class="p-total">${fmt(personaTotal(p.id))}</span></button>`).join('')}<button class="persona-add" id="add-persona">+ Persona</button></div>${restantes > 0 ? `<div class="split-warning">⚠️ Faltan ${restantes} unidad${restantes === 1 ? '' : 'es'} por asignar</div>` : ''}${state.draftItems.map((it) => { const arr = getAssignments(it.nombre, it.qty); return `<div class="split-item"><div class="split-item__head"><span class="name">${esc(it.nombre)}</span><span class="price">${fmt(it.precio)} c/u</span></div><div class="unit-chips">${arr.map((pid, idx) => { const pIdx = state.splitPersonas.findIndex((p) => p.id === pid); const color = pIdx >= 0 ? PERSONA_COLORS[pIdx % PERSONA_COLORS.length] : ''; return `<button class="unit-chip ${pid !== null ? 'assigned' : ''}" style="${pid !== null ? `background:${color}` : ''}" data-unit-nombre="${encodeURIComponent(it.nombre)}" data-unit-qty="${it.qty}" data-unit-idx="${idx}">${pIdx >= 0 ? pIdx + 1 : '–'}</button>`; }).join('')}</div></div>`; }).join('')}<div class="split-summary"><div class="section-title" style="margin-top:14px">Método de pago por persona</div>${state.splitPersonas.map((p, idx) => `<div class="persona-pay"><div class="persona-pay__row"><span class="persona-pay__name"><span class="p-dot" style="background:${PERSONA_COLORS[idx % PERSONA_COLORS.length]}"></span>Persona ${idx + 1}</span><span class="persona-pay__total">${fmt(personaTotal(p.id))}</span></div><div class="pay-row">${paymentOptions.map((opt) => `<button class="pay-chip ${p.metodo === opt.key ? 'active' : ''}" data-persona-pay="${p.id}" data-persona-pay-method="${opt.key}">${opt.label}</button>`).join('')}</div></div>`).join('')}</div><div class="sheet-actions"><button class="btn-ghost" id="cancel-pay">Cancelar</button><button class="btn-primary" id="confirm-pay-split" ${state.saving || restantes > 0 ? 'disabled' : ''}>${state.saving ? 'Cerrando…' : `Cobrar ${fmt(draftTotal())}`}</button></div>`;
}

function bindCartSheetEvents() {
  const overlay = document.getElementById('sheet-overlay');
  if (!overlay) return;
  overlay.addEventListener('click', (e) => { if (e.target === overlay) setState({ cartOpen: false, paying: false }); });
  document.getElementById('sheet-close').addEventListener('click', () => setState({ cartOpen: false, paying: false }));
  root.querySelectorAll('[data-inc]').forEach((b) => b.addEventListener('click', () => changeQty(decodeURIComponent(b.dataset.inc), 1)));
  root.querySelectorAll('[data-dec]').forEach((b) => b.addEventListener('click', () => changeQty(decodeURIComponent(b.dataset.dec), -1)));
  root.querySelectorAll('[data-note]').forEach((inp) => inp.addEventListener('change', () => setItemNota(decodeURIComponent(inp.dataset.note), inp.value)));
  const notesInput = document.getElementById('notes-input');
  if (notesInput) notesInput.addEventListener('change', () => setState({ notes: notesInput.value }));
  const sendBtn = document.getElementById('send-order');
  if (sendBtn) sendBtn.addEventListener('click', sendOrder);
  const saveDraftBtn = document.getElementById('save-draft');
  if (saveDraftBtn) saveDraftBtn.addEventListener('click', saveDraft);
  const printBtn = document.getElementById('print-receipt');
  if (printBtn) printBtn.addEventListener('click', printReceipt);
  const goPay = document.getElementById('go-pay');
  if (goPay) goPay.addEventListener('click', () => setState({ paying: true }));
  const deleteBtn = document.getElementById('delete-order');
  if (deleteBtn) deleteBtn.addEventListener('click', deleteOrder);
  const cancelPay = document.getElementById('cancel-pay');
  if (cancelPay) cancelPay.addEventListener('click', () => setState({ paying: false }));
  const confirmPay = document.getElementById('confirm-pay');
  if (confirmPay) confirmPay.addEventListener('click', closeTable);
  root.querySelectorAll('[data-pay]').forEach((b) => b.addEventListener('click', () => setState({ paymentMethod: b.dataset.pay })));
  root.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => setCobroMode(b.dataset.mode)));
  const confirmPaySplit = document.getElementById('confirm-pay-split');
  if (confirmPaySplit) confirmPaySplit.addEventListener('click', closeTableSplit);
  const addPersonaBtn = document.getElementById('add-persona');
  if (addPersonaBtn) addPersonaBtn.addEventListener('click', addPersona);
  root.querySelectorAll('[data-remove-persona]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); removePersona(Number(b.dataset.removePersona)); }));
  root.querySelectorAll('.persona-chip').forEach((b) => b.addEventListener('click', () => setState({ activePersonaId: Number(b.dataset.persona) })));
  root.querySelectorAll('[data-unit-nombre]').forEach((b) => b.addEventListener('click', () => assignUnit(decodeURIComponent(b.dataset.unitNombre), Number(b.dataset.unitQty), Number(b.dataset.unitIdx))));
  root.querySelectorAll('[data-persona-pay]').forEach((b) => b.addEventListener('click', () => setPersonaMetodo(Number(b.dataset.personaPay), b.dataset.personaPayMethod)));
}

let globalListenersInitialized = false;
function initGlobalListeners() {
  if (globalListenersInitialized) return;
  globalListenersInitialized = true;
  document.addEventListener('input', (e) => { if (e.target.id === 'menu-search') setState({ menuSearch: e.target.value }); });
  document.addEventListener('change', (e) => { if (e.target.id === 'menu-search') setState({ menuSearch: e.target.value }); });
  document.addEventListener('click', (e) => { if (e.target.id === 'menu-search-clear') setState({ menuSearch: '' }); });
}

initGlobalListeners();
updateOnlineBanner();
if (configurado) iniciarSesiones();
else root.innerHTML = `<div class="login"><img class="login__img" src="/logo.png" alt="" /><div class="login__local">${LOCAL}</div><div class="login__logo">${NOMBRE}</div><div class="login__sub">Falta conectar la base de datos. Los pasos están en el archivo README.md del proyecto.</div></div>`;
