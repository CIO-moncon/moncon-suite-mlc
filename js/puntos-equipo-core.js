// @ts-check
// ============================================================================
// puntos-equipo-core.js — Lista de puntos de medición de un equipo MH y
// cobertura Dynamox (módulo PURO: sin Firebase ni DOM)
// ----------------------------------------------------------------------------
// Fuente de los puntos (la que ya usa la suite, sin copiar catálogos):
//   1) activos_criticos/{MH}/componentes (lo que edita Informes OM): cada
//      componente de vibración es un punto de la ruta del equipo.
//   2) moncon_sensores_dynamox_v1 (tagEquipo + puntoMedicion): un spot Dynamox
//      que no calza con ningún componente se agrega como punto extra.
// La lista se considera COMPLETA solo si viene del maestro (1). Con solo
// Dynamox no se sabe cuántos puntos tiene el equipo: no hay 100 % posible.
//
// Cobertura Dynamox 100 % (regla del usuario, 2026-12-30): TODOS los puntos de
// vibración del maestro tienen un sensor Dynamox asignado (mismo nombre de punto
// o componenteId) que no está FUERA_DE_SERVICIO y cuya última descarga cae
// dentro del ciclo del equipo. La fecha de cobertura es la MÁS ANTIGUA de esas
// descargas (el equipo quedó cubierto completo recién ese día).
// ============================================================================

const TIPOS_NO_VIBRACION = /term|temp|ultra|aceit|lubri|inspec|visual|mecan/;

/**
 * Nombre de punto comparable: minúsculas, sin tildes, solo letras y dígitos.
 * @param {unknown} s
 * @returns {string}
 */
export function normalizarNombrePunto(s) {
  return String(s == null ? '' : s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * ¿El componente es de vibración? Misma lectura que normalizeTipo de
 * informes-om.js: sin tipo o con un tipo que no es otra técnica = vibración.
 * @param {any} comp
 * @returns {boolean}
 */
export function esComponenteVibracion(comp) {
  const t = normalizarNombrePunto(comp && comp.tipo);
  return !TIPOS_NO_VIBRACION.test(t);
}

/**
 * Puntos de vibración del maestro activos_criticos/{MH}/componentes.
 * @param {any} activo
 * @returns {Array<{id: string, nombre: string, fuente: 'activos'}>}
 */
export function puntosVibracionActivo(activo) {
  const raw = activo && activo.componentes;
  const lista = Array.isArray(raw) ? raw : (raw && typeof raw === 'object' ? Object.values(raw) : []);
  /** @type {Array<{id: string, nombre: string, fuente: 'activos'}>} */
  const out = [];
  const vistos = new Set();
  lista.forEach((c, idx) => {
    if (!c || typeof c !== 'object' || !esComponenteVibracion(c)) return;
    const nombre = String(c.nombre || `Punto ${idx + 1}`).trim();
    const clave = normalizarNombrePunto(nombre);
    if (!clave || vistos.has(clave)) return;
    vistos.add(clave);
    out.push({ id: String(c.id || `p${idx + 1}`), nombre, fuente: 'activos' });
  });
  return out;
}

/**
 * Partes del nombre de punto de un sensor ("Motor · LA" → ["motor la", "motor", "la"]).
 * @param {any} sensor
 * @returns {string[]}
 */
function nombresSensor(sensor) {
  const full = String((sensor && sensor.puntoMedicion) || '').trim();
  if (!full) return [];
  const partes = full.split(/\s*(?:·|\||\/|>)\s*/).map(normalizarNombrePunto).filter(Boolean);
  return Array.from(new Set([normalizarNombrePunto(full), ...partes])).filter(Boolean);
}

/**
 * ¿El sensor Dynamox está asignado a este punto? Conservador: componenteId igual,
 * nombre igual (completo o por segmento) o todas las palabras del punto (2 o más)
 * presentes en el nombre del sensor. Nunca por parecido parcial.
 * @param {any} sensor
 * @param {{id: string, nombre: string}} punto
 * @returns {boolean}
 */
export function sensorCubrePunto(sensor, punto) {
  if (!sensor || !punto) return false;
  const compId = String(sensor.componenteId || sensor.puntoId || '').trim();
  if (compId && compId === punto.id) return true;
  const objetivo = normalizarNombrePunto(punto.nombre);
  if (!objetivo) return false;
  const nombres = nombresSensor(sensor);
  if (nombres.includes(objetivo)) return true;
  const tokensPunto = objetivo.split(' ');
  if (tokensPunto.length < 2) return false;
  const tokensSensor = new Set(nombres.join(' ').split(' '));
  return tokensPunto.every((t) => tokensSensor.has(t));
}

/**
 * Lista de puntos de un equipo para registrar una medición (maestro ∪ spots Dynamox).
 * @param {{ activo?: any, sensores?: any[] }} fuentes
 * @returns {{ puntos: Array<{id: string, nombre: string, fuente: 'activos'|'dynamox', sensores: string[]}>, completa: boolean, fuente: 'activos'|'dynamox'|'ninguna' }}
 */
export function listaPuntosEquipo({ activo = null, sensores = [] } = {}) {
  const base = puntosVibracionActivo(activo).map((p) => ({ ...p, sensores: /** @type {string[]} */ ([]) }));
  /** @type {Array<{id: string, nombre: string, fuente: 'activos'|'dynamox', sensores: string[]}>} */
  const puntos = base.map((p) => ({ ...p }));
  const extras = new Map();
  (Array.isArray(sensores) ? sensores : []).forEach((s) => {
    if (!s || typeof s !== 'object') return;
    const sid = String(s.idSensor || s.id || '').trim();
    let calza = false;
    puntos.forEach((p) => {
      if (p.fuente === 'activos' && sensorCubrePunto(s, p)) {
        calza = true;
        if (sid && !p.sensores.includes(sid)) p.sensores.push(sid);
      }
    });
    const nombre = String(s.puntoMedicion || '').trim();
    if (!calza && nombre) {
      const clave = normalizarNombrePunto(nombre);
      if (!extras.has(clave)) extras.set(clave, { id: `dx-${clave.replace(/ /g, '-')}`, nombre, fuente: 'dynamox', sensores: sid ? [sid] : [] });
      else if (sid) extras.get(clave).sensores.push(sid);
    }
  });
  extras.forEach((p) => puntos.push(p));
  return {
    puntos,
    completa: base.length > 0,
    fuente: base.length > 0 ? 'activos' : (puntos.length > 0 ? 'dynamox' : 'ninguna')
  };
}

function diasEntre(refIso, fIso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(refIso) || !/^\d{4}-\d{2}-\d{2}$/.test(fIso)) return null;
  const [ry, rm, rd] = refIso.split('-').map(Number);
  const [y, m, d] = fIso.split('-').map(Number);
  return Math.round((Date.UTC(ry, rm - 1, rd) - Date.UTC(y, m - 1, d)) / 86400000);
}

/**
 * Cobertura Dynamox de un equipo frente a su lista de puntos de vibración.
 * @param {{ activo?: any, sensores?: any[], refIso: string, cycleDays: number }} p
 * @returns {{ puntosTotales: number, puntosCubiertos: number, completo: boolean, sinLista: boolean, fecha: string, puntosSinSensor: string[], sensores: number }}
 */
export function coberturaDynamoxEquipo({ activo = null, sensores = [], refIso, cycleDays }) {
  const puntos = puntosVibracionActivo(activo);
  const lista = (Array.isArray(sensores) ? sensores : []).filter((s) => s && typeof s === 'object');
  const vigentes = lista.filter((s) => {
    if (String(s.estadoConexion || '').toUpperCase() === 'FUERA_DE_SERVICIO') return false;
    const f = String(s.fechaUltimaDescarga || '').trim().slice(0, 10);
    const d = diasEntre(refIso, f);
    return d !== null && d >= 0 && d <= Number(cycleDays || 0);
  });
  if (!puntos.length) {
    // Sin maestro de puntos no se puede afirmar 100 %: cuenta solo los spots reportando.
    const spots = new Set(vigentes.map((s) => normalizarNombrePunto(s.puntoMedicion || s.idSensor)).filter(Boolean));
    return { puntosTotales: 0, puntosCubiertos: spots.size, completo: false, sinLista: true, fecha: '', puntosSinSensor: [], sensores: lista.length };
  }
  let fechaMin = '';
  let cubiertos = 0;
  /** @type {string[]} */
  const sinSensor = [];
  puntos.forEach((p) => {
    let ultima = '';
    vigentes.forEach((s) => {
      if (!sensorCubrePunto(s, p)) return;
      const f = String(s.fechaUltimaDescarga || '').slice(0, 10);
      if (f > ultima) ultima = f;
    });
    if (ultima) {
      cubiertos += 1;
      if (!fechaMin || ultima < fechaMin) fechaMin = ultima;
    } else {
      sinSensor.push(p.nombre);
    }
  });
  const completo = cubiertos === puntos.length;
  return {
    puntosTotales: puntos.length,
    puntosCubiertos: cubiertos,
    completo,
    sinLista: false,
    fecha: completo ? fechaMin : '',
    puntosSinSensor: sinSensor,
    sensores: lista.length
  };
}

/**
 * Texto visible de la cobertura: "Cubierto por Dynamox 100 %" o "Dynamox parcial x/y puntos".
 * @param {{ completo: boolean, sinLista: boolean, puntosCubiertos: number, puntosTotales: number, sensores: number } | null | undefined} cob
 * @returns {string}
 */
export function etiquetaCoberturaDynamox(cob) {
  if (!cob || !cob.sensores) return '';
  if (cob.completo) return 'Cubierto por Dynamox 100 %';
  if (cob.sinLista) return `Dynamox parcial ${cob.puntosCubiertos}/? puntos (sin lista de puntos)`;
  return `Dynamox parcial ${cob.puntosCubiertos}/${cob.puntosTotales} puntos`;
}
