// @ts-check
// ============================================================================
// hallazgos-pdf-core.js — Selección y armado del PDF de hallazgos (sin DOM)
// ----------------------------------------------------------------------------
// - rangoPeriodo(): convierte "todos / un día / una semana / entre fechas" en
//   un rango de fechas ISO (la semana va de lunes a domingo).
// - filtrarParaPdf(): aplica período (por fecha de detección), estado y
//   severidades a la lista de hallazgos.
// - opcionesPdfHallazgos(): arma las opciones de generateCorporatePdf con la
//   misma estructura de los demás informes (portada, datos, 4 KPI, secciones).
// Puro: no lee ni escribe la base; se prueba en tests/hallazgos-pdf.test.mjs.
// ============================================================================

import { fechaCL, nombreArchivoPdf, referenciaPdf } from './formato-cl.js?v=2026-12-28c';

export const ESTADOS_CERRADOS = ['RESUELTO', 'CERRADO', 'MITIGADO'];
const ESTADOS_FUERA = ['RESUELTO', 'CERRADO', 'MITIGADO', 'DESCARTADO'];

export const SEVERIDADES = ['CRITICA', 'ALTA', 'MEDIA'];
const ETIQUETA_SEV = { CRITICA: 'Crítica', ALTA: 'Alta', MEDIA: 'Media' };
const TONO_SEV = { CRITICA: 'critical', ALTA: 'warning', MEDIA: 'info' };
const ORDEN_SEV = { CRITICA: 0, ALTA: 1, MEDIA: 2 };

function isoDe(fecha) {
  const y = fecha.getFullYear();
  const m = String(fecha.getMonth() + 1).padStart(2, '0');
  const d = String(fecha.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function fechaDeIso(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** dd-mm-aaaa para mostrar. */
export function fechaCorta(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : (iso || '—');
}

/** Lunes y domingo de la semana que contiene la fecha ISO. */
export function semanaDe(iso) {
  const f = fechaDeIso(iso);
  if (!f) return null;
  const dia = (f.getDay() + 6) % 7; // lunes = 0
  const lunes = new Date(f.getFullYear(), f.getMonth(), f.getDate() - dia);
  const domingo = new Date(lunes.getFullYear(), lunes.getMonth(), lunes.getDate() + 6);
  return { desde: isoDe(lunes), hasta: isoDe(domingo) };
}

/**
 * sel.periodo: 'todos' | 'dia' | 'semana' | 'rango'
 * sel.fecha (día o cualquier día de la semana), sel.desde, sel.hasta (ISO).
 * Devuelve { desde, hasta, texto } o null cuando es "todos".
 */
export function rangoPeriodo(sel = {}) {
  const periodo = sel.periodo || 'todos';
  if (periodo === 'dia' && fechaDeIso(sel.fecha)) {
    const d = String(sel.fecha).slice(0, 10);
    return { desde: d, hasta: d, texto: `Día ${fechaCorta(d)}` };
  }
  if (periodo === 'semana' && fechaDeIso(sel.fecha)) {
    const s = semanaDe(sel.fecha);
    return { ...s, texto: `Semana ${fechaCorta(s.desde)} al ${fechaCorta(s.hasta)}` };
  }
  if (periodo === 'rango' && (fechaDeIso(sel.desde) || fechaDeIso(sel.hasta))) {
    let desde = fechaDeIso(sel.desde) ? String(sel.desde).slice(0, 10) : '0000-01-01';
    let hasta = fechaDeIso(sel.hasta) ? String(sel.hasta).slice(0, 10) : '9999-12-31';
    if (desde > hasta) [desde, hasta] = [hasta, desde];
    const t1 = desde === '0000-01-01' ? 'el inicio' : fechaCorta(desde);
    const t2 = hasta === '9999-12-31' ? 'hoy' : fechaCorta(hasta);
    return { desde, hasta, texto: `Del ${t1} al ${t2}` };
  }
  return null;
}

/**
 * ¿El hallazgo está en un estado cerrado?
 * @param {Moncon.Hallazgo|null|undefined} f
 * @returns {boolean}
 */
export function esCerrado(f) {
  return ESTADOS_CERRADOS.includes(String((f && f.estado) || '').toUpperCase());
}

function esActivo(f) {
  return !ESTADOS_FUERA.includes(String((f && f.estado) || '').toUpperCase());
}

/**
 * sel.estado: 'activos' | 'resueltos' | 'todos'
 * sel.severidades: ['CRITICA', 'ALTA', 'MEDIA'] (vacío = todas)
 */
export function filtrarParaPdf(lista, sel = {}) {
  const rango = rangoPeriodo(sel);
  const estado = sel.estado || 'todos';
  const sevs = Array.isArray(sel.severidades) && sel.severidades.length ? sel.severidades : null;
  return (Array.isArray(lista) ? lista : [])
    .filter((f) => f && f.equipo)
    .filter((f) => String(f.estado || '').toUpperCase() !== 'DESCARTADO')
    .filter((f) => {
      if (estado === 'activos') return esActivo(f);
      if (estado === 'resueltos') return esCerrado(f);
      return true;
    })
    .filter((f) => !sevs || sevs.includes(String(f.severidad || '').toUpperCase()))
    .filter((f) => {
      if (!rango) return true;
      const d = String(f.fechaDeteccion || '').slice(0, 10);
      return !!d && d >= rango.desde && d <= rango.hasta;
    })
    .sort((a, b) =>
      (ORDEN_SEV[a.severidad] ?? 9) - (ORDEN_SEV[b.severidad] ?? 9) ||
      String(b.fechaDeteccion || '').localeCompare(String(a.fechaDeteccion || '')) ||
      String(a.equipo).localeCompare(String(b.equipo))
    );
}

function ultimoSeguimiento(f) {
  const lista = Array.isArray(f && f.seguimientos) ? f.seguimientos.filter((s) => s && s.nota) : [];
  if (!lista.length) return null;
  return lista.slice().sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')))[0];
}

function estadoTexto(f, hoy) {
  if (esCerrado(f)) return f.fechaResuelto ? `Resuelto ${fechaCorta(f.fechaResuelto)}` : 'Resuelto';
  if (f.proximoSeg && f.proximoSeg <= hoy) return 'Seguimiento vencido';
  return 'Activo';
}

/**
 * Opciones para generateCorporatePdf con la estructura común de MONCON.
 * ctx: { hoy (ISO), sel (lo elegido en el diálogo), etiquetaOrigen(f) opcional }
 */
export function opcionesPdfHallazgos(lista, ctx = {}) {
  const hoy = ctx.hoy || isoDe(new Date());
  const sel = ctx.sel || {};
  const rango = rangoPeriodo(sel);
  const origen = typeof ctx.etiquetaOrigen === 'function' ? ctx.etiquetaOrigen : () => '';

  const activos = lista.filter((f) => !esCerrado(f));
  const criticos = activos.filter((f) => f.severidad === 'CRITICA').length;
  const vencidos = activos.filter((f) => f.proximoSeg && f.proximoSeg <= hoy).length;
  const resueltos = lista.filter(esCerrado).length;
  const equipos = new Set(lista.map((f) => f.equipo)).size;

  const [y, m, d] = hoy.split('-');
  const stamp = fechaCL(hoy);
  const textoEstado = { activos: 'Solo activos', resueltos: 'Solo resueltos', todos: 'Activos y resueltos' }[sel.estado || 'todos'];
  const sevs = Array.isArray(sel.severidades) && sel.severidades.length && sel.severidades.length < SEVERIDADES.length
    ? sel.severidades.map((s) => ETIQUETA_SEV[s] || s).join(', ')
    : 'Todas';

  // 1. Resumen por área
  const porArea = new Map();
  lista.forEach((f) => {
    const a = f.area || 'Sin área';
    const r = porArea.get(a) || { total: 0, CRITICA: 0, ALTA: 0, MEDIA: 0, cerrados: 0 };
    r.total += 1;
    if (r[f.severidad] !== undefined) r[f.severidad] += 1;
    if (esCerrado(f)) r.cerrados += 1;
    porArea.set(a, r);
  });
  const areas = [...porArea.entries()].sort((a, b) => b[1].CRITICA - a[1].CRITICA || b[1].total - a[1].total || a[0].localeCompare(b[0]));
  const highlightArea = {};
  areas.forEach(([, r], i) => { if (r.CRITICA > 0) highlightArea[i] = 'critical'; });

  // 2. Listado
  const highlightLista = {};
  const filasLista = lista.map((f, i) => {
    if (!esCerrado(f) && TONO_SEV[f.severidad] && f.severidad !== 'MEDIA') highlightLista[i] = TONO_SEV[f.severidad];
    return [
      f.equipo,
      f.area || '—',
      f.componente || '—',
      f.tecnica || '—',
      ETIQUETA_SEV[f.severidad] || f.severidad || '—',
      fechaCorta(f.fechaDeteccion),
      esCerrado(f) ? '—' : fechaCorta(f.proximoSeg),
      estadoTexto(f, hoy)
    ];
  });

  // 3. Detalle: descripción, acción y lo último que se supo de cada uno
  const filasDetalle = lista.map((f) => {
    const seg = ultimoSeguimiento(f);
    const ultimo = esCerrado(f)
      ? (f.notaCierre ? `Cierre: ${f.notaCierre}` : 'Cerrado sin nota')
      : (seg ? `${fechaCorta(seg.fecha)}: ${seg.nota}` : 'Sin seguimientos');
    const extra = [f.aviso ? `Aviso ${f.aviso}` : '', origen(f)].filter(Boolean).join(' · ');
    return [
      `${f.equipo}${extra ? `\n${extra}` : ''}`,
      f.descripcion || '—',
      f.accion || '—',
      ultimo
    ];
  });

  const sections = [];
  if (!lista.length) {
    sections.push({ heading: 'Sin hallazgos', paragraphs: ['No hay hallazgos que cumplan la selección.'], tone: 'info' });
  } else {
    sections.push({
      heading: 'Resumen por área',
      table: {
        headers: ['Área', 'Hallazgos', 'Críticos', 'Altos', 'Medios', 'Resueltos'],
        rows: areas.map(([a, r]) => [a, String(r.total), String(r.CRITICA), String(r.ALTA), String(r.MEDIA), String(r.cerrados)]),
        highlight: highlightArea
      }
    });
    sections.push({
      heading: 'Hallazgos seleccionados',
      note: 'Ordenados por severidad y fecha de detección. Rojo: crítico activo · ámbar: alto activo.',
      table: {
        headers: ['Equipo', 'Área', 'Componente', 'Técnica', 'Severidad', 'Detectado', 'Próx. seg.', 'Estado'],
        rows: filasLista,
        highlight: highlightLista
      }
    });
    sections.push({
      heading: 'Detalle y seguimiento',
      table: {
        headers: ['Equipo', 'Condición detectada', 'Acción recomendada', 'Último seguimiento / cierre'],
        rows: filasDetalle,
        highlight: highlightLista
      }
    });
  }

  return {
    title: 'Registro de hallazgos',
    subtitle: rango ? `${rango.texto} · ${textoEstado}` : `Todos los hallazgos · ${textoEstado}`,
    reference: referenciaPdf('HAL', hoy),
    status: criticos > 0
      ? { text: criticos === 1 ? '1 CRÍTICO ACTIVO' : `${criticos} CRÍTICOS ACTIVOS`, tone: 'critical' }
      : { text: 'SIN CRÍTICOS ACTIVOS', tone: 'normal' },
    meta: [
      { label: 'Fecha de emisión', value: stamp },
      { label: 'Período (detección)', value: rango ? rango.texto : 'Todos' },
      { label: 'Estado', value: textoEstado },
      { label: 'Severidad', value: sevs },
      { label: 'Hallazgos en el informe', value: String(lista.length) },
      { label: 'Equipos', value: String(equipos) }
    ],
    kpis: [
      { label: 'Activos', value: String(activos.length), tone: 'navy' },
      { label: 'Críticos', value: String(criticos), tone: 'critical' },
      { label: 'Seguimiento vencido', value: String(vencidos), tone: 'warning' },
      { label: 'Resueltos', value: String(resueltos), tone: 'normal' }
    ],
    sections,
    fileName: nombreArchivoPdf('Hallazgos', rango ? [rango.desde === '0000-01-01' ? 'inicio' : rango.desde, rango.hasta === '9999-12-31' ? 'hoy' : rango.hasta] : 'todos', hoy)
  };
}

// ---------------------------------------------------------------------------
// Evidencia fotográfica: cuántas fotos y de qué tamaño según la cantidad
// ---------------------------------------------------------------------------
// Pocos hallazgos con foto → fotos grandes y varias por hallazgo; muchos →
// miniaturas y una por hallazgo, para que el PDF siga liviano.
export const MAX_FOTOS_PDF = 48;

/** Fotos (no videos) de un hallazgo: adjuntos primero; si no hay, la foto antigua. */
export function fotosDeHallazgo(f) {
  const adj = Array.isArray(f && f.adjuntos) ? f.adjuntos : [];
  const fotos = adj
    .filter((a) => a && a.tipo !== 'video' && (a.url || a.thumbUrl) && !/^video\//i.test(String(a.mimeType || '')))
    .map((a) => ({ grande: a.url || a.thumbUrl, chica: a.thumbUrl || a.url }));
  if (fotos.length) return fotos;
  return f && f.foto ? [{ grande: f.foto, chica: f.foto }] : [];
}

/**
 * Fotos que caben en el PDF de hallazgos (máximo MAX_FOTOS_PDF) y cuántas columnas usar.
 * @param {Moncon.Hallazgo[]} lista
 * @returns {{columnas:number, porHallazgo:number, items:any[], conFoto:number, recortadas:boolean}}
 */
export function planFotos(lista) {
  const con = (Array.isArray(lista) ? lista : []).filter((f) => fotosDeHallazgo(f).length);
  const n = con.length;
  let columnas = 2;
  let porHallazgo = 4;
  if (n > 10) { columnas = 4; porHallazgo = 1; }
  else if (n > 3) { columnas = 3; porHallazgo = 2; }
  const items = [];
  con.forEach((f) => {
    fotosDeHallazgo(f).slice(0, porHallazgo).forEach((foto, k, arr) => {
      if (items.length >= MAX_FOTOS_PDF) return;
      items.push({
        id: f.id,
        fuente: columnas >= 4 ? foto.chica : foto.grande,
        caption: `${f.equipo}${f.componente ? ` · ${f.componente}` : ''} · ${fechaCorta(f.fechaDeteccion)}${arr.length > 1 ? ` (${k + 1}/${arr.length})` : ''}`,
        tono: esCerrado(f) ? 'normal' : (TONO_SEV[f.severidad] || 'info')
      });
    });
  });
  return { columnas, porHallazgo, items, conFoto: n, recortadas: items.length >= MAX_FOTOS_PDF };
}
