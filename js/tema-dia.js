// ============================================================================
// js/tema-dia.js — Etapa 4: Ciclo del Día real (Vallenar, America/Santiago)
// ----------------------------------------------------------------------------
// - Calcula salida y puesta de sol reales de Vallenar (lat -28.58, lon -70.76)
//   con ecuaciones solares astronómicas estándar (sin dependencias externas).
// - 6 fases: madrugada, amanecer, manana, tarde, atardecer, noche.
// - 4 modos persistidos en localStorage:
//     * 'auto'        → sigue la fase solar real
//     * 'claro'       → claro fijo
//     * 'oscuro'      → oscuro fijo
//     * 'turno-noche' → oscuro de bajo brillo entre 21:00 y 07:00
//     * 'terreno'     → alto contraste: blanco y negro de día, negro y ámbar de noche
// - Se revisa cada 5 minutos y expone window.MonconTemaDia.
// ============================================================================

export const VALLENAR_LAT = -28.58;
export const VALLENAR_LON = -70.76;
export const ZONA_HORARIA = 'America/Santiago';
export const STORAGE_KEY_MODO = 'moncon_tema_modo';

export const FASES_DIA = ['madrugada', 'amanecer', 'manana', 'tarde', 'atardecer', 'noche'];
export const MODOS_TEMA = ['auto', 'claro', 'oscuro', 'turno-noche', 'terreno'];

const FASE_LABELS = {
  madrugada: 'Madrugada',
  amanecer: 'Amanecer',
  manana: 'Mañana',
  tarde: 'Tarde',
  atardecer: 'Atardecer',
  noche: 'Noche'
};

const MODO_LABELS = {
  auto: 'Automático',
  claro: 'Claro fijo',
  oscuro: 'Oscuro fijo',
  'turno-noche': 'Turno noche (21–07 h)',
  terreno: 'Terreno (alto contraste)'
};

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

/**
 * Obtiene fecha y hora local en America/Santiago (sin depender del TZ del equipo).
 */
let FORMATO_TEMA = null; // se crea una vez: crear Intl.DateTimeFormat es caro

export function fechaEnSantiago(fecha = new Date()) {
  const d = fecha instanceof Date ? fecha : new Date(fecha);
  if (!FORMATO_TEMA) {
    FORMATO_TEMA = new Intl.DateTimeFormat('en-CA', {
      timeZone: ZONA_HORARIA,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  }
  const parts = FORMATO_TEMA.formatToParts(d);
  const get = (type, fallback) => Number(parts.find((p) => p.type === type)?.value ?? fallback);
  const h = get('hour', 12);
  return {
    anio: get('year', d.getUTCFullYear()),
    mes: get('month', d.getUTCMonth() + 1),
    dia: get('day', d.getUTCDate()),
    hora: h === 24 ? 0 : h,
    minuto: get('minute', 0)
  };
}

/**
 * Calcula salida, mediodía y puesta de sol aproximadas (precisión ~1–2 min)
 * para la fecha local en America/Santiago y coordenadas (lat, lon).
 * Fórmula astronómica NOAA/SunCalc.
 */
export function calcularSol(fecha = new Date(), lat = VALLENAR_LAT, lon = VALLENAR_LON) {
  const d = fecha instanceof Date ? fecha : new Date(fecha);
  const { anio, mes, dia } = fechaEnSantiago(d);
  const startOfYear = Date.UTC(anio, 0, 0);
  const dayOfYear = Math.floor((Date.UTC(anio, mes - 1, dia) - startOfYear) / 86400000);

  const gamma = (2 * Math.PI / 365) * (dayOfYear - 1);
  const eqtime = 229.18 * (
    0.000075
    + 0.001868 * Math.cos(gamma)
    - 0.032077 * Math.sin(gamma)
    - 0.014615 * Math.cos(2 * gamma)
    - 0.040849 * Math.sin(2 * gamma)
  );
  const decl = 0.006918
    - 0.399912 * Math.cos(gamma)
    + 0.070257 * Math.sin(gamma)
    - 0.006758 * Math.cos(2 * gamma)
    + 0.000907 * Math.sin(2 * gamma)
    - 0.002697 * Math.cos(3 * gamma)
    + 0.00148 * Math.sin(3 * gamma);

  const zenith = 90.833 * RAD;
  const latRad = lat * RAD;
  const cosHa = (Math.cos(zenith) / (Math.cos(latRad) * Math.cos(decl))) - (Math.tan(latRad) * Math.tan(decl));
  const clamped = Math.max(-1, Math.min(1, cosHa));
  const haDeg = Math.acos(clamped) * DEG;

  const baseUtcMs = Date.UTC(anio, mes - 1, dia, 0, 0, 0);
  const solarNoonMin = 720 - 4 * lon - eqtime;
  const sunriseMin = solarNoonMin - 4 * haDeg;
  const sunsetMin = solarNoonMin + 4 * haDeg;

  return {
    salida: new Date(baseUtcMs + sunriseMin * 60000),
    mediodia: new Date(baseUtcMs + solarNoonMin * 60000),
    puesta: new Date(baseUtcMs + sunsetMin * 60000)
  };
}

/**
 * Obtiene hora y minuto local en America/Santiago (sin depender del TZ del equipo).
 */
export function horaEnSantiago(fecha = new Date()) {
  const { hora, minuto } = fechaEnSantiago(fecha);
  return { hora, minuto };
}

/**
 * Determina la fase del día actual entre las 6 fases definidas.
 */
export function calcularFaseDia(fecha = new Date(), lat = VALLENAR_LAT, lon = VALLENAR_LON) {
  const d = fecha instanceof Date ? fecha : new Date(fecha);
  const { salida, mediodia, puesta } = calcularSol(d, lat, lon);
  const t = d.getTime();
  const minMs = 60000;
  const { hora } = horaEnSantiago(d);

  if (hora >= 0 && t < salida.getTime() - 35 * minMs) return 'madrugada';
  if (t >= salida.getTime() - 35 * minMs && t < salida.getTime() + 60 * minMs) return 'amanecer';
  if (t >= salida.getTime() + 60 * minMs && t < mediodia.getTime() + 30 * minMs) return 'manana';
  if (t >= mediodia.getTime() + 30 * minMs && t < puesta.getTime() - 60 * minMs) return 'tarde';
  if (t >= puesta.getTime() - 60 * minMs && t < puesta.getTime() + 35 * minMs) return 'atardecer';
  return 'noche';
}

export function esFaseOscura(fase) {
  return fase === 'madrugada' || fase === 'noche';
}

export function esHorarioTurnoNoche(fecha = new Date()) {
  const { hora } = horaEnSantiago(fecha);
  return hora >= 21 || hora < 7;
}

export function leerModoGuardado() {
  try {
    const v = localStorage.getItem(STORAGE_KEY_MODO);
    return MODOS_TEMA.includes(v) ? v : 'auto';
  } catch {
    return 'auto';
  }
}

export function guardarModo(modo) {
  const limpio = MODOS_TEMA.includes(modo) ? modo : 'auto';
  try {
    localStorage.setItem(STORAGE_KEY_MODO, limpio);
  } catch {}
  return limpio;
}

/**
 * Resuelve el estado visual efectivo para (modo, fecha).
 */
export function resolverEstadoTema(modo = 'auto', fecha = new Date()) {
  const fase = calcularFaseDia(fecha);
  const turnoNocheActivo = modo === 'turno-noche' && esHorarioTurnoNoche(fecha);
  let temaEfectivo = 'light';
  if (modo === 'oscuro' || turnoNocheActivo) {
    temaEfectivo = 'dark';
  } else if (modo === 'claro') {
    temaEfectivo = 'light';
  } else {
    temaEfectivo = esFaseOscura(fase) ? 'dark' : 'light';
  }
  return {
    modo,
    fase,
    faseLabel: FASE_LABELS[fase] || fase,
    temaEfectivo,
    turnoNocheActivo,
    sol: calcularSol(fecha)
  };
}

let timerRevision = null;

export function aplicarTemaDia(modoOpcional = null, fecha = new Date()) {
  if (typeof document === 'undefined') return resolverEstadoTema(modoOpcional || 'auto', fecha);
  const modo = modoOpcional ? guardarModo(modoOpcional) : leerModoGuardado();
  const estado = resolverEstadoTema(modo, fecha);
  const root = document.documentElement;

  root.setAttribute('data-fase-dia', estado.fase);
  root.setAttribute('data-modo-tema', estado.modo);
  root.setAttribute('data-tema-efectivo', estado.temaEfectivo);
  root.setAttribute('data-turno-noche-activo', String(estado.turnoNocheActivo));
  root.setAttribute('data-theme', estado.temaEfectivo);
  // Barra del sistema (celular) del mismo color que el encabezado.
  try {
    let color = estado.temaEfectivo === 'dark' ? '#16191c' : '#1f252c';
    if (estado.modo === 'terreno') color = '#000000';
    if (estado.turnoNocheActivo) color = '#0e1012';
    const metas = document.querySelectorAll('meta[name="theme-color"]');
    metas.forEach((m) => { m.removeAttribute('media'); m.setAttribute('content', color); });
    if (!metas.length) {
      const meta = document.createElement('meta');
      meta.setAttribute('name', 'theme-color');
      meta.setAttribute('content', color);
      document.head.appendChild(meta);
    }
  } catch (e) {}
  if (document.body) {
    document.body.classList.add('ciclo-dia-activo');
  }

  document.querySelectorAll('#diaModoSelect').forEach((sel) => {
    sel.value = estado.modo;
  });
  document.querySelectorAll('[data-dia-fase-label]').forEach((el) => {
    el.textContent = estado.faseLabel;
  });

  document.dispatchEvent(new CustomEvent('moncon-tema-dia-change', { detail: estado }));
  return estado;
}

export function montarSelectorModo(contenedorId = 'diaSelectorSlot') {
  if (typeof document === 'undefined') return null;
  let slot = document.getElementById(contenedorId);
  if (!slot) {
    const themeSlot = document.getElementById('themeToggleSlot');
    if (!themeSlot || !themeSlot.parentElement) return null;
    slot = document.createElement('div');
    slot.id = contenedorId;
    themeSlot.parentElement.insertBefore(slot, themeSlot);
  }
  if (document.getElementById('diaModoSelect')) return slot;

  const modoActual = leerModoGuardado();
  const wrap = document.createElement('label');
  wrap.className = 'dia-selector';
  const ciudad = (typeof window !== 'undefined' && window.CONFIG_PLANTA?.ubicacion?.ciudad) || 'Vallenar';
  wrap.title = `Modo visual ciclo del día (${ciudad})`;
  wrap.innerHTML = `<span class="sr-only">Modo visual</span>`;

  const sel = document.createElement('select');
  sel.id = 'diaModoSelect';
  sel.setAttribute('aria-label', 'Seleccionar modo visual ciclo del día');
  MODOS_TEMA.forEach((m) => {
    const opt = document.createElement('option');
    opt.value = m;
    opt.textContent = MODO_LABELS[m];
    if (m === modoActual) opt.selected = true;
    sel.appendChild(opt);
  });
  sel.addEventListener('change', () => aplicarTemaDia(sel.value));
  wrap.appendChild(sel);
  slot.appendChild(wrap);
  return slot;
}

export function iniciarTemaDia() {
  if (typeof document === 'undefined') return;
  const aplicar = () => {
    aplicarTemaDia();
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', aplicar, { once: true });
  } else {
    aplicar();
  }

  const iniciarTimer = () => {
    if (timerRevision) clearInterval(timerRevision);
    timerRevision = setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      aplicarTemaDia();
    }, 5 * 60 * 1000);
  };
  iniciarTimer();
  window.addEventListener('pagehide', () => {
    if (timerRevision) { clearInterval(timerRevision); timerRevision = null; }
  });
  window.addEventListener('pageshow', (ev) => {
    if (ev.persisted) { aplicarTemaDia(); iniciarTimer(); }
  });
}

if (typeof window !== 'undefined') {
  window.MonconTemaDia = {
    VALLENAR_LAT,
    VALLENAR_LON,
    FASES_DIA,
    MODOS_TEMA,
    calcularSol,
    calcularFaseDia,
    resolverEstadoTema,
    aplicarTemaDia,
    setModo: (m) => aplicarTemaDia(m),
    getModo: () => leerModoGuardado(),
    montarSelectorModo
  };
  iniciarTemaDia();
}
