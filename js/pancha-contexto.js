// ============================================================================
// pancha-contexto.js — Qué está mirando el usuario (módulo, MH, filtros)
// ----------------------------------------------------------------------------
// PanchItA lo recibe en cada pregunta, así entiende "este equipo", "este
// gráfico" o "aquí" sin que se lo digan. También define las sugerencias
// rápidas de cada módulo y las páginas a las que puede llevar al usuario.
// Solo lee el DOM (recibe `doc` para poder probarlo); nunca lo modifica.
// ============================================================================

const MH_RE = /^MH\d{3,6}[A-Z]?$/;
const MH_FIND_RE = /\b(MH-?\s?\d{3,6}[A-Z]?)\b/i;
const VALORES_NEUTROS = new Set(['', 'all', 'todas', 'todos', 'auto', 'todo', '__auto__', 'ninguno', '-', '—']);

/** Páginas de la suite: archivo, nombre visible y si aceptan ?mh=. */
export const MODULOS_SUITE = {
  index: { archivo: 'index.html', nombre: 'Portal' },
  'centro-operaciones': { archivo: 'centro-operaciones.html', nombre: 'Centro 360° por equipo', aceptaMh: true },
  ciclos: { archivo: 'ciclos.html', nombre: 'Control de Ciclos' },
  hallazgos: { archivo: 'hallazgos.html', nombre: 'Hallazgos' },
  'control-sap': { archivo: 'control-sap.html', nombre: 'Control SAP' },
  'sensores-dynamox': { archivo: 'sensores-dynamox.html', nombre: 'Sensores Dynamox' },
  'analisis-aceite': { archivo: 'analisis-aceite.html', nombre: 'Análisis de aceite' },
  'mediciones-tag': { archivo: 'mediciones-tag.html', nombre: 'Mediciones TAG' },
  paradas: { archivo: 'paradas.html', nombre: 'Paradas' },
  confiabilidad: { archivo: 'confiabilidad.html', nombre: 'Confiabilidad' },
  'fichas-equipo': { archivo: 'fichas-equipo.html', nombre: 'Fichas de equipo' },
  'informes-om': { archivo: 'informes-om.html', nombre: 'Informes OM' },
  'espectros-ia': { archivo: 'espectros-ia.html', nombre: 'Diagnóstico espectral' },
  'mapa-planta': { archivo: 'mapa-planta.html', nombre: 'Mapa de planta' },
  biblioteca: { archivo: 'biblioteca.html', nombre: 'Biblioteca técnica' },
  activos: { archivo: 'activos.html', nombre: 'Activos' },
  orbitas: { archivo: 'orbitas.html', nombre: 'Órbitas' },
  importar: { archivo: 'importar.html', nombre: 'Importar Excel' },
  terreno: { archivo: 'terreno.html', nombre: 'Modo Terreno' }
};

/** Sugerencias rápidas por módulo; `{mh}` se reemplaza por el equipo a la vista. */
const SUGERENCIAS = {
  index: ['¿Qué tengo pendiente hoy?', 'Prioriza mi ronda', '¿Cuántos equipos están fuera de ciclo?', 'Resumen del turno para jefatura'],
  'centro-operaciones': ['Analiza el {mh}', '¿Cuánto RUL le queda al {mh}?', 'Explica el gráfico de tendencia', 'Genera el PDF de este equipo'],
  ciclos: ['¿Qué equipos están fuera de ciclo?', '¿Cuáles llevan más días sin medir?', 'Prioriza mi ronda'],
  hallazgos: ['¿Qué hallazgos críticos siguen abiertos?', '¿Qué seguimientos vencen hoy?', 'Redacta un hallazgo para el {mh}'],
  'control-sap': ['¿Qué me falta notificar en SAP esta semana?', '¿Qué OM están sin CTEC o adjunto?', 'Genera el reporte WhatsApp'],
  'sensores-dynamox': ['¿Qué sensores llevan más de 30 días sin descarga?', '¿Cómo está el Dynamox del {mh}?'],
  'analisis-aceite': ['Interpreta el aceite del {mh}', '¿Qué significa un ISO 4406 20/18/15?'],
  'mediciones-tag': ['¿Cómo viene la vibración del {mh}?', '¿En qué zona ISO 20816 está el {mh}?'],
  paradas: ['¿Cuántas detenciones imprevistas hubo en 90 días?', '¿Cuáles no tuvieron alerta previa?'],
  confiabilidad: ['¿Cuáles son los Bad Actors del año?', '¿Qué familia tiene peor MTBF?'],
  'fichas-equipo': ['Frecuencias de falla de los rodamientos del {mh}', 'BPFO de un 22222 a 1480 rpm'],
  'espectros-ia': ['¿Qué indica un pico a 2X axial?', 'Calcula BPFO de un 6316 a 1480 rpm'],
  'informes-om': ['Resume el estado del {mh} para el informe', 'Redacta un correo a jefatura con el estado del {mh}'],
  _defecto: ['¿Qué tengo pendiente hoy?', 'Prioriza mi ronda', 'Analiza el {mh}']
};

export function moduloDesdeRutaPancha(pathname = '') {
  const base = String(pathname || '').split('/').pop() || '';
  return base.replace(/\.html?$/i, '').trim().toLowerCase() || 'index';
}

export function nombreModulo(mod) {
  return (MODULOS_SUITE[mod] && MODULOS_SUITE[mod].nombre) || mod || 'Portal';
}

/** Hasta 4 sugerencias; las que piden un MH se omiten si no hay equipo a la vista. */
export function sugerenciasModulo(mod, mh = '') {
  const base = SUGERENCIAS[mod] || SUGERENCIAS._defecto;
  return base
    .filter((s) => !s.includes('{mh}') || mh)
    .map((s) => s.replace(/\{mh\}/g, mh))
    .slice(0, 4);
}

export function normalizarMhContexto(raw) {
  const c = String(raw || '').toUpperCase().replace(/[\s-]+/g, '');
  const m = c.match(/MH\d{3,6}[A-Z]?/);
  return m && MH_RE.test(m[0]) ? m[0] : '';
}

function textoLimpio(t, max = 80) {
  return String(t || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function estaOculto(el) {
  if (!el) return true;
  if (el.hidden || el.type === 'hidden' || el.disabled) return true;
  if (typeof el.closest === 'function' && el.closest('.hidden, [hidden], [aria-hidden="true"], dialog:not([open])')) return true;
  return false;
}

function etiquetaDe(el, doc) {
  if (!el) return '';
  if (el.id && doc && typeof doc.querySelector === 'function') {
    try {
      const lab = doc.querySelector(`label[for="${el.id}"]`);
      if (lab && textoLimpio(lab.textContent)) return textoLimpio(lab.textContent, 50);
    } catch (_) { /* id con caracteres raros */ }
  }
  const envolvente = typeof el.closest === 'function' ? el.closest('label') : null;
  if (envolvente && textoLimpio(envolvente.textContent)) return textoLimpio(envolvente.textContent, 50);
  return textoLimpio(el.getAttribute && (el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('placeholder')), 50) || el.id || el.name || '';
}

function valorVisible(el) {
  if (!el) return '';
  if (String(el.tagName || '').toUpperCase() === 'SELECT') {
    const opt = el.options && el.selectedIndex >= 0 ? el.options[el.selectedIndex] : null;
    const v = String(el.value || '');
    if (VALORES_NEUTROS.has(v.trim().toLowerCase())) return '';
    return textoLimpio(opt ? opt.textContent : v, 60) || v;
  }
  const v = String(el.value || '').trim();
  return VALORES_NEUTROS.has(v.toLowerCase()) ? '' : textoLimpio(v, 60);
}

/**
 * Filtros visibles con valor (selects, búsquedas, fechas), máx. 8. Se excluye
 * el propio chat (`raizExcluida`). Cada filtro lleva el id para poder aplicarlo.
 */
export function leerFiltrosPagina(doc, raizExcluida = null) {
  if (!doc || typeof doc.querySelectorAll !== 'function') return [];
  const out = [];
  const controles = doc.querySelectorAll('select, input[type="search"], input[type="text"], input[type="date"], input[type="month"], input:not([type])');
  for (const el of controles) {
    if (out.length >= 8) break;
    if (raizExcluida && typeof raizExcluida.contains === 'function' && raizExcluida.contains(el)) continue;
    if (estaOculto(el)) continue;
    const valor = valorVisible(el);
    if (!valor) continue;
    out.push({ id: el.id || '', etiqueta: etiquetaDe(el, doc), valor });
  }
  return out;
}

/** Equipo a la vista: ?mh=, [data-active-mh], un selector con MH o el título de la ficha. */
export function detectarMhPagina(doc, loc, raizExcluida = null) {
  try {
    const p = new URLSearchParams((loc && loc.search) || '');
    const mh = normalizarMhContexto(p.get('mh') || p.get('equipo'));
    if (mh) return mh;
  } catch (_) { /* sin URL */ }
  if (!doc || typeof doc.querySelectorAll !== 'function') return '';
  const dentro = (el) => raizExcluida && typeof raizExcluida.contains === 'function' && raizExcluida.contains(el);
  for (const el of doc.querySelectorAll('[data-active-mh]')) {
    if (dentro(el)) continue;
    const mh = normalizarMhContexto(el.getAttribute('data-active-mh'));
    if (mh) return mh;
  }
  for (const el of doc.querySelectorAll('select, input[type="text"], input[type="search"]')) {
    if (dentro(el) || estaOculto(el)) continue;
    const v = String(el.value || '').trim().toUpperCase();
    if (MH_RE.test(v.replace(/[\s-]+/g, ''))) return normalizarMhContexto(v);
  }
  for (const el of doc.querySelectorAll('h1, h2, h3')) {
    if (dentro(el) || estaOculto(el)) continue;
    const m = String(el.textContent || '').match(MH_FIND_RE);
    if (m) return normalizarMhContexto(m[1]);
  }
  return '';
}

/** Pestaña activa (role="tab" o botón presionado), si hay. */
function pestanaActiva(doc, raizExcluida) {
  if (!doc || typeof doc.querySelectorAll !== 'function') return '';
  for (const el of doc.querySelectorAll('[role="tab"][aria-selected="true"], [aria-pressed="true"]')) {
    if (raizExcluida && raizExcluida.contains && raizExcluida.contains(el)) continue;
    const t = textoLimpio(el.textContent, 40);
    if (t) return t;
  }
  return '';
}

/** Contexto completo de la página para el chat. */
export function leerContextoPagina(doc, loc, { raizExcluida = null } = {}) {
  const modulo = moduloDesdeRutaPancha(loc && loc.pathname);
  const h1 = doc && typeof doc.querySelector === 'function' ? doc.querySelector('h1') : null;
  return {
    modulo,
    nombreModulo: nombreModulo(modulo),
    titulo: textoLimpio((h1 && h1.textContent) || (doc && doc.title) || '', 80),
    mh: detectarMhPagina(doc, loc, raizExcluida),
    pestana: pestanaActiva(doc, raizExcluida),
    filtros: leerFiltrosPagina(doc, raizExcluida)
  };
}

/** Contexto en 2–4 líneas para el prompt del modelo. */
export function contextoComoTexto(ctx) {
  if (!ctx) return 'Sin contexto de página.';
  const lineas = [`Módulo abierto: ${ctx.nombreModulo || ctx.modulo}${ctx.titulo ? ` («${ctx.titulo}»)` : ''}.`];
  if (ctx.mh) lineas.push(`Equipo a la vista: ${ctx.mh}.`);
  if (ctx.pestana) lineas.push(`Pestaña activa: ${ctx.pestana}.`);
  if (Array.isArray(ctx.filtros) && ctx.filtros.length) {
    lineas.push(`Filtros aplicados: ${ctx.filtros.map((f) => `${f.etiqueta || f.id}=${f.valor}`).join('; ')}.`);
  }
  return lineas.join(' ');
}
