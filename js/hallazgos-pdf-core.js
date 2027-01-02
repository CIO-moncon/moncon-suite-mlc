// @ts-check
// ============================================================================
// hallazgos-pdf-core.js — Selección y armado del PDF de hallazgos (sin DOM)
// ----------------------------------------------------------------------------
// - rangoPeriodo(): convierte "todos / un día / una semana / entre fechas" en
//   un rango de fechas ISO (la semana es la semana PMS de semana-pms.js: lunes a
//   domingo, con las semanas fusionadas, p. ej. PMS52-2026 = 21-12-2026 al 03-01-2027).
// - filtrarParaPdf(): aplica período (por fecha de detección), estado y
//   severidades a la lista de hallazgos, en el MISMO orden que la pantalla
//   (js/hallazgos-orden.js; «Prioridad» por defecto o sel.orden).
// - opcionesPdfHallazgos(): arma las opciones de generateCorporatePdf con la
//   misma estructura de los demás informes (portada, datos, 4 KPI, secciones).
// Puro: no lee ni escribe la base; se prueba en tests/hallazgos-pdf.test.mjs.
// ============================================================================

import { fechaCL, numCL, textoCL, nombreArchivoPdf, referenciaPdf } from './formato-cl.js?v=2026-12-28c';
import { calcularSemanaPms, inicioSemanaPmsISO, finSemanaPmsISO } from './semana-pms.js?v=2026-12-26a';
import { transformarCloudinary, TRANSF_PDF, TRANSF_PDF_CHICA } from './cloudinary-core.js?v=2026-12-30v1';
import { ordenarHallazgos, agruparHallazgos, estadoVisible, ESTADO_META, edadDias, metaCriticidad, estaAbierto, rangoCriticidad } from './hallazgos-orden.js?v=2026-12-31h3';
import { resumenSeguimiento } from './hallazgos-seguimiento.js?v=2027-01-01v1';
import { esHallazgoAbierto, esHallazgoResuelto, estadoHallazgoNorm, ESTADOS_HALLAZGO_CERRADOS } from './umbrales-norma.js?v=2026-12-26r31';
import { coincideMh } from './enlaces-equipo-core.js?v=2027-01-01v2';

/** « · Equipo MH2704» cuando la vista de Hallazgos viene filtrada por equipo (?mh=). */
const textoEquipoSel = (sel) => (sel && sel.mh ? ` · Equipo ${sel.mh}` : '');

// Lista única de estados cerrados de la suite (umbrales-norma). «Cerrado» en el PDF
// es cerrado con intervención (sin DESCARTADO, que no entra al PDF); ATENDIDO,
// EJECUTADO y NORMALIZADO cuentan como cerrados, igual que en el índice y el WhatsApp.
export const ESTADOS_CERRADOS = ESTADOS_HALLAZGO_CERRADOS.filter((e) => e !== 'DESCARTADO');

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

/**
 * Semana PMS que contiene la fecha ISO (calcularSemanaPms, la misma regla de toda
 * la suite): primer y último día, con las semanas fusionadas (28-12-2026 cae en
 * PMS52-2026, del 21-12-2026 al 03-01-2027).
 * @param {string} iso
 * @returns {{desde:string, hasta:string, codigo:string}|null}
 */
export function semanaDe(iso) {
  if (!fechaDeIso(iso)) return null;
  const codigo = calcularSemanaPms(String(iso).slice(0, 10)).code;
  return { desde: inicioSemanaPmsISO(codigo), hasta: finSemanaPmsISO(codigo), codigo };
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
    return { desde: s.desde, hasta: s.hasta, texto: `Semana ${s.codigo} (${fechaCorta(s.desde)} al ${fechaCorta(s.hasta)})` };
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
  return Boolean(f) && esHallazgoResuelto(f);
}

function esActivo(f) {
  return Boolean(f) && esHallazgoAbierto(f);
}

/**
 * sel.estado: 'activos' | 'resueltos' | 'todos'
 * sel.severidades: ['CRITICA', 'ALTA', 'MEDIA'] (vacío = todas)
 */
export function filtrarParaPdf(lista, sel = {}) {
  const rango = rangoPeriodo(sel);
  const estado = sel.estado || 'todos';
  const sevs = Array.isArray(sel.severidades) && sel.severidades.length ? sel.severidades : null;
  const filtrados = (Array.isArray(lista) ? lista : [])
    .filter((f) => f && f.equipo)
    // Vista filtrada por equipo (?mh= en Hallazgos): el PDF sale solo de ese MH.
    .filter((f) => !sel.mh || coincideMh(f.equipo, sel.mh))
    .filter((f) => estadoHallazgoNorm(f) !== 'DESCARTADO')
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
    });
  return ordenarHallazgos(filtrados, sel.orden || 'prioridad');
}

function ultimoSeguimiento(f) {
  const lista = Array.isArray(f && f.seguimientos) ? f.seguimientos.filter((s) => s && s.nota) : [];
  if (!lista.length) return null;
  return lista.slice().sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')))[0];
}

function estadoTexto(f, hoy) {
  if (esCerrado(f)) return f.fechaResuelto ? `Cerrado ${fechaCorta(f.fechaResuelto)}` : 'Cerrado';
  const seg = resumenSeguimiento(f, hoy);
  if (!seg.activo) return ESTADO_META[estadoVisible(f)].etiqueta;
  // «En seguimiento» marcado a mano: frecuencia y próximo control (vencido si ya pasó)
  const prox = seg.proximo ? `\n${seg.control === 'vencido' ? 'Control vencido' : 'Próx. control'} ${fechaCorta(seg.proximo)}` : '';
  return `En seguimiento · ${seg.frecuenciaTexto}${prox}`;
}

/** «21 d» abierto / «duró 10 d» cerrado; '—' sin fecha. */
function edadTexto(f, hoy) {
  const d = edadDias(f, hoy);
  if (d == null) return '—';
  return estaAbierto(f) ? `${d} d` : `duró ${d} d`;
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

  lista = ordenarHallazgos(lista, sel.orden || 'prioridad');
  const activos = lista.filter((f) => !esCerrado(f));
  const criticos = activos.filter((f) => f.severidad === 'CRITICA').length;
  const altos = activos.filter((f) => f.severidad === 'ALTA').length;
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

  // 2. Listado (sin próxima medición interna)
  const highlightLista = {};
  const filasLista = lista.map((f, i) => {
    if (!esCerrado(f) && TONO_SEV[f.severidad] && f.severidad !== 'MEDIA') highlightLista[i] = TONO_SEV[f.severidad];
    return [
      f.equipo,
      f.componente || '—',
      f.area || '—',
      metaCriticidad(f).etiqueta,
      estadoTexto(f, hoy),
      fechaCorta(f.fechaDeteccion),
      edadTexto(f, hoy)
    ];
  });

  // 3. Detalle: condición, análisis técnico, recomendación y aviso SAP
  const filasDetalle = lista.map((f) => {
    const seg = ultimoSeguimiento(f);
    const analisis = textoCL(String(f.analisisTecnico || (f.pancha && (f.pancha.analisisTecnico || (f.pancha.resumenMandante && f.pancha.resumenMandante.diagnosticoEjecutivo))) || '').trim());
    const colAnalisis = analisis
      || (esCerrado(f)
        ? (f.notaCierre ? `Cierre: ${f.notaCierre}` : 'Cerrado sin nota')
        : (seg ? `${fechaCorta(seg.fecha)}: ${seg.nota}` : '—'));
    const rec = textoCL(String(f.accion || (f.pancha && f.pancha.recomendacion) || '—').trim());
    const tipoAv = f.pancha && f.pancha.tipoAvisoSugerido ? String(f.pancha.tipoAvisoSugerido) : '';
    const extra = [f.aviso ? `Aviso ${f.aviso}` : (tipoAv || ''), origen(f)].filter(Boolean).join(' · ');
    return [
      `${f.equipo} · ${f.componente || 'General'}${extra ? `\n${extra}` : ''}`,
      f.descripcion || '—',
      colAnalisis,
      rec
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
      note: 'Mismo orden que la pantalla: abiertos por criticidad y antigüedad, cerrados al final por fecha de cierre. Rojo: crítico abierto · ámbar: alto abierto.',
      table: {
        headers: ['Equipo', 'Componente / punto', 'Área', 'Criticidad', 'Estado', 'Detectado', 'Edad'],
        rows: filasLista,
        highlight: highlightLista
      }
    });
    sections.push({
      heading: 'Detalle y seguimiento',
      table: {
        headers: ['Equipo · componente / Aviso', 'Análisis', 'Seguimiento / cierre', 'Recomendación'],
        rows: filasDetalle,
        highlight: highlightLista
      }
    });
  }

  return {
    title: 'Registro de hallazgos',
    subtitle: (rango ? `${rango.texto} · ${textoEstado}` : `Todos los hallazgos · ${textoEstado}`) + textoEquipoSel(sel),
    reference: referenciaPdf('HAL', /** @type {any} */ (hoy)),
    status: criticos > 0
      ? { text: criticos === 1 ? '1 CRÍTICO ACTIVO' : `${criticos} CRÍTICOS ACTIVOS`, tone: 'critical' }
      : { text: 'SIN CRÍTICOS ACTIVOS', tone: 'normal' },
    meta: [
      { label: 'Fecha de emisión', value: stamp },
      { label: 'Período (detección)', value: rango ? rango.texto : 'Todos' },
      ...(sel.mh ? [{ label: 'Equipo', value: String(sel.mh) }] : []),
      { label: 'Estado', value: textoEstado },
      { label: 'Severidad', value: sevs },
      { label: 'Hallazgos en el informe', value: String(lista.length) },
      { label: 'Equipos', value: String(equipos) }
    ],
    kpis: [
      { label: 'Activos', value: String(activos.length), tone: 'navy' },
      { label: 'Críticos', value: String(criticos), tone: 'critical' },
      { label: 'Severidad alta', value: String(altos), tone: 'warning' },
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

/**
 * Fotos (no videos) de un hallazgo: adjuntos primero; si no hay, la foto antigua.
 * Original en Cloudinary: el PDF pide un derivado nítido pero liviano (1024 px
 * JPEG para "grande", 400 px para "chica") en vez de la miniatura. Adjunto cuyo
 * original quedó solo en el teléfono que lo capturó (originalLocal): lleva
 * `localId` para que quien arma el PDF use ese original si está en el equipo.
 */
export function fotosDeHallazgo(f) {
  // Solo URLs remotas (Cloudinary / Storage): el PDF nunca toma Base64 de la RTDB.
  // Un adjunto «pendiente» (sin URL todavía) no va; la miniatura sale de la misma URL.
  const remota = (u) => (/^https:\/\//i.test(String(u || '')) ? String(u) : '');
  const adj = f && f.adjuntos ? (Array.isArray(f.adjuntos) ? f.adjuntos : Object.values(f.adjuntos)) : [];
  const fotos = adj
    .filter((a) => a && a.tipo !== 'video' && (remota(a.url) || remota(a.thumbUrl)) && !/^video\//i.test(String(a.mimeType || '')))
    .map((a) => {
      const grande = remota(a.url) || remota(a.thumbUrl);
      const chica = remota(a.thumbUrl) || remota(a.url);
      return {
        grande: transformarCloudinary(grande, TRANSF_PDF),
        chica: transformarCloudinary(chica, TRANSF_PDF_CHICA),
        ...(a.originalLocal === true && a.id ? { localId: String(a.id) } : {})
      };
    });
  if (fotos.length) return fotos;
  const portada = remota(f && f.foto);
  return portada ? [{ grande: transformarCloudinary(portada, TRANSF_PDF), chica: transformarCloudinary(portada, TRANSF_PDF_CHICA) }] : [];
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
        ...(foto.localId ? { localId: foto.localId } : {}),
        caption: `${f.equipo}${f.componente ? ` · ${f.componente}` : ''} · ${fechaCorta(f.fechaDeteccion)}${arr.length > 1 ? ` (${k + 1}/${arr.length})` : ''}`,
        tono: esCerrado(f) ? 'normal' : (TONO_SEV[f.severidad] || 'info')
      });
    });
  });
  return { columnas, porHallazgo, items, conFoto: n, recortadas: items.length >= MAX_FOTOS_PDF };
}

// Galería del PDF de Seguridad (moncon_seguridad_v1): mismo tope que antes (24 fotos,
// 2 por reporte) y 2 por fila, así que va el derivado grande de Cloudinary (w_1024);
// con 4 o más por fila iría el chico (w_400), igual que planFotos.
export const MAX_FOTOS_SEGURIDAD = 24;

/**
 * Fotos de los reportes de Seguridad para el PDF, con la misma regla que Hallazgos
 * (fotosDeHallazgo): original de Cloudinary transformado; adjunto cuyo original quedó
 * solo en el teléfono → `localId` (srcCompleto); si no, la URL remota. Nunca Base64.
 * La RTDB puede traer `adjuntos` como objeto (claves push): se normaliza a lista.
 * @param {any[]} lista reportes visibles
 * @param {{columnas?:number, porReporte?:number}} [op]
 * @returns {{columnas:number, items:{id:any, fuente:string, localId?:string, caption:string}[]}}
 */
export function planFotosSeguridad(lista, op = {}) {
  const columnas = op.columnas || 2;
  const porReporte = op.porReporte || 2;
  const items = [];
  (Array.isArray(lista) ? lista : []).forEach((r) => {
    if (!r) return;
    const adj = r.adjuntos ? (Array.isArray(r.adjuntos) ? r.adjuntos : Object.values(r.adjuntos)) : [];
    const fotos = fotosDeHallazgo({ adjuntos: adj, foto: r.foto })
      .filter((foto) => /^https:\/\//i.test(String(foto.grande || '')))
      .slice(0, porReporte);
    fotos.forEach((foto) => {
      if (items.length >= MAX_FOTOS_SEGURIDAD) return;
      items.push({
        id: r.id,
        fuente: columnas >= 4 ? foto.chica : foto.grande,
        ...(foto.localId ? { localId: foto.localId } : {}),
        caption: `${r.area || ''} · ${r.lugar || ''} (${r.fecha || ''}) — ${r.riesgo || 'MEDIO'}`
      });
    });
  });
  return { columnas, items };
}

// ---------------------------------------------------------------------------
// Presentación visual 16:9 de hallazgos (tarjetas con foto por fecha)
// ---------------------------------------------------------------------------
const MESES_LARGOS = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

const ETIQUETA_CRIT_DECK = {
  CRITICA: 'CRITICIDAD CRÍTICA',
  ALTA: 'CRITICIDAD ALTA',
  MEDIA: 'CRITICIDAD MEDIA'
};

const TONO_CRIT_DECK = {
  CRITICA: 'critical',
  ALTA: 'high',
  MEDIA: 'medium'
};

/**
 * Convierte '2026-12-28' en '28 de Diciembre | 2026'.
 * @param {string} iso
 * @returns {string}
 */
export function formatearFechaLargaCL(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(iso || '—');
  const mes = MESES_LARGOS[Number(m[2]) - 1] || m[2];
  return `${Number(m[3])} de ${mes} | ${m[1]}`;
}

/**
 * Normaliza etiquetas de área para las tarjetas del PDF ('AR52', 'AREA 52', '52' → 'ÁREA 52').
 * @param {unknown} area
 * @returns {string}
 */
export function normalizarEtiquetaAreaPdf(area) {
  const raw = String(area == null ? '' : area).trim();
  if (!raw) return 'ÁREA S/I';
  const up = raw.toUpperCase().replace(/\s+/g, ' ');
  const mNum = up.match(/^(?:[AÁ]REA\s*|AR\s*-?\s*)?(\d{2,3})$/);
  if (mNum) return `ÁREA ${mNum[1]}`;
  return up;
}

/**
 * Días enteros entre dos fechas ISO (YYYY-MM-DD) en aritmética UTC.
 * Devuelve null si alguna falta o el resultado es negativo.
 * @param {string} desdeIso
 * @param {string} hastaIso
 * @returns {number|null}
 */
export function diasEntreIso(desdeIso, hastaIso) {
  const m1 = String(desdeIso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  const m2 = String(hastaIso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m1 || !m2) return null;
  const t1 = Date.UTC(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]));
  const t2 = Date.UTC(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]));
  const diff = Math.round((t2 - t1) / 86400000);
  return diff >= 0 ? diff : null;
}

/**
 * Resume KPIs, distribución de severidad, semáforo por área y top prioritarios.
 * @param {Moncon.Hallazgo[]} lista
 * @param {string} hoy
 */
export function construirKpisHallazgos(lista, hoy) {
  const validos = (Array.isArray(lista) ? lista : []).filter((f) => f && f.equipo);
  const activos = validos.filter((f) => !esCerrado(f));
  const criticos = activos.filter((f) => String(f.severidad || '').toUpperCase() === 'CRITICA').length;
  const altos = activos.filter((f) => String(f.severidad || '').toUpperCase() === 'ALTA').length;
  const medios = activos.filter((f) => String(f.severidad || '').toUpperCase() === 'MEDIA').length;
  const vencidos = activos.filter((f) => {
    const prox = String(f.proximoSeg || '').slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(prox) && prox <= hoy;
  }).length;
  const resueltos = validos.filter(esCerrado).length;
  const equipos = new Set(validos.map((f) => f.equipo)).size;
  const total = validos.length;
  const pctResolucion = total > 0 ? Math.round((resueltos / total) * 1000) / 10 : 0;

  const distBase = [
    { clave: 'CRITICA', etiqueta: 'Crítica', tono: 'critical', cantidad: criticos },
    { clave: 'ALTA', etiqueta: 'Alta', tono: 'high', cantidad: altos },
    { clave: 'MEDIA', etiqueta: 'Media', tono: 'medium', cantidad: medios },
    { clave: 'RESUELTO', etiqueta: 'Resuelto', tono: 'resolved', cantidad: resueltos }
  ];
  const distribucionSev = distBase.map((d) => {
    const pct = total > 0 ? Math.round((d.cantidad / total) * 1000) / 10 : 0;
    return { ...d, pct, pctCL: `${numCL(pct, 1, '0')}%` };
  });

  const porArea = construirResumenAreas(validos);

  // Foco inmediato: los 5 primeros del orden «Prioridad» (el mismo de la pantalla)
  const prioritarios = ordenarHallazgos(activos, 'prioridad')
    .slice(0, 5)
    .map((f) => construirTarjetaEnriquecida(f, hoy));

  return {
    kpis: { total, activos: activos.length, criticos, altos, medios, vencidos, resueltos, equipos, pctResolucion, pctResolucionCL: `${numCL(pctResolucion, 1, '0')}%` },
    distribucionSev,
    porArea,
    prioritarios
  };
}

/**
 * Agrupa hallazgos por área normalizada, ordenados por críticos y activos desc.
 * @param {Moncon.Hallazgo[]} lista
 */
export function construirResumenAreas(lista) {
  /** @type {Map<string, { area: string, total: number, activos: number, criticos: number, altos: number, medios: number, resueltos: number, peorNivel: 'critical'|'high'|'medium'|'resolved' }>} */
  const mapa = new Map();
  (Array.isArray(lista) ? lista : []).forEach((f) => {
    if (!f || !f.equipo) return;
    const area = normalizarEtiquetaAreaPdf(f.area);
    let r = mapa.get(area);
    if (!r) {
      r = { area, total: 0, activos: 0, criticos: 0, altos: 0, medios: 0, resueltos: 0, peorNivel: 'resolved' };
      mapa.set(area, r);
    }
    r.total += 1;
    if (esCerrado(f)) {
      r.resueltos += 1;
    } else {
      r.activos += 1;
      const sev = String(f.severidad || '').toUpperCase();
      if (sev === 'CRITICA') r.criticos += 1;
      else if (sev === 'ALTA') r.altos += 1;
      else r.medios += 1;
    }
  });
  const out = Array.from(mapa.values()).map((r) => {
    /** @type {'critical'|'high'|'medium'|'resolved'} */
    let peorNivel = 'resolved';
    if (r.criticos > 0) peorNivel = 'critical';
    else if (r.altos > 0) peorNivel = 'high';
    else if (r.medios > 0 || r.activos > 0) peorNivel = 'medium';
    return { ...r, peorNivel };
  });
  return out.sort((a, b) =>
    b.criticos - a.criticos ||
    b.activos - a.activos ||
    b.total - a.total ||
    a.area.localeCompare(b.area, 'es')
  );
}

/**
 * Construye una ficha enriquecida para Boletín A4 o Lámina 16:9 Tremor.
 * @param {Moncon.Hallazgo} f
 * @param {string} hoy
 */
export function construirTarjetaEnriquecida(f, hoy) {
  const cerrado = esCerrado(f);
  const sev = String(f.severidad || '').toUpperCase();
  const criticidadLabel = cerrado ? 'RESUELTO' : (ETIQUETA_CRIT_DECK[sev] || 'CRITICIDAD MEDIA');
  const criticidadCorto = cerrado ? 'RESUELTO' : (sev === 'CRITICA' ? 'CRÍTICA' : (sev === 'ALTA' ? 'ALTA' : 'MEDIA'));
  const criticidadTone = cerrado ? 'resolved' : (TONO_CRIT_DECK[sev] || 'medium');
  const fotos = fotosDeHallazgo(f);
  const componente = String(f.componente || '').trim();
  const tecnica = String(f.tecnica || '').trim();
  const modoFalla = String(f.modoFalla || '').trim();
  const accion = textoCL(String(f.accion || '').trim().replace(/\s+/g, ' '));
  const aviso = String(f.aviso || '').trim();
  const ventanaParada = String(f.ventanaParada || '').trim();
  const rawDet = String(f.fechaDeteccion || '').slice(0, 10);
  const fechaDeteccionIso = /^\d{4}-\d{2}-\d{2}$/.test(rawDet) ? rawDet : '';
  const fechaDeteccionCL = fechaDeteccionIso ? fechaCorta(fechaDeteccionIso) : 'Sin fecha';
  const fechaResIso = String(f.fechaResuelto || '').slice(0, 10);
  const fechaResueltoCL = /^\d{4}-\d{2}-\d{2}$/.test(fechaResIso) ? fechaCorta(fechaResIso) : '';
  // Próximo control y frecuencia: solo para «En seguimiento» (marcado a mano)
  const seg = resumenSeguimiento(f, hoy);
  const proximoSegCL = seg.activo && seg.proximo ? fechaCorta(seg.proximo) : '';
  const segVencido = seg.activo && seg.control === 'vencido';
  const diasAbierto = !cerrado && fechaDeteccionIso ? diasEntreIso(fechaDeteccionIso, hoy) : null;
  const ultSegRaw = ultimoSeguimiento(f);
  const ultimoSeg = ultSegRaw
    ? {
        fechaCL: ultSegRaw.fecha ? fechaCL(ultSegRaw.fecha, '') : '',
        nota: textoCL(String(ultSegRaw.nota || '').trim().replace(/\s+/g, ' '))
      }
    : null;
  const notaCierre = textoCL(String(f.notaCierre || '').trim().replace(/\s+/g, ' '));
  const valorAntes = f.valorAntes != null && String(f.valorAntes).trim() ? textoCL(String(f.valorAntes).trim()) : '';
  const valorDespues = f.valorDespues != null && String(f.valorDespues).trim() ? textoCL(String(f.valorDespues).trim()) : '';

  const analisisTecnico = '';
  const apoyadoPancha = false;
  const recomendacion = accion;
  const tipoAvisoSugerido = '';

  let pieAccion = '';
  if (cerrado) {
    pieAccion = fechaResueltoCL
      ? `Cerrado ${fechaResueltoCL}${aviso ? ` · Aviso ${aviso}` : ''}`
      : (aviso ? `Resuelto · Aviso ${aviso}` : 'Condición resuelta / mitigada');
  } else if (recomendacion && aviso) {
    pieAccion = `${recomendacion}: ${aviso}`;
  } else if (recomendacion) {
    pieAccion = recomendacion;
  } else if (aviso) {
    pieAccion = `Aviso SAP: ${aviso}`;
  } else {
    pieAccion = 'En seguimiento por monitoreo de condiciones';
  }
  const eqFmt = String(f.equipo || '').trim().toUpperCase().replace(/^MH(\d)/, 'MH-$1');
  // Jerarquía de la tarjeta en pantalla (js/hallazgos-vista.js): MH + componente /
  // punto en el título, criticidad con color (gris si ya está cerrado), estado y edad.
  const punto = String(f.punto || f.puntoMedicion || '').trim();
  const componenteTitulo = [componente || 'General', punto].filter(Boolean).join(' · ');
  const metaCrit = metaCriticidad(f);
  const estadoClave = estadoVisible(f);
  const edad = edadDias(f, hoy);
  const descClean = textoCL(String(f.descripcion || 'Sin descripción registrada.').trim().replace(/\s+/g, ' '));

  return {
    id: String(f.id || ''),
    areaLabel: normalizarEtiquetaAreaPdf(f.area),
    equipo: eqFmt,
    componente,
    tecnica,
    modoFalla,
    severidad: sev || 'MEDIA',
    titulo: `${eqFmt} · ${componenteTitulo}`,
    componenteTitulo,
    criticidadTexto: metaCrit.etiqueta,
    criticidadToneActual: cerrado ? 'neutral' : (metaCrit.tono === 'low' ? 'neutral' : (metaCrit.tono === 'neutral' ? 'neutral' : metaCrit.tono)),
    rangoCriticidad: rangoCriticidad(f),
    estadoClave,
    estadoEtiqueta: ESTADO_META[estadoClave].etiqueta,
    estadoTone: estadoClave === 'cerrado' ? 'resolved' : (estadoClave === 'seguimiento' ? 'info' : 'neutral'),
    edadDias: edad,
    edadTexto: edad == null ? '' : (cerrado ? `duró ${edad} d` : `${edad} d abierto`),
    criticidadLabel,
    criticidadCorto,
    criticidadTone,
    cerrado,
    encabezado: componente ? `Hallazgo · ${componente}:` : 'Hallazgo:',
    descripcion: descClean,
    analisisTecnico,
    apoyadoPancha,
    recomendacion,
    accion: recomendacion,
    aviso,
    tipoAvisoSugerido,
    ventanaParada,
    pieAccion,
    fechaDeteccionIso,
    fechaDeteccionCL,
    diasAbierto,
    proximoSegCL,
    segVencido,
    enSeguimiento: seg.activo,
    frecuenciaTexto: seg.activo ? seg.frecuenciaTexto : '',
    ultimoSeguimiento: ultimoSeg,
    fechaResueltoCL,
    notaCierre,
    valorAntes,
    valorDespues,
    fotoUrl: fotos.length ? fotos[0].grande : '',
    fotoLocalId: fotos.length && fotos[0].localId ? fotos[0].localId : '',
    fotoDataUrl: /** @type {string|null} */ (null)
  };
}

/**
 * Grupos del informe con el MISMO orden de la pantalla (js/hallazgos-orden.js):
 *  · 'prioridad': un solo bloque, en el orden elegido;
 *  · 'severidad': Críticos / Altos / Medios (y bajos) abiertos, y Cerrados al final;
 *    cada bloque en el orden elegido (con «Prioridad», el más antiguo primero y los
 *    cerrados por fecha de cierre más reciente). Leído de corrido = orden de pantalla;
 *  · 'area' / 'equipo': como «Agrupar» en pantalla (grupos en el orden de su abierto
 *    más urgente);
 *  · 'fecha': por día de detección (cronológico), cada día en el orden elegido.
 * @param {Moncon.Hallazgo[]} lista
 * @param {'fecha'|'severidad'|'area'|'equipo'|'prioridad'} agruparPor
 * @param {string} [orden]
 * @returns {Array<{ clave: string, titulo: string, fechaIso: string, tono: 'critical'|'high'|'medium'|'resolved'|'info', items: Moncon.Hallazgo[] }>}
 */
function agruparHallazgosReporte(lista, agruparPor, orden = 'prioridad') {
  const validos = ordenarHallazgos((Array.isArray(lista) ? lista : []).filter((f) => f && f.equipo), orden);
  /** @param {Moncon.Hallazgo[]} items @returns {'critical'|'high'|'medium'|'resolved'} */
  const tonoDe = (items) => {
    const abiertos = items.filter((x) => !esCerrado(x));
    if (abiertos.some((x) => rangoCriticidad(x) === 4)) return 'critical';
    if (abiertos.some((x) => rangoCriticidad(x) === 3)) return 'high';
    return abiertos.length ? 'medium' : 'resolved';
  };

  if (agruparPor === 'prioridad') {
    return validos.length ? [{ clave: 'prioridad', titulo: 'Hallazgos por prioridad', fechaIso: '', tono: tonoDe(validos), items: validos }] : [];
  }

  if (agruparPor === 'severidad') {
    const defs = [
      { clave: 'CRITICA', titulo: 'Críticos abiertos', tono: /** @type {'critical'} */ ('critical'), match: (/** @type {Moncon.Hallazgo} */ f) => !esCerrado(f) && rangoCriticidad(f) === 4 },
      { clave: 'ALTA', titulo: 'Criticidad alta', tono: /** @type {'high'} */ ('high'), match: (/** @type {Moncon.Hallazgo} */ f) => !esCerrado(f) && rangoCriticidad(f) === 3 },
      { clave: 'MEDIA', titulo: 'Criticidad media y baja', tono: /** @type {'medium'} */ ('medium'), match: (/** @type {Moncon.Hallazgo} */ f) => !esCerrado(f) && rangoCriticidad(f) < 3 },
      { clave: 'RESUELTO', titulo: 'Cerrados', tono: /** @type {'resolved'} */ ('resolved'), match: (/** @type {Moncon.Hallazgo} */ f) => esCerrado(f) }
    ];
    return defs
      .map((d) => ({ clave: d.clave, titulo: d.titulo, fechaIso: '', tono: d.tono, items: validos.filter(d.match) }))
      .filter((g) => g.items.length > 0);
  }

  if (agruparPor === 'area' || agruparPor === 'equipo') {
    // agruparHallazgos usa el área en mayúsculas; el título lleva la etiqueta del PDF (ÁREA 52)
    return agruparHallazgos(validos, agruparPor, orden).map((g) => {
      const titulo = agruparPor === 'area' ? normalizarEtiquetaAreaPdf(g.items[0] && g.items[0].area) : g.titulo;
      return { clave: g.clave, titulo, fechaIso: '', tono: tonoDe(g.items), items: g.items };
    });
  }

  // Agrupación por fecha (cronológica, compatibilidad histórica)
  /** @type {Map<string, Moncon.Hallazgo[]>} */
  const porFecha = new Map();
  validos.forEach((f) => {
    const rawF = String(f.fechaDeteccion || '').slice(0, 10);
    const key = /^\d{4}-\d{2}-\d{2}$/.test(rawF) ? rawF : '9999-99-99';
    if (!porFecha.has(key)) porFecha.set(key, []);
    /** @type {Moncon.Hallazgo[]} */ (porFecha.get(key)).push(f);
  });
  return Array.from(porFecha.keys())
    .sort((a, b) => a.localeCompare(b))
    .map((key) => {
      const fechaIso = key === '9999-99-99' ? '' : key;
      const titulo = fechaIso ? fechaCorta(fechaIso) : 'Sin fecha';
      return { clave: key, titulo, fechaIso, tono: /** @type {'info'} */ ('info'), items: porFecha.get(key) || [] };
    });
}

/** @param {unknown} v @param {'fecha'|'severidad'|'area'|'equipo'|'prioridad'} porDefecto */
function agrupacionPdf(v, porDefecto) {
  return v === 'fecha' || v === 'severidad' || v === 'area' || v === 'equipo' || v === 'prioridad' ? v : porDefecto;
}

/**
 * Agrupa hallazgos y construye la estructura de portada, resumen Pulso de Planta,
 * láminas (máximo 6 tarjetas 2×3 por defecto, o 4 tarjetas 2×2 si porLamina = 4)
 * y contraportada para generateHallazgosDeckPdf().
 * @param {Moncon.Hallazgo[]} lista
 * @param {{ hoy?: string, sel?: Record<string, any>, responsable?: string, organizacion?: string, planta?: string, ubicacion?: string, porLamina?: number, agruparPor?: 'fecha'|'severidad'|'area'|'equipo'|'prioridad', orden?: string }} [ctx]
 */
export function prepararLaminasHallazgosVisual(lista, ctx = {}) {
  const hoy = ctx.hoy || isoDe(new Date());
  const sel = ctx.sel || {};
  const rango = rangoPeriodo(sel);
  const organizacion = String(ctx.organizacion || 'CPF Ingeniería Ltda').trim();
  const plantaCruda = String(ctx.planta || 'Mina Los Colorados').trim();
  const plantaLabel = /^planta\b/i.test(plantaCruda) ? plantaCruda : `Planta ${plantaCruda}`;
  const ubicacion = String(ctx.ubicacion || 'Valle de Huasco | CMP').trim();
  const responsable = String(ctx.responsable || 'Equipo Monitoreo de Condiciones').trim();
  const porLamina = Number(ctx.porLamina) === 4 ? 4 : 6;
  const agruparPor = agrupacionPdf(ctx.agruparPor, 'fecha');

  const validos = (Array.isArray(lista) ? lista : []).filter((f) => f && f.equipo);
  const resumen = construirKpisHallazgos(validos, hoy);
  const grupos = agruparHallazgosReporte(validos, agruparPor, ctx.orden || sel.orden || 'prioridad');

  /** @type {Array<{ fechaIso: string, fechaTexto: string, tituloGrupo: string, tonoGrupo: string, paginaDia: number, totalPaginasDia: number, tarjetas: any[] }>} */
  const laminas = [];

  for (const g of grupos) {
    const totalPaginasDia = Math.max(1, Math.ceil(g.items.length / porLamina));
    for (let p = 0; p < totalPaginasDia; p++) {
      const slice = g.items.slice(p * porLamina, (p + 1) * porLamina);
      laminas.push({
        fechaIso: g.fechaIso,
        fechaTexto: g.titulo,
        tituloGrupo: g.titulo,
        tonoGrupo: g.tono,
        paginaDia: p + 1,
        totalPaginasDia,
        tarjetas: slice.map((f) => construirTarjetaEnriquecida(f, hoy))
      });
    }
  }

  const fechasPresentes = validos
    .map((f) => String(f.fechaDeteccion || '').slice(0, 10))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();
  const fechaPortada = rango && rango.hasta !== '9999-12-31'
    ? rango.hasta
    : (fechasPresentes.pop() || hoy);
  const pms = calcularSemanaPms(fechaPortada);
  const periodoPortada = sel.periodo === 'dia' && rango
    ? `DÍA ${fechaCorta(rango.desde)}`
    : sel.periodo === 'rango' && rango
      ? `${rango.texto.toUpperCase()} · SEMANA ${pms.week}`
      : `SEMANA ${pms.week}`;
  const periodoPortadaEquipo = `${periodoPortada}${sel.mh ? ` · ${sel.mh}` : ''}`;

  const detalleArchivo = rango
    ? [rango.desde === '0000-01-01' ? 'inicio' : rango.desde, rango.hasta === '9999-12-31' ? 'hoy' : rango.hasta]
    : `semana-${pms.week}`;

  return {
    tituloPortada: 'HALLAZGOS RELEVANTES',
    plantaLabel,
    plantaNombre: plantaCruda,
    organizacion,
    ubicacion,
    responsable,
    periodoPortada: periodoPortadaEquipo,
    semanaPms: pms.code,
    fechaLarga: formatearFechaLargaCL(fechaPortada),
    totalHallazgos: resumen.kpis.total,
    totalCriticos: resumen.kpis.criticos,
    totalAltos: resumen.kpis.altos,
    totalResueltos: resumen.kpis.resueltos,
    kpis: resumen.kpis,
    distribucionSev: resumen.distribucionSev,
    porArea: resumen.porArea,
    prioritarios: resumen.prioritarios,
    agruparPor,
    porLamina,
    laminas,
    fileName: nombreArchivoPdf('Hallazgos-Visual', detalleArchivo, hoy)
  };
}

/**
 * Construye los datos del Boletín Ejecutivo Tremor (A4 vertical).
 * @param {Moncon.Hallazgo[]} lista
 * @param {{ hoy?: string, sel?: Record<string, any>, responsable?: string, organizacion?: string, planta?: string, ubicacion?: string, agruparPor?: 'fecha'|'severidad'|'area'|'equipo'|'prioridad', orden?: string }} [ctx]
 */
export function prepararBoletinTremorHallazgos(lista, ctx = {}) {
  const hoy = ctx.hoy || isoDe(new Date());
  const sel = ctx.sel || {};
  const rango = rangoPeriodo(sel);
  const organizacion = String(ctx.organizacion || 'CPF Ingeniería Ltda').trim();
  const plantaCruda = String(ctx.planta || 'Mina Los Colorados').trim();
  const plantaLabel = /^planta\b/i.test(plantaCruda) ? plantaCruda : `Planta ${plantaCruda}`;
  const ubicacion = String(ctx.ubicacion || 'Valle de Huasco | CMP').trim();
  const responsable = String(ctx.responsable || 'Equipo Monitoreo de Condiciones').trim();
  const agruparPor = agrupacionPdf(ctx.agruparPor, 'severidad');

  const validos = (Array.isArray(lista) ? lista : []).filter((f) => f && f.equipo);
  const resumen = construirKpisHallazgos(validos, hoy);
  const gruposRaw = agruparHallazgosReporte(validos, agruparPor, ctx.orden || sel.orden || 'prioridad');
  const grupos = gruposRaw.map((g) => ({
    clave: g.clave,
    titulo: g.titulo,
    tono: g.tono,
    fichas: g.items.map((f) => construirTarjetaEnriquecida(f, hoy))
  }));
  const fichas = grupos.flatMap((g) => g.fichas);

  const pms = calcularSemanaPms(rango && rango.hasta !== '9999-12-31' ? rango.hasta : hoy);
  const estadoTexto = { activos: 'Solo activos', resueltos: 'Solo resueltos', todos: 'Activos y resueltos' }[sel.estado || 'todos'] || 'Activos y resueltos';
  const sevs = Array.isArray(sel.severidades) && sel.severidades.length && sel.severidades.length < SEVERIDADES.length
    ? sel.severidades.map((s) => ETIQUETA_SEV[s] || s).join(', ')
    : 'Todas';
  const periodoTexto = rango ? rango.texto : 'Todos los períodos';
  const detalleArchivo = rango
    ? [rango.desde === '0000-01-01' ? 'inicio' : rango.desde, rango.hasta === '9999-12-31' ? 'hoy' : rango.hasta]
    : `semana-${pms.week}`;

  return {
    titulo: 'Registro de hallazgos',
    subtitulo: `${plantaLabel} · ${pms.code} · ${periodoTexto}`,
    plantaLabel,
    plantaNombre: plantaCruda,
    organizacion,
    ubicacion,
    responsable,
    reference: referenciaPdf('HAL', /** @type {any} */ (hoy)),
    semanaPms: pms.code,
    periodoTexto,
    fechaEmisionCL: fechaCL(hoy),
    estadoTexto,
    severidadTexto: sevs,
    // Vista filtrada por equipo (?mh=): va en la línea de filtros del boletín.
    equipoTexto: sel.mh ? String(sel.mh) : '',
    kpis: resumen.kpis,
    distribucionSev: resumen.distribucionSev,
    porArea: resumen.porArea,
    prioritarios: resumen.prioritarios,
    agruparPor,
    grupos,
    fichas,
    fileName: nombreArchivoPdf('Hallazgos-Boletin', detalleArchivo, hoy)
  };
}
