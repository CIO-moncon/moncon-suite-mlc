// ============================================================================
// pancha-acciones.js — Acciones de PanchItA dentro de la página
// ----------------------------------------------------------------------------
// Herramientas que el modelo puede pedir para ACTUAR, sin escribir nada:
//   navegar, aplicarFiltro, generarReporte → devuelven un botón que el
//     usuario toca (no se ejecutan solas).
//   graficosPagina → lee los gráficos visibles (Chart.js) para explicarlos.
//   proponerHallazgo, borradorCorreo → devuelven una PROPUESTA. Un hallazgo
//     solo se guarda si el usuario toca "Confirmar" en la tarjeta: el modelo
//     no tiene ninguna herramienta que escriba, y confirmarPropuesta exige
//     una confirmación creada por el clic del usuario. Con Deshacer.
// ============================================================================

import { MODULOS_SUITE, leerFiltrosPagina, normalizarMhContexto } from './pancha-contexto.js?v=2026-12-26a';

const obj = (properties = {}, required = []) => ({ type: 'object', properties, ...(required.length ? { required } : {}) });
const fn = (name, description, parameters = obj()) => ({ type: 'function', function: { name, description, parameters } });

export const SEVERIDADES_HALLAZGO = ['CRITICA', 'ALTA', 'MEDIA', 'BAJA'];
export const CONFIRMACION_VALIDA_MS = 10 * 60 * 1000;

export const HERRAMIENTAS_ACCION = [
  fn('navegar', 'Ofrece un botón para abrir un módulo de la suite (y el Centro 360° de un MH).', obj({
    modulo: { type: 'string', enum: Object.keys(MODULOS_SUITE) },
    mh: { type: 'string' }
  }, ['modulo'])),
  fn('aplicarFiltro', 'Ofrece un botón para aplicar un filtro visible de la página actual (área, semana, estado, búsqueda...).', obj({
    filtro: { type: 'string', description: 'Etiqueta o id del filtro' },
    valor: { type: 'string' }
  }, ['filtro', 'valor'])),
  fn('generarReporte', 'Ofrece un botón para generar el reporte PDF o WhatsApp que ya existe en la página actual.', obj({
    tipo: { type: 'string', enum: ['pdf', 'whatsapp'] }
  }, ['tipo'])),
  fn('graficosPagina', 'Lee los gráficos visibles de la página (título, series, últimos valores, mínimo y máximo) para explicarlos.'),
  fn('proponerHallazgo', 'Prepara un BORRADOR de hallazgo para que el usuario lo revise y confirme en la app. No guarda nada.', obj({
    mh: { type: 'string' },
    severidad: { type: 'string', enum: SEVERIDADES_HALLAZGO },
    tecnica: { type: 'string', description: 'Vibraciones, Termografía, Aceite, Ultrasonido / END, Inspección visual' },
    componente: { type: 'string' },
    descripcion: { type: 'string' },
    accion: { type: 'string', description: 'Acción recomendada' },
    freqDias: { type: 'number', description: 'Días hasta el próximo seguimiento' }
  }, ['mh', 'severidad', 'descripcion'])),
  fn('borradorCorreo', 'Redacta un correo (asunto y cuerpo) para que el usuario lo copie o lo abra en su correo. No envía nada.', obj({
    para: { type: 'string' }, asunto: { type: 'string' }, cuerpo: { type: 'string' }
  }, ['asunto', 'cuerpo']))
];

const NOMBRES_ACCION = new Set(HERRAMIENTAS_ACCION.map((t) => t.function.name));
const sinTildes = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const limpio = (s, max) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, max);

function hoyIso(ahora) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date(ahora));
}

function sumarDiasIso(isoDia, dias) {
  const d = new Date(`${isoDia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Valida y arma el registro del hallazgo con el formato del módulo Hallazgos. */
export function construirPropuestaHallazgo(args = {}, { ahora = Date.now(), area = '', autor = '' } = {}) {
  const mh = normalizarMhContexto(args.mh);
  const errores = [];
  if (!mh) errores.push('falta un código MH válido');
  const sev = String(args.severidad || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const severidad = SEVERIDADES_HALLAZGO.includes(sev) ? sev : ({ CRITICO: 'CRITICA', ALERTA: 'ALTA', PRECAUCION: 'MEDIA', NORMAL: 'BAJA' }[sev] || '');
  if (!severidad) errores.push('la severidad debe ser CRITICA, ALTA, MEDIA o BAJA');
  const descripcion = limpio(args.descripcion, 600);
  if (descripcion.length < 8) errores.push('falta la descripción');
  if (errores.length) return { ok: false, errores };
  const hoy = hoyIso(ahora);
  const freq = Math.max(1, Math.min(90, Math.round(Number(args.freqDias) || ({ CRITICA: 3, ALTA: 7, MEDIA: 14, BAJA: 28 }[severidad]))));
  const id = `H-${ahora}-P${Math.random().toString(36).slice(2, 6)}`;
  const registro = {
    id,
    area: limpio(area || args.area, 40) || '',
    equipo: mh,
    componente: limpio(args.componente, 120),
    tecnica: limpio(args.tecnica, 60) || 'Vibraciones',
    severidad,
    aviso: '',
    fechaDeteccion: hoy,
    freqDias: freq,
    proximoSeg: sumarDiasIso(hoy, freq),
    descripcion,
    accion: limpio(args.accion, 400),
    foto: '',
    estado: 'ACTIVO',
    fechaResuelto: '',
    notaCierre: '',
    origen: 'pancha-chat',
    creadoPor: limpio(autor, 120)
  };
  return { ok: true, propuesta: { id: `prop_${id}`, tipo: 'hallazgo', titulo: `Hallazgo ${severidad} en ${mh}`, registro } };
}

/** Confirmación que SOLO crea el clic del usuario en la tarjeta. */
export function crearConfirmacionUsuario(propuesta, { evento = null, ahora = Date.now() } = {}) {
  if (!propuesta || !propuesta.id) return null;
  // Un clic real del usuario (isTrusted) o, en pruebas, un evento simulado marcado así.
  if (!evento || evento.isTrusted !== true) return null;
  return Object.freeze({ propuestaId: propuesta.id, origen: 'clic-usuario', ts: ahora });
}

/**
 * Guarda una propuesta confirmada. Sin confirmación válida NO escribe.
 * `escritor.crearHallazgo(registro)` debe devolver { ok, deshacer?: () => Promise }.
 */
export async function confirmarPropuesta(propuesta, confirmacion, escritor, { ahora = Date.now() } = {}) {
  if (!propuesta || propuesta.tipo !== 'hallazgo' || !propuesta.registro) return { ok: false, error: 'PROPUESTA_INVALIDA' };
  if (!confirmacion || confirmacion.origen !== 'clic-usuario' || confirmacion.propuestaId !== propuesta.id) {
    return { ok: false, error: 'CONFIRMACION_REQUERIDA' };
  }
  if (ahora - Number(confirmacion.ts) > CONFIRMACION_VALIDA_MS) return { ok: false, error: 'CONFIRMACION_VENCIDA' };
  if (propuesta.estado === 'GUARDADA') return { ok: false, error: 'YA_GUARDADA' };
  if (!escritor || typeof escritor.crearHallazgo !== 'function') return { ok: false, error: 'SIN_ESCRITOR' };
  const res = await escritor.crearHallazgo(propuesta.registro);
  if (res && res.ok) propuesta.estado = 'GUARDADA';
  return res || { ok: false, error: 'ESCRITURA_FALLIDA' };
}

/** Busca un control visible por etiqueta o id (sin tildes ni mayúsculas). */
export function buscarControlFiltro(doc, filtro, raizExcluida = null) {
  if (!doc || typeof doc.querySelectorAll !== 'function') return null;
  const q = sinTildes(filtro);
  if (!q) return null;
  const visibles = Array.from(doc.querySelectorAll('select, input[type="search"], input[type="text"], input[type="date"], input[type="month"]'))
    .filter((el) => !(raizExcluida && raizExcluida.contains && raizExcluida.contains(el)) && !el.disabled && !(el.closest && el.closest('.hidden, [hidden]')));
  const etiqueta = (el) => {
    let t = '';
    if (el.id) { try { const l = doc.querySelector(`label[for="${el.id}"]`); if (l) t = l.textContent; } catch (_) { /* id raro */ } }
    return sinTildes(`${t} ${el.getAttribute('aria-label') || ''} ${el.getAttribute('title') || ''} ${el.getAttribute('placeholder') || ''} ${el.id || ''} ${el.name || ''}`);
  };
  return visibles.find((el) => sinTildes(el.id) === q) || visibles.find((el) => etiqueta(el).includes(q)) || null;
}

/** Elige la opción del select que calza con el valor pedido. */
function opcionQueCalza(select, valor) {
  const q = sinTildes(valor);
  const opts = Array.from(select.options || []);
  return opts.find((o) => sinTildes(o.value) === q) || opts.find((o) => sinTildes(o.textContent).trim() === q)
    || opts.find((o) => sinTildes(o.textContent).includes(q)) || null;
}

/** Botones de reporte ya presentes en la página (PDF o WhatsApp). */
export function buscarBotonReporte(doc, tipo, raizExcluida = null) {
  if (!doc || typeof doc.querySelectorAll !== 'function') return null;
  const re = tipo === 'whatsapp' ? /whats\s*app|\bwa\b/i : /\bpdf\b/i;
  return Array.from(doc.querySelectorAll('button, a[role="button"]')).find((b) => {
    if (raizExcluida && raizExcluida.contains && raizExcluida.contains(b)) return false;
    if (b.disabled || (b.closest && b.closest('.hidden, [hidden]'))) return false;
    return re.test(`${b.textContent || ''} ${b.getAttribute('aria-label') || ''} ${b.getAttribute('title') || ''} ${b.id || ''}`);
  }) || null;
}

/** Resumen de los gráficos Chart.js visibles (para explicar un gráfico). */
export function resumirGraficos(instancias = [], doc = null) {
  const lista = Array.isArray(instancias) ? instancias : Object.values(instancias || {});
  return lista.slice(0, 6).map((ch, i) => {
    const canvas = ch && ch.canvas;
    let titulo = (canvas && canvas.getAttribute && (canvas.getAttribute('aria-label') || canvas.id)) || '';
    const tOpt = ch && ch.options && ch.options.plugins && ch.options.plugins.title && ch.options.plugins.title.text;
    if (tOpt) titulo = Array.isArray(tOpt) ? tOpt.join(' ') : String(tOpt);
    const labels = (ch && ch.data && ch.data.labels) || [];
    const series = ((ch && ch.data && ch.data.datasets) || []).slice(0, 5).map((ds) => {
      const nums = (ds.data || []).map((v) => (v && typeof v === 'object' ? Number(v.y) : Number(v))).filter(Number.isFinite);
      return {
        serie: limpio(ds.label, 60),
        puntos: nums.length,
        ultimo: nums.length ? nums[nums.length - 1] : null,
        minimo: nums.length ? Math.min(...nums) : null,
        maximo: nums.length ? Math.max(...nums) : null,
        ultimos: nums.slice(-6)
      };
    });
    return { grafico: i + 1, titulo: limpio(titulo, 80), tipo: (ch && ch.config && ch.config.type) || (ch && ch.type) || '', etiquetas: labels.slice(-6).map((l) => limpio(l, 20)), series };
  });
}

/**
 * Crea las acciones para la página actual.
 * @param {{doc?: Document, raizExcluida?: Element, graficos?: () => Array, ahora?: () => number, contexto?: object, autor?: string}} o
 */
export function crearAccionesPagina({ doc = null, raizExcluida = null, graficos = () => [], ahora = () => Date.now(), contexto = null, autor = '' } = {}) {
  const impl = {
    navegar({ modulo = '', mh = '' } = {}) {
      const m = MODULOS_SUITE[String(modulo || '').toLowerCase()];
      if (!m) return { error: `Módulo desconocido: ${modulo}` };
      const eq = normalizarMhContexto(mh);
      const href = m.aceptaMh && eq ? `${m.archivo}?mh=${encodeURIComponent(eq)}` : m.archivo;
      return {
        ok: true, nota: `Se mostró al usuario el botón «Abrir ${m.nombre}${m.aceptaMh && eq ? ` de ${eq}` : ''}». No se ha abierto aún.`,
        __accion: { tipo: 'navegar', etiqueta: `Abrir ${m.nombre}${m.aceptaMh && eq ? ` · ${eq}` : ''}`, href }
      };
    },
    aplicarFiltro({ filtro = '', valor = '' } = {}) {
      const el = buscarControlFiltro(doc, filtro, raizExcluida);
      if (!el) return { error: `No veo un filtro «${filtro}» en esta página.`, filtrosVisibles: leerFiltrosPagina(doc, raizExcluida).map((f) => f.etiqueta || f.id) };
      let valorFinal = String(valor || '');
      let texto = valorFinal;
      if (String(el.tagName).toUpperCase() === 'SELECT') {
        const opt = opcionQueCalza(el, valor);
        if (!opt) return { error: `El filtro no tiene la opción «${valor}».`, opciones: Array.from(el.options || []).slice(0, 20).map((o) => limpio(o.textContent, 30)) };
        valorFinal = opt.value;
        texto = limpio(opt.textContent, 40);
      }
      return {
        ok: true, nota: `Se mostró el botón para filtrar ${texto}. Se aplica cuando el usuario lo toque.`,
        __accion: { tipo: 'filtro', etiqueta: `Filtrar: ${texto}`, idControl: el.id || '', valor: valorFinal }
      };
    },
    generarReporte({ tipo = 'pdf' } = {}) {
      const t = String(tipo).toLowerCase() === 'whatsapp' ? 'whatsapp' : 'pdf';
      const b = buscarBotonReporte(doc, t, raizExcluida);
      if (!b) return { error: `Esta página no tiene reporte ${t === 'pdf' ? 'PDF' : 'WhatsApp'}.` };
      return {
        ok: true, nota: `Se mostró el botón para generar el reporte ${t === 'pdf' ? 'PDF' : 'WhatsApp'} del módulo.`,
        __accion: { tipo: 'reporte', etiqueta: t === 'pdf' ? 'Generar PDF' : 'Generar reporte WhatsApp', idBoton: b.id || '', textoBoton: limpio(b.textContent, 60), tipoReporte: t }
      };
    },
    graficosPagina() {
      const r = resumirGraficos(typeof graficos === 'function' ? graficos() : [], doc);
      return r.length ? { fuente: 'Gráficos visibles en la página', graficos: r } : { nota: 'No hay gráficos visibles en esta página.' };
    },
    proponerHallazgo(args = {}) {
      const area = (args && args.area) || '';
      const r = construirPropuestaHallazgo({ ...args, mh: args.mh || (contexto && contexto.mh) }, { ahora: ahora(), area, autor });
      if (!r.ok) return { error: `Borrador incompleto: ${r.errores.join('; ')}.` };
      return { ok: true, nota: 'Se mostró el borrador al usuario. Solo se guarda si toca «Confirmar». No digas que quedó guardado.', __propuesta: r.propuesta };
    },
    borradorCorreo({ para = '', asunto = '', cuerpo = '' } = {}) {
      if (!limpio(asunto, 10) || !limpio(cuerpo, 10)) return { error: 'Falta asunto o cuerpo.' };
      return {
        ok: true, nota: 'Se mostró el borrador con botones Copiar y Abrir en correo. PanchItA no envía correos.',
        __propuesta: { id: `correo_${ahora()}`, tipo: 'correo', titulo: `Correo: ${limpio(asunto, 80)}`, para: limpio(para, 200), asunto: limpio(asunto, 160), cuerpo: String(cuerpo).slice(0, 3000) }
      };
    }
  };
  return {
    herramientas: HERRAMIENTAS_ACCION,
    nombres: Array.from(NOMBRES_ACCION),
    async ejecutar(nombre, args = {}) {
      const f = impl[nombre];
      if (!f) return { error: `Acción desconocida: ${nombre}` };
      try { return f(args && typeof args === 'object' ? args : {}); } catch (err) { return { error: String((err && err.message) || err).slice(0, 120) }; }
    }
  };
}

/** Ejecuta en la página una acción que el usuario tocó (navegar, filtrar o reporte). */
export function ejecutarAccionEnPagina(accion, { doc = null, loc = null } = {}) {
  if (!accion) return { ok: false };
  if (accion.tipo === 'navegar' && accion.href && loc) {
    loc.assign(accion.href);
    return { ok: true };
  }
  if (accion.tipo === 'filtro' && doc && accion.idControl) {
    const el = doc.getElementById(accion.idControl);
    if (!el) return { ok: false, error: 'El filtro ya no está en la página.' };
    el.value = accion.valor;
    const Ev = (el.ownerDocument && el.ownerDocument.defaultView && el.ownerDocument.defaultView.Event) || Event;
    el.dispatchEvent(new Ev('input', { bubbles: true }));
    el.dispatchEvent(new Ev('change', { bubbles: true }));
    return { ok: true };
  }
  if (accion.tipo === 'reporte' && doc) {
    const b = (accion.idBoton && doc.getElementById(accion.idBoton)) || buscarBotonReporte(doc, accion.tipoReporte);
    if (!b) return { ok: false, error: 'El botón del reporte ya no está en la página.' };
    b.click();
    return { ok: true };
  }
  return { ok: false };
}
