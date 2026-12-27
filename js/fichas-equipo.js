// ============================================================================
// js/fichas-equipo.js — Ficha técnica por equipo (placas, rodamientos, PDF)
// ----------------------------------------------------------------------------
// RTDB: moncon_fichas_equipo_v1/fichas/{MH} (datos + metadatos de fotos y PDF)
//       moncon_fichas_equipo_v1/indice/{MH} (resumen liviano para la lista)
// Storage: fichas_equipo/{MH}/fotos/{id}.jpg y fichas_equipo/{MH}/docs/{id}.pdf
// Si Firebase Storage no está habilitado, la foto (comprimida) y los PDF de
// hasta 3 MB se guardan en moncon_fichas_equipo_v1/archivos/{MH}/{id}.
// ============================================================================
import { db, ref, onValue, update, get } from './firebase-config.js';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-22l';
import { leerConCache, escuchar, TTL_LECTURA } from './rtdb-lectura.js?v=2026-12-26a';
import { escapeHtml as esc } from './utils.js?v=2026-12-22f';
import { cargarStorage } from './storage-diferido.js?v=2026-12-22a';
import { loadVendor } from './vendor-loader.js?v=2026-12-26a';
import {
  leerPlaca, frecuenciasRodamiento, sanearFicha, resumenFicha, PUNTOS_RODAMIENTO
} from './fichas-equipo-core.js?v=2026-12-26b';
import { resolverLimitesVibracionEquipo, normalizarLimitesIsoEquipo } from './umbrales-norma.js?v=2026-12-26r31';
import { puedeEditarLimitesEquipo, guardarLimitesEquipo, CAMPO_LIMITES_EQUIPO } from './limites-equipo-core.js?v=2026-12-26b';

const COL = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones) || {};
const NODE = COL.fichasEquipo || 'moncon_fichas_equipo_v1';
const $ = (id) => document.getElementById(id);

const state = { activos: {}, indice: {}, mh: '', ficha: null, rodamientos: [], baseRod: null, blobs: new Map(), off: null, archivos: {}, sinStorage: false };

const MAP_MOTOR = { marca: 'mMarca', modelo: 'mModelo', potenciaKw: 'mPotenciaKw', rpm: 'mRpm', voltaje: 'mVoltaje', corriente: 'mCorriente', frecuenciaHz: 'mFrecuenciaHz', frame: 'mFrame', serie: 'mSerie' };
const MAP_RED = { marca: 'rMarca', modelo: 'rModelo', razon: 'rRazon', rpmSalida: 'rRpmSalida', aceite: 'rAceite', litros: 'rLitros', serie: 'rSerie' };

function canWrite() {
  const r = String((window.MonconAuth && window.MonconAuth.role) || '').toLowerCase();
  return r === 'administrador' || r === 'analista';
}
const quien = () => {
  const u = window.MonconAuth && window.MonconAuth.user;
  return (u && (u.displayName || u.email)) || '';
};
const toast = (m, type = 'info') => window.MonconUI?.toast(m, { type });
const normMh = (v) => String(v || '').trim().toUpperCase().replace(/\s+/g, '');
const valido = (mh) => /^MH\d{3,6}[A-Z]?$/.test(mh);

async function baseRodamientos() {
  if (!state.baseRod) {
    const m = await import('./biblioteca-rodamientos-datos.js?v=2026-12-20a');
    state.baseRod = m.RODAMIENTOS || [];
  }
  return state.baseRod;
}

function poblarLista() {
  const set = new Set([...Object.keys(state.activos || {}), ...Object.keys(state.indice || {})].map(normMh).filter(valido));
  const dl = $('fichaMhLista');
  if (dl) dl.innerHTML = [...set].sort().map((mh) => {
    const a = state.activos[mh] || {};
    const etiqueta = [state.indice[mh] ? '✓ con ficha' : '', a.area || ''].filter(Boolean).join(' · ');
    return `<option value="${esc(mh)}">${esc(etiqueta)}</option>`;
  }).join('');
  const n = Object.keys(state.indice || {}).length;
  $('fichaConteo').textContent = `${n} equipo${n === 1 ? '' : 's'} con ficha`;
}

// ---------------------------------------------------------------- formulario
function setVal(id, v) { const el = $(id); if (el) el.value = v ?? ''; }
function getVal(id) { return ($(id)?.value || '').trim(); }

function pintarFormulario(f) {
  const d = f || {};
  setVal('fDescripcion', d.descripcion);
  setVal('fNotas', d.notas);
  Object.entries(MAP_MOTOR).forEach(([k, id]) => setVal(id, d.motor && d.motor[k]));
  Object.entries(MAP_RED).forEach(([k, id]) => setVal(id, d.reductor && d.reductor[k]));
  state.rodamientos = Array.isArray(d.rodamientos) ? d.rodamientos.map((r) => ({ ...r })) : [];
  pintarRodamientos();
  pintarFotos(d.fotos);
  pintarDocs(d.documentos);
  $('fichaActualizado').textContent = d.actualizadoEn
    ? `Última actualización: ${new Date(d.actualizadoEn).toLocaleString('es-CL', { timeZone: 'America/Santiago' })}${d.actualizadoPor ? ` · ${d.actualizadoPor}` : ''}`
    : 'Ficha nueva, aún sin guardar.';
}

function leerFormulario() {
  const motor = {}; const reductor = {};
  Object.entries(MAP_MOTOR).forEach(([k, id]) => { motor[k] = getVal(id); });
  Object.entries(MAP_RED).forEach(([k, id]) => { reductor[k] = getVal(id); });
  return sanearFicha({ descripcion: getVal('fDescripcion'), notas: getVal('fNotas'), motor, reductor, rodamientos: state.rodamientos });
}

async function pintarRodamientos() {
  const tb = $('rodBody');
  if (!tb) return;
  const base = await baseRodamientos().catch(() => []);
  const rpmMotor = Number(getVal('mRpm')) || null;
  const opciones = (sel) => PUNTOS_RODAMIENTO.map((p) => `<option ${p === sel ? 'selected' : ''}>${esc(p)}</option>`).join('')
    + (sel && !PUNTOS_RODAMIENTO.includes(sel) ? `<option selected>${esc(sel)}</option>` : '');
  const ro = canWrite() ? '' : 'disabled';
  tb.innerHTML = state.rodamientos.length ? state.rodamientos.map((r, i) => {
    const f = r.codigo ? frecuenciasRodamiento(r.codigo, r.rpm || rpmMotor, base) : null;
    const frec = !f ? '—' : !f.encontrado ? 'Código no está en la base NTN'
      : !f.hz ? 'Falta RPM'
        : `<span class="mono">BPFO ${f.hz.bpfo} · BPFI ${f.hz.bpfi} · BSF ${f.hz.bsf} · FTF ${f.hz.ftf}</span>`;
    return `<tr class="border-t border-[var(--mp-border)]">
      <td class="px-3 py-2"><select data-i="${i}" data-k="punto" aria-label="Punto" ${ro} class="rounded-md border border-[var(--mp-border)] bg-[var(--mp-surface-2)] px-2 py-1 text-xs">${opciones(r.punto)}</select></td>
      <td class="px-3 py-2"><input data-i="${i}" data-k="codigo" aria-label="Código" ${ro} value="${esc(r.codigo || '')}" placeholder="6316 C3" class="w-28 rounded-md border border-[var(--mp-border)] bg-[var(--mp-surface-2)] px-2 py-1 text-xs mono uppercase" /></td>
      <td class="px-3 py-2"><input data-i="${i}" data-k="rpm" aria-label="RPM del punto" ${ro} type="number" value="${esc(r.rpm ?? '')}" placeholder="${rpmMotor || ''}" class="w-20 rounded-md border border-[var(--mp-border)] bg-[var(--mp-surface-2)] px-2 py-1 text-xs mono" /></td>
      <td class="px-3 py-2">${frec}</td>
      <td class="px-3 py-2"><input data-i="${i}" data-k="nota" aria-label="Nota" ${ro} value="${esc(r.nota || '')}" class="w-40 rounded-md border border-[var(--mp-border)] bg-[var(--mp-surface-2)] px-2 py-1 text-xs" /></td>
      <td class="px-3 py-2 text-right">${canWrite() ? `<button type="button" data-quitar="${i}" aria-label="Quitar rodamiento" class="text-[var(--mp-text-muted)] hover:text-rose-600"><i class="fa-solid fa-trash" aria-hidden="true"></i></button>` : ''}</td>
    </tr>`;
  }).join('') : '<tr><td colspan="6" class="px-3 py-4 text-center text-[var(--mp-text-muted)]">Sin rodamientos registrados.</td></tr>';
}

function pintarFotos(fotos) {
  const cont = $('fichaFotos');
  const lista = Object.entries(fotos || {}).sort((a, b) => (b[1].subidoEn || 0) - (a[1].subidoEn || 0));
  cont.innerHTML = lista.length ? lista.map(([id, f]) => ({ id, f, src: f.url || state.archivos[id] || '' })).map(({ id, f, src }) => `
    <figure class="rounded-lg border border-[var(--mp-border)] overflow-hidden bg-[var(--mp-surface-2)]">
      ${src ? `<a href="${esc(src)}" target="_blank" rel="noopener"><img src="${esc(src)}" alt="Placa de ${esc(state.mh)}" loading="lazy" class="w-full h-36 object-cover" /></a>` : '<div class="h-36 flex items-center justify-center text-[11px] text-[var(--mp-text-muted)]">Cargando foto…</div>'}
      <figcaption class="p-2 flex items-center justify-between gap-2 text-[11px] text-[var(--mp-text-muted)]">
        <span>${f.subidoEn ? new Date(f.subidoEn).toLocaleDateString('es-CL', { timeZone: 'America/Santiago' }) : ''}</span>
        <button type="button" data-ocr="${esc(id)}" data-mandante-hide="1" class="mp-btn py-1 px-2 text-[11px]">Leer placa</button>
      </figcaption>
    </figure>`).join('') : '<p class="text-xs text-[var(--mp-text-muted)] col-span-full">Aún no hay fotos de placas.</p>';
}

function pintarDocs(docs) {
  const ul = $('fichaDocs');
  const lista = Object.values(docs || {}).sort((a, b) => (b.subidoEn || 0) - (a.subidoEn || 0));
  ul.innerHTML = lista.length ? lista.map((d) => `<li class="flex items-center gap-2"><i class="fa-solid fa-file-pdf text-rose-600" aria-hidden="true"></i>${d.url ? `<a href="${esc(d.url)}" target="_blank" rel="noopener" class="underline">${esc(d.nombre || 'Documento')}</a>` : `<button type="button" data-doc="${esc(d.id || '')}" class="underline">${esc(d.nombre || 'Documento')}</button>`}<span class="text-[var(--mp-text-muted)]">${d.kb ? `${d.kb} KB` : ''}</span></li>`).join('')
    : '<li class="text-[var(--mp-text-muted)]">Sin documentos.</li>';
}

// ---------------------------------------------------------------- umbrales del equipo
// activos_criticos/{MH}/limitesIsoEquipo (js/limites-equipo-core.js): solo
// Administrador, con confirmación y registro en la auditoría.
const rolActual = () => String((window.MonconAuth && window.MonconAuth.role) || '');
const fmtMm = (v) => String(v).replace('.', ',');

function pintarLimitesEquipo() {
  const est = $('limEquipoEstado');
  if (!est || !state.mh) return;
  const a = state.activos[state.mh] || {};
  const lim = resolverLimitesVibracionEquipo(a);
  const raw = a[CAMPO_LIMITES_EQUIPO];
  const propio = normalizarLimitesIsoEquipo(raw);
  const fecha = (iso) => {
    const d = iso ? new Date(iso) : null;
    return d && !Number.isNaN(d.getTime()) ? d.toLocaleString('es-CL', { timeZone: 'America/Santiago', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) : '';
  };
  est.textContent = propio
    ? `Umbrales propios: B/C ${fmtMm(propio.bc)} · C/D ${fmtMm(propio.cd)} mm/s${propio.autor ? ` · ${propio.autor}` : ''}${propio.fecha ? ` · ${fecha(propio.fecha)}` : ''}. Base: ${lim.norma.replace(' · B/C y C/D propios del equipo', '')}.`
    : `Según norma: ${lim.norma} (B/C ${fmtMm(lim.bc)} · C/D ${fmtMm(lim.cd)} mm/s).${raw && raw.activo === false ? ` Umbrales propios retirados${raw.autor ? ` por ${raw.autor}` : ''}${raw.fecha ? ` el ${fecha(raw.fecha)}` : ''}.` : ''}`;
  setVal('limBc', propio ? propio.bc : lim.bc);
  setVal('limCd', propio ? propio.cd : lim.cd);
  const admin = puedeEditarLimitesEquipo(rolActual());
  ['limBc', 'limCd'].forEach((id) => { const el = $(id); if (el) el.disabled = !admin; });
  const g = $('limGuardarBtn'); const q = $('limQuitarBtn');
  // .hidden no gana a display:flex de .mp-btn: se oculta con style.display
  if (g) g.style.display = admin ? '' : 'none';
  if (q) q.style.display = admin && propio ? '' : 'none';
}

async function refrescarLimitesEquipo(mh) {
  try {
    const s = await get(ref(db, `${COL.activosCriticos || 'activos_criticos'}/${mh}/${CAMPO_LIMITES_EQUIPO}`));
    if (state.mh !== mh) return;
    state.activos[mh] = { ...(state.activos[mh] || {}), [CAMPO_LIMITES_EQUIPO]: s.exists() ? s.val() : null };
  } catch (_) { /* sin red: queda lo de la caché */ }
  if (state.mh === mh) pintarLimitesEquipo();
}

async function cambiarLimitesEquipo(quitar) {
  if (!state.mh) return;
  const mh = state.mh;
  const r = await guardarLimitesEquipo({
    mh,
    bc: getVal('limBc'),
    cd: getVal('limCd'),
    quitar,
    actual: (state.activos[mh] || {})[CAMPO_LIMITES_EQUIPO],
    rol: rolActual(),
    autor: quien(),
    confirmar: (pregunta) => (window.MonconUI && window.MonconUI.confirm
      ? window.MonconUI.confirm({ title: quitar ? 'Volver a la norma' : 'Umbrales del equipo', message: pregunta, confirmText: quitar ? 'Volver a la norma' : 'Guardar umbrales' })
      : window.confirm(pregunta)),
    escribir: (ruta, valor) => update(ref(db), { [ruta.replace(/^activos_criticos\//, `${COL.activosCriticos || 'activos_criticos'}/`)]: valor }),
    auditar: (accion, entidad, detalle) => window.MonconAudit && window.MonconAudit.log('fichas-equipo', accion, entidad, detalle)
  }).catch((err) => ({ ok: false, motivo: `No se pudo guardar: ${err.message}` }));
  if (!r.ok) {
    if (r.motivo !== 'cancelado') toast(r.motivo, 'warning');
    return;
  }
  state.activos[mh] = { ...(state.activos[mh] || {}), [CAMPO_LIMITES_EQUIPO]: r.valor };
  pintarLimitesEquipo();
  toast(quitar ? `${mh} vuelve a los límites de la norma.` : `Umbrales de ${mh} guardados.`, 'success');
}

// ---------------------------------------------------------------- apertura
function abrir(mhRaw) {
  const mh = normMh(mhRaw);
  if (!valido(mh)) { toast('Escribe un código MH válido (ej. MH2705).', 'warning'); return; }
  state.mh = mh;
  $('fichaMh').value = mh;
  const a = state.activos[mh] || {};
  $('fichaEquipoInfo').textContent = [mh, a.area, a.descripcion || a.nombre].filter(Boolean).join(' · ');
  $('fichaCuerpo').classList.remove('hidden');
  pintarLimitesEquipo();
  refrescarLimitesEquipo(mh);
  try { history.replaceState(null, '', `?mh=${encodeURIComponent(mh)}`); } catch (_) { /* sin historial */ }
  if (state.off) { try { state.off(); } catch (_) { /* ya cerrada */ } }
  let primera = true;
  state.off = onValue(ref(db, `${NODE}/fichas/${mh}`), (snap) => {
    const val = snap.val();
    const previo = state.ficha;
    state.ficha = val || {};
    if (primera) { pintarFormulario(state.ficha); primera = false; cargarArchivos(); return; }
    // Cambios posteriores (fotos/PDF de otra sesión): no pisar lo que se está editando
    cargarArchivos();
    pintarDocs(state.ficha.documentos);
    if (previo && previo.actualizadoEn !== state.ficha.actualizadoEn) {
      $('fichaActualizado').textContent = `Actualizada por ${state.ficha.actualizadoPor || 'otra sesión'}; recarga para ver sus cambios.`;
    }
  }, (err) => toast(`No se pudo leer la ficha: ${err.message}`, 'error'));
}

/** Trae las fotos guardadas en RTDB (cuando no hay Storage), solo las que faltan. */
async function cargarArchivos() {
  const fotos = (state.ficha && state.ficha.fotos) || {};
  const faltan = Object.entries(fotos).filter(([id, f]) => !f.url && !state.archivos[id]).map(([id]) => id);
  if (!faltan.length) { pintarFotos(fotos); return; }
  const mh = state.mh;
  await Promise.all(faltan.map(async (id) => {
    try {
      const s = await get(ref(db, `${NODE}/archivos/${mh}/${id}`));
      if (s.exists()) state.archivos[id] = s.val().data || '';
    } catch (_) { /* sin permiso o sin red */ }
  }));
  if (state.mh === mh) pintarFotos(fotos);
}

const blobADataUrl = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result);
  r.onerror = () => reject(new Error('No se pudo leer el archivo.'));
  r.readAsDataURL(blob);
});

async function subirConRespaldo(path, blob, contentType) {
  if (!state.sinStorage) {
    try {
      return { url: await Promise.race([
        subir(path, blob, contentType),
        new Promise((_, rej) => setTimeout(() => rej(new Error('Storage no responde')), 20000))
      ]) };
    } catch (err) {
      console.warn('Storage no disponible, se guarda en la base:', err && err.message);
      state.sinStorage = true;
    }
  }
  return { url: '', data: await blobADataUrl(blob) };
}

// ---------------------------------------------------------------- guardado
async function guardar() {
  if (!canWrite()) { toast('Solo administrador o analista pueden editar fichas.', 'warning'); return; }
  if (!state.mh) return;
  const datos = leerFormulario();
  const meta = { actualizadoEn: Date.now(), actualizadoPor: quien() };
  const nFotos = Object.keys((state.ficha && state.ficha.fotos) || {}).length;
  const nDocs = Object.keys((state.ficha && state.ficha.documentos) || {}).length;
  try {
    await update(ref(db), {
      [`${NODE}/fichas/${state.mh}/descripcion`]: datos.descripcion,
      [`${NODE}/fichas/${state.mh}/motor`]: datos.motor,
      [`${NODE}/fichas/${state.mh}/reductor`]: datos.reductor,
      [`${NODE}/fichas/${state.mh}/rodamientos`]: datos.rodamientos,
      [`${NODE}/fichas/${state.mh}/notas`]: datos.notas,
      [`${NODE}/fichas/${state.mh}/actualizadoEn`]: meta.actualizadoEn,
      [`${NODE}/fichas/${state.mh}/actualizadoPor`]: meta.actualizadoPor,
      [`${NODE}/indice/${state.mh}`]: resumenFicha(datos, { nFotos, nDocs, actualizadoEn: meta.actualizadoEn })
    });
    state.ficha = { ...(state.ficha || {}), ...datos, ...meta };
    state.indice[state.mh] = true;
    poblarLista();
    $('fichaActualizado').textContent = `Guardada ${new Date(meta.actualizadoEn).toLocaleString('es-CL', { timeZone: 'America/Santiago' })}.`;
    toast(`Ficha de ${state.mh} guardada.`, 'success');
  } catch (err) {
    toast(`No se pudo guardar: ${err.message}`, 'error');
  }
}

// ---------------------------------------------------------------- archivos
function comprimir(file, max = 1600, calidad = 0.82) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('No se pudo comprimir la imagen.'))), 'image/jpeg', calidad);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('El archivo no es una imagen válida.')); };
    img.src = url;
  });
}

async function subir(path, blob, contentType) {
  const { storage, storageRef, uploadBytesResumable, getDownloadURL } = await cargarStorage();
  const sRef = storageRef(storage, path);
  await new Promise((resolve, reject) => {
    const task = uploadBytesResumable(sRef, blob, { contentType });
    task.on('state_changed', null, reject, resolve);
  });
  return getDownloadURL(sRef);
}

async function subirFoto(file) {
  if (!file || !state.mh) return;
  if (!canWrite()) { toast('Solo administrador o analista pueden subir fotos.', 'warning'); return; }
  const estado = $('fichaOcrEstado');
  try {
    estado.textContent = 'Comprimiendo y subiendo la foto…';
    let blob = await comprimir(file);
    const id = `f${Date.now()}`;
    const path = `fichas_equipo/${state.mh}/fotos/${id}.jpg`;
    let r = await subirConRespaldo(path, blob, 'image/jpeg');
    if (r.data && blob.size > 350 * 1024) {
      // Guardado en la base: más liviano para no encarecer las descargas
      blob = await comprimir(file, 1280, 0.7);
      r = { url: '', data: await blobADataUrl(blob) };
    }
    const meta = { url: r.url, path: r.url ? path : '', tipo: 'placa', kb: Math.round(blob.size / 1024), subidoEn: Date.now(), subidoPor: quien() };
    const cambios = {
      [`${NODE}/fichas/${state.mh}/fotos/${id}`]: meta,
      [`${NODE}/indice/${state.mh}/nFotos`]: Object.keys((state.ficha && state.ficha.fotos) || {}).length + 1
    };
    if (r.data) { cambios[`${NODE}/archivos/${state.mh}/${id}`] = { data: r.data }; state.archivos[id] = r.data; }
    await update(ref(db), cambios);
    state.blobs.set(id, blob);
    state.indice[state.mh] = true;
    poblarLista();
    estado.textContent = 'Foto guardada en la ficha. Leyendo la placa…';
    leerFoto(id);
  } catch (err) {
    estado.textContent = '';
    toast(`No se pudo subir la foto: ${err.message}`, 'error');
  }
}

async function leerFoto(id) {
  const estado = $('fichaOcrEstado');
  try {
    let fuente = state.blobs.get(id);
    if (!fuente) {
      const f = state.ficha && state.ficha.fotos && state.ficha.fotos[id];
      if (!f) return;
      const r = await fetch(f.url || state.archivos[id]);
      if (!r.ok) throw new Error('no se pudo descargar la foto');
      fuente = await r.blob();
    }
    estado.textContent = 'Reconociendo el texto de la placa (puede tardar unos segundos)…';
    const Tesseract = await loadVendor('tesseract');
    const r = await Tesseract.recognize(fuente, 'spa+eng');
    const datos = leerPlaca(r.data.text);
    const llenados = [];
    const conservados = [];
    const poner = (id, v, etq) => {
      if (v === undefined || v === null || v === '') return;
      const el = $(id);
      if (!el) return;
      if (el.value.trim() && el.value.trim() !== String(v)) { conservados.push(etq); return; }
      if (!el.value.trim()) { el.value = v; el.classList.add('ring-2', 'ring-amber-400'); llenados.push(etq); }
    };
    poner('mMarca', datos.marca, 'marca');
    poner('mModelo', datos.modelo, 'modelo');
    poner('mPotenciaKw', datos.potenciaKw, 'kW');
    poner('mRpm', datos.rpm, 'RPM');
    poner('mVoltaje', datos.voltaje, 'voltaje');
    poner('mCorriente', datos.corriente, 'corriente');
    poner('mFrecuenciaHz', datos.frecuenciaHz, 'Hz');
    poner('mFrame', datos.frame, 'frame');
    poner('mSerie', datos.serie, 'serie');
    if (datos.razon) poner('rRazon', datos.razon, 'razón');
    (datos.rodamientos || []).forEach((rd) => {
      if (!state.rodamientos.some((x) => String(x.codigo).toUpperCase() === rd.codigo)) {
        state.rodamientos.push({ punto: rd.punto || 'Otro', codigo: rd.codigo, rpm: null, nota: 'Leído de la placa' });
        llenados.push(`rodamiento ${rd.codigo}`);
      }
    });
    pintarRodamientos();
    estado.textContent = llenados.length
      ? `Se llenaron: ${llenados.join(', ')} (marcados en ámbar).${conservados.length ? ` Se mantuvieron tus valores en: ${conservados.join(', ')}.` : ''} Revisa y presiona "Guardar ficha".`
      : 'No reconocí datos nuevos en la foto. Prueba con una foto más cercana y derecha de la placa.';
  } catch (err) {
    estado.textContent = `No se pudo leer la placa: ${err.message}. La foto sí quedó guardada.`;
  }
}

async function subirDoc(file) {
  if (!file || !state.mh) return;
  if (!canWrite()) { toast('Solo administrador o analista pueden subir documentos.', 'warning'); return; }
  if (file.type !== 'application/pdf') { toast('Solo PDF.', 'warning'); return; }
  if (file.size > 25 * 1024 * 1024) { toast('El PDF supera 25 MB.', 'warning'); return; }
  try {
    toast('Subiendo PDF…');
    const id = `d${Date.now()}`;
    const path = `fichas_equipo/${state.mh}/docs/${id}.pdf`;
    const r = await subirConRespaldo(path, file, 'application/pdf');
    if (r.data && file.size > 3 * 1024 * 1024) {
      toast('Sin Firebase Storage solo se pueden guardar PDF de hasta 3 MB.', 'warning');
      return;
    }
    const nombre = String(file.name || 'documento.pdf').slice(0, 120);
    const cambios = {
      [`${NODE}/fichas/${state.mh}/documentos/${id}`]: { id, url: r.url, path: r.url ? path : '', nombre, kb: Math.round(file.size / 1024), subidoEn: Date.now(), subidoPor: quien() },
      [`${NODE}/indice/${state.mh}/nDocs`]: Object.keys((state.ficha && state.ficha.documentos) || {}).length + 1
    };
    if (r.data) cambios[`${NODE}/archivos/${state.mh}/${id}`] = { data: r.data };
    await update(ref(db), cambios);
    state.indice[state.mh] = true;
    poblarLista();
    toast('PDF guardado en la ficha.', 'success');
  } catch (err) {
    toast(`No se pudo subir el PDF: ${err.message}`, 'error');
  }
}

// ---------------------------------------------------------------- eventos
function bind() {
  $('fichaAbrirBtn').addEventListener('click', () => abrir($('fichaMh').value));
  $('fichaMh').addEventListener('keydown', (e) => { if (e.key === 'Enter') abrir($('fichaMh').value); });
  $('fichaGuardarBtn').addEventListener('click', guardar);
  $('limGuardarBtn').addEventListener('click', () => cambiarLimitesEquipo(false));
  $('limQuitarBtn').addEventListener('click', () => cambiarLimitesEquipo(true));
  $('rodAgregarBtn').addEventListener('click', () => { state.rodamientos.push({ punto: 'Motor LA', codigo: '', rpm: null, nota: '' }); pintarRodamientos(); });
  $('mRpm').addEventListener('change', pintarRodamientos);
  $('rodBody').addEventListener('change', (e) => {
    const el = e.target;
    const i = Number(el.dataset.i);
    if (!Number.isInteger(i) || !state.rodamientos[i]) return;
    const k = el.dataset.k;
    state.rodamientos[i][k] = k === 'rpm' ? (el.value === '' ? null : Number(el.value)) : k === 'codigo' ? el.value.trim().toUpperCase() : el.value;
    if (k === 'codigo' || k === 'rpm') pintarRodamientos();
  });
  $('rodBody').addEventListener('click', (e) => {
    const b = e.target.closest('[data-quitar]');
    if (!b) return;
    state.rodamientos.splice(Number(b.dataset.quitar), 1);
    pintarRodamientos();
  });
  $('fichaFotos').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ocr]');
    if (b) leerFoto(b.dataset.ocr);
  });
  $('fichaDocs').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-doc]');
    if (!b || !b.dataset.doc) return;
    try {
      const s = await get(ref(db, `${NODE}/archivos/${state.mh}/${b.dataset.doc}`));
      const data = s.exists() ? s.val().data : '';
      if (!data) { toast('No se encontró el PDF.', 'warning'); return; }
      const blob = await (await fetch(data)).blob();
      window.open(URL.createObjectURL(blob), '_blank', 'noopener');
    } catch (err) { toast(`No se pudo abrir el PDF: ${err.message}`, 'error'); }
  });
  $('fichaFotoInput').addEventListener('change', (e) => { subirFoto(e.target.files[0]); e.target.value = ''; });
  $('fichaDocInput').addEventListener('change', (e) => { subirDoc(e.target.files[0]); e.target.value = ''; });
  document.querySelectorAll('[data-campo]').forEach((el) => el.addEventListener('input', () => el.classList.remove('ring-2', 'ring-amber-400')));
}

function init() {
  bind();
  leerConCache({
    clave: 'rtdb_activos_criticos',
    consulta: ref(db, COL.activosCriticos || 'activos_criticos'),
    ttlMs: TTL_LECTURA.activosCriticos,
    alRecibir: (val) => {
      // No pisar los umbrales recién leídos/escritos con una caché más antigua
      const lim = state.mh && state.activos[state.mh] && Object.prototype.hasOwnProperty.call(state.activos[state.mh], CAMPO_LIMITES_EQUIPO)
        ? state.activos[state.mh][CAMPO_LIMITES_EQUIPO] : undefined;
      state.activos = val || {};
      if (lim !== undefined) state.activos[state.mh] = { ...(state.activos[state.mh] || {}), [CAMPO_LIMITES_EQUIPO]: lim };
      poblarLista();
      pintarLimitesEquipo();
    }
  });
  escuchar(() => onValue(ref(db, `${NODE}/indice`), (snap) => {
    state.indice = snap.val() || {};
    poblarLista();
  }, () => {}));
  const mh = new URLSearchParams(location.search).get('mh');
  if (mh) abrir(mh);
}

if (window.MonconAuth && window.MonconAuth.user) init();
else document.addEventListener('moncon-auth-ready', init, { once: true });
