// @ts-check
// ============================================================================
// js/hallazgos-fotos-migracion.js — «Revisar fotos» (solo administrador)
// ----------------------------------------------------------------------------
// Mismo patrón que «Revisar migración» de Seguimientos: lectura de una vez
// (get), vista previa que no escribe y «Migrar» que pide confirmar.
//   Revisar fotos → planFotos(): hallazgos, campos y MB en Base64.
//   Migrar → respaldo JSON descargado ANTES de escribir; cada Base64 se sube a
//     Cloudinary con el preset sin firma (sin API secret) y se reemplaza por la
//     secure_url (thumbUrl/foto: miniatura w_400) con update() por registro,
//     nunca el nodo entero. Idempotente (lo ya migrado se salta) y reanudable
//     (caché hash → secure_url en localStorage: no se vuelve a subir).
// Se carga recién al presionar el botón (import dinámico desde hallazgos.js).
// Núcleo y pruebas: js/fotos-rtdb-core.js, tests/fotos-rtdb-core.test.mjs,
// tests/e2e/hallazgos-fotos-migracion.mjs (Firebase falso + Cloudinary simulado).
// ============================================================================
import { db, ref, get, update } from './firebase-config.js';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-30v2';
import { subirACloudinary, cloudinaryConfigurado } from './cloudinary-core.js?v=2026-12-30v1';
import { planFotos, migrarFotos } from './fotos-rtdb-core.js?v=2027-01-02v2';

const NODO = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones && CONFIG_PLANTA.firebase.colecciones.hallazgos) || 'moncon_hallazgos_v4';
const CLAVE_CACHE = 'moncon_migracion_fotos_v1';
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));
const mb = (b) => (b / (1024 * 1024)).toLocaleString('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const kb = (b) => Math.round(b / 1024).toLocaleString('es-CL');
const estado = { plan: /** @type {any} */ (null), confirmar: false, ocupado: false, respaldo: /** @type {string} */ ('') };

function esAdmin() {
  const a = /** @type {any} */ (window).MonconAuth;
  return Boolean(a && a.role === 'administrador');
}
function cfgCloudinary() {
  return { carpeta: 'cpf_terreno_hallazgos', ...(CONFIG_PLANTA.terreno || {}).cloudinary };
}
function toast(msg, tipo = 'info') {
  const ui = /** @type {any} */ (window).MonconUI;
  if (ui && typeof ui.toast === 'function') ui.toast(msg, tipo);
}
function leerCache() {
  try { return JSON.parse(localStorage.getItem(CLAVE_CACHE) || '{}') || {}; } catch { return {}; }
}
function guardarCache(c) {
  try { localStorage.setItem(CLAVE_CACHE, JSON.stringify(c)); } catch { /* sin localStorage: la RTDB igual es idempotente */ }
}
function error(msg) { $('fotosError').textContent = msg || ''; }
function log(linea) {
  const el = $('fotosLog');
  el.classList.remove('hidden');
  el.textContent += `${linea}\n`;
  el.scrollTop = el.scrollHeight;
}

function boton() {
  const b = /** @type {HTMLButtonElement} */ ($('fotosMigrar'));
  const n = estado.plan ? estado.plan.resumen.registros : 0;
  b.textContent = estado.confirmar ? `Confirmar: migrar ${n} hallazgo(s)` : 'Migrar';
  b.disabled = !estado.plan || !n || estado.ocupado || !cloudinaryConfigurado(cfgCloudinary());
}

function pintar() {
  const p = estado.plan;
  if (!p) return;
  const r = p.resumen;
  $('fotosResumen').innerHTML = r.registros
    ? `${r.registros} hallazgo(s) con fotos en Base64 · ${r.campos} campo(s) · ${r.imagenes} imagen(es) distintas · <b>${mb(r.bytes)} MB</b> en Base64`
      + `<span class="mt-1 block font-normal text-gray-700 dark:text-gray-300">Nodo ${esc(NODO)}: ${mb(r.bytesNodo)} MB hoy → ~${mb(r.bytesDespues)} MB después de migrar (cada apertura de una página que escucha los hallazgos baja eso).</span>`
      + (estado.confirmar ? `<span class="mt-2 block rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">Se descargará un respaldo JSON y luego se subirán ${r.imagenes} imagen(es) a Cloudinary; solo cambian esos campos (update por hallazgo). Presiona «Confirmar» para escribir o «Cancelar» para salir sin cambios.</span>` : '')
    : 'No hay fotos en Base64 en los hallazgos: nada que migrar.';
  $('fotosLista').innerHTML = p.items.map((x) => `<li class="rounded-md border border-gray-200 px-3 py-2 dark:border-gray-800" data-fotos-id="${esc(x.id)}" data-fotos-bytes="${x.bytes}">
      <div class="flex flex-wrap items-center justify-between gap-2"><span class="font-medium text-gray-900 dark:text-gray-50">${esc(x.equipo || '—')} · <span class="mono">${esc(x.id)}</span></span><span class="font-semibold text-amber-800 dark:text-amber-300">${kb(x.bytes)} KB</span></div>
      <div class="mono text-gray-600 dark:text-gray-400">${esc(x.fecha || '')}${x.origen ? ` · ${esc(x.origen)}` : ''} · ${x.campos.length} campo(s): ${esc([...new Set(x.campos.map((c) => c.ruta.replace(/\/\d+\//g, '[]/')))].join(', '))}</div></li>`).join('');
  if (!cloudinaryConfigurado(cfgCloudinary())) error('Cloudinary no está configurado (config-planta.js → terreno.cloudinary): no se puede migrar.');
  boton();
}

async function revisar() {
  estado.plan = null; estado.confirmar = false; estado.ocupado = true;
  $('fotosResumen').textContent = 'Leyendo los hallazgos (una sola vez, sin escucha en vivo)…';
  $('fotosLista').innerHTML = '';
  error('');
  boton();
  try {
    const snap = await get(ref(db, NODO));
    estado.plan = planFotos((snap && snap.val && snap.val()) || {});
  } catch (e) {
    $('fotosResumen').textContent = '';
    error(`No se pudo preparar la vista previa: ${e && e.message ? e.message : e}`);
  }
  estado.ocupado = false;
  pintar();
}

function descargarRespaldo() {
  if (!estado.respaldo) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([estado.respaldo], { type: 'application/json' }));
  const d = new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  a.download = `respaldo-fotos-hallazgos-${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}.json`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

async function migrar() {
  if (!esAdmin() || !estado.plan || estado.ocupado || !estado.plan.resumen.registros) return;
  if (!estado.confirmar) { estado.confirmar = true; pintar(); $('fotosMigrar').focus(); return; }
  estado.ocupado = true; estado.confirmar = false; boton();
  error('');
  $('fotosLog').textContent = '';
  const cfg = cfgCloudinary();
  try {
    const res = await migrarFotos({
      nodo: NODO,
      ids: estado.plan.items.map((x) => x.id),
      leer: async (id) => { const s = await get(ref(db, `${NODO}/${id}`)); return s && s.exists() ? s.val() : null; },
      escribir: (id, parche) => update(ref(db, `${NODO}/${id}`), parche),
      subir: async (dataUrl, nombre, tipo) => subirACloudinary(await (await fetch(dataUrl)).blob(), nombre, tipo, { cfg }),
      respaldo: (r) => {
        estado.respaldo = JSON.stringify(r, null, 1);
        /** @type {any} */ (window).__monconRespaldoFotos = estado.respaldo;
        $('fotosRespaldoBtn').classList.remove('hidden');
        descargarRespaldo();
      },
      cache: leerCache(),
      guardarCache,
      log
    });
    const w = /** @type {any} */ (window);
    if (w.MonconAudit && typeof w.MonconAudit.log === 'function') {
      try { w.MonconAudit.log('hallazgos', 'migracion_fotos', NODO, `${res.registros} hallazgos, ${res.campos} campos, ${res.subidas} subidas, ${mb(res.bytesAntes)} → ${mb(res.bytesDespues)} MB${res.errores.length ? `, ${res.errores.length} errores` : ''}`); } catch { /* auditoría opcional */ }
    }
    toast(res.errores.length
      ? `Migración parcial: ${res.registros} hallazgo(s) migrados, ${res.errores.length} foto(s) con error. Vuelve a presionar «Migrar» para reintentar.`
      : `Fotos migradas: ${res.registros} hallazgo(s), ${mb(res.bytesAntes)} MB → ${mb(res.bytesDespues)} MB.`, res.errores.length ? 'warning' : 'success');
  } catch (e) {
    error(`Se detuvo: ${e && e.message ? e.message : e}. Lo ya escrito queda; vuelve a presionar «Migrar» para seguir.`);
  }
  estado.ocupado = false;
  // vista previa de nuevo con lo que quedó (0 si todo se migró)
  const logTxt = $('fotosLog').textContent;
  await revisar();
  $('fotosLog').textContent = logTxt;
}

let enlazado = false;
export async function abrirRevisionFotos() {
  if (!esAdmin()) { toast('Solo el administrador puede revisar y migrar las fotos.', 'warning'); return; }
  if (!enlazado) {
    enlazado = true;
    $('fotosMigrar').addEventListener('click', () => { migrar().catch((e) => error(String(e && e.message ? e.message : e))); });
    $('fotosRespaldoBtn').addEventListener('click', descargarRespaldo);
  }
  $('fotosLog').textContent = '';
  $('fotosLog').classList.add('hidden');
  $('fotosModal').classList.remove('hidden');
  await revisar();
}
