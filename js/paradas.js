// ============================================================================
// js/paradas.js — Controlador de Paradas de Planta & Certificación Post-Partida
// ============================================================================

import { db, ref, onValue, update, query, orderByChild, equalTo, limitToLast } from './firebase-config.js';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-30v2';
import {
  leerConCache,
  suscribirVentanaDelta,
  escuchar,
  TTL_LECTURA,
  ESTADO_HALLAZGO_ACTIVO,
  fusionarHallazgos
} from './rtdb-lectura.js?v=2026-12-30v2';
import { leerInstantanea, guardarInstantanea } from './cache-local.js?v=2026-12-22j';
import { debounce, escapeHtml as esc } from './utils.js?v=2026-12-22f';
import { construirAlcanceParada, resumirEstadoParada, resumirDetenciones, normalizarHoraInicio } from './paradas-core.js?v=2027-01-01v4';
import { generateCorporatePdf, subtituloPdf } from './pdf-diferido.js?v=2026-12-31v2';
import { fechaCL, nombreArchivoPdf, referenciaPdf } from './formato-cl.js?v=2026-12-28c';
import { leerMhDeUrl, coincideMh } from './enlaces-equipo-core.js?v=2027-01-01v2';
import { montarFiltroMh, montarIrA } from './enlaces-equipo.js?v=2027-01-01v2';

// ?mh=: alcance de parada y detenciones del equipo (desde el «¿Por qué este puntaje?»
// del Centro 360° o el menú «Ir a…»); «Quitar filtro» vuelve a toda la planta.
let filtroMh = (() => { try { return leerMhDeUrl(location.search); } catch { return ''; } })();

const COL = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones) || {};
const NODE_PARADAS = COL.paradasPlanta || 'moncon_paradas_v1';
const CACHE_PARADAS_LOCAL = 'moncon_paradas_local_v1';

const state = {
  hallazgosHistorico: {},
  hallazgosActivos: {},
  activos: {},
  predictivos: {},
  sapOrdenes: [],
  certificaciones: {},
  detenciones: {},
  ventanas: ['Parada Próxima', 'Mantención Mayor', 'Parada Eléctrica'],
  items: [],
  filtered: [],
  certItemId: ''
};

function canWrite() {
  const r = String((window.MonconAuth && window.MonconAuth.role) || '').toLowerCase();
  return r === 'administrador' || r === 'analista';
}

function sanearKey(id) {
  return String(id || '').trim().replace(/[.#$[\]/]/g, '-');
}

const hoyIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());
const restarDias = (iso, d) => { const t = new Date(`${iso}T12:00:00Z`); t.setUTCDate(t.getUTCDate() - d); return t.toISOString().slice(0, 10); };

async function renderConfiabilidad(lista, desde, hasta) {
  const box = document.getElementById('detConfiabilidad');
  if (!box) return;
  if (!lista.some((d) => d.imprevista)) { box.classList.add('hidden'); return; }
  const { confiabilidadDetenciones } = await import('./confiabilidad-detenciones.js?v=2026-12-26a');
  const c = confiabilidadDetenciones(lista, { desde, hasta });
  const h = (x) => (x == null ? '—' : `${x} h`);
  document.getElementById('detConfPlanta').innerHTML = `<strong>Planta (90 días):</strong> MTBF ${h(c.planta.mtbfH)} · MTTR ${h(c.planta.mttrH)} · Disponibilidad ${c.planta.disponibilidadPct}%`;
  document.getElementById('detConfBody').innerHTML = c.equipos.slice(0, 30).map((e) => `<tr class="border-t border-[var(--mp-border)]">
    <td class="px-3 py-2 mono font-bold">${esc(e.mh)}</td><td class="px-3 py-2 mono">${e.fallas}</td>
    <td class="px-3 py-2 mono">${h(e.mtbfH)}</td><td class="px-3 py-2 mono">${h(e.mttrH)}</td>
    <td class="px-3 py-2 mono">${e.disponibilidadPct}%</td><td class="px-3 py-2 mono">${e.beta ?? '—'}</td>
    <td class="px-3 py-2">${esc(e.patron || (e.fallas < 3 ? 'Faltan fallas para Weibull' : ''))}</td></tr>`).join('');
  box.classList.remove('hidden');
}

function renderDetenciones(hallazgos) {
  const desde90 = restarDias(hoyIso(), 90);
  const detenciones = filtroMh
    ? Object.fromEntries(Object.entries(state.detenciones || {}).filter(([, d]) => d && coincideMh(d.mh, filtroMh)))
    : state.detenciones;
  const r = resumirDetenciones(detenciones, { desde: desde90, hallazgos });
  renderConfiabilidad(r.lista, desde90, hoyIso()).catch((e) => console.warn('Confiabilidad:', e));
  const setT = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };
  setT('kpiDetImprevistas', r.total ? `${r.imprevistas} de ${r.total}` : '0');
  setT('kpiDetImprevistasSub', r.pctImprevistas == null ? 'Sin detenciones registradas' : `${r.pctImprevistas}% de las detenciones`);
  setT('kpiDetUf', r.tasaFallasCatastroficas == null ? '—' : `${r.tasaFallasCatastroficas}%`);
  setT('kpiDetSinAviso', r.imprevistas ? `${r.sinAvisoPrevio} (${r.pctSinAvisoPrevio}%)` : '—');
  setT('kpiDetHoras', `${r.horasImprevistas} h`);
  const tb = document.getElementById('detTableBody');
  if (!tb) return;
  tb.innerHTML = r.lista.length
    ? r.lista.slice(0, 40).map((d) => `<tr class="border-t border-[var(--mp-border)]">
        <td class="px-3 py-2 mono">${esc(String(d.fecha).slice(0, 10))}${normalizarHoraInicio(d.hora) ? ` <span class="text-[var(--mp-text-muted)]">${esc(normalizarHoraInicio(d.hora))}</span>` : ''}</td>
        <td class="px-3 py-2 mono font-bold">${esc(d.mh || '')}</td>
        <td class="px-3 py-2">${d.imprevista ? `<span class="mp-chip ${d.catastrofica ? 'mp-chip--crit' : 'mp-chip--warn'}">${d.catastrofica ? 'Catastrófica' : 'Imprevista'}</span>` : '<span class="mp-chip mp-chip--neutral">Planificada</span>'}</td>
        <td class="px-3 py-2 mono">${esc(String(d.horas))}</td>
        <td class="px-3 py-2">${d.imprevista ? (d.alertaPrevia ? 'Sí, había hallazgo' : 'No, sin aviso') : '—'}</td>
        <td class="px-3 py-2">${esc(d.nota || '')}</td></tr>`).join('')
    : '<tr><td colspan="6" class="px-3 py-4 text-center text-[var(--mp-text-muted)]">Sin detenciones registradas en los últimos 90 días.</td></tr>';
}

async function guardarDetencion() {
  if (!canWrite()) { window.MonconUI?.toast('Solo administrador o analista pueden registrar detenciones.', { type: 'warning' }); return; }
  const v = (id) => (document.getElementById(id)?.value || '').trim();
  const fecha = v('detFecha');
  const mh = v('detMh').toUpperCase();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !/^MH\d{3,6}[A-Z]?$/.test(mh)) {
    window.MonconUI?.toast('Indica la fecha y un equipo MH válido (ej. MH2705).', { type: 'warning' });
    return;
  }
  const tipo = v('detTipo') === 'PLANIFICADA' ? 'PLANIFICADA' : 'IMPREVISTA';
  // Hora de inicio: campo opcional; si viene vacía no se escribe la llave.
  const horaTxt = v('detHora');
  const hora = normalizarHoraInicio(horaTxt);
  if (horaTxt && !hora) {
    window.MonconUI?.toast('La hora de inicio debe ser HH:MM (ej. 14:30) o quedar vacía.', { type: 'warning' });
    return;
  }
  const data = {
    fecha,
    mh,
    area: (state.activos[mh] && state.activos[mh].area) || '',
    tipo,
    horas: Math.max(0, Number(v('detHoras')) || 0),
    catastrofica: tipo === 'IMPREVISTA' && Boolean(document.getElementById('detCatastrofica')?.checked),
    nota: v('detNota').slice(0, 300),
    ...(hora ? { hora } : {}),
    registradoPor: (window.MonconAuth && window.MonconAuth.user && (window.MonconAuth.user.displayName || window.MonconAuth.user.email)) || '',
    registradoEn: Date.now()
  };
  const key = sanearKey(`${fecha}_${mh}_${Date.now()}`);
  try {
    await update(ref(db, `${NODE_PARADAS}/detenciones`), { [key]: data });
    state.detenciones = { ...state.detenciones, [key]: data };
    document.getElementById('detModal')?.classList.add('hidden');
    const horaEl = document.getElementById('detHora');
    if (horaEl) horaEl.value = '';
    recomputar();
    window.MonconUI?.toast(`Detención de ${mh} registrada.`, { type: 'success' });
  } catch (err) {
    window.MonconUI?.toast(`No se pudo guardar: ${err.message}`, { type: 'error' });
  }
}

function recomputar() {
  const hallazgos = fusionarHallazgos(state.hallazgosHistorico, state.hallazgosActivos);
  try { renderDetenciones(hallazgos); } catch (e) { console.warn('Detenciones:', e); }
  const ventanaSel = document.getElementById('paradaVentanaSelect')?.value || 'TODAS';

  state.items = construirAlcanceParada({
    hallazgos,
    activos: state.activos,
    predictivos: state.predictivos,
    sapOrdenes: state.sapOrdenes,
    certificaciones: state.certificaciones,
    ventanaFiltro: 'TODAS'
  });

  // Poblar selector de ventanas y áreas
  const ventSet = new Set(state.ventanas);
  const areaSet = new Set();
  for (const it of state.items) {
    if (it.ventanaParada && it.ventanaParada !== 'Sin asignar') ventSet.add(it.ventanaParada);
    if (it.area) areaSet.add(it.area);
  }
  const vSel = document.getElementById('paradaVentanaSelect');
  if (vSel) {
    const prev = vSel.value || 'TODAS';
    const opts = ['<option value="TODAS">Todas las ventanas</option>', '<option value="Sin asignar">Sin asignar</option>']
      .concat(Array.from(ventSet).sort().map((v) => `<option value="${esc(v)}">${esc(v)}</option>`));
    vSel.innerHTML = opts.join('');
    if (Array.from(vSel.options).some((o) => o.value === prev)) vSel.value = prev;
  }
  const aSel = document.getElementById('paradaAreaFilter');
  if (aSel) {
    const prev = aSel.value || 'TODAS';
    aSel.innerHTML = ['<option value="TODAS">Todas las áreas</option>']
      .concat(Array.from(areaSet).sort().map((a) => `<option value="${esc(a)}">${esc(a)}</option>`))
      .join('');
    if (Array.from(aSel.options).some((o) => o.value === prev)) aSel.value = prev;
  }

  aplicarFiltros(ventanaSel);
}

function aplicarFiltros() {
  const ventana = document.getElementById('paradaVentanaSelect')?.value || 'TODAS';
  const q = String(document.getElementById('paradaSearch')?.value || '').trim().toLowerCase();
  const area = document.getElementById('paradaAreaFilter')?.value || 'TODAS';
  const prio = document.getElementById('paradaPrioFilter')?.value || 'TODAS';
  const cert = document.getElementById('paradaCertFilter')?.value || 'TODOS';

  pintarFiltroEquipoParadas();
  state.filtered = state.items.filter((it) => {
    if (filtroMh && !coincideMh(it.mh, filtroMh)) return false;
    if (ventana !== 'TODAS' && it.ventanaParada !== ventana) return false;
    if (area !== 'TODAS' && it.area !== area) return false;
    if (prio !== 'TODAS' && it.riesgo.codigo !== prio) return false;
    if (cert !== 'TODOS' && it.certificacionEstado !== cert) return false;
    if (q) {
      const hay = `${it.mh} ${it.area} ${it.componente} ${it.modoFalla} ${it.descripcion} ${it.avisoSap}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  render();
}

// Aviso «Filtrado por MHxxxx» y menú «Ir a…» sobre los indicadores.
function pintarFiltroEquipoParadas() {
  const main = document.getElementById('trMain');
  const host = main ? main.firstElementChild : null;
  const aviso = montarFiltroMh(host, filtroMh, () => { filtroMh = ''; recomputar(); }, { id: 'paradaFiltroMh', donde: 'antes', detalle: 'alcance y detenciones' });
  montarIrA(aviso, filtroMh, { id: 'paradaIrA', donde: 'dentro', actual: 'paradas', clase: 'no-print' });
}

function render() {
  const k = resumirEstadoParada(state.filtered);
  const setT = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = String(v); };
  setT('kpiParadaTotal', k.total);
  setT('kpiParadaP1', k.p1);
  setT('kpiParadaCert', `${k.certificados}/${k.total}`);
  setT('kpiParadaCertSub', `${k.pendientes} pendiente(s) de verificación`);
  setT('kpiParadaConformidad', k.certificados > 0 ? `${k.tasaConformidadPct}%` : '—');
  setT('paradaTablaCount', `${state.filtered.length} ítem${state.filtered.length === 1 ? '' : 's'}`);

  const tbody = document.getElementById('paradaTableBody');
  if (!tbody) return;
  if (!state.filtered.length) {
    tbody.innerHTML = '<tr><td colspan="8" class="px-4 py-8 text-center text-[var(--mp-text-muted)]">Sin ítems en el alcance de parada con los filtros actuales.</td></tr>';
    return;
  }

  const editable = canWrite();
  tbody.innerHTML = state.filtered.map((it) => {
    const prioCls = it.riesgo.codigo === 'P1' ? 'mp-chip--crit' : (it.riesgo.codigo === 'P2' ? 'mp-chip--warn' : 'mp-chip--caution');
    const certChip = it.certificacionEstado === 'CONFORME_AB'
      ? `<span class="mp-chip mp-chip--ok text-[10px]">Conforme ${esc(it.zonaIso ? `Zona ${it.zonaIso}` : 'A/B')}</span>`
      : (it.certificacionEstado === 'OBSERVADO_CD'
        ? `<span class="mp-chip mp-chip--crit text-[10px]">Observado ${esc(it.zonaIso ? `Zona ${it.zonaIso}` : 'C/D')}</span>`
        : '<span class="mp-chip mp-chip--neutral text-[10px]">Pendiente</span>');

    return `
      <tr>
        <td class="px-3 py-2.5 whitespace-nowrap"><span class="mp-chip ${prioCls} text-[10px]">${esc(it.riesgo.codigo)}</span><div class="text-[10px] text-[var(--mp-text-muted)] mt-0.5">Proc. ${esc(it.criticidadProceso)}</div></td>
        <td class="px-3 py-2.5 whitespace-nowrap">
          <a href="./centro-operaciones.html?mh=${encodeURIComponent(it.mh)}" class="font-extrabold mono text-[var(--mp-accent-text)] hover:underline">${esc(it.mh)}</a>
          <div class="text-[10px] text-[var(--mp-text-muted)]">${esc(it.componente)}</div>
        </td>
        <td class="px-3 py-2.5 whitespace-nowrap mono">${esc(it.area)}</td>
        <td class="px-3 py-2.5 max-w-[300px]">
          <div class="font-semibold text-[var(--mp-text)]">${esc(it.modoFalla)}</div>
          <div class="text-[11px] text-[var(--mp-text-muted)] truncate">${esc(it.descripcion)}</div>
        </td>
        <td class="px-3 py-2.5 whitespace-nowrap mono text-[11px]">
          ${it.avisoSap ? `<div>${esc(it.avisoSap)}</div>` : ''}
          ${it.rulDias !== null ? `<div class="text-rose-600 font-bold">RUL ${it.rulDias} d</div>` : ''}
          ${!it.avisoSap && it.rulDias === null ? '—' : ''}
        </td>
        <td class="px-3 py-2.5 whitespace-nowrap"><span class="text-[11px] font-semibold">${esc(it.ventanaParada)}</span></td>
        <td class="px-3 py-2.5">
          ${certChip}
          ${(it.asFound || it.asLeft) ? `<div class="text-[10px] mono text-[var(--mp-text-muted)] mt-0.5">${esc(it.asFound || '—')} → ${esc(it.asLeft || '—')}</div>` : ''}
        </td>
        <td class="px-3 py-2.5 text-right whitespace-nowrap">
          ${editable ? `
            <div class="inline-flex items-center gap-1">
              <button type="button" data-parada-assign="${esc(it.id)}" class="mp-btn py-1 px-2 text-[10px]" title="Asignar ventana de parada"><i class="fa-solid fa-calendar-days" aria-hidden="true"></i></button>
              <button type="button" data-parada-cert="${esc(it.id)}" class="mp-btn mp-btn--primary py-1 px-2 text-[10px]"><i class="fa-solid fa-check mr-1" aria-hidden="true"></i>Certificar</button>
            </div>
          ` : '—'}
        </td>
      </tr>
    `;
  }).join('');
}

async function persistirCertificacion(itemId, data) {
  const key = sanearKey(itemId);
  state.certificaciones[key] = data;
  await guardarInstantanea(CACHE_PARADAS_LOCAL, {
    ventanas: state.ventanas,
    certificaciones: state.certificaciones
  });
  try {
    await update(ref(db, `${NODE_PARADAS}/certificaciones`), { [key]: data });
    if (window.MonconAudit?.log) window.MonconAudit.log('paradas', 'certificar_post_partida', data.mh || key, `${data.estado} Zona ${data.zonaIso || ''}`);
  } catch (err) {
    window.MonconUI?.toast('Guardado localmente (publica firebase-rules.json para sincronizar moncon_paradas_v1).', { type: 'warning' });
  }
  recomputar();
}

function abrirModalCertificar(itemId) {
  const item = state.items.find((x) => x.id === itemId);
  if (!item) return;
  state.certItemId = itemId;
  document.getElementById('certSubtitle').textContent = `${item.mh} (${item.area}) · ${item.componente} · ${item.modoFalla}`;
  document.getElementById('certAsFound').value = item.asFound || '';
  document.getElementById('certAsLeft').value = item.asLeft || '';
  document.getElementById('certZonaIso').value = item.zonaIso || 'A';
  document.getElementById('certEstado').value = item.certificacionEstado === 'OBSERVADO_CD' ? 'OBSERVADO_CD' : 'CONFORME_AB';
  document.getElementById('certNota').value = item.notaCertificacion || '';
  document.getElementById('certificarModal').classList.remove('hidden');
}

function cerrarModalCertificar() {
  document.getElementById('certificarModal').classList.add('hidden');
  state.certItemId = '';
}

function bindEvents() {
  ['paradaVentanaSelect', 'paradaAreaFilter', 'paradaPrioFilter', 'paradaCertFilter'].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', aplicarFiltros);
  });
  document.getElementById('paradaSearch')?.addEventListener('input', debounce(aplicarFiltros, 150));

  document.getElementById('certCerrarBtn')?.addEventListener('click', cerrarModalCertificar);
  document.getElementById('certCancelarBtn')?.addEventListener('click', cerrarModalCertificar);
  document.getElementById('certGuardarBtn')?.addEventListener('click', async () => {
    const item = state.items.find((x) => x.id === state.certItemId);
    if (!item) return;
    const payload = {
      id: item.id,
      mh: item.mh,
      ventanaParada: item.ventanaParada,
      asFound: document.getElementById('certAsFound').value.trim(),
      asLeft: document.getElementById('certAsLeft').value.trim(),
      zonaIso: document.getElementById('certZonaIso').value,
      estado: document.getElementById('certEstado').value,
      nota: document.getElementById('certNota').value.trim(),
      actualizadoEn: Date.now()
    };
    cerrarModalCertificar();
    await persistirCertificacion(item.id, payload);
    window.MonconUI?.toast(`Certificación guardada para ${item.mh}.`, { type: 'success' });
  });

  document.getElementById('btnNuevaVentana')?.addEventListener('click', async () => {
    const nombre = window.MonconUI?.prompt
      ? await window.MonconUI.prompt({ title: 'Nueva ventana de parada', message: 'Ej. Parada Planta Ene 2027:', placeholder: 'Nombre de la ventana…', confirmText: 'Crear' })
      : '';
    if (!nombre || !nombre.trim()) return;
    const clean = nombre.trim();
    if (!state.ventanas.includes(clean)) state.ventanas.push(clean);
    await guardarInstantanea(CACHE_PARADAS_LOCAL, { ventanas: state.ventanas, certificaciones: state.certificaciones });
    try {
      await update(ref(db, NODE_PARADAS), { ventanas: state.ventanas });
    } catch (_) {}
    recomputar();
    window.MonconUI?.toast(`Ventana "${clean}" agregada.`, { type: 'success' });
  });

  document.getElementById('paradaTableBody')?.addEventListener('click', async (ev) => {
    const certBtn = ev.target.closest('[data-parada-cert]');
    if (certBtn) {
      abrirModalCertificar(certBtn.getAttribute('data-parada-cert'));
      return;
    }
    const assignBtn = ev.target.closest('[data-parada-assign]');
    if (assignBtn) {
      const id = assignBtn.getAttribute('data-parada-assign');
      const item = state.items.find((x) => x.id === id);
      if (!item) return;
      const ventana = window.MonconUI?.prompt
        ? await window.MonconUI.prompt({ title: `Asignar parada · ${item.mh}`, message: 'Ingresa el nombre de la ventana de parada:', placeholder: state.ventanas[0] || 'Parada Próxima', defaultValue: item.ventanaParada !== 'Sin asignar' ? item.ventanaParada : (state.ventanas[0] || ''), confirmText: 'Asignar' })
        : '';
      if (!ventana || !ventana.trim()) return;
      await persistirCertificacion(id, {
        ...state.certificaciones[sanearKey(id)],
        id,
        mh: item.mh,
        ventanaParada: ventana.trim(),
        estado: item.certificacionEstado || 'PENDIENTE',
        actualizadoEn: Date.now()
      });
      window.MonconUI?.toast(`${item.mh} asignado a "${ventana.trim()}".`, { type: 'success' });
    }
  });

  document.getElementById('btnParadaPdf')?.addEventListener('click', async () => {
    const k = resumirEstadoParada(state.filtered);
    const ventana = document.getElementById('paradaVentanaSelect')?.value || 'TODAS';
    try {
      await generateCorporatePdf({
        title: 'Lista maestra de alcance MONCON — parada de planta',
        fileName: nombreArchivoPdf('Parada', ventana === 'TODAS' ? 'todas' : ventana),
        reference: referenciaPdf('PAR'),
        meta: [
          { label: 'Fecha de emisión', value: fechaCL(new Date()) },
          { label: 'Ventana de parada', value: ventana === 'TODAS' ? 'Todas' : ventana },
          { label: 'Equipos en la lista', value: String(Math.min(state.filtered.length, 80)) }
        ],
        subtitle: subtituloPdf(`Ventana: ${ventana}`),
        kpis: [
          { label: 'Alcance total', value: String(k.total) },
          { label: 'Prioridad P1', value: String(k.p1) },
          { label: 'Certificados', value: `${k.certificados}/${k.total}` },
          { label: 'Conformidad A/B', value: k.certificados ? `${k.tasaConformidadPct}%` : '—' }
        ],
        sections: [{
          heading: 'Equipos y certificación post-partida',
          table: {
          headers: ['Prio', 'Equipo', 'Área', 'Modo de falla', 'Ventana', 'As-Found → As-Left', 'Estado'],
          rows: state.filtered.slice(0, 80).map((it) => [
            it.riesgo.codigo,
            it.mh,
            it.area,
            it.modoFalla,
            it.ventanaParada,
            `${it.asFound || '—'} → ${it.asLeft || '—'}`,
            it.certificacionEstado
          ])
          }
        }]
      });
    } catch (err) {
      window.MonconUI?.toast(`Error generando PDF: ${err.message}`, { type: 'error' });
    }
  });
}

async function initParadas() {
  bindEvents();
  document.getElementById('detNuevaBtn')?.addEventListener('click', () => {
    const f = document.getElementById('detFecha');
    if (f && !f.value) f.value = hoyIso();
    document.getElementById('detModal')?.classList.remove('hidden');
  });
  document.getElementById('detCerrarBtn')?.addEventListener('click', () => document.getElementById('detModal')?.classList.add('hidden'));
  document.getElementById('detGuardarBtn')?.addEventListener('click', guardarDetencion);

  const local = await leerInstantanea(CACHE_PARADAS_LOCAL).catch(() => null);
  if (local && local.valor) {
    if (Array.isArray(local.valor.ventanas)) state.ventanas = local.valor.ventanas;
    if (local.valor.certificaciones) state.certificaciones = local.valor.certificaciones;
  }

  leerConCache({
    clave: 'rtdb_activos_criticos',
    consulta: ref(db, COL.activosCriticos || 'activos_criticos'),
    ttlMs: TTL_LECTURA.activosCriticos,
    alRecibir: (val) => { state.activos = val || {}; recomputar(); }
  });

  const nodoHall = COL.hallazgos || 'moncon_hallazgos_v4';
  escuchar(() => onValue(query(ref(db, nodoHall), orderByChild('estado'), equalTo(ESTADO_HALLAZGO_ACTIVO)), (snap) => {
    state.hallazgosActivos = snap.val() || {};
    recomputar();
  }, () => {}));

  leerConCache({
    clave: 'rtdb_hallazgos_historico',
    consulta: ref(db, nodoHall),
    ttlMs: TTL_LECTURA.hallazgosHistorico,
    alRecibir: (val) => { state.hallazgosHistorico = val || {}; recomputar(); }
  });

  suscribirVentanaDelta({
    clave: 'rtdb_sap_ventana_v3',
    ruta: COL.sapOrdenesV2 || 'sap_ordenes_v2',
    consultaCompleta: query(ref(db, COL.sapOrdenesV2 || 'sap_ordenes_v2'), limitToLast(600)),
    ventana: (m) => m || {},
    ttlCompletoMs: TTL_LECTURA.sapVentanaCompleta,
    alRecibir: (val) => { state.sapOrdenes = Object.values(val || {}); recomputar(); }
  });

  leerConCache({
    clave: 'rtdb_predictivos_paradas',
    consulta: ref(db, 'resultados_predictivos_v1'),
    ttlMs: 15 * 60 * 1000,
    alRecibir: (val) => { state.predictivos = val || {}; recomputar(); }
  });

  escuchar(() => onValue(ref(db, NODE_PARADAS), (snap) => {
    const val = snap.val() || {};
    if (Array.isArray(val.ventanas) && val.ventanas.length) state.ventanas = val.ventanas;
    if (val.certificaciones && typeof val.certificaciones === 'object') state.certificaciones = val.certificaciones;
    state.detenciones = val.detenciones && typeof val.detenciones === 'object' ? val.detenciones : {};
    recomputar();
  }, () => {}));
}

if (window.MonconAuth && window.MonconAuth.user) {
  initParadas();
} else {
  document.addEventListener('moncon-auth-ready', initParadas, { once: true });
}
