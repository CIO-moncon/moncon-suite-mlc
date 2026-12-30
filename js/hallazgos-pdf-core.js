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
import { calcularSemanaPms } from './semana-pms.js?v=2026-12-26a';
import { transformarCloudinary, TRANSF_PDF, TRANSF_PDF_CHICA } from './cloudinary-core.js?v=2026-12-30v1';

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

/**
 * Fotos (no videos) de un hallazgo: adjuntos primero; si no hay, la foto antigua.
 * Original en Cloudinary: el PDF pide un derivado nítido pero liviano (1024 px
 * JPEG para "grande", 400 px para "chica") en vez de la miniatura. Adjunto cuyo
 * original quedó solo en el teléfono que lo capturó (originalLocal): lleva
 * `localId` para que quien arma el PDF use ese original si está en el equipo.
 */
export function fotosDeHallazgo(f) {
  const adj = Array.isArray(f && f.adjuntos) ? f.adjuntos : [];
  const fotos = adj
    .filter((a) => a && a.tipo !== 'video' && (a.url || a.thumbUrl) && !/^video\//i.test(String(a.mimeType || '')))
    .map((a) => ({
      grande: transformarCloudinary(a.url || a.thumbUrl, TRANSF_PDF),
      chica: transformarCloudinary(a.thumbUrl || a.url, TRANSF_PDF_CHICA),
      ...(a.originalLocal === true && a.id ? { localId: String(a.id) } : {})
    }));
  if (fotos.length) return fotos;
  return f && f.foto ? [{ grande: transformarCloudinary(f.foto, TRANSF_PDF), chica: transformarCloudinary(f.foto, TRANSF_PDF_CHICA) }] : [];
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
 * solo en el teléfono → `localId` (srcCompleto); si no, la miniatura/Base64 guardada.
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
      .filter((foto) => /^(https?:|data:image\/)/i.test(String(foto.grande || '')))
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
 * Agrupa hallazgos por fecha de detección y construye la estructura de portada,
 * láminas (máximo 6 tarjetas 2×3 por lámina) y contraportada para
 * generateHallazgosDeckPdf().
 * @param {Moncon.Hallazgo[]} lista
 * @param {{ hoy?: string, sel?: Record<string, any>, responsable?: string, organizacion?: string, planta?: string, ubicacion?: string }} [ctx]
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

  const validos = (Array.isArray(lista) ? lista : []).filter((f) => f && f.equipo);
  /** @type {Map<string, Moncon.Hallazgo[]>} */
  const porFecha = new Map();
  validos.forEach((f) => {
    const rawF = String(f.fechaDeteccion || '').slice(0, 10);
    const key = /^\d{4}-\d{2}-\d{2}$/.test(rawF) ? rawF : '9999-99-99';
    if (!porFecha.has(key)) porFecha.set(key, []);
    /** @type {Moncon.Hallazgo[]} */ (porFecha.get(key)).push(f);
  });

  const fechasOrdenadas = Array.from(porFecha.keys()).sort((a, b) => a.localeCompare(b));
  /** @type {Array<{ fechaIso: string, fechaTexto: string, paginaDia: number, totalPaginasDia: number, tarjetas: any[] }>} */
  const laminas = [];

  for (const key of fechasOrdenadas) {
    const grupo = (porFecha.get(key) || []).slice().sort((a, b) =>
      (ORDEN_SEV[a.severidad] ?? 9) - (ORDEN_SEV[b.severidad] ?? 9) ||
      String(a.equipo || '').localeCompare(String(b.equipo || ''))
    );
    const fechaIso = key === '9999-99-99' ? '' : key;
    const fechaTexto = fechaIso ? fechaCorta(fechaIso) : 'Sin fecha';
    const totalPaginasDia = Math.max(1, Math.ceil(grupo.length / 6));

    for (let p = 0; p < totalPaginasDia; p++) {
      const slice = grupo.slice(p * 6, (p + 1) * 6);
      const tarjetas = slice.map((f) => {
        const cerrado = esCerrado(f);
        const sev = String(f.severidad || '').toUpperCase();
        const criticidadLabel = cerrado ? 'RESUELTO' : (ETIQUETA_CRIT_DECK[sev] || 'CRITICIDAD MEDIA');
        const criticidadTone = cerrado ? 'resolved' : (TONO_CRIT_DECK[sev] || 'medium');
        const fotos = fotosDeHallazgo(f);
        const componente = String(f.componente || '').trim();
        const tecnica = String(f.tecnica || '').trim();
        const accion = String(f.accion || '').trim().replace(/\s+/g, ' ');
        const aviso = String(f.aviso || '').trim();
        let pieAccion = '';
        if (cerrado) {
          pieAccion = f.fechaResuelto
            ? `Cerrado ${fechaCorta(f.fechaResuelto)}${aviso ? ` · Aviso ${aviso}` : ''}`
            : (aviso ? `Resuelto · Aviso ${aviso}` : 'Condición resuelta / mitigada');
        } else if (accion && aviso) {
          pieAccion = `${accion}: ${aviso}`;
        } else if (accion) {
          pieAccion = accion;
        } else if (aviso) {
          pieAccion = `Aviso SAP: ${aviso}`;
        } else if (f.proximoSeg) {
          pieAccion = `Próximo seguimiento: ${fechaCorta(f.proximoSeg)}`;
        } else {
          pieAccion = 'En seguimiento por monitoreo de condiciones';
        }
        const eqFmt = String(f.equipo || '').trim().toUpperCase().replace(/^MH(\d)/, 'MH-$1');
        return {
          id: String(f.id || ''),
          areaLabel: normalizarEtiquetaAreaPdf(f.area),
          equipo: eqFmt,
          componente,
          tecnica,
          criticidadLabel,
          criticidadTone,
          encabezado: componente ? `Hallazgo · ${componente}:` : 'Hallazgo:',
          descripcion: String(f.descripcion || 'Sin descripción registrada.').trim(),
          pieAccion,
          fotoUrl: fotos.length ? fotos[0].grande : '',
          fotoLocalId: fotos.length && fotos[0].localId ? fotos[0].localId : '',
          fotoDataUrl: /** @type {string|null} */ (null)
        };
      });
      laminas.push({
        fechaIso,
        fechaTexto,
        paginaDia: p + 1,
        totalPaginasDia,
        tarjetas
      });
    }
  }

  const fechaPortada = rango && rango.hasta !== '9999-12-31'
    ? rango.hasta
    : (fechasOrdenadas.filter((k) => k !== '9999-99-99').pop() || hoy);
  const pms = calcularSemanaPms(fechaPortada);
  const periodoPortada = sel.periodo === 'dia' && rango
    ? `DÍA ${fechaCorta(rango.desde)}`
    : sel.periodo === 'rango' && rango
      ? `${rango.texto.toUpperCase()} · SEMANA ${pms.week}`
      : `SEMANA ${pms.week}`;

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
    periodoPortada,
    fechaLarga: formatearFechaLargaCL(fechaPortada),
    totalHallazgos: validos.length,
    totalCriticos: validos.filter((f) => !esCerrado(f) && f.severidad === 'CRITICA').length,
    totalAltos: validos.filter((f) => !esCerrado(f) && f.severidad === 'ALTA').length,
    totalResueltos: validos.filter(esCerrado).length,
    laminas,
    fileName: nombreArchivoPdf('Hallazgos-Visual', detalleArchivo, hoy)
  };
}
