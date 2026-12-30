// ============================================================================
// linea-tiempo-equipo.js — Hoja de vida del equipo en orden cronológico
// ----------------------------------------------------------------------------
// Módulo puro (sin Firebase ni DOM). Junta en una sola lista lo que el Centro
// 360° ya cargó para un MH: mediciones de vibración (TAG y Dynamox), muestras
// de aceite, hallazgos, órdenes SAP, detenciones de Paradas y la última medición del ciclo. No hace
// lecturas nuevas a la base. Vibración según ISO 20816 (umbrales-norma.js).
// ============================================================================

import { evaluarVibracionIso, normalizarSeveridadHallazgo, esHallazgoAbierto } from './umbrales-norma.js?v=2026-12-26r31';
import { obtenerTipoIntervencion, normalizarIntervencion } from './intervenciones-core.js?v=2026-12-30v2';

export function fechaIso(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  if (/^\d{5}$/.test(s)) {
    const ms = (Number(s) - 25569) * 86400000;
    return Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : '';
  }
  const m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  if (/^\d{10,13}$/.test(s)) {
    const n = Number(s);
    return new Date(s.length === 10 ? n * 1000 : n).toISOString().slice(0, 10);
  }
  return '';
}


/**
 * @param {object} d  currentData del Centro 360° más `series` (availableSeries)
 * @returns {Array<{fecha, tipo, titulo, detalle, nivel}>} de la más nueva a la más antigua.
 *   nivel: código del semáforo (NORMAL, PRECAUCION, ALERTA, CRITICO, SIN_DATO)
 */
export function construirLineaTiempo(d = {}) {
  const ev = [];

  // Vibración: un evento por fecha con el máximo global en mm/s.
  const maxPorFecha = {};
  (d.series || []).forEach((s) => {
    if (!s || s.source !== 'vib' || s.unit !== 'mm/s') return;
    (s.points || []).forEach((p) => {
      const f = fechaIso(p.fecha);
      if (!f || !Number.isFinite(p.val)) return;
      if (maxPorFecha[f] === undefined || p.val > maxPorFecha[f]) maxPorFecha[f] = p.val;
    });
  });
  const fechasVib = new Set(Object.keys(maxPorFecha));
  (d.vibRecords || []).forEach((r) => { const f = fechaIso(r && r.fecha); if (f) fechasVib.add(f); });
  fechasVib.forEach((f) => {
    const v = maxPorFecha[f];
    ev.push({
      fecha: f,
      tipo: 'Vibración',
      titulo: v !== undefined ? `Medición, máximo ${v.toFixed(2)} mm/s` : 'Medición registrada',
      detalle: v !== undefined ? evaluarVibracionIso(v, d.asset || {}).zona : '',
      nivel: v === undefined ? 'SIN_DATO' : evaluarVibracionIso(v, d.asset || {}).nivel
    });
  });

  // Aceite: una muestra por componente y fecha.
  Object.values(d.oilComponents || {}).forEach((comp) => {
    if (!comp || !Array.isArray(comp.samples)) return;
    const nombre = comp.id && comp.id !== 'GENERAL' ? comp.id : (comp.sheetName || '');
    const vistas = new Set();
    comp.samples.forEach((s) => {
      const f = fechaIso(s && s.fecha);
      if (!f || vistas.has(f)) return;
      vistas.add(f);
      const estado = String((s && (s.estado || s.condicion || s.diagnostico)) || '').trim();
      const up = estado.toUpperCase();
      ev.push({
        fecha: f,
        tipo: 'Aceite',
        titulo: `Muestra${nombre ? ` ${nombre}` : ''}`,
        detalle: estado,
        nivel: /CRIT|ANORMAL|ROJO/.test(up) ? 'CRITICO' : /ALERTA/.test(up) ? 'ALERTA' : /PRECAU|AMARILL/.test(up) ? 'PRECAUCION' : estado ? 'NORMAL' : 'SIN_DATO'
      });
    });
  });

  // Hallazgos.
  (d.hallazgos || []).forEach((h) => {
    const f = fechaIso(h && (h.fecha || h.fechaCreacion || h.createdAt));
    if (!f) return;
    const crit = String(h.criticidad || h.severidad || '').toUpperCase();
    const estado = String(h.estado || 'ACTIVO').toUpperCase();
    const cerrado = !esHallazgoAbierto(h);
    ev.push({
      fecha: f,
      tipo: 'Hallazgo',
      titulo: `${crit ? `${crit.charAt(0)}${crit.slice(1).toLowerCase()}` : 'Hallazgo'}, ${estado.toLowerCase()}`,
      detalle: String(h.descripcion || h.sintoma || h.detalle || '').slice(0, 140),
      nivel: cerrado ? 'NORMAL' : normalizarSeveridadHallazgo(crit)
    });
  });

  // Órdenes SAP: notificación y cierre como eventos separados.
  (d.sapOrders || []).forEach((o) => {
    if (!o) return;
    const num = o.numeroOrden || o.numeroAviso || '';
    const trabajo = String(o.descripcionTrabajo || '').slice(0, 140);
    const fNoti = fechaIso(o.fechaNotificacion);
    const fCierre = fechaIso(o.fechaCierre);
    if (fNoti) ev.push({ fecha: fNoti, tipo: 'SAP', titulo: `Orden ${num} notificada`, detalle: trabajo, nivel: 'SIN_DATO' });
    if (fCierre) ev.push({ fecha: fCierre, tipo: 'SAP', titulo: `Orden ${num} cerrada (${o.estadoSAP || 'CTEC'})`, detalle: trabajo, nivel: 'NORMAL' });
  });

  // Detenciones registradas en Paradas (moncon_paradas_v1/detenciones).
  (d.detenciones || []).forEach((det) => {
    const f = fechaIso(det && det.fecha);
    if (!f) return;
    const imprevista = det.imprevista !== undefined ? Boolean(det.imprevista) : String(det.tipo || '').trim().toUpperCase() !== 'PLANIFICADA';
    const catastrofica = imprevista && Boolean(det.catastrofica);
    const horas = Math.max(0, Number(det.horas) || 0);
    ev.push({
      fecha: f,
      tipo: 'Detención',
      titulo: `Detención ${catastrofica ? 'catastrófica' : (imprevista ? 'imprevista' : 'planificada')}${horas ? `, ${String(Math.round(horas * 10) / 10).replace('.', ',')} h` : ''}`,
      detalle: String(det.nota || det.motivo || '').slice(0, 140),
      nivel: catastrofica ? 'CRITICO' : (imprevista ? 'ALERTA' : 'SIN_DATO')
    });
  });

  // Intervenciones técnicas permanentes (cambios de rodamiento, preventivas, aceite, componente).
  const listaInterv = Array.isArray(d.intervenciones)
    ? d.intervenciones
    : (d.intervenciones && typeof d.intervenciones === 'object' ? Object.values(d.intervenciones) : []);
  listaInterv.forEach((raw) => {
    if (!raw || typeof raw !== 'object') return;
    const it = normalizarIntervencion(raw);
    const f = fechaIso(it.fecha);
    if (!f) return;
    const tipoMeta = obtenerTipoIntervencion(it.tipo);
    const seg = it.seguimiento;
    const sufSeg = seg.activo
      ? (seg.estado === 'VALIDADO' ? ' · Falla corregida' : ' · Emergente activo')
      : '';
    const detallePartes = [
      it.otSap ? `OT ${it.otSap}` : '',
      it.nota || '',
      it.autor ? `(${it.autor})` : ''
    ].filter(Boolean);
    ev.push({
      fecha: f,
      tipo: 'Intervención',
      titulo: `${tipoMeta.etiqueta}${it.componente ? ` · ${it.componente}` : ''}${sufSeg}`,
      detalle: detallePartes.join(' · ').slice(0, 140),
      nivel: seg.activo ? (seg.estado === 'VALIDADO' ? 'NORMAL' : 'ALERTA') : 'SIN_DATO'
    });
  });

  // Ciclo de medición.
  const uc = d.cicloCfg && d.cicloCfg.ultimoCiclo;
  const fCiclo = fechaIso(uc && uc.fecha);
  if (fCiclo) {
    ev.push({ fecha: fCiclo, tipo: 'Ciclo', titulo: 'Última medición del ciclo', detalle: String((uc && (uc.observacion || uc.estado)) || ''), nivel: 'SIN_DATO' });
  }

  const orden = { Detención: 0, Intervención: 1, Hallazgo: 2, SAP: 3, Aceite: 4, Vibración: 5, Ciclo: 6 };
  return ev.sort((a, b) => b.fecha.localeCompare(a.fecha) || (orden[a.tipo] - orden[b.tipo]));
}

/** Órdenes SAP sin fecha de notificación ni cierre (no entran a la línea). */
export function sapSinFecha(sapOrders = []) {
  return sapOrders.filter((o) => o && !fechaIso(o.fechaNotificacion) && !fechaIso(o.fechaCierre)).length;
}
