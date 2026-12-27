// @ts-check
// ============================================================================
// js/dynamox-tendencias-core.js — CSV de tendencias exportados desde Dynamox
// ----------------------------------------------------------------------------
// Módulo puro (sin DOM ni Firebase). En la plataforma Dynamox, cada gráfico de
// la pestaña Telemetry (Velocity RMS, Acceleration RMS, Temperature) se baja
// con el menú ≡ → "Download data as CSV". Ese archivo trae SOLO:
//   "DateTime","Horizontal (X)","Axial (Y)","Vertical (Z)"
// sin equipo, punto ni métrica, y siempre se llama chart.csv. Por eso cada
// archivo se asocia a un sensor del inventario y a una métrica antes de
// guardar. Los valores se resumen a UN registro por día y métrica (máximo de
// cada eje, como se lee una tendencia de condición), para no inflar la base.
// El CSV del espectro ("Frequency (CPM)") se reconoce y se rechaza aquí.
// ============================================================================

import { textoFechaAPartes } from './fechas-excel.js?v=2026-12-26by';
import { numeroDesdeTexto } from './import-incremental-core.js?v=2026-12-26dy';

export const METRICAS_TENDENCIA = {
  velocidad: { etiqueta: 'Velocidad RMS', unidad: 'mm/s', tipoDato: 'TENDENCIA_VELOCIDAD_RMS', sufijos: ['vel', 'velocidad', 'velocity', 'v'] },
  aceleracion: { etiqueta: 'Aceleración RMS', unidad: 'g', tipoDato: 'TENDENCIA_ACELERACION_RMS', sufijos: ['acel', 'aceleracion', 'acc', 'acceleration', 'a'] },
  temperatura: { etiqueta: 'Temperatura', unidad: '°C', tipoDato: 'TENDENCIA_TEMPERATURA', sufijos: ['temp', 'temperatura', 'temperature', 't'] }
};

function normal(s) {
  return String(s == null ? '' : s)
    .replace(/^\uFEFF/, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/** Separa una línea CSV respetando comillas. */
export function partirLineaCsv(linea, sep = ',') {
  const out = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < linea.length; i += 1) {
    const c = linea[i];
    if (q) {
      if (c === '"' && linea[i + 1] === '"') { cur += '"'; i += 1; } else if (c === '"') q = false; else cur += c;
    } else if (c === '"') q = true;
    else if (c === sep) { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur);
  return out;
}

/**
 * Tipo de CSV de Dynamox según su encabezado.
 * @returns {'tendencia'|'espectro'|null}
 */
export function tipoCsvDynamox(encabezado = []) {
  const t = (encabezado || []).map(normal);
  const tieneEjes = t.some((c) => c.startsWith('horizontal')) && t.some((c) => c.startsWith('axial')) && t.some((c) => c.startsWith('vertical'));
  if (!tieneEjes) return null;
  if (t[0] === 'datetime' || t[0] === 'fecha' || t[0] === 'fechahora' || t[0] === 'date') return 'tendencia';
  if (t[0].startsWith('frequency') || t[0].startsWith('frecuencia')) return 'espectro';
  return null;
}

function numero(v) {
  // "1,5", "1.234,5" (miles es-CL) y "1,234.5": numeroDesdeTexto (núcleo de importación).
  return numeroDesdeTexto(v);
}

const dos = (n) => String(n).padStart(2, '0');

// Día y hora en Chile de un instante (epoch ms). toISOString daba el día UTC:
// las lecturas de 21:00-23:59 caían en el día siguiente.
const FMT_SANTIAGO = (() => {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    });
  } catch { return null; }
})();

function isoSantiagoDesdeEpoch(ms) {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  if (!FMT_SANTIAGO) return d.toISOString().slice(0, 19);
  const p = Object.fromEntries(FMT_SANTIAGO.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour === '24' ? '00' : p.hour}:${p.minute}:${p.second}`;
}

/**
 * "2025-01-01 00:00:17" | "Tue 2024-12-31 9:00 PM (UTC-03:00)" | "01/07/2025 9:30 PM" | epoch ms → {dia, iso}.
 * Se conserva la hora local que trae el archivo (el sufijo "(UTC-03:00)" solo se descarta);
 * el epoch se lleva a la hora de Chile.
 */
export function fechaCsv(raw) {
  const s = String(raw == null ? '' : raw).replace(/\u00a0/g, ' ').trim();
  if (!s) return null;
  if (/^\d{11,}$/.test(s)) {
    const n = Number(s);
    if (n > 1e11) {
      const iso = isoSantiagoDesdeEpoch(n);
      return iso ? { dia: iso.slice(0, 10), iso } : null;
    }
  }
  const sinZona = s.replace(/\s*\((?:UTC|GMT)[^)]*\)\s*$/i, '').replace(/\s+(?:UTC|GMT|Z)(?:[+-]\d{1,2}(?::?\d{2})?)?$/i, '');
  const p = textoFechaAPartes(sinZona);
  if (!p) return null;
  const dia = `${p.y}-${dos(p.mo)}-${dos(p.d)}`;
  return { dia, iso: p.conHora ? `${dia}T${dos(p.h)}:${dos(p.mi)}:${dos(p.s)}` : dia };
}

/**
 * Lee el texto de un CSV de tendencia Dynamox.
 * @returns {{ tipo: 'tendencia'|'espectro'|null, filas: {dia,iso,x,y,z}[], descartadas: number }}
 */
export function leerCsvTendencia(texto = '') {
  const lineas = String(texto).replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim() !== '');
  if (!lineas.length) return { tipo: null, filas: [], descartadas: 0 };
  const sep = lineas[0].includes(';') && !lineas[0].includes(',') ? ';' : ',';
  const enc = partirLineaCsv(lineas[0], sep);
  const tipo = tipoCsvDynamox(enc);
  if (tipo !== 'tendencia') return { tipo, filas: [], descartadas: 0 };
  const t = enc.map(normal);
  const ix = t.findIndex((c) => c.startsWith('horizontal'));
  const iy = t.findIndex((c) => c.startsWith('axial'));
  const iz = t.findIndex((c) => c.startsWith('vertical'));
  const filas = [];
  let descartadas = 0;
  for (let i = 1; i < lineas.length; i += 1) {
    const c = partirLineaCsv(lineas[i], sep);
    const f = fechaCsv(c[0]);
    const x = numero(c[ix]);
    const y = numero(c[iy]);
    const z = numero(c[iz]);
    if (!f || (x === null && y === null && z === null)) { descartadas += 1; continue; }
    filas.push({ dia: f.dia, iso: f.iso, x, y, z });
  }
  return { tipo, filas, descartadas };
}

/**
 * Sugerencia de métrica por el nombre del archivo y, si no dice nada, por la
 * magnitud de los valores. Es solo una sugerencia: el usuario la confirma.
 */
export function sugerirMetrica(nombreArchivo = '', filas = []) {
  const base = String(nombreArchivo).toLowerCase().replace(/\.[a-z0-9]+$/, '');
  const partes = base.split(/[^a-z0-9áéíóú]+/).map(normal).filter(Boolean);
  for (const [k, m] of Object.entries(METRICAS_TENDENCIA)) {
    if (partes.some((p) => m.sufijos.includes(p) && p.length > 1)) return { metrica: k, motivo: 'nombre del archivo' };
  }
  const vals = filas.flatMap((f) => [f.x, f.y, f.z]).filter((v) => v !== null);
  if (!vals.length) return { metrica: '', motivo: '' };
  const max = Math.max(...vals);
  const min = Math.min(...vals);
  if (min >= 5 && max <= 120 && max - min < 60) return { metrica: 'temperatura', motivo: 'valores parecidos a °C' };
  if (max <= 20) return { metrica: '', motivo: 'valores bajos: puede ser aceleración (g) o velocidad baja' };
  return { metrica: 'velocidad', motivo: 'valores parecidos a mm/s' };
}

/** Saca del nombre del archivo un código MH y un serial de sensor si vienen. */
export function pistasDelNombre(nombreArchivo = '') {
  const s = String(nombreArchivo).toUpperCase();
  const mh = (s.match(/(?:^|[^A-Z0-9])((?:MH|PP)[\s_-]?\d{3,6}[A-Z]?)(?=[^A-Z0-9]|$)/) || [])[1];
  const sinMh = mh ? s.replace(mh, ' ') : s;
  const punto = (sinMh.match(/(?:^|[_\s-])(?:P|PTO|SPOT)?[_\s-]?(\d{1,2})(?=[_\s.-]|$)/) || [])[1];
  return {
    mh: mh ? mh.replace(/[\s_-]/g, '') : '',
    punto: punto ? String(Number(punto)).padStart(2, '0') : ''
  };
}

/**
 * Candidatos del inventario para el archivo, según las pistas del nombre.
 * `sensores` son registros normalizados (idSensor, tagEquipo, puntoMedicion).
 */
export function candidatosSensor(sensores = [], pistas = {}) {
  if (!pistas.mh) return [];
  const delEquipo = sensores.filter((s) => String(s.tagEquipo || '').toUpperCase() === pistas.mh);
  if (!pistas.punto) return delEquipo;
  const conPunto = delEquipo.filter((s) => {
    const p = String(s.puntoMedicion || '').trim();
    const n = (p.match(/^(\d{1,2})\b/) || [])[1];
    return n && String(Number(n)).padStart(2, '0') === pistas.punto;
  });
  return conPunto.length ? conPunto : delEquipo;
}

export const UMBRAL_DETENIDO = 0.1;

function maxNulo(a, b) {
  if (a === null || a === undefined) return b;
  if (b === null || b === undefined) return a;
  return Math.max(a, b);
}
function redondear(v, d = 3) {
  return v === null || v === undefined ? null : Math.round(v * 10 ** d) / 10 ** d;
}

/**
 * Filas del CSV → lecturas diarias para dynamox_lecturas_v2 (antes de la
 * llave). Un registro por día: máximo de cada eje y cantidad de muestras.
 * Velocidad deja `rms` (el valor que leen 360°/RUL) = máximo de los 3 ejes,
 * salvo los días con el equipo detenido (`equipoDetenido`);
 * temperatura deja `temperatura`; aceleración deja `aceleracionRms`.
 * @param {Array<{dia:string, iso:string, x:number|null, y:number|null, z:number|null}>} [filas]  leerCsvTendencia
 * @param {{sensor?:{idSensor:string, tagEquipo?:string, [k:string]:any}, metrica?:string, usuario?:string, archivo?:string}} [opciones]
 * @returns {Moncon.LecturaDynamox[]}
 */
export function lecturasDiariasTendencia(filas = [], { sensor, metrica, usuario = '', archivo = '' } = {}) {
  const m = METRICAS_TENDENCIA[metrica];
  if (!m || !sensor || !sensor.idSensor) return [];
  const porDia = new Map();
  filas.forEach((f) => {
    const d = porDia.get(f.dia) || { dia: f.dia, x: null, y: null, z: null, n: 0, ultima: '' };
    d.x = maxNulo(d.x, f.x);
    d.y = maxNulo(d.y, f.y);
    d.z = maxNulo(d.z, f.z);
    d.n += 1;
    if (f.iso > d.ultima) d.ultima = f.iso;
    porDia.set(f.dia, d);
  });
  const dias = Array.from(porDia.values()).sort((a, b) => a.dia.localeCompare(b.dia));
  // Días con el equipo detenido: vibración bajo el 10 % de la mediana del
  // archivo. Se guardan marcados y sin `rms`, para no ensuciar 360° ni la RUL.
  const peores = dias.map((d) => maxNulo(maxNulo(d.x, d.y), d.z)).filter((v) => v !== null).sort((a, b) => a - b);
  const mediana = peores.length ? peores[Math.floor(peores.length / 2)] : null;
  const umbralDetenido = metrica !== 'temperatura' && mediana ? mediana * UMBRAL_DETENIDO : null;
  return dias
    .map((d) => {
      const peor = redondear(maxNulo(maxNulo(d.x, d.y), d.z));
      const detenido = umbralDetenido !== null && peor !== null && peor < umbralDetenido;
      const base = {
        idSensor: String(sensor.idSensor).toUpperCase(),
        tagEquipo: String(sensor.tagEquipo || '').toUpperCase(),
        puntoMedicion: String(sensor.puntoMedicion || ''),
        fechaHoraDescarga: d.dia,
        tipoDato: m.tipoDato,
        metrica,
        unidad: m.unidad,
        ejeX: redondear(d.x),
        ejeY: redondear(d.y),
        ejeZ: redondear(d.z),
        maximo: peor,
        muestras: d.n,
        origen: 'dynamox_csv_tendencia',
        archivo: String(archivo || ''),
        updatedBy: usuario
      };
      // Siempre explícito: si un CSV posterior trae el día con el equipo andando, el
      // false reemplaza al true guardado (un campo ausente nunca borra).
      base.equipoDetenido = detenido;
      if (metrica === 'velocidad' && !detenido) base.rms = peor;
      if (metrica === 'temperatura') base.temperatura = peor;
      if (metrica === 'aceleracion') base.aceleracionRms = peor;
      return base;
    });
}

/**
 * Lectura diaria a comparar contra la ya guardada para el mismo día y métrica.
 * Un segundo CSV puede cubrir solo parte del día: el máximo del día es el mayor
 * de los dos (por eje), así un día parcial nunca baja el máximo real. El día
 * queda "detenido" solo si ninguno de los dos archivos vio el equipo andando.
 * @param {Moncon.LecturaDynamox} [actual]
 * @param {Moncon.LecturaDynamox} [nuevo]
 * @returns {Moncon.LecturaDynamox}
 */
export function fusionarLecturaDiariaTendencia(actual = {}, nuevo = {}) {
  /** @type {Moncon.LecturaDynamox} */
  const a = actual && typeof actual === 'object' ? actual : {};
  if (!Object.keys(a).length) return nuevo;
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const out = { ...nuevo };
  ['ejeX', 'ejeY', 'ejeZ'].forEach((k) => { out[k] = redondear(maxNulo(num(a[k]), num(nuevo[k]))); });
  const peor = redondear(maxNulo(maxNulo(out.ejeX, out.ejeY), out.ejeZ));
  out.maximo = peor;
  const nA = Number(a.muestras);
  if (Number.isFinite(nA) && nA > Number(nuevo.muestras || 0)) out.muestras = nA;
  const andabaAntes = a.equipoDetenido === false || num(a.rms) !== null;
  const detenido = Boolean(nuevo.equipoDetenido) && !andabaAntes;
  out.equipoDetenido = detenido;
  // Ausente equivale a "no detenido": no se agrega un false a días que nunca lo tuvieron.
  if (!detenido && a.equipoDetenido === undefined) delete out.equipoDetenido;
  if (nuevo.metrica === 'velocidad') {
    if (detenido) delete out.rms;
    else out.rms = peor;
  }
  if (nuevo.metrica === 'temperatura') out.temperatura = peor;
  if (nuevo.metrica === 'aceleracion') out.aceleracionRms = peor;
  return out;
}

const SUFIJO_ARCHIVO = { velocidad: 'vel', aceleracion: 'acel', temperatura: 'temp' };

/**
 * Nombre con el que el archivo se reconoce solo en Importar:
 * MH3304_01_vel.csv (equipo, número del punto si lo tiene, métrica).
 */
export function nombreArchivoListo(sensor = {}, metrica = '') {
  const mh = String(sensor.tagEquipo || 'SIN-EQUIPO').toUpperCase().replace(/[^A-Z0-9-]/g, '');
  const n = (String(sensor.puntoMedicion || '').trim().match(/^(\d{1,2})\b/) || [])[1];
  const punto = n ? `_${String(Number(n)).padStart(2, '0')}` : '';
  return `${mh}${punto}_${SUFIJO_ARCHIVO[metrica] || 'dato'}.csv`;
}
