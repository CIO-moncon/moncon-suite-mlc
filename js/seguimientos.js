// ============================================================================
// js/seguimientos.js — Página «Seguimientos de condición» (seguimientos.html)
// ----------------------------------------------------------------------------
// Lee y escribe moncon_fichas_equipo_v1/seguimientos/{MH}/{segId}. Toda regla
// vive en js/seguimientos-core.js (puro): aquí solo se dibuja, se abren los
// diálogos y se envían los PARCHES con update() (nunca set del nodo). Antes de
// escribir, parcheSoloAgrega() comprueba que el historial no se toque.
// Lecturas: el nodo del módulo en vivo (liviano), activos críticos, sensores
// Dynamox y la ventana SAP con las MISMAS copias locales que el resto de la
// suite; TAG, aceite y predictivos solo al pedir sugerencias.
// No escribe cycleDays ni toca hallazgos (D2/D3).
// «Revisar migración» (solo administrador): lee hallazgos en seguimiento,
// intervenciones/emergentes y la configuración de Ciclos UNA vez, muestra la
// vista previa (js/seguimientos-migracion-core.js) y solo escribe llaves nuevas
// HAL_/MIG_I_/MIG_C_ tras confirmar, pasando antes por parcheSoloNuevas.
// ============================================================================
import { urlModulo } from './enlaces-equipo-core.js?v=2027-01-01v2';
import { montarIrA } from './enlaces-equipo.js?v=2027-01-01v2';
import { db, ref, onValue, update, get, query, limitToLast, orderByChild, equalTo } from './firebase-config.js';
import { CONFIG_PLANTA, obtenerReglasArea } from './config-planta.js?v=2026-12-30v2';
import { leerConCache, suscribirVentanaDelta, escuchar, consultaClavesMh, TTL_LECTURA, sincronizarPorEquipo } from './rtdb-lectura.js?v=2027-01-01v2';
import { escapeHtml as esc, debounce } from './utils.js?v=2026-12-22f';
import * as S from './seguimientos-core.js?v=2027-01-01av1';
import { candidatosTag, candidatosAceite, candidatosDynamox } from './seguimientos-sugerencias-core.js?v=2027-01-01a';
import { textoSeguimientosWa } from './reportes-wa.js?v=2027-01-01v3';
import { planEnvioWa } from './wa-texto.js?v=2027-01-01v1';
import { generateCorporatePdf, subtituloPdf } from './pdf-diferido.js?v=2027-01-01v1';
import { fechaCL, numCL, nombreArchivoPdf, referenciaPdf } from './formato-cl.js?v=2026-12-28c';
import { hoySantiagoISO, semanaPmsActiva, ultimasSemanasPms } from './semana-pms.js?v=2026-12-26a';
import { listaPuntosEquipo } from './puntos-equipo-core.js?v=2026-12-30v1';
import { planMigracion, parcheSoloNuevas, textoItemMigracion } from './seguimientos-migracion-core.js?v=2027-01-01bv1';
import { cicloEstandarDias } from './hallazgos-seguimiento.js?v=2027-01-01v1';
import { rutaIntervencionesBase } from './intervenciones-core.js?v=2026-12-30v3';

const COL = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones) || {};
const RUTA = S.rutaSeguimientos(COL);
const PREFIJO_PDF = (CONFIG_PLANTA.operativo && CONFIG_PLANTA.operativo.prefijos && CONFIG_PLANTA.operativo.prefijos.seguimiento) || 'SEG-';
const PLANTA = (CONFIG_PLANTA.identidad && CONFIG_PLANTA.identidad.planta) || '';

const state = {
  raw: /** @type {Record<string, any>} */ ({}),
  segs: /** @type {any[]} */ ([]),
  activos: /** @type {Record<string, any>} */ ({}),
  sensores: /** @type {Record<string, any>} */ ({}),
  ordenes: /** @type {any[]} */ ([]),
  cargado: false,
  detalleMh: '',
  actual: /** @type {any} */ (null),
  nuevo: { puntos: /** @type {any[]} */ ([]), marcados: /** @type {Set<string>} */ (new Set()), origen: /** @type {any} */ ({}) },
  puntosEdit: /** @type {any[]} */ ([]),
  sugerencias: /** @type {any[]} */ ([])
};

const $ = (id) => document.getElementById(id);
const hoy = () => hoySantiagoISO();
const rol = () => String((window.MonconAuth && window.MonconAuth.role) || '').toLowerCase();
const puedeEditar = () => rol() === 'administrador' || rol() === 'analista';
const esAdmin = () => rol() === 'administrador';
const quien = () => (window.MonconAuth && window.MonconAuth.profile && (window.MonconAuth.profile.nombre || window.MonconAuth.profile.email)) || '';
const toast = (m, type = 'info') => window.MonconUI?.toast(m, { type });
const auditar = (accion, mh, detalle) => { try { window.MonconAudit?.log('seguimientos', accion, mh, detalle); } catch { /* sin auditoría */ } };
const area = (mh) => String((state.activos[mh] && (state.activos[mh].area || state.activos[mh].areaReal)) || '').trim();

const TONO_ESTADO = {
  vencido: 'bg-red-50 text-red-800 ring-red-600/30 dark:bg-red-400/10 dark:text-red-300 dark:ring-red-400/30',
  hoy: 'bg-amber-50 text-amber-900 ring-amber-600/30 dark:bg-amber-400/10 dark:text-amber-300 dark:ring-amber-400/30',
  'vence-pronto': 'bg-amber-50 text-amber-900 ring-amber-600/30 dark:bg-amber-400/10 dark:text-amber-300 dark:ring-amber-400/30',
  'al-dia': 'bg-emerald-50 text-emerald-800 ring-emerald-600/30 dark:bg-emerald-400/10 dark:text-emerald-300 dark:ring-emerald-400/30',
  pausado: 'bg-gray-50 text-gray-800 ring-gray-500/30 dark:bg-gray-400/10 dark:text-gray-300 dark:ring-gray-400/20',
  cerrado: 'bg-gray-50 text-gray-800 ring-gray-500/30 dark:bg-gray-400/10 dark:text-gray-300 dark:ring-gray-400/20'
};
const TONO_NIVEL = { A2: 'text-red-700 dark:text-red-400 font-semibold', A1: 'text-amber-700 dark:text-amber-400 font-semibold', NORMAL: 'text-emerald-700 dark:text-emerald-400', SIN_DATO: 'text-gray-600 dark:text-gray-400' };
const chip = (texto, clase) => `<span class="inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${clase}">${esc(texto)}</span>`;
const chipEstado = (s) => { const e = S.estadoDerivado(s, hoy()); return chip(S.ETIQUETA_ESTADO[e], TONO_ESTADO[e]); };
const chipOrigen = (o) => chip(S.TIPOS_ORIGEN[(o && o.tipo) || 'manual'] || 'Manual', 'bg-blue-50 text-blue-800 ring-blue-600/30 dark:bg-blue-400/10 dark:text-blue-300 dark:ring-blue-400/30');
const flecha = (s) => { const c = S.cambioFrecuenciaReciente(s, hoy(), 30); return c === 'acortada' ? ' <span class="text-amber-700 dark:text-amber-400" title="Acortada en los últimos 30 días">↓</span>' : (c === 'extendida' ? ' <span class="text-blue-700 dark:text-blue-400" title="Extendida en los últimos 30 días">↑</span>' : ''); };
const frec = (s) => Number(s.plan && s.plan.frecuenciaDias) || 0;
const semanaDe = (s) => s.semanaPmsProximo || S.semanaPmsDe(s.proximoControl);
const textoLineas = (t) => esc(String(t || '')).replace(/\r?\n/g, '<br>');
const botonRol = (accion, texto, icono, extra = '') => `<button type="button" data-accion="${accion}" ${extra} data-roles="administrador,analista" data-write-action="1" class="inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-900 shadow-xs hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-50 dark:hover:bg-gray-900"><i class="fa-solid ${icono}" aria-hidden="true"></i>${esc(texto)}</button>`;

function omsTexto(s) {
  const oms = S.omDeSemana(state.ordenes, s.mh, semanaDe(s));
  if (s.estado === 'CERRADO') return '—';
  return oms.length ? oms.map((o) => `OM ${esc(o.numeroOrden || 's/n')}${o.estadoSAP ? ` · ${esc(o.estadoSAP)}` : ''}`).join('<br>') : '<span class="font-medium text-amber-800 dark:text-amber-300">Sin OM</span>';
}

// --------------------------------------------------------------------- lista
function filtros() {
  const estado = $('segFiltroEstado').value;
  return {
    area: $('segFiltroArea').value,
    origen: $('segFiltroOrigen').value,
    estado: estado === 'TODOS' ? 'X' : estado,
    semana: $('segFiltroSemana').value,
    sinOm: $('segFiltroSinOm').checked,
    texto: $('segBuscar').value
  };
}

function opciones(sel, valores, etiquetaTodos) {
  const actual = sel.value;
  sel.innerHTML = `<option value="">${esc(etiquetaTodos)}</option>${valores.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('')}`;
  if ([...sel.options].some((o) => o.value === actual)) sel.value = actual;
}

function pintarFiltros() {
  const areas = [...new Set(state.segs.map((s) => String(s.area || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  opciones($('segFiltroArea'), areas.map((a) => [a, a]), 'Todas');
  opciones($('segFiltroOrigen'), Object.entries(S.TIPOS_ORIGEN), 'Todos');
  const semanas = new Set(ultimasSemanasPms(4));
  state.segs.forEach((s) => { const w = semanaDe(s); if (w) semanas.add(w); });
  const lista = [...semanas].sort((a, b) => (a.slice(-4) + a.slice(3, 5)).localeCompare(b.slice(-4) + b.slice(3, 5)));
  opciones($('segFiltroSemana'), lista.map((w) => [w, w]), 'Todas');
}

function pintarKpis() {
  const sem = semanaPmsActiva(hoy());
  const k = S.kpisSeguimientos(state.segs, hoy(), sem);
  const abiertosSem = state.segs.filter((s) => s.estado === 'ACTIVO' && semanaDe(s) === sem);
  const sinOm = abiertosSem.filter((s) => !S.omDeSemana(state.ordenes, s.mh, sem).length).length;
  $('segKpiActivos').textContent = String(k.activos);
  $('segKpiActivosNota').textContent = k.pausados ? `${k.pausados} pausado(s) aparte` : 'Abiertos, sin los pausados';
  $('segKpiVencidos').textContent = String(k.vencidos);
  $('segKpiSemana').textContent = String(k.semana);
  $('segKpiSemanaNota').textContent = `${sem} · ${abiertosSem.length - sinOm} con OM · ${sinOm} sin OM`;
  $('segKpiAcortados').textContent = String(k.acortados30);
  $('segKpiCerrados').textContent = String(k.cerradosMes);
}

function visibles() {
  const f = filtros();
  const base = f.estado === 'X' ? S.filtrarSeguimientos(state.segs, { ...f, estado: 'TODOS' }, hoy(), state.ordenes) : S.filtrarSeguimientos(state.segs, f, hoy(), state.ordenes);
  return S.ordenarSeguimientos(base, hoy());
}

function pintarLista() {
  const lista = visibles();
  $('segConteo').textContent = `${lista.length} de ${state.segs.length}`;
  const vacio = state.cargado ? 'Sin seguimientos con estos filtros.' : 'Cargando seguimientos…';
  $('segTablaCuerpo').innerHTML = lista.length ? lista.map((s) => `
    <tr class="cursor-pointer border-t border-gray-200 hover:bg-gray-50 dark:border-gray-800 dark:hover:bg-gray-900" data-mh="${esc(s.mh)}" tabindex="0" aria-label="Abrir ${esc(s.mh)}">
      <td class="px-3 py-2 mono font-semibold text-gray-900 dark:text-gray-50">${esc(s.mh)}</td>
      <td class="px-3 py-2">${esc(s.area || '—')}</td>
      <td class="px-3 py-2 text-gray-900 dark:text-gray-50">${esc(s.titulo)}</td>
      <td class="px-3 py-2">${chipOrigen(s.origen)}</td>
      <td class="px-3 py-2">${esc((s.puntos || []).map((p) => p.nombre).join(', ') || '—')}</td>
      <td class="px-3 py-2 mono whitespace-nowrap">cada ${frec(s)} d${flecha(s)}</td>
      <td class="px-3 py-2 mono whitespace-nowrap">${s.estado === 'CERRADO' ? '—' : `${esc(fechaCL(s.proximoControl, '—'))}<div class="text-gray-600 dark:text-gray-400">${esc(semanaDe(s))}</div>`}</td>
      <td class="px-3 py-2">${chipEstado(s)}</td>
      <td class="px-3 py-2 mono">${omsTexto(s)}</td>
    </tr>`).join('') : `<tr><td colspan="9" class="px-3 py-6 text-center text-gray-600 dark:text-gray-400">${vacio}</td></tr>`;
  $('segListaMovil').innerHTML = lista.length ? lista.map((s) => `
    <li><button type="button" data-mh="${esc(s.mh)}" class="block w-full px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-gray-900">
      <div class="flex flex-wrap items-center justify-between gap-2"><span class="mono text-sm font-semibold text-gray-900 dark:text-gray-50">${esc(s.mh)}</span>${chipEstado(s)}</div>
      <div class="mt-1 text-sm text-gray-900 dark:text-gray-50">${esc(s.titulo)}</div>
      <div class="mt-1 text-xs text-gray-600 dark:text-gray-400">${esc(s.area || 'Sin área')} · cada ${frec(s)} d${flecha(s)}${s.estado === 'CERRADO' ? '' : ` · próximo ${esc(fechaCL(s.proximoControl, '—'))} (${esc(semanaDe(s))})`}</div>
      <div class="mt-1 flex flex-wrap items-center gap-2 text-xs">${chipOrigen(s.origen)}<span class="mono text-gray-700 dark:text-gray-300">${omsTexto(s)}</span></div>
    </button></li>`).join('') : `<li class="px-4 py-6 text-center text-sm text-gray-600 dark:text-gray-400">${vacio}</li>`;
}

function render() {
  pintarKpis();
  pintarFiltros();
  pintarLista();
  if (state.detalleMh) pintarDetalle();
  document.body.dataset.segCargado = state.cargado ? '1' : '';
}

// ------------------------------------------------------------------- detalle
function tablaControles(s) {
  const ctrls = S.controlesOrdenados(s);
  if (!ctrls.length) return '<p class="text-xs text-gray-600 dark:text-gray-400">Sin controles registrados.</p>';
  const puntos = [];
  (s.puntos || []).forEach((p) => { if (!puntos.includes(p.nombre)) puntos.push(p.nombre); });
  ctrls.forEach((c) => (c.resultados || []).forEach((r) => { if (r.punto && !puntos.includes(r.punto)) puntos.push(r.punto); }));
  const celda = (c, p) => {
    const r = (c.resultados || []).find((x) => x.punto === p);
    if (!r) return '<td class="px-2 py-1.5 text-gray-500 dark:text-gray-400">—</td>';
    const v = r.valor === null || r.valor === undefined ? 's/d' : `${numCL(r.valor, 2)}${r.unidad ? ` ${esc(r.unidad)}` : ''}`;
    return `<td class="px-2 py-1.5 mono whitespace-nowrap ${TONO_NIVEL[r.nivel] || ''}">${v}${r.nivel && r.nivel !== 'NORMAL' && r.nivel !== 'SIN_DATO' ? ` · ${esc(r.nivel)}` : ''}</td>`;
  };
  return `<div class="tr-legado tr-desplazable overflow-x-auto" tabindex="0" role="region" aria-label="Controles de ${esc(s.titulo)}"><table class="tr-tabla w-full text-xs">
    <thead><tr><th scope="col" class="px-2 py-1.5 text-left font-semibold">Fecha</th>${puntos.map((p) => `<th scope="col" class="px-2 py-1.5 text-left font-semibold">${esc(p)}</th>`).join('')}<th scope="col" class="px-2 py-1.5 text-left font-semibold">Decisión</th><th scope="col" class="px-2 py-1.5 text-left font-semibold">Observación</th></tr></thead>
    <tbody>${ctrls.map((c) => `<tr class="border-t border-gray-200 align-top dark:border-gray-800"><td class="px-2 py-1.5 mono whitespace-nowrap">${esc(fechaCL(c.fecha))}</td>${puntos.map((p) => celda(c, p)).join('')}
      <td class="px-2 py-1.5 whitespace-nowrap">${esc({ MANTENER: 'Mantener', ACORTAR: `Acortar ${c.frecuenciaDe || ''} → ${c.frecuenciaA || ''} d`, EXTENDER: `Extender ${c.frecuenciaDe || ''} → ${c.frecuenciaA || ''} d`, CERRAR: 'Cerrar' }[c.decision] || '—')}</td>
      <td class="px-2 py-1.5 min-w-[12rem]">${textoLineas(c.nota)}</td></tr>`).join('')}</tbody></table></div>`;
}

function textoEvento(s, e) {
  const tipoMot = e.tipo === 'FRECUENCIA_EXTENDIDA' ? 'EXTENDER' : (e.tipo === 'CERRADO' ? 'CERRAR' : 'ACORTAR');
  const mot = e.motivoCodigo ? S.etiquetaMotivo(tipoMot, e.motivoCodigo, e.motivoTexto) : (e.motivoTexto || '');
  const deA = (e.tipo === 'FRECUENCIA_ACORTADA' || e.tipo === 'FRECUENCIA_EXTENDIDA') ? ` ${e.de} → ${e.a} d` : (e.tipo === 'PUNTOS_CAMBIADOS' ? ` ${e.de} → ${e.a}` : '');
  return { titulo: `${S.ETIQUETA_EVENTO[e.tipo] || e.tipo}${deA}`, detalle: mot, por: e.por || '' };
}

function lineaTiempo(s) {
  const ev = S.eventosOrdenados(s);
  if (!ev.length) return '';
  return `<ol class="relative space-y-2 border-l border-gray-200 pl-4 dark:border-gray-800" aria-label="Línea de tiempo de ${esc(s.titulo)}">${ev.map((e) => {
    const t = textoEvento(s, e);
    return `<li class="text-xs"><span class="absolute -left-1.5 mt-1 h-3 w-3 rounded-full border-2 border-white bg-blue-600 dark:border-gray-950 dark:bg-blue-400" aria-hidden="true"></span>
      <span class="mono text-gray-600 dark:text-gray-400">${esc(fechaCL(e.fecha, '—'))}</span> · <span class="font-medium text-gray-900 dark:text-gray-50">${esc(t.titulo)}</span>${t.detalle ? ` · ${textoLineas(t.detalle)}` : ''}${t.por ? ` <span class="text-gray-600 dark:text-gray-400">· ${esc(t.por)}</span>` : ''}</li>`;
  }).join('')}</ol>`;
}

function tarjetaSeg(s) {
  const abierto = s.estado !== 'CERRADO';
  const prox = abierto && s.estado === 'ACTIVO' ? S.proximosControles({ frecuencia: frec(s), fechas: (s.plan && s.plan.fechas) || [] }, s.proximoControl, 3).map((d) => fechaCL(d)).join(' · ') : '';
  const acciones = abierto ? `<div class="flex flex-wrap gap-2">
      ${botonRol('control', 'Registrar control', 'fa-clipboard-check', `data-seg="${esc(s.id)}"`)}
      ${botonRol('frecuencia', 'Cambiar frecuencia', 'fa-sliders', `data-seg="${esc(s.id)}"`)}
      ${botonRol('puntos', 'Puntos', 'fa-location-dot', `data-seg="${esc(s.id)}"`)}
      ${botonRol(s.estado === 'PAUSADO' ? 'reanudar' : 'pausar', s.estado === 'PAUSADO' ? 'Reanudar' : 'Pausar', s.estado === 'PAUSADO' ? 'fa-play' : 'fa-hourglass-half', `data-seg="${esc(s.id)}"`)}
      ${botonRol('cerrar', 'Cerrar', 'fa-circle-check', `data-seg="${esc(s.id)}"`)}
    </div>` : '';
  return `<article class="space-y-3 rounded-lg border border-gray-200 p-3 dark:border-gray-800" data-seg-id="${esc(s.id)}">
    <div class="flex flex-wrap items-start justify-between gap-2">
      <div class="min-w-0"><h3 class="text-sm font-semibold text-gray-900 dark:text-gray-50">${esc(s.titulo)}</h3>
        <p class="text-xs text-gray-600 dark:text-gray-400">${esc(S.textoOrigen(s.origen))}${s.creadoPor ? ` · abrió ${esc(s.creadoPor)}` : ''}</p></div>
      <div class="flex flex-wrap items-center gap-2">${chipOrigen(s.origen)}${chipEstado(s)}</div>
    </div>
    ${s.motivo ? `<p class="text-xs text-gray-900 dark:text-gray-50"><span class="font-medium">Motivo:</span> ${textoLineas(s.motivo)}</p>` : ''}
    <dl class="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
      <div><dt class="text-gray-600 dark:text-gray-400">Puntos</dt><dd class="text-gray-900 dark:text-gray-50">${esc((s.puntos || []).map((p) => p.nombre).join(', ') || '—')}</dd></div>
      <div><dt class="text-gray-600 dark:text-gray-400">Frecuencia</dt><dd class="mono text-gray-900 dark:text-gray-50">cada ${frec(s)} d${flecha(s)}</dd></div>
      <div><dt class="text-gray-600 dark:text-gray-400">Próximos controles</dt><dd class="mono text-gray-900 dark:text-gray-50">${esc(prox || (s.estado === 'PAUSADO' ? 'Pausado' : '—'))}</dd></div>
      <div><dt class="text-gray-600 dark:text-gray-400">OM de la semana</dt><dd class="mono text-gray-900 dark:text-gray-50">${omsTexto(s)}</dd></div>
    </dl>
    ${s.cierre ? `<p class="text-xs text-gray-900 dark:text-gray-50"><span class="font-medium">Cierre ${esc(fechaCL(s.cierre.fecha, ''))}:</span> ${esc(S.etiquetaMotivo('CERRAR', s.cierre.resultado))} · ${textoLineas(s.cierre.motivo)}${s.cierre.om ? ` · OM ${esc(s.cierre.om)}` : ''}</p>` : ''}
    ${acciones}
    <div><h4 class="mb-1 text-xs font-semibold text-gray-900 dark:text-gray-50">Controles</h4>${tablaControles(s)}</div>
    <div><h4 class="mb-1 text-xs font-semibold text-gray-900 dark:text-gray-50">Línea de tiempo</h4>${lineaTiempo(s)}</div>
  </article>`;
}

function pintarDetalle() {
  const mh = state.detalleMh;
  const det = $('segDetalle');
  if (!mh) { det.classList.add('hidden'); return; }
  const hist = S.historialEquipo(state.segs, mh);
  const abiertos = hist.filter((s) => s.estado !== 'CERRADO');
  const cerrados = hist.filter((s) => s.estado === 'CERRADO');
  $('segDetTitulo').textContent = `${mh}${area(mh) || (hist[0] && hist[0].area) ? ` · ${area(mh) || hist[0].area}` : ''}`;
  $('segDetSub').textContent = `${abiertos.length} seguimiento(s) abierto(s) · ${cerrados.length} cerrado(s) en el historial`;
  $('segDet360').setAttribute('href', urlModulo('centro', { mh, hash: 'coSaludPorQue' }));
  // Menú «Ir a…» del equipo; el Centro 360° ya tiene su botón propio (#segDet360).
  montarIrA($('segDetSub'), mh, { id: 'segIrA', donde: 'despues', actual: 'seguimientos', excluir: ['centro'], clase: 'no-print mt-2' });
  $('segDetActivos').innerHTML = abiertos.length ? abiertos.map(tarjetaSeg).join('') : '<p class="text-xs text-gray-600 dark:text-gray-400">Sin seguimientos abiertos en este equipo.</p>';
  $('segDetHistorial').innerHTML = cerrados.length ? cerrados.map((s) => `<details class="rounded-lg border border-gray-200 p-3 dark:border-gray-800"><summary class="cursor-pointer text-xs font-medium text-gray-900 dark:text-gray-50">${esc(fechaCL(s.cierre && s.cierre.fecha, '—'))} · ${esc(s.titulo)} · ${esc(S.etiquetaMotivo('CERRAR', s.cierre && s.cierre.resultado) || 'Cerrado')}</summary><div class="mt-3">${tarjetaSeg(s)}</div></details>`).join('') : '<p class="text-xs text-gray-600 dark:text-gray-400">Sin seguimientos cerrados.</p>';
  det.classList.remove('hidden');
  aplicarRoles(det);
}

function abrirDetalle(mh, { enfocar = true } = {}) {
  state.detalleMh = S.mhValido(mh);
  try { const u = new URL(location.href); if (state.detalleMh) u.searchParams.set('mh', state.detalleMh); else u.searchParams.delete('mh'); history.replaceState(null, '', u); } catch { /* sin URL */ }
  pintarDetalle();
  if (enfocar && state.detalleMh) { $('segDetalle').scrollIntoView({ block: 'start' }); $('segDetTitulo').setAttribute('tabindex', '-1'); $('segDetTitulo').focus({ preventScroll: true }); }
}

function aplicarRoles(raiz) {
  if (puedeEditar()) return;
  raiz.querySelectorAll('[data-write-action]').forEach((b) => { b.setAttribute('disabled', ''); b.setAttribute('title', 'Tu perfil es de solo lectura'); });
}

// ------------------------------------------------------------------- diálogos
let ultimoFoco = null;
function abrirModal(id, foco) {
  ultimoFoco = document.activeElement;
  $(id).classList.remove('hidden');
  setTimeout(() => { const el = foco ? $(foco) : $(id).querySelector('input,select,textarea,button'); if (el) el.focus(); }, 30);
}
function cerrarModal(id) { $(id).classList.add('hidden'); if (ultimoFoco && ultimoFoco.focus) ultimoFoco.focus(); }
function mostrarError(id, errores) {
  const el = $(id);
  if (!errores || !errores.length) { el.classList.add('hidden'); el.textContent = ''; return; }
  el.innerHTML = errores.map(esc).join('<br>');
  el.classList.remove('hidden');
}
const buscarSeg = (segId) => state.segs.find((s) => s.id === segId) || null;

async function escribir(parche, { accion, mh, detalle, ok }) {
  const problemas = S.parcheSoloAgrega(state.raw, parche);
  if (problemas.length) { toast(`No se guardó: ${problemas[0]}`, 'error'); return false; }
  try {
    await update(ref(db, RUTA), parche);
    auditar(accion, mh, detalle);
    if (ok) toast(ok, 'success');
    return true;
  } catch (err) {
    toast(`No se pudo guardar: ${err && err.message ? err.message : err}`, 'error');
    return false;
  }
}

function botonesRapidos(contenedor, input) {
  contenedor.innerHTML = S.FRECUENCIAS_RAPIDAS.map((d) => `<button type="button" data-dias="${d}" class="rounded-md border border-gray-300 px-2.5 py-1 text-xs font-medium text-gray-900 hover:bg-gray-50 dark:border-gray-800 dark:text-gray-50 dark:hover:bg-gray-900">${d} d</button>`).join('');
  contenedor.onclick = (ev) => { const b = ev.target.closest('[data-dias]'); if (b) { input.value = b.dataset.dias; input.dispatchEvent(new Event('input')); } };
}

function opcionesMotivo(sel, tipo) {
  sel.innerHTML = `<option value="">Elige…</option>${Object.entries(S.MOTIVOS[tipo] || {}).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}`;
}

// Nuevo ------------------------------------------------------------------------
function casillaPunto(p, nombreGrupo, marcado) {
  const id = `${nombreGrupo}-${p.id}`.replace(/[^\w-]/g, '_');
  return `<label for="${id}" class="inline-flex items-center gap-2 rounded-md border border-gray-200 px-2 py-1.5 text-xs text-gray-900 dark:border-gray-800 dark:text-gray-50"><input id="${id}" type="checkbox" class="tr-check" data-punto="${esc(p.id)}" ${marcado ? 'checked' : ''}/> ${esc(p.nombre)}${p.fuente === 'dynamox' ? ' <span class="text-gray-600 dark:text-gray-400">(Dynamox)</span>' : ''}</label>`;
}

function sensoresDe(mh) {
  return Object.values(state.sensores || {}).filter((s) => s && typeof s === 'object' && String(s.tagEquipo || s.equipo || s.mh || '').trim().toUpperCase().replace(/[\s-]/g, '') === mh);
}

function pintarPuntosNuevo() {
  const mh = S.mhValido($('segNMh').value);
  if (!mh) { $('segNPuntosFuente').textContent = 'Elige un equipo para ver sus puntos.'; }
  $('segNPuntos').innerHTML = state.nuevo.puntos.map((p) => casillaPunto(p, 'segNP', state.nuevo.marcados.has(p.id))).join('');
}

function cargarPuntosNuevo() {
  const mh = S.mhValido($('segNMh').value);
  const extras = state.nuevo.puntos.filter((p) => p.fuente === 'manual');
  if (!mh) { state.nuevo.puntos = extras; pintarPuntosNuevo(); return; }
  if (!$('segNArea').value.trim() && area(mh)) $('segNArea').value = area(mh);
  const l = listaPuntosEquipo({ activo: state.activos[mh] || null, sensores: sensoresDe(mh) });
  const base = l.puntos.map((p) => ({ id: S.llaveSegura(p.id || p.nombre), nombre: p.nombre, fuente: p.fuente, tecnica: 'vibracion' }));
  const vistos = new Set(base.map((p) => p.nombre.toUpperCase()));
  state.nuevo.puntos = [...base, ...extras.filter((p) => !vistos.has(p.nombre.toUpperCase()))];
  $('segNPuntosFuente').textContent = base.length ? `${base.length} punto(s) desde activos críticos${base.some((p) => p.fuente === 'dynamox') ? ' y Dynamox' : ''}` : 'Sin puntos en activos críticos ni Dynamox: agrega los puntos a mano.';
  pintarPuntosNuevo();
}

function abrirNuevo(pre = {}) {
  if (!puedeEditar()) { toast('Tu perfil es de solo lectura.', 'warning'); return; }
  $('segNuevoTitulo').textContent = pre.titulo ? 'Nuevo seguimiento (desde sugerencia)' : 'Nuevo seguimiento';
  $('segNOrigen').innerHTML = Object.entries(S.TIPOS_ORIGEN).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('');
  $('segNMh').value = pre.mh || state.detalleMh || '';
  $('segNArea').value = pre.area || area(S.mhValido($('segNMh').value)) || '';
  $('segNTitulo').value = pre.titulo || '';
  $('segNOrigen').value = S.TIPOS_ORIGEN[pre.origen] ? pre.origen : 'manual';
  $('segNDetalle').value = pre.detalle || '';
  $('segNOm').value = pre.om || '';
  $('segNMotivo').value = pre.motivo || '';
  $('segNSeveridad').value = '';
  $('segNFrecuencia').value = String(pre.frecuencia || 7);
  $('segNInicio').value = '';
  $('segNPuntoExtra').value = '';
  state.nuevo = { puntos: [], marcados: new Set(), origen: { hallazgoId: pre.hallazgoId || '', intervencionId: pre.intervencionId || '', muestraId: pre.muestraId || '' } };
  (pre.puntos || []).forEach((n) => { const p = S.normalizarPunto(typeof n === 'string' ? { nombre: n, fuente: 'manual' } : n); if (p) { state.nuevo.puntos.push(p); state.nuevo.marcados.add(p.id); } });
  botonesRapidos($('segNFrecRapidas'), $('segNFrecuencia'));
  mostrarError('segNError', []);
  cargarPuntosNuevo();
  abrirModal('segModalNuevo', pre.mh ? 'segNTitulo' : 'segNMh');
}

async function guardarNuevo() {
  const marcados = new Set([...$('segNPuntos').querySelectorAll('input[data-punto]:checked')].map((i) => i.dataset.punto));
  const puntos = state.nuevo.puntos.filter((p) => marcados.has(p.id));
  const tipo = $('segNOrigen').value;
  const om = $('segNOm').value.trim();
  const origen = { tipo, detalle: $('segNDetalle').value.trim(), ...(om ? (/^\d{6,}$/.test(om) && tipo !== 'om_sap' && tipo !== 'emergente' ? { aviso: om } : { om }) : {}), ...state.nuevo.origen };
  const mh = S.mhValido($('segNMh').value);
  if (mh && tipo === 'hallazgo' && origen.hallazgoId && (state.raw[mh] || {})[S.idHallazgo(origen.hallazgoId)]) { mostrarError('segNError', ['Este hallazgo ya tiene su seguimiento.']); return; }
  const { seg, errores } = S.crearSeguimiento({
    mh: $('segNMh').value, area: $('segNArea').value, titulo: $('segNTitulo').value, motivo: $('segNMotivo').value,
    origen, puntos, frecuenciaDias: $('segNFrecuencia').value, inicio: $('segNInicio').value, severidad: $('segNSeveridad').value,
    id: tipo === 'hallazgo' && origen.hallazgoId ? S.idHallazgo(origen.hallazgoId) : ''
  }, { hoy: hoy(), por: quien() });
  if (!$('segNMotivo').value.trim()) errores.push('Escribe el motivo (por qué se abre).');
  if (errores.length) { mostrarError('segNError', errores); return; }
  const ok = await escribir(S.parcheAlta(seg), { accion: 'crear', mh: seg.mh, detalle: `${seg.titulo} · cada ${seg.plan.frecuenciaDias} d`, ok: `Seguimiento creado en ${seg.mh}. Próximo control ${fechaCL(seg.proximoControl)}.` });
  if (ok) { cerrarModal('segModalNuevo'); abrirDetalle(seg.mh); }
}

// Control ----------------------------------------------------------------------
function abrirControl(s) {
  state.actual = s;
  $('segCSub').textContent = `${s.mh} · ${s.titulo} · cada ${frec(s)} d · próximo ${fechaCL(s.proximoControl, '—')}`;
  $('segCFecha').value = hoy();
  $('segCOm').value = '';
  const puntos = (s.puntos || []).length ? s.puntos : [{ id: 'general', nombre: 'General', tecnica: 'vibracion' }];
  $('segCValores').innerHTML = puntos.map((p, i) => `<div class="grid grid-cols-[minmax(0,1fr)_5.5rem_5rem] items-end gap-2" data-punto="${esc(p.nombre)}" data-punto-id="${esc(p.id)}">
    <label for="segCV${i}" class="truncate text-xs font-medium text-gray-900 dark:text-gray-50">${esc(p.nombre)}</label>
    <input id="segCV${i}" type="text" inputmode="decimal" placeholder="valor" aria-label="Valor ${esc(p.nombre)}" class="block w-full rounded-md border border-gray-300 bg-white px-2 py-1.5 text-xs mono text-gray-900 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-50" data-campo="valor">
    <select aria-label="Nivel ${esc(p.nombre)}" class="block w-full rounded-md border border-gray-300 bg-white px-1.5 py-1.5 text-xs text-gray-900 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-50" data-campo="nivel"><option value="">Auto</option><option value="NORMAL">Normal</option><option value="A1">A1</option><option value="A2">A2</option></select>
    <input type="hidden" data-campo="unidad" value="${p.tecnica === 'temperatura' || p.tecnica === 'termografia' ? '°C' : (p.tecnica === 'aceite' ? '' : (p.tecnica === 'cf' ? 'gE' : 'mm/s'))}">
  </div>`).join('');
  $('segCTendencia').value = '';
  $('segCDecision').value = 'MANTENER';
  $('segCNuevaFrec').value = '';
  $('segCMotivoTexto').value = '';
  $('segCNota').value = '';
  cambiarDecision();
  mostrarError('segCError', []);
  abrirModal('segModalControl', 'segCV0');
}

function cambiarDecision() {
  const d = $('segCDecision').value;
  $('segCNuevaFrecWrap').classList.toggle('hidden', d !== 'ACORTAR' && d !== 'EXTENDER');
  $('segCMotivoWrap').classList.toggle('hidden', d === 'MANTENER');
  if (d !== 'MANTENER') opcionesMotivo($('segCMotivo'), d === 'CERRAR' ? 'CERRAR' : d);
}

async function guardarControl() {
  const s = state.actual;
  if (!s) return;
  const resultados = [...$('segCValores').querySelectorAll('[data-punto]')].map((fila) => ({
    punto: fila.dataset.punto, puntoId: fila.dataset.puntoId,
    valor: fila.querySelector('[data-campo="valor"]').value.trim(),
    nivel: fila.querySelector('[data-campo="nivel"]').value,
    unidad: fila.querySelector('[data-campo="unidad"]').value
  })).filter((r) => r.valor !== '');
  const d = $('segCDecision').value;
  const r = S.registrarControl(s, {
    fecha: $('segCFecha').value, om: $('segCOm').value, fuente: 'manual', resultados, tendencia: $('segCTendencia').value,
    decision: d, nota: $('segCNota').value, nuevaFrecuencia: $('segCNuevaFrec').value,
    motivoCodigo: d === 'CERRAR' ? '' : $('segCMotivo').value, resultado: d === 'CERRAR' ? $('segCMotivo').value : '', motivoTexto: $('segCMotivoTexto').value
  }, { hoy: hoy(), por: quien() });
  if (r.errores.length) { mostrarError('segCError', r.errores); return; }
  const ok = await escribir(r.parche, { accion: 'control', mh: s.mh, detalle: `${s.titulo} · ${d}`, ok: d === 'CERRAR' ? `Control registrado y seguimiento cerrado (${s.mh}).` : `Control registrado en ${s.mh}.` });
  if (ok) cerrarModal('segModalControl');
}

// Frecuencia -------------------------------------------------------------------
function abrirFrecuencia(s) {
  state.actual = s;
  $('segFSub').textContent = `${s.mh} · ${s.titulo} · hoy cada ${frec(s)} d`;
  $('segFNueva').value = '';
  $('segFMotivoTexto').value = '';
  opcionesMotivo($('segFMotivo'), 'ACORTAR');
  botonesRapidos($('segFRapidas'), $('segFNueva'));
  mostrarError('segFError', []);
  abrirModal('segModalFrecuencia', 'segFNueva');
}
function motivosSegunFrecuencia() {
  const s = state.actual;
  const n = Number($('segFNueva').value);
  const tipo = s && n > frec(s) ? 'EXTENDER' : 'ACORTAR';
  if ($('segFMotivo').dataset.tipo !== tipo) { opcionesMotivo($('segFMotivo'), tipo); $('segFMotivo').dataset.tipo = tipo; }
}
async function guardarFrecuencia() {
  const s = state.actual;
  const r = S.cambiarFrecuencia(s, $('segFNueva').value, { hoy: hoy(), por: quien(), motivoCodigo: $('segFMotivo').value, motivoTexto: $('segFMotivoTexto').value });
  if (r.errores.length) { mostrarError('segFError', r.errores); return; }
  const ok = await escribir(r.parche, { accion: r.evento.tipo === 'FRECUENCIA_ACORTADA' ? 'acortar' : 'extender', mh: s.mh, detalle: `${r.evento.de} → ${r.evento.a} d · ${S.etiquetaMotivo(r.evento.tipo === 'FRECUENCIA_ACORTADA' ? 'ACORTAR' : 'EXTENDER', r.evento.motivoCodigo, r.evento.motivoTexto)}`, ok: `Frecuencia de ${s.mh}: ${r.evento.de} → ${r.evento.a} días.` });
  if (ok) cerrarModal('segModalFrecuencia');
}

// Cerrar -----------------------------------------------------------------------
function abrirCerrar(s) {
  state.actual = s;
  $('segXSub').textContent = `${s.mh} · ${s.titulo}`;
  $('segXResultado').innerHTML = `<option value="">Elige…</option>${Object.entries(S.MOTIVOS.CERRAR).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}`;
  $('segXOm').value = '';
  $('segXMotivo').value = '';
  mostrarError('segXError', []);
  abrirModal('segModalCerrar', 'segXResultado');
}
async function guardarCerrar() {
  const s = state.actual;
  const r = S.cerrarSeguimiento(s, { resultado: $('segXResultado').value, motivo: $('segXMotivo').value, om: $('segXOm').value }, { hoy: hoy(), por: quien() });
  if (r.errores.length) { mostrarError('segXError', r.errores); return; }
  const ok = await escribir(r.parche, { accion: 'cerrar', mh: s.mh, detalle: `${s.titulo} · ${S.etiquetaMotivo('CERRAR', $('segXResultado').value)}`, ok: `Seguimiento cerrado (${s.mh}).` });
  if (ok) cerrarModal('segModalCerrar');
}

// Puntos -----------------------------------------------------------------------
function abrirPuntos(s) {
  state.actual = s;
  const l = listaPuntosEquipo({ activo: state.activos[s.mh] || null, sensores: sensoresDe(s.mh) });
  const actuales = (s.puntos || []).map((p) => ({ ...p }));
  const nombres = new Set(actuales.map((p) => p.nombre.toUpperCase()));
  state.puntosEdit = [...actuales, ...l.puntos.filter((p) => !nombres.has(String(p.nombre).toUpperCase())).map((p) => ({ id: S.llaveSegura(p.id || p.nombre), nombre: p.nombre, fuente: p.fuente, tecnica: 'vibracion' }))];
  const marc = new Set(actuales.map((p) => p.id));
  $('segPSub').textContent = `${s.mh} · ${s.titulo}`;
  $('segPPuntos').innerHTML = state.puntosEdit.map((p) => casillaPunto(p, 'segPP', marc.has(p.id))).join('');
  $('segPExtra').value = '';
  $('segPMotivo').value = '';
  mostrarError('segPError', []);
  abrirModal('segModalPuntos');
}
async function guardarPuntos() {
  const s = state.actual;
  const marc = new Set([...$('segPPuntos').querySelectorAll('input[data-punto]:checked')].map((i) => i.dataset.punto));
  const r = S.cambiarPuntos(s, state.puntosEdit.filter((p) => marc.has(p.id)), { hoy: hoy(), por: quien(), motivoTexto: $('segPMotivo').value });
  if (r.errores.length) { mostrarError('segPError', r.errores); return; }
  const ok = await escribir(r.parche, { accion: 'puntos', mh: s.mh, detalle: s.titulo, ok: `Puntos actualizados (${s.mh}).` });
  if (ok) cerrarModal('segModalPuntos');
}

async function pausarReanudar(s, pausar) {
  const motivo = window.MonconUI?.prompt
    ? await window.MonconUI.prompt({ title: pausar ? 'Pausar seguimiento' : 'Reanudar seguimiento', message: pausar ? 'Motivo (ej. equipo detenido, Stand By):' : 'Motivo (ej. equipo vuelve a operar):', placeholder: 'Motivo…', confirmText: pausar ? 'Pausar' : 'Reanudar' })
    : window.prompt('Motivo');
  if (motivo === null || motivo === undefined) return;
  const r = S.pausarReanudar(s, pausar, { hoy: hoy(), por: quien(), motivoTexto: String(motivo) });
  if (r.errores.length) { toast(r.errores[0], 'warning'); return; }
  await escribir(r.parche, { accion: pausar ? 'pausar' : 'reanudar', mh: s.mh, detalle: `${s.titulo} · ${motivo}`, ok: pausar ? `Seguimiento pausado (${s.mh}).` : `Seguimiento reanudado (${s.mh}).` });
}

// ---------------------------------------------------------------- WhatsApp
function datosWa(semana) {
  const h = hoy();
  const desde7 = new Date(Date.parse(`${h}T12:00:00Z`) - 7 * 86400000).toISOString().slice(0, 10);
  const abiertos = state.segs.filter((s) => s.estado === 'ACTIVO');
  const vencidos = S.ordenarSeguimientos(abiertos.filter((s) => S.estadoDerivado(s, h) === 'vencido'), h).map((s) => {
    const u = S.ultimoControl(s);
    const det = u ? [(u.resultados || []).map((r) => `${r.punto} ${r.valor === null ? 's/d' : `${String(r.valor).replace('.', ',')}${r.unidad ? ` ${r.unidad}` : ''}`}${r.nivel && r.nivel !== 'NORMAL' && r.nivel !== 'SIN_DATO' ? ` (${r.nivel})` : ''}`).join(' · '), u.nota].filter(Boolean).join('\n') : '';
    return { mh: s.mh, area: s.area, titulo: s.titulo, frecuenciaDias: frec(s), diasAtraso: S.diasAtraso(s, h), ultimoControl: u ? u.fecha : '', ultimoDetalle: det };
  });
  const semanaItems = abiertos.filter((s) => semanaDe(s) === semana).sort((a, b) => String(a.proximoControl).localeCompare(String(b.proximoControl)) || a.mh.localeCompare(b.mh))
    .map((s) => ({ mh: s.mh, area: s.area, titulo: s.titulo, proximoControl: s.proximoControl, oms: S.omDeSemana(state.ordenes, s.mh, semana) }));
  const cambios = [];
  const cerrados = [];
  state.segs.forEach((s) => S.eventosOrdenados(s).forEach((e) => {
    if (!e.fecha || e.fecha < desde7 || e.fecha > h) return;
    if (e.tipo === 'FRECUENCIA_ACORTADA' || e.tipo === 'FRECUENCIA_EXTENDIDA') cambios.push({ mh: s.mh, de: e.de, a: e.a, motivo: S.etiquetaMotivo(e.tipo === 'FRECUENCIA_ACORTADA' ? 'ACORTAR' : 'EXTENDER', e.motivoCodigo, e.motivoTexto), fecha: e.fecha });
    if (e.tipo === 'CERRADO') cerrados.push({ mh: s.mh, resultado: S.etiquetaMotivo('CERRAR', e.motivoCodigo), motivo: e.motivoTexto, om: s.cierre && s.cierre.om, fecha: e.fecha });
  }));
  const conOm = semanaItems.filter((x) => x.oms.length).length;
  return {
    planta: PLANTA, corte: h, semana: S.semanaConFechas(semana),
    kpis: { activos: abiertos.length, vencidos: vencidos.length, semana: semanaItems.length, conOm, sinOm: semanaItems.length - conOm },
    vencidos, semanaItems, cambios: cambios.sort((a, b) => a.fecha.localeCompare(b.fecha)), cerrados: cerrados.sort((a, b) => a.fecha.localeCompare(b.fecha))
  };
}
function actualizarWa() {
  const d = datosWa($('segWaSemana').value);
  $('segWaTexto').value = textoSeguimientosWa(d);
  $('segWaConteo').textContent = `${d.kpis.semana} control(es) en la semana · ${d.kpis.sinOm} sin OM · ${d.kpis.vencidos} vencido(s)`;
}
function abrirWa() {
  const actual = semanaPmsActiva(hoy());
  const sig = S.semanaPmsDe(new Date(Date.parse(`${hoy()}T12:00:00Z`) + 7 * 86400000).toISOString().slice(0, 10));
  const lista = [...new Set([...ultimasSemanasPms(3), sig])];
  $('segWaSemana').innerHTML = lista.map((w) => `<option value="${w}">${w}${w === actual ? ' (actual)' : ''}</option>`).join('');
  $('segWaSemana').value = actual;
  actualizarWa();
  abrirModal('segModalWa', 'segWaTexto');
}
async function copiarWa() {
  const t = $('segWaTexto').value;
  try { await navigator.clipboard.writeText(t); toast('Texto copiado.', 'success'); } catch { $('segWaTexto').select(); toast('Selecciona el texto y cópialo (Ctrl+C).', 'warning'); }
}
async function abrirEnWhatsapp() {
  const t = $('segWaTexto').value;
  if (!t) return;
  const plan = planEnvioWa(t, { puedeCompartir: !!navigator.share, movil: /Android|iPhone|iPad/i.test(navigator.userAgent || '') });
  if (plan.modo === 'compartir') { navigator.share({ text: t }).catch(() => {}); return; }
  if (plan.modo === 'copiar') {
    let ok = false;
    try { await navigator.clipboard.writeText(t); ok = true; } catch { /* sin portapapeles */ }
    toast(ok ? 'Texto largo: se copió completo; pégalo en el chat que se abre (el enlace directo lo cortaría).' : 'Texto largo: usa «Copiar texto» y pégalo en WhatsApp.', ok ? 'success' : 'warning');
  }
  window.open(plan.url, '_blank', 'noopener');
}

// -------------------------------------------------------------------- PDF/CSV
function filaSeg(s) {
  const u = S.ultimoControl(s);
  return [s.mh, s.area || '—', s.titulo, S.textoOrigen(s.origen), (s.puntos || []).map((p) => p.nombre).join(', ') || '—', `cada ${frec(s)} d`, s.estado === 'CERRADO' ? '—' : `${fechaCL(s.proximoControl, '—')} (${semanaDe(s)})`, S.ETIQUETA_ESTADO[S.estadoDerivado(s, hoy())], u ? `${fechaCL(u.fecha)}${u.nota ? ` · ${u.nota}` : ''}` : '—'];
}
async function exportarPdf() {
  const h = hoy();
  const sem = $('segFiltroSemana').value || semanaPmsActiva(h);
  const d = datosWa(sem);
  const lista = visibles();
  const ahora = new Date();
  const cab = ['Equipo', 'Área', 'Título', 'Origen', 'Puntos', 'Frecuencia', 'Próximo control', 'Estado', 'Último control'];
  const semanaFilas = d.semanaItems.map((x) => { const s = state.segs.find((y) => y.mh === x.mh && y.proximoControl === x.proximoControl) || x; return [x.mh, x.area || '—', x.titulo, fechaCL(x.proximoControl), x.oms.length ? x.oms.map((o) => `OM ${o.numeroOrden || 's/n'} (${[o.tipoOrden, o.estadoSAP].filter(Boolean).join(' · ') || 's/i'})`).join('\n') : 'Sin OM en la semana', (s.puntos || []).map((p) => p.nombre).join(', ') || '—']; });
  await generateCorporatePdf({
    title: 'Seguimientos de condición',
    subtitle: subtituloPdf(`Semana ${sem} · ${$('segFiltroArea').value || 'todas las áreas'}`),
    reference: referenciaPdf(PREFIJO_PDF, ahora),
    status: { text: d.kpis.vencidos ? `${d.kpis.vencidos} VENCIDO(S)` : 'AL DÍA', tone: d.kpis.vencidos ? 'critical' : 'normal' },
    meta: [
      { label: 'Emisión', value: fechaCL(h) },
      { label: 'Semana PMS', value: `${sem} (${fechaCL(d.semana.inicio)} al ${fechaCL(d.semana.fin)})` },
      { label: 'Área', value: $('segFiltroArea').value || 'Todas' },
      { label: 'Seguimientos en la vista', value: String(lista.length) }
    ],
    kpis: [
      { label: 'Activos', value: String(d.kpis.activos), tone: 'navy' },
      { label: 'Vencidos', value: String(d.kpis.vencidos), tone: d.kpis.vencidos ? 'critical' : 'normal' },
      { label: 'Semana PMS', value: String(d.kpis.semana), sub: `${d.kpis.conOm} con OM · ${d.kpis.sinOm} sin OM`, tone: d.kpis.sinOm ? 'warning' : 'normal' },
      { label: 'Acortados 30 d', value: String(S.kpisSeguimientos(state.segs, h, sem).acortados30), tone: 'warning' }
    ],
    sections: [
      { heading: `Controles de la semana ${sem} (con OM)`, table: { headers: ['Equipo', 'Área', 'Título', 'Vence', 'OM de la semana', 'Puntos'], rows: semanaFilas.length ? semanaFilas : [['—', '—', 'Sin controles en la semana', '—', '—', '—']] } },
      { heading: 'Vencidos', table: { headers: ['Equipo', 'Área', 'Título', 'Frecuencia', 'Atraso', 'Último control'], rows: d.vencidos.length ? d.vencidos.map((v) => [v.mh, v.area || '—', v.titulo, `cada ${v.frecuenciaDias} d`, `${v.diasAtraso} d`, `${fechaCL(v.ultimoControl, '—')}${v.ultimoDetalle ? `\n${v.ultimoDetalle}` : ''}`]) : [['—', '—', 'Sin vencidos', '—', '—', '—']] } },
      { heading: 'Cambios de frecuencia y motivos (7 días)', table: { headers: ['Fecha', 'Equipo', 'De → a', 'Motivo'], rows: d.cambios.length ? d.cambios.map((c) => [fechaCL(c.fecha), c.mh, `${c.de} → ${c.a} d`, c.motivo || '—']) : [['—', '—', '—', 'Sin cambios']] } },
      { heading: 'Cerrados en el período (7 días)', table: { headers: ['Fecha', 'Equipo', 'Resultado', 'Motivo', 'OM'], rows: d.cerrados.length ? d.cerrados.map((c) => [fechaCL(c.fecha), c.mh, c.resultado || '—', c.motivo || '—', c.om || '—']) : [['—', '—', 'Sin cierres', '—', '—']] } },
      { heading: 'Seguimientos en la vista', table: { headers: cab, rows: lista.length ? lista.map(filaSeg) : [['—', '—', 'Sin seguimientos', '—', '—', '—', '—', '—', '—']] } }
    ],
    fileName: nombreArchivoPdf('Seguimientos', sem, ahora)
  });
}

async function exportarPdfEquipo() {
  const mh = state.detalleMh;
  if (!mh) return;
  const hist = S.historialEquipo(state.segs, mh);
  const ahora = new Date();
  const sections = [];
  hist.forEach((s) => {
    const ctrls = S.controlesOrdenados(s);
    const puntos = [...new Set([...(s.puntos || []).map((p) => p.nombre), ...ctrls.flatMap((c) => (c.resultados || []).map((r) => r.punto))])];
    sections.push({ heading: `${s.titulo} · ${S.ETIQUETA_ESTADO[S.estadoDerivado(s, hoy())]}`, paragraphs: [`Origen: ${S.textoOrigen(s.origen)}`, `Puntos: ${puntos.join(', ') || '—'} · cada ${frec(s)} d · próximo ${s.estado === 'CERRADO' ? '—' : fechaCL(s.proximoControl, '—')}`, ...(s.motivo ? [`Motivo: ${s.motivo}`] : []), ...(s.cierre ? [`Cierre ${fechaCL(s.cierre.fecha, '')}: ${S.etiquetaMotivo('CERRAR', s.cierre.resultado)} · ${s.cierre.motivo}`] : [])] });
    if (ctrls.length) sections.push({ heading: `Controles · ${s.titulo}`, table: { headers: ['Fecha', ...puntos, 'Decisión', 'Observación'], rows: ctrls.map((c) => [fechaCL(c.fecha), ...puntos.map((p) => { const r = (c.resultados || []).find((x) => x.punto === p); return r ? `${r.valor === null ? 's/d' : numCL(r.valor, 2)}${r.unidad ? ` ${r.unidad}` : ''}${r.nivel && r.nivel !== 'NORMAL' && r.nivel !== 'SIN_DATO' ? ` ${r.nivel}` : ''}` : '—'; }), c.decision || '—', c.nota || '—']) } });
    sections.push({ heading: `Historial de cambios · ${s.titulo}`, timeline: { items: S.eventosOrdenados(s).map((e) => { const t = textoEvento(s, e); return { fecha: e.fecha, titulo: t.titulo, detalle: [t.detalle, t.por].filter(Boolean).join(' · '), tone: e.tipo === 'FRECUENCIA_ACORTADA' ? 'warning' : (e.tipo === 'CERRADO' ? 'normal' : 'info') }; }) } });
  });
  await generateCorporatePdf({
    title: `Seguimiento de condición · ${mh}`,
    subtitle: subtituloPdf(area(mh) || (hist[0] && hist[0].area) || ''),
    reference: referenciaPdf(PREFIJO_PDF, ahora, mh),
    status: { text: hist.some((s) => S.estadoDerivado(s, hoy()) === 'vencido') ? 'VENCIDO' : 'VIGENTE', tone: hist.some((s) => S.estadoDerivado(s, hoy()) === 'vencido') ? 'critical' : 'info' },
    meta: [{ label: 'Equipo', value: mh }, { label: 'Emisión', value: fechaCL(hoy()) }, { label: 'Seguimientos', value: `${hist.filter((s) => s.estado !== 'CERRADO').length} abiertos · ${hist.filter((s) => s.estado === 'CERRADO').length} cerrados` }],
    kpis: [],
    sections: sections.length ? sections : [{ heading: 'Sin seguimientos', paragraphs: ['Este equipo no tiene seguimientos registrados.'] }],
    unaHoja: true,
    fileName: nombreArchivoPdf('Seguimiento', mh, ahora)
  });
}

function exportarCsv() {
  const filas = S.filasCsvSeguimientos(visibles(), hoy());
  const csv = `\ufeff${filas.map((f) => f.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n')}`;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `Seguimientos_${hoy()}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------------------------------------------------------------- sugerencias
async function buscarSugerencias() {
  $('segSugEstado').textContent = 'Revisando Mediciones TAG, aceite y Dynamox…';
  $('segSugBtn').setAttribute('disabled', '');
  const h = hoy();
  const leer = (clave, consulta, ttlMs) => leerConCache({ clave, consulta, ttlMs, alRecibir: () => {} }).catch(() => null);
  const [tag, aceite, pred] = await Promise.all([
    sincronizarPorEquipo({ clave: 'rtdb_tag_sync_v1', ruta: COL.medicionesTag || 'moncon_mediciones_tag_v1', alRecibir: () => {} }).catch(() => null),
    leer('rtdb_aceite_historico_v1', ref(db, COL.analisisAceite || 'moncon_analisis_aceite_v1'), 15 * 60 * 1000),
    leer('rtdb_predictivos_paradas', ref(db, 'resultados_predictivos_v1'), 15 * 60 * 1000)
  ]);
  const cand = [...candidatosTag(tag || {}, { hoy: h }), ...candidatosAceite(aceite || {}, { hoy: h }), ...candidatosDynamox(pred || {})];
  state.sugerencias = S.sugerenciasSeguimiento(cand, state.segs);
  $('segSugBtn').removeAttribute('disabled');
  pintarSugerencias();
}
function pintarSugerencias() {
  const l = state.sugerencias;
  $('segSugEstado').textContent = l.length ? `${l.length} equipo(s) sin seguimiento abierto` : 'Sin sugerencias: todo lo que está en A1/A2, aceite en alerta o anomalía ya tiene seguimiento.';
  $('segSugLista').innerHTML = l.map((c, i) => `<li class="flex flex-wrap items-center justify-between gap-2 rounded-md border border-gray-200 px-3 py-2 dark:border-gray-800">
    <div class="min-w-0 text-xs"><span class="mono font-semibold text-gray-900 dark:text-gray-50">${esc(c.mh)}</span> · ${esc(area(c.mh) || 'Sin área')} · ${chip(S.TIPOS_ORIGEN[c.fuente] || c.fuente, c.nivel === 'A2' ? TONO_ESTADO.vencido : TONO_ESTADO.hoy)}
      <div class="mt-0.5 text-gray-700 dark:text-gray-300">${esc(c.detalle)}${c.fecha ? ` · ${esc(fechaCL(c.fecha))}` : ''}</div></div>
    ${botonRol('sugerencia', 'Crear seguimiento', 'fa-plus', `data-i="${i}"`)}
  </li>`).join('');
  aplicarRoles($('segSugLista'));
}

// ------------------------------------------------------------------- arranque
function parametrosNuevo() {
  let p;
  try { p = new URLSearchParams(location.search); } catch { return; }
  if (p.get('nuevo') !== '1') return;
  abrirNuevo({
    mh: S.mhValido(p.get('mh')), origen: p.get('origen') || 'manual', detalle: p.get('detalle') || '', om: p.get('om') || '',
    titulo: p.get('titulo') || '', motivo: p.get('motivo') || '', puntos: String(p.get('puntos') || '').split(',').map((x) => x.trim()).filter(Boolean),
    hallazgoId: p.get('hallazgoId') || '', intervencionId: p.get('intervencionId') || '', muestraId: p.get('muestraId') || '', frecuencia: Number(p.get('frecuencia')) || 7
  });
  try { const u = new URL(location.href); ['nuevo', 'origen', 'detalle', 'om', 'titulo', 'motivo', 'puntos', 'hallazgoId', 'intervencionId', 'muestraId', 'frecuencia'].forEach((k) => u.searchParams.delete(k)); history.replaceState(null, '', u); } catch { /* sin URL */ }
}

// ----------------------------------------------------------------- migración
// Solo administrador. Lecturas de una vez (get), nunca en vivo. «Aplicar» pide
// confirmar y, justo antes de escribir, vuelve a leer el módulo y quita con
// parcheSoloNuevas lo que haya aparecido desde la vista previa.
const PREFIJOS_MIG = [['HAL_', 'Hallazgos en seguimiento'], ['MIG_I_', 'Intervenciones / emergentes'], ['MIG_C_', 'Ciclos acotados']];
const mig = { plan: /** @type {any} */ (null), confirmar: false, ocupado: false };
const valorDe = async (consulta) => { const s = await get(consulta); return (s && s.val && s.val()) || {}; };
const cicloEstandarMig = (mh, areaCfg) => cicloEstandarDias(obtenerReglasArea(areaCfg || area(mh)), CONFIG_PLANTA.operativo);
function conteoPorPrefijo(items) {
  const c = Object.fromEntries(PREFIJOS_MIG.map(([p]) => [p, 0]));
  (items || []).filter((x) => x.accion === 'nuevo').forEach((x) => { const p = PREFIJOS_MIG.find(([k]) => String(x.llave).startsWith(k)); if (p) c[p[0]] += 1; });
  return c;
}
function botonAplicarMig() {
  const b = $('segMigAplicar');
  const n = mig.plan ? mig.plan.resumen.nuevos : 0;
  b.textContent = mig.confirmar ? `Confirmar: crear ${n} seguimiento(s)` : 'Aplicar (solo llaves nuevas)';
  if (!mig.plan || !n || mig.ocupado) b.setAttribute('disabled', ''); else b.removeAttribute('disabled');
}
function pintarMigracion() {
  const p = mig.plan;
  if (!p) return;
  const c = conteoPorPrefijo(p.items);
  const r = p.resumen;
  $('segMigResumen').innerHTML = `${r.nuevos} nuevo(s) · ${r.existentes} ya en el módulo · ${r.omitidos} omitido(s)`
    + `<span class="mt-1 block font-normal text-gray-700 dark:text-gray-300">${PREFIJOS_MIG.map(([k, t]) => `<span class="mono">${esc(k)}</span> ${esc(t)}: <b>${c[k]}</b>`).join(' · ')}</span>`
    + (mig.confirmar ? `<span class="mt-2 block rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">Se crearán ${r.nuevos} seguimiento(s) en el módulo. No cambia hallazgos, intervenciones ni Ciclos. Presiona «Confirmar» para escribir o «Cancelar» para salir sin cambios.</span>` : '');
  const tono = { nuevo: 'text-emerald-800 dark:text-emerald-300', existe: 'text-gray-600 dark:text-gray-400', omitido: 'text-amber-800 dark:text-amber-300' };
  const etq = { nuevo: 'Nuevo', existe: 'Ya existe', omitido: 'Omitido' };
  const orden = { nuevo: 0, omitido: 1, existe: 2 };
  const items = [...p.items].sort((a, b) => (orden[a.accion] - orden[b.accion]) || String(a.mh).localeCompare(String(b.mh)));
  $('segMigLista').innerHTML = items.length ? items.map((x) => `<li class="rounded-md border border-gray-200 px-3 py-2 dark:border-gray-800" data-mig-llave="${esc(x.llave)}" data-mig-accion="${esc(x.accion)}">
      <div class="flex flex-wrap items-center justify-between gap-2"><span class="font-medium text-gray-900 dark:text-gray-50">${esc(textoItemMigracion(x))}</span><span class="font-semibold ${tono[x.accion] || ''}">${esc(etq[x.accion] || x.accion)}</span></div>
      <div class="mono text-gray-600 dark:text-gray-400">${esc(x.llave || '—')}${x.proximo ? ` · próximo ${esc(fechaCL(x.proximo, x.proximo))}` : ''}${x.razon ? ` · ${esc(x.razon)}` : ''}</div></li>`).join('')
    : '<li class="text-gray-600 dark:text-gray-400">No hay seguimientos por migrar.</li>';
  mostrarError('segMigError', p.problemas);
  botonAplicarMig();
}
async function abrirMigracion() {
  if (!esAdmin()) return;
  mig.plan = null; mig.confirmar = false; mig.ocupado = true;
  $('segMigResumen').textContent = 'Leyendo hallazgos, intervenciones y Ciclos…';
  $('segMigLista').innerHTML = '';
  mostrarError('segMigError', []);
  botonAplicarMig();
  abrirModal('segModalMigracion', 'segMigCancelar');
  try {
    const nodoHall = COL.hallazgos || 'moncon_hallazgos_v4';
    const [activos, legado, intervenciones, ciclosConfig, existentes] = await Promise.all([
      valorDe(query(ref(db, nodoHall), orderByChild('estado'), equalTo('ACTIVO'))),
      valorDe(query(ref(db, nodoHall), orderByChild('estado'), equalTo('EN_SEGUIMIENTO'))),
      valorDe(ref(db, rutaIntervencionesBase(COL))),
      valorDe(ref(db, COL.ciclosConfig || 'moncon_ciclos_config_v3')),
      valorDe(ref(db, RUTA))
    ]);
    const hallazgos = Object.entries({ ...activos, ...legado }).map(([k, h]) => (h && typeof h === 'object' ? { ...h, id: h.id || k } : h));
    mig.plan = planMigracion({ hallazgos, intervenciones, ciclosConfig, existentes, hoy: hoy(), por: quien(), ahora: Date.now(), cicloEstandar: cicloEstandarMig });
  } catch (err) {
    $('segMigResumen').textContent = '';
    mostrarError('segMigError', [`No se pudo preparar la vista previa: ${err && err.message ? err.message : err}`]);
  }
  mig.ocupado = false;
  pintarMigracion();
  botonAplicarMig();
}
async function aplicarMigracion() {
  if (!esAdmin() || !mig.plan || mig.ocupado || !mig.plan.resumen.nuevos) return;
  if (!mig.confirmar) { mig.confirmar = true; pintarMigracion(); $('segMigAplicar').focus(); return; }
  mig.ocupado = true; botonAplicarMig();
  try {
    const ahora = await valorDe(ref(db, RUTA));
    const parche = parcheSoloNuevas(mig.plan.parche, ahora);
    const problemas = S.parcheSoloAgrega(ahora, parche);
    if (problemas.length) throw new Error(problemas[0]);
    const n = Object.keys(parche).length;
    if (n) {
      await update(ref(db, RUTA), parche);
      const c = conteoPorPrefijo(mig.plan.items.filter((x) => parche[`${x.mh}/${x.llave}`]));
      auditar('migracion', '', `${n} nuevos · ${PREFIJOS_MIG.map(([k]) => `${k}${c[k]}`).join(' ')}`);
    }
    const saltados = mig.plan.resumen.nuevos - n;
    toast(`Migración aplicada: ${n} seguimiento(s) nuevo(s)${saltados ? ` · ${saltados} ya habían aparecido y se saltaron` : ''}.`, 'success');
    mig.ocupado = false;
    cerrarModal('segModalMigracion');
  } catch (err) {
    mig.ocupado = false;
    mostrarError('segMigError', [`No se aplicó: ${err && err.message ? err.message : err}`]);
    botonAplicarMig();
  }
}

function enlazar() {
  const rerender = debounce(() => pintarLista(), 120);
  ['segFiltroArea', 'segFiltroOrigen', 'segFiltroEstado', 'segFiltroSemana', 'segFiltroSinOm'].forEach((id) => $(id).addEventListener('change', pintarLista));
  $('segBuscar').addEventListener('input', rerender);
  const abrirFila = (ev) => { const f = ev.target.closest('[data-mh]'); if (f) abrirDetalle(f.dataset.mh); };
  $('segTablaCuerpo').addEventListener('click', abrirFila);
  $('segTablaCuerpo').addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); abrirFila(ev); } });
  $('segListaMovil').addEventListener('click', abrirFila);
  $('segBtnNuevo').addEventListener('click', () => abrirNuevo());
  $('segDetNuevoBtn').addEventListener('click', () => abrirNuevo({ mh: state.detalleMh }));
  $('segDetCerrarBtn').addEventListener('click', () => abrirDetalle(''));
  $('segDetPdfBtn').addEventListener('click', () => exportarPdfEquipo().catch((e) => toast(`PDF: ${e.message}`, 'error')));
  $('segDetalle').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-accion]');
    if (!b || b.hasAttribute('disabled')) return;
    const s = buscarSeg(b.dataset.seg);
    if (!s) return;
    ({ control: () => abrirControl(s), frecuencia: () => abrirFrecuencia(s), puntos: () => abrirPuntos(s), cerrar: () => abrirCerrar(s), pausar: () => pausarReanudar(s, true), reanudar: () => pausarReanudar(s, false) })[b.dataset.accion]?.();
  });
  $('segSugBtn').addEventListener('click', () => buscarSugerencias().catch((e) => { $('segSugEstado').textContent = `No se pudo revisar: ${e.message}`; $('segSugBtn').removeAttribute('disabled'); }));
  $('segSugLista').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-accion="sugerencia"]');
    if (!b || b.hasAttribute('disabled')) return;
    const c = state.sugerencias[Number(b.dataset.i)];
    if (c) abrirNuevo({ mh: c.mh, origen: c.fuente, detalle: c.detalle, titulo: c.fuente === 'aceite' ? `Aceite ${(c.puntos[0] && c.puntos[0].nombre) || ''}`.trim() : (c.fuente === 'dynamox' ? 'Anomalía Dynamox' : `Vibración ${c.nivel}`), motivo: c.detalle, puntos: c.puntos, frecuencia: c.nivel === 'A2' ? 3 : 7 });
  });
  // Diálogos
  $('segNMh').addEventListener('change', cargarPuntosNuevo);
  $('segNMh').addEventListener('input', debounce(cargarPuntosNuevo, 300));
  $('segNPuntos').addEventListener('change', (ev) => { const i = ev.target.closest('input[data-punto]'); if (i) { if (i.checked) state.nuevo.marcados.add(i.dataset.punto); else state.nuevo.marcados.delete(i.dataset.punto); } });
  $('segNPuntoAgregar').addEventListener('click', () => { const p = S.normalizarPunto({ nombre: $('segNPuntoExtra').value, fuente: 'manual' }); if (!p) return; if (!state.nuevo.puntos.some((x) => x.nombre.toUpperCase() === p.nombre.toUpperCase())) state.nuevo.puntos.push(p); state.nuevo.marcados.add(p.id); $('segNPuntoExtra').value = ''; pintarPuntosNuevo(); });
  $('segPAgregar').addEventListener('click', () => { const p = S.normalizarPunto({ nombre: $('segPExtra').value, fuente: 'manual' }); if (!p) return; const marc = new Set([...$('segPPuntos').querySelectorAll('input[data-punto]:checked')].map((i) => i.dataset.punto)); if (!state.puntosEdit.some((x) => x.nombre.toUpperCase() === p.nombre.toUpperCase())) state.puntosEdit.push(p); marc.add(p.id); $('segPPuntos').innerHTML = state.puntosEdit.map((x) => casillaPunto(x, 'segPP', marc.has(x.id))).join(''); $('segPExtra').value = ''; });
  $('segNGuardar').addEventListener('click', guardarNuevo);
  $('segCGuardar').addEventListener('click', guardarControl);
  $('segCDecision').addEventListener('change', cambiarDecision);
  $('segFGuardar').addEventListener('click', guardarFrecuencia);
  $('segFNueva').addEventListener('input', motivosSegunFrecuencia);
  $('segXGuardar').addEventListener('click', guardarCerrar);
  $('segPGuardar').addEventListener('click', guardarPuntos);
  $('segBtnWhatsapp').addEventListener('click', abrirWa);
  $('segWaSemana').addEventListener('change', actualizarWa);
  $('segWaCopiar').addEventListener('click', copiarWa);
  $('segWaAbrir').addEventListener('click', abrirEnWhatsapp);
  $('segBtnPdf').addEventListener('click', () => exportarPdf().catch((e) => toast(`PDF: ${e.message}`, 'error')));
  $('segBtnCsv').addEventListener('click', exportarCsv);
  const modales = { segModalNuevo: ['segNCerrarBtn', 'segNCancelar'], segModalControl: ['segCCerrarBtn', 'segCCancelar'], segModalFrecuencia: ['segFCerrarBtn', 'segFCancelar'], segModalCerrar: ['segXCerrarBtn', 'segXCancelar'], segModalPuntos: ['segPCerrarBtn', 'segPCancelar'], segModalWa: ['segWaCerrarBtn'], segModalMigracion: ['segMigCerrarBtn', 'segMigCancelar'] };
  Object.entries(modales).forEach(([m, botones]) => {
    botones.forEach((b) => $(b).addEventListener('click', () => cerrarModal(m)));
    $(m).addEventListener('click', (ev) => { if (ev.target === $(m)) cerrarModal(m); });
  });
  document.addEventListener('keydown', (ev) => { if (ev.key !== 'Escape') return; const abierto = Object.keys(modales).find((m) => !$(m).classList.contains('hidden')); if (abierto) cerrarModal(abierto); });
  if (esAdmin()) {
    $('segBtnMigrar').addEventListener('click', () => { abrirMigracion().catch((e) => toast(`Migración: ${e.message}`, 'error')); });
    $('segMigAplicar').addEventListener('click', () => { aplicarMigracion().catch((e) => toast(`Migración: ${e.message}`, 'error')); });
  } else $('segBtnMigrar').remove(); // solo administrador
}

function iniciar() {
  enlazar();
  render();
  escuchar(() => onValue(ref(db, RUTA), (snap) => {
    state.raw = snap.val() || {};
    state.segs = S.listaSeguimientos(state.raw);
    state.cargado = true;
    render();
  }, (err) => { state.cargado = true; render(); toast(`No se pudo leer seguimientos: ${err.message}`, 'error'); }));
  leerConCache({ clave: 'rtdb_activos_criticos', consulta: ref(db, COL.activosCriticos || 'activos_criticos'), ttlMs: TTL_LECTURA.activosCriticos, alRecibir: (v) => { state.activos = v || {}; if (state.detalleMh) pintarDetalle(); } });
  leerConCache({ clave: 'rtdb_sensores_dynamox', consulta: ref(db, COL.sensoresDynamox || 'moncon_sensores_dynamox_v1'), ttlMs: TTL_LECTURA.sensoresDynamox, alRecibir: (v) => { state.sensores = v || {}; }, alError: () => {} });
  suscribirVentanaDelta({
    clave: 'rtdb_sap_ventana_v3',
    ruta: COL.sapOrdenesV2 || 'sap_ordenes_v2',
    consultaCompleta: query(ref(db, COL.sapOrdenesV2 || 'sap_ordenes_v2'), limitToLast(600)),
    ventana: (m) => m || {},
    ttlCompletoMs: TTL_LECTURA.sapVentanaCompleta,
    alRecibir: (val) => { state.ordenes = Object.values(val || {}).filter((o) => o && typeof o === 'object'); render(); }
  });
  let mh = '';
  try { mh = S.mhValido(new URLSearchParams(location.search).get('mh')); } catch { /* sin URL */ }
  if (mh) abrirDetalle(mh, { enfocar: false });
  parametrosNuevo();
}

if (window.MonconAuth && window.MonconAuth.user) iniciar();
else document.addEventListener('moncon-auth-ready', iniciar, { once: true });
