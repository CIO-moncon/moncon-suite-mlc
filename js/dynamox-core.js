// @ts-check
// ============================================================================
// dynamox-core.js — Normalización y KPI de sensores Dynamox (módulo PURO)
// ----------------------------------------------------------------------------
// Única fuente de verdad de cómo se cuenta un sensor Dynamox. Lo usan:
//   - js/dynamox.js (módulo Control de Sensores Dynamox)
//   - index.html (KPI "Sensores Dynamox" del portal)
//   - worker-pancha (herramienta estadoDynamox / kpis_portal_v1)
//   - tests/ (node --test)
// No importa Firebase ni toca el DOM.
// ============================================================================

import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-30v2';
import { hashCortoDeterminista, valorConDato } from './import-incremental-core.js?v=2026-12-28c';
import { serialExcelAIso, serialExcelAIsoHora } from './fechas-excel.js?v=2026-12-26by';

const AREA_BY_EQUIPMENT = CONFIG_PLANTA.areaPorEquipo || {};
export const MH_TAG_RE = /^MH\d{3,6}[A-Z]?$/;

/**
 * Date → `aaaa-mm-dd` en hora local.
 * @param {Date} dt
 * @returns {string}
 */
export function formatDateLocal(dt) {
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * ¿Existe esa fecha del calendario (2000–2100)?
 * @param {number} y
 * @param {number} m  1–12
 * @param {number} d
 * @returns {boolean}
 */
export function isValidCalendarDate(y, m, d) {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

/**
 * Fecha del Excel/CSV de Dynamox (Date, serial, dd-mm-aaaa, ISO…) → `aaaa-mm-dd`; '' si no se entiende.
 * @param {unknown} raw
 * @returns {string}
 */
export function parseFlexibleDate(raw) {
  if (raw === null || raw === undefined) return '';
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    return formatDateLocal(raw);
  }

  // Serial numérico de Excel (entero o con decimales de hora, ej. 46350.612).
  // Aritmética UTC: no depende de la zona ni del cambio de hora del navegador.
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 30000 && raw < 70000) {
    return serialExcelAIso(raw);
  }

  const s = String(raw).trim();
  if (!s || s === '-' || /^n\/a$/i.test(s) || /^sin\s*fecha$/i.test(s) || /^null$/i.test(s)) return '';

  // Serial numérico venido como texto
  if (/^\d{5}([.,]\d+)?$/.test(s)) {
    const iso = serialExcelAIso(s);
    if (iso) return iso;
  }

  // YYYY-MM-DD o YYYY/MM/DD (con o sin hora / T)
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) {
    const yyyy = Number(m[1]);
    const mm = Number(m[2]);
    const dd = Number(m[3]);
    if (isValidCalendarDate(yyyy, mm, dd)) {
      return `${String(yyyy).padStart(4, '0')}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
    }
  }

  // DD-MM-YYYY, DD/MM/YYYY, DD-MM-YY, DD/MM/YY (con o sin hora)
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (m) {
    let first = Number(m[1]);
    let second = Number(m[2]);
    let yyyy = Number(m[3]);
    if (yyyy < 100) yyyy += 2000;
    // Si el segundo número > 12, viene en formato inglés MM/DD/YYYY
    let dd = first;
    let mm = second;
    if (second > 12 && first <= 12) {
      mm = first;
      dd = second;
    }
    if (isValidCalendarDate(yyyy, mm, dd)) {
      return `${String(yyyy).padStart(4, '0')}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
    }
  }

  return '';
}

/**
 * Días desde `isoStr` hasta `hoy` (0 si es futuro; null si no es fecha).
 * @param {string} isoStr
 * @param {Date} [hoy]
 * @returns {number|null}
 */
export function calcDaysElapsed(isoStr, hoy = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(isoStr || ''))) return null;
  const [y, m, d] = isoStr.split('-').map(Number);
  const target = new Date(y, m - 1, d);
  const now = hoy instanceof Date ? hoy : new Date(hoy);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((today.getTime() - target.getTime()) / 86400000);
  return diff < 0 ? 0 : diff;
}

/**
 * Estado de sincronización del sensor según los días sin descarga.
 * @param {number|null} daysElapsed
 * @returns {{code:'ROJO'|'AMBAR'|'VERDE'|string, label:string, severity:string, pdfTone:string, chipClass:string, dotClass:string}}
 */
export function classifySyncStatus(daysElapsed) {
  if (daysElapsed === null || daysElapsed >= 30) {
    return {
      code: 'ROJO',
      label: daysElapsed === null ? 'Sin fecha' : `${daysElapsed}d atraso`,
      severity: 'crit',
      pdfTone: 'critical',
      chipClass: 'mp-chip mp-chip--crit',
      dotClass: 'mp-dot mp-dot--crit'
    };
  }
  if (daysElapsed >= 15) {
    return {
      code: 'AMBAR',
      label: `${daysElapsed}d · Atención`,
      severity: 'warn',
      pdfTone: 'warning',
      chipClass: 'mp-chip mp-chip--warn',
      dotClass: 'mp-dot mp-dot--warn'
    };
  }
  return {
    code: 'VERDE',
    label: daysElapsed === 0 ? 'Hoy (0d)' : (daysElapsed <= 7 ? `${daysElapsed}d · Al día` : `${daysElapsed}d · En ciclo`),
    severity: 'ok',
    pdfTone: 'normal',
    chipClass: 'mp-chip mp-chip--ok',
    dotClass: 'mp-dot mp-dot--ok'
  };
}

/**
 * ¿El gateway viene vacío ('-', 'n/a', 'sin gateway'…)?
 * @param {unknown} raw
 * @returns {boolean}
 */
export function isEmptyGatewayValue(raw) {
  const s = String(raw == null ? '' : raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
  return !s || s === '-' || s === '--' || s === 'n/a' || s === 'na' || s === 'none' || s === 'null' || s === 'sin gateway' || s === 'no gateway' || s === 'manual' || s === 'ninguno';
}

/**
 * ¿El texto indica fuera de servicio?
 * @param {unknown} raw
 * @returns {boolean}
 */
export function isOutOfServiceText(raw) {
  const s = String(raw == null ? '' : raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
  return s === 'FUERA_DE_SERVICIO' || /FUERA\s*DE\s*SERVICIO|F\/S|^FS$|OUT\s*OF\s*SERVICE|DECOMMISSIONED|INACTIVO|DESINSTALADO|DETENIDO/.test(s);
}

/**
 * Estado de conexión normalizado: EN_LINEA, SIN_GATEWAY, FUERA_DE_SERVICIO…
 * @param {unknown} raw
 * @returns {string}
 */
export function normalizeConexion(raw) {
  const s = String(raw == null ? '' : raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
  if (!s) return 'SIN_GATEWAY';
  if (isOutOfServiceText(s)) return 'FUERA_DE_SERVICIO';
  if (s === 'EN_LINEA' || /EN\s*LINEA|ONLINE|CON\s*GATEWAY|CONECTADO|ACTIVO/.test(s) || (s.includes('GATEWAY') && !s.includes('SIN'))) {
    return 'EN_LINEA';
  }
  return 'SIN_GATEWAY';
}

/**
 * Batería 0–100 % (acepta 0–1, '85 %'); null sin dato.
 * @param {unknown} raw
 * @returns {number|null}
 */
export function parseBattery(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    // Excel a veces guarda porcentajes como 0.85 en vez de 85
    const val = raw > 0 && raw <= 1 ? raw * 100 : raw;
    return Math.max(0, Math.min(100, Math.round(val)));
  }
  const s = String(raw).trim();
  if (!s || /^no[-_\s]?status$/i.test(s) || /^n\/a$/i.test(s) || s === '-') return null;
  // Rangos de Dynamox: "91 - 100%", "71 - 90%", "51 - 70%", "31 - 50%"
  const rangeMatch = s.match(/(\d+(?:[.,]\d+)?)\s*[-–]\s*(\d+(?:[.,]\d+)?)\s*%?/);
  if (rangeMatch) {
    const low = Number(rangeMatch[1].replace(',', '.'));
    const high = Number(rangeMatch[2].replace(',', '.'));
    if (Number.isFinite(low) && Number.isFinite(high)) {
      return Math.max(0, Math.min(100, Math.round((low + high) / 2)));
    }
  }
  const cleaned = s.replace('%', '').replace(',', '.').trim();
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return null;
  const val = n > 0 && n <= 1 && !s.includes('%') ? n * 100 : n;
  return Math.max(0, Math.min(100, Math.round(val)));
}

/**
 * Registro de sensor (moncon_sensores_dynamox_v1) normalizado para la pantalla.
 * @param {string} key
 * @param {Record<string, any>} raw
 * @param {Date} [hoy]
 * @returns {Record<string, any>}
 */
export function normalizeSensorRecord(key, raw, hoy = new Date()) {
  const tagEquipo = String((raw && raw.tagEquipo) || '').trim().toUpperCase();
  const idSensor = String((raw && raw.idSensor) || key || '').trim().toUpperCase();
  const areaRaw = String((raw && raw.area) || '').trim().toUpperCase();
  const area = areaRaw || AREA_BY_EQUIPMENT[tagEquipo] || CONFIG_PLANTA.areaPorDefecto || 'PLANTA';
  const estadoConexion = normalizeConexion(raw && raw.estadoConexion);
  const gatewayRaw = String((raw && raw.gatewayAsociado) || '').trim();
  const gatewayAsociado = estadoConexion === 'SIN_GATEWAY' ? 'N/A' : (isEmptyGatewayValue(gatewayRaw) ? 'N/A' : gatewayRaw);
  const fechaUltimaDescarga = parseFlexibleDate(raw && raw.fechaUltimaDescarga);
  const nivelBateria = parseBattery(raw && raw.nivelBateria);
  const diasTranscurridos = calcDaysElapsed(fechaUltimaDescarga, hoy);
  const sync = classifySyncStatus(diasTranscurridos);

  return {
    key,
    tagEquipo,
    nombreEquipo: String((raw && raw.nombreEquipo) || '').trim(),
    area,
    subArea: String((raw && raw.subArea) || '').trim(),
    idSensor,
    modeloSensor: String((raw && raw.modeloSensor) || 'DynaLogger TcA+').trim(),
    puntoMedicion: String((raw && raw.puntoMedicion) || '').trim(),
    estadoConexion,
    gatewayAsociado,
    fechaUltimaDescarga,
    nivelBateria,
    observaciones: String((raw && raw.observaciones) || '').trim(),
    diasTranscurridos,
    sync
  };
}

/**
 * Lista normalizada de sensores tal como la arma el módulo Dynamox al leer
 * moncon_sensores_dynamox_v1: ignora claves internas (_gateways, _meta_pack)
 * y usa el campo real `tagEquipo` (no `equipo`).
 */
export function normalizarSensoresDynamox(rawMap, hoy = new Date()) {
  return Object.entries(rawMap || {})
    .filter(([key, val]) => !String(key).startsWith('_') && val && typeof val === 'object')
    .map(([key, val]) => normalizeSensorRecord(key, val, hoy));
}

export const ETIQUETA_UNIVERSO_DYNAMOX = 'sensores con tag MH en moncon_sensores_dynamox_v1';

/**
 * KPI del módulo Dynamox sobre la lista normalizada. Universo: sensores cuyo
 * tagEquipo cumple la regla MH (incluye fuera de servicio, igual que la
 * tarjeta "Total sensores" del módulo).
 */
export function resumirKpisDynamox(sensorsList = []) {
  const list = Array.isArray(sensorsList) ? sensorsList : [];
  const mhSensors = list.filter((s) => MH_TAG_RE.test(String(s.tagEquipo || s.equipo || s.mh || '').trim().toUpperCase()));
  const total = mhSensors.length;
  const equipos = new Set(mhSensors.map((s) => s.tagEquipo).filter(Boolean)).size;
  const enLinea = mhSensors.filter((s) => s.estadoConexion === 'EN_LINEA').length;
  const sinGateway = mhSensors.filter((s) => s.estadoConexion === 'SIN_GATEWAY').length;
  const criticos = mhSensors.filter((s) => s.sync && s.sync.code === 'ROJO').length;
  const lowBattery = mhSensors.filter((s) => s.nivelBateria === null || s.nivelBateria <= 50).length;
  const sinGwCriticos = mhSensors.filter((s) => s.estadoConexion === 'SIN_GATEWAY' && s.sync && s.sync.code === 'ROJO').length;
  return {
    total,
    equipos,
    enLinea,
    sinGateway,
    criticos,
    lowBattery,
    sinGwCriticos,
    universo: 'dynamox_sensores',
    etiqueta: ETIQUETA_UNIVERSO_DYNAMOX
  };
}

/** Atajo: KPI Dynamox directo desde el nodo crudo de RTDB. */
export function calcularKpisDynamox(rawMap, hoy = new Date()) {
  return resumirKpisDynamox(normalizarSensoresDynamox(rawMap, hoy));
}

// ============================================================================
// MAPEO EQUIPO MH ↔ SENSOR DYNAMOX (Centro 360°, buscador del portal)
// ----------------------------------------------------------------------------
// Los Excel/CSV de Dynamox traen el equipo en `tagEquipo` con formatos
// variados: "MH2712", "MH-2712", "mh 2712", "2712" o "MH2712 - Correa".
// Estas funciones los llevan al código oficial (MH + 3–6 dígitos + letra).
// ============================================================================

/**
 * Normaliza un código de equipo escrito de cualquier forma al formato oficial.
 *   normalizarCodigoEquipo('MH-2712')         → 'MH2712'
 *   normalizarCodigoEquipo('2712')            → 'MH2712'
 *   normalizarCodigoEquipo('MH2712 - Correa') → 'MH2712'
 * Devuelve '' cuando no hay un código MH reconocible.
 */
export function normalizarCodigoEquipo(raw) {
  const s = String(raw == null ? '' : raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
  if (!s) return '';
  // MH con separadores opcionales (espacio, guion, guion bajo, punto)
  const conPrefijo = s.match(/(?:^|[^A-Z0-9])MH[\s\-_.]*(\d{3,6})([A-Z]?)(?![0-9])/);
  if (conPrefijo) {
    // La letra final solo cuenta si no sigue otra letra ("MH2712A" sí, "MH2712AB" no)
    const fin = (conPrefijo.index || 0) + conPrefijo[0].length;
    const letra = conPrefijo[2] && !/[A-Z]/.test(s.charAt(fin)) ? conPrefijo[2] : '';
    return `MH${conPrefijo[1]}${letra}`;
  }
  // Solo número (con letra opcional): "2712", "2712A"
  const soloNumero = s.match(/^(\d{3,6})([A-Z]?)$/);
  if (soloNumero) return `MH${soloNumero[1]}${soloNumero[2]}`;
  return '';
}

/** Formas en que un mismo MH puede venir escrito en tagEquipo (para consultas equalTo). */
export function variantesCodigoEquipo(mhRaw) {
  const mh = normalizarCodigoEquipo(mhRaw);
  if (!mh) return [];
  const num = mh.slice(2);
  return Array.from(new Set([mh, `MH-${num}`, `MH ${num}`, `MH_${num}`, num]));
}

/** Código MH oficial de un registro Dynamox (sensor o lectura). */
export function tagEquipoDeRegistro(rec) {
  if (!rec || typeof rec !== 'object') return '';
  return normalizarCodigoEquipo(rec.tagEquipo)
    || normalizarCodigoEquipo(rec.equipo)
    || normalizarCodigoEquipo(rec.mh)
    || normalizarCodigoEquipo(rec.assetName || rec.nombreEquipo);
}

/**
 * Sensores de moncon_sensores_dynamox_v1 que pertenecen al equipo (normalizados).
 * @param {Record<string, any>|null|undefined} rawSensores
 * @param {unknown} mhRaw
 * @param {Date} [hoy]
 * @returns {Array<Record<string, any>>}
 */
export function sensoresDynamoxDeEquipo(rawSensores, mhRaw, hoy = new Date()) {
  const mh = normalizarCodigoEquipo(mhRaw);
  if (!mh) return [];
  return Object.entries(rawSensores || {})
    .filter(([key, val]) => !String(key).startsWith('_') && val && typeof val === 'object' && tagEquipoDeRegistro(val) === mh)
    .map(([key, val]) => ({ ...normalizeSensorRecord(key, val, hoy), tagEquipo: mh }));
}

/**
 * Lecturas de dynamox_lecturas_v2 que pertenecen al equipo: por tagEquipo /
 * equipo normalizado, o por el ID del sensor cuando la lectura no trae el MH.
 */
export function lecturasDynamoxDeEquipo(rawLecturas, mhRaw, idsSensor = []) {
  const mh = normalizarCodigoEquipo(mhRaw);
  if (!mh) return [];
  const ids = new Set((idsSensor || []).map((x) => String(x || '').trim().toUpperCase()).filter(Boolean));
  return Object.entries(rawLecturas || {})
    .filter(([, v]) => v && typeof v === 'object')
    .filter(([, v]) => {
      const tag = tagEquipoDeRegistro(v);
      if (tag) return tag === mh;
      const sid = String(v.idSensor || v.sensor || v.serial || '').trim().toUpperCase();
      return Boolean(sid) && ids.has(sid);
    })
    .map(([key, v]) => ({ key, ...v }));
}

function numeroDynamox(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = typeof raw === 'number' ? raw : Number(String(raw).replace(',', '.').replace(/[^0-9.-]/g, ''));
  return Number.isFinite(n) ? n : null;
}

/**
 * Convierte lecturas Dynamox al formato de registro que entiende el gráfico
 * 360° ({ fecha, points: [{ componente, punto, vib, temp }] }). Solo entran
 * lecturas con fecha y al menos un valor numérico de vibración o temperatura.
 */
export function registrosVibracionDynamox(lecturas = [], sensores = []) {
  const porSensor = new Map((sensores || []).map((s) => [String(s.idSensor || '').toUpperCase(), s]));
  const porFecha = new Map();
  (lecturas || []).forEach((l) => {
    if (!l || typeof l !== 'object') return;
    const fecha = parseFlexibleDate(l.fechaIso || l.fecha || l.lastCollection || l.fechaLectura || l.fechaUltimaDescarga);
    if (!fecha) return;
    // Día con el equipo detenido: su vibración no cuenta (un `rms` viejo de cuando
    // andaba puede seguir guardado, porque el import nunca borra campos).
    const vib = l.equipoDetenido === true ? null : numeroDynamox(l.rms ?? l.velocidad ?? l.vibracion ?? l.rmsVelocidad ?? l.valor);
    const temp = numeroDynamox(l.temperatura ?? l.temp);
    if (vib === null && temp === null) return;
    const sid = String(l.idSensor || l.sensor || '').trim().toUpperCase();
    const sensor = porSensor.get(sid);
    const punto = String(l.punto || l.puntoMedicion || (sensor && sensor.puntoMedicion) || sid || 'DYNAMOX').trim();
    if (!porFecha.has(fecha)) porFecha.set(fecha, { fecha, origen: 'dynamox', points: [] });
    porFecha.get(fecha).points.push({ componente: 'DYNAMOX', punto, vib, temp });
  });
  return Array.from(porFecha.values()).sort((a, b) => a.fecha.localeCompare(b.fecha));
}

// ============================================================================
// LECTURAS dynamox_lecturas_v2: LLAVE DETERMINISTA POR LECTURA
// ----------------------------------------------------------------------------
// Causa raíz del bug de importación: la llave antigua (llaveDynamox en
// import-incremental-core.js) se armaba con `dyid/spotId/serial/sensor` y
// `fechaIso/lastCollection`, campos que el Excel de Dynamox NO trae (trae
// idSensor, tagEquipo y fechaUltimaDescarga). Todas las filas terminaban con
// la misma llave `_ESTADO` y se pisaban entre sí (quedaba solo la última).
//
// La llave nueva es: sensor + tagEquipo normalizado + fecha y hora de descarga
// + tipo de dato + hash corto determinista (FNV-1a, no aleatorio) de esos
// mismos componentes, para que dos textos que se sanean igual ("DY/1" y
// "DY-1") no choquen. Reimportar el mismo Excel produce las mismas llaves.
// Las lecturas antiguas se siguen leyendo igual: los lectores filtran por
// campos (tagEquipo / equipo / idSensor), no por la forma de la llave.
// ============================================================================

export const TIPO_DATO_ESTADO_SENSOR = 'ESTADO_SENSOR';

// Hash compartido con los demás importadores (import-incremental-core.js)
export { hashCortoDeterminista };

function dosDigitos(n) {
  return String(n).padStart(2, '0');
}

function isoLocalDesdeDate(dt, conHora) {
  const fecha = formatDateLocal(dt);
  if (!conHora) return fecha;
  return `${fecha}T${dosDigitos(dt.getHours())}:${dosDigitos(dt.getMinutes())}:${dosDigitos(dt.getSeconds())}`;
}

/**
 * Fecha y hora de descarga como `YYYY-MM-DDTHH:mm:ss` (o `YYYY-MM-DD` si la
 * celda no trae hora; '' si no hay fecha). Acepta serial de Excel con
 * fracción de día, Date, ISO, `dd-mm-aaaa hh:mm` y `dd/mm/aaaa hh:mm:ss`.
 * No convierte zonas horarias: se conserva la hora tal como viene en el Excel.
 */
export function fechaHoraDescargaIso(raw) {
  if (raw === null || raw === undefined || raw === '') return '';
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return '';
    const conHora = raw.getHours() + raw.getMinutes() + raw.getSeconds() > 0;
    return isoLocalDesdeDate(raw, conHora);
  }
  // Serial con fracción de día: aritmética UTC. Con new Date(1899,11,30) + setSeconds
  // en hora local, el día del cambio de hora de septiembre (Chile) la hora salía +1 h
  // y la llave dependía de la zona del navegador que importaba.
  const desdeSerial = (serial) => {
    if (!(serial > 30000 && serial < 70000)) return '';
    return serialExcelAIsoHora(serial);
  };
  if (typeof raw === 'number') return Number.isFinite(raw) ? desdeSerial(raw) : '';
  const s = String(raw).trim();
  if (!s || s === '-' || /^n\/a$/i.test(s) || /^sin\s*fecha$/i.test(s) || /^null$/i.test(s)) return '';
  if (/^\d{5}([.,]\d+)?$/.test(s)) return desdeSerial(Number(s.replace(',', '.')));

  let fecha = '';
  let resto = '';
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(.*)$/);
  if (m && isValidCalendarDate(Number(m[1]), Number(m[2]), Number(m[3]))) {
    fecha = `${m[1]}-${dosDigitos(Number(m[2]))}-${dosDigitos(Number(m[3]))}`;
    resto = m[4];
  } else {
    m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(.*)$/);
    if (m) {
      let dd = Number(m[1]);
      let mm = Number(m[2]);
      if (mm > 12 && dd <= 12) [dd, mm] = [mm, dd];
      const yyyy = Number(m[3].length === 2 ? `20${m[3]}` : m[3]);
      if (isValidCalendarDate(yyyy, mm, dd)) {
        fecha = `${yyyy}-${dosDigitos(mm)}-${dosDigitos(dd)}`;
        resto = m[4];
      }
    }
  }
  if (!fecha) {
    const solo = parseFlexibleDate(s);
    return solo || '';
  }
  const h = String(resto || '').match(/^[T\s,]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(a\.?\s*m\.?|p\.?\s*m\.?|am|pm)?/i);
  if (!h) return fecha;
  let hh = Number(h[1]);
  const ampm = h[4] ? h[4].replace(/[.\s]/g, '').toLowerCase() : '';
  if (ampm === 'pm' && hh < 12) hh += 12;
  if (ampm === 'am' && hh === 12) hh = 0;
  if (hh > 23) return fecha;
  return `${fecha}T${dosDigitos(hh)}:${h[2]}:${dosDigitos(Number(h[3] || 0))}`;
}

function tokenLlave(raw) {
  return String(raw == null ? '' : raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-')
    .replace(/[.#$[\]/]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

/** Tipo de dato de la lectura: el que traiga la fila o ESTADO_SENSOR (reporte de estado del Excel). */
export function tipoDatoLecturaDynamox(rec = {}) {
  const raw = rec.tipoDato || rec.tipo || rec.dataType || rec.metrica || '';
  return tokenLlave(raw).replace(/-/g, '_') || TIPO_DATO_ESTADO_SENSOR;
}

/** ID del sensor de una fila/lectura Dynamox (idSensor del Excel o dyid del Pack). */
export function idSensorDeLectura(rec = {}) {
  return String(rec.idSensor || rec.dyid || rec.spotDyid || rec.serial || rec.sensor || rec.spotId || '').trim().toUpperCase();
}

/** Equipo normalizado de la lectura (MH oficial) o el texto del tag saneado si no es MH. */
export function equipoDeLectura(rec = {}) {
  return tagEquipoDeRegistro(rec) || tokenLlave(rec.tagEquipo || rec.equipo || rec.mh || '');
}

/**
 * Llave determinista y única por lectura. Devuelve '' si la fila no trae ID
 * de sensor (esa fila no se puede guardar sin chocar con otras).
 */
export function llaveLecturaDynamox(rec = {}) {
  const sensor = idSensorDeLectura(rec);
  if (!sensor) return '';
  const equipo = equipoDeLectura(rec) || 'SIN_EQUIPO';
  const fechaHora = fechaHoraDescargaIso(
    rec.fechaHoraDescarga || rec.fechaIso || rec.lastCollection || rec.fechaUltimaDescarga || rec.fechaLectura || ''
  ) || 'SIN_FECHA';
  const tipo = tipoDatoLecturaDynamox(rec);
  const hash = hashCortoDeterminista([sensor, equipo, fechaHora, tipo].join('|'));
  return `${tokenLlave(sensor)}_${equipo}_${fechaHora.replace(/:/g, '')}_${tipo}_${hash}`;
}

/**
 * Convierte el payload de una fila del Excel/Pack Dynamox en la lectura que se
 * guarda en dynamox_lecturas_v2: agrega `equipo` (MH normalizado, indexado en
 * las reglas), `fechaHoraDescarga`, `fechaIso` y `tipoDato`, y deja fuera la
 * marca volátil `updatedAt` para que reimportar el mismo Excel dé la misma huella.
 * @param {Record<string, any>} [payload]
 * @returns {Moncon.LecturaDynamox}
 */
export function construirLecturaDynamox(payload = {}) {
  const { updatedAt, updatedBy, actualizadoPor, ...resto } = payload || {};
  const equipo = tagEquipoDeRegistro(resto);
  const fechaHoraDescarga = fechaHoraDescargaIso(
    resto.fechaHoraDescarga || resto.lastCollection || resto.fechaUltimaDescarga || resto.fechaLectura || ''
  );
  const registro = {
    ...resto,
    ...(equipo ? { equipo, tagEquipo: equipo } : {}),
    idSensor: idSensorDeLectura(resto),
    fechaHoraDescarga,
    fechaIso: fechaHoraDescarga,
    tipoDato: tipoDatoLecturaDynamox(resto),
    importadoPor: String(updatedBy || actualizadoPor || '')
  };
  return { llave: llaveLecturaDynamox(registro), registro };
}

// ============================================================================
// FILAS DEL EXCEL DE ESTADO DYNAMOX (antes dentro de js/dynamox.js)
// ============================================================================

const KEY_SANITIZE_RE = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.saneamientoId) || /[.#$[\]/]/g;

/**
 * Id de sensor apto como llave de RTDB.
 * @param {unknown} idSensor
 * @returns {string}
 */
export function sanitizeSensorKey(idSensor) {
  return String(idSensor || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-')
    .replace(KEY_SANITIZE_RE, '-');
}

/**
 * Filtro de planta: MONCON es solo Mina Los Colorados. El workspace Dynamox
 * "Valle del Huasco" trae también Planta de Pellets; cualquier texto de la fila
 * (activo, ubicación, jerarquía, gateway) que la nombre deja la fila fuera.
 */
// "[PP]" es el prefijo que Dynamox usa para los gateways y activos de Planta de Pellets.
const OTRA_PLANTA_RE = /PEL+ETS?\b|PELETIZ|PELLETIZ|(?:^|[^A-Z0-9])\[PP\]/;
/**
 * ¿Alguno de los textos es de otra planta (Pellets)?
 * @param {...unknown} textos
 * @returns {boolean}
 */
export function esDeOtraPlanta(...textos) {
  return textos.flat().some((t) => {
    const s = String(t == null ? '' : t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
    return s !== '' && OTRA_PLANTA_RE.test(s);
  });
}

/**
 * Separa el código MH y el nombre del equipo desde las columnas Asset/Name de Dynamox.
 * @param {unknown} rawAsset
 * @param {unknown} rawName
 * @returns {{tagEquipo:string, nombreEquipo:string}}
 */
export function extractTagAndName(rawAsset, rawName) {
  const asset = String(rawAsset == null ? '' : rawAsset).trim();
  const name = String(rawName == null ? '' : rawName).trim();

  // Si Asset trae un código MH embebido (ej. "MH2702 - Correa 2702")
  const mhMatch = asset.match(/\b(MH\d{3,6}[A-Z]?)\b/i);
  if (mhMatch) {
    const tag = mhMatch[1].toUpperCase();
    const rest = asset.replace(mhMatch[0], '').replace(/^[\s\-–·:/]+|[\s\-–·:/]+$/g, '').trim();
    return {
      tagEquipo: tag,
      nombreEquipo: name || rest
    };
  }

  return {
    tagEquipo: asset.toUpperCase(),
    nombreEquipo: name
  };
}

/**
 * Filas del Excel de estado Dynamox → payloads (una por fila con ID de sensor).
 * `sensorsMap` es moncon_sensores_dynamox_v1 para preservar área y observaciones.
 */
export function construirFilasDynamoxDesdeExcel(dataRows, headers, mapping, { sensorsMap = {}, usuario = '', ahora = Date.now() } = {}) {
  const colIndex = new Map(headers.map((h, i) => [h, i]));
  const getCell = (row, fieldKey) => {
    const colName = mapping[fieldKey];
    if (!colName) return '';
    const idx = colIndex.get(colName);
    return idx !== undefined && idx < row.length ? row[idx] : '';
  };

  const results = [];
  let skipped = 0;
  let omitidosOtraPlanta = 0;

  (dataRows || []).forEach((row) => {
    if (!Array.isArray(row) || row.every((c) => String(c == null ? '' : c).trim() === '')) return;

    const rawId = String(getCell(row, 'idSensor') || '').trim().toUpperCase();
    const key = sanitizeSensorKey(rawId);
    if (!rawId || !key) {
      skipped += 1;
      return;
    }

    // Planta de Pellets u otro activo que no es un equipo MH de MLC: se omite.
    if (esDeOtraPlanta(row.map((c) => String(c == null ? '' : c)))) {
      omitidosOtraPlanta += 1;
      return;
    }
    const assetCelda = String(getCell(row, 'tagEquipo') || '').trim();
    if (assetCelda && !normalizarCodigoEquipo(assetCelda) && !(sensorsMap[key] && sensorsMap[key].tagEquipo)) {
      omitidosOtraPlanta += 1;
      return;
    }

    const existing = sensorsMap[key] && typeof sensorsMap[key] === 'object' ? sensorsMap[key] : null;
    const { tagEquipo: parsedTag, nombreEquipo: parsedName } = extractTagAndName(
      getCell(row, 'tagEquipo'),
      getCell(row, 'nombreEquipo')
    );

    const tagEquipo = parsedTag || (existing && existing.tagEquipo) || '';
    if (!tagEquipo) {
      skipped += 1;
      return;
    }

    const nombreEquipo = parsedName || (existing && existing.nombreEquipo) || '';
    const puntoMedicion = String(getCell(row, 'puntoMedicion') || '').trim() || (existing && existing.puntoMedicion) || '';
    const modeloSensor = String(getCell(row, 'modeloSensor') || '').trim() || (existing && existing.modeloSensor) || 'DynaLogger TcA+';

    // Regla automática de Estado por Gateway:
    // Si gateway tiene nombre/ID -> EN_LINEA; si viene vacío/nulo -> SIN_GATEWAY.
    // Solo si el Excel trae estado explícito F/S se respeta FUERA_DE_SERVICIO.
    const rawGw = String(getCell(row, 'gatewayAsociado') || '').trim();
    const rawExplicitStatus = String(getCell(row, 'estadoConexion') || '').trim();
    const hasGateway = !isEmptyGatewayValue(rawGw);

    let estadoConexion = hasGateway ? 'EN_LINEA' : 'SIN_GATEWAY';
    if (rawExplicitStatus && isOutOfServiceText(rawExplicitStatus)) {
      estadoConexion = 'FUERA_DE_SERVICIO';
    }
    const gatewayAsociado = hasGateway ? rawGw : 'N/A';

    const rawFecha = getCell(row, 'fechaUltimaDescarga');
    const parsedDate = parseFlexibleDate(rawFecha);
    const fechaUltimaDescarga = parsedDate || (existing && existing.fechaUltimaDescarga) || '';
    const fechaHoraDescarga = fechaHoraDescargaIso(rawFecha) || fechaUltimaDescarga;

    const parsedBat = parseBattery(getCell(row, 'nivelBateria'));
    const nivelBateria = parsedBat !== null ? parsedBat : (existing && existing.nivelBateria !== undefined ? existing.nivelBateria : null);

    // Upsert inteligente: si ya existe, preserva área, subárea y observaciones de planta
    const excelArea = String(getCell(row, 'area') || '').trim().toUpperCase();
    const excelSubArea = String(getCell(row, 'subArea') || '').trim();
    const excelObs = String(getCell(row, 'observaciones') || '').trim();

    const area = (existing && existing.area)
      ? existing.area
      : (excelArea || AREA_BY_EQUIPMENT[tagEquipo] || CONFIG_PLANTA.areaPorDefecto || 'PLANTA');
    const subArea = (existing && existing.subArea) ? existing.subArea : excelSubArea;
    const observaciones = (existing && existing.observaciones) ? existing.observaciones : excelObs;

    results.push({
      key,
      isUpdate: Boolean(existing),
      payload: {
        tagEquipo,
        nombreEquipo,
        area,
        subArea,
        idSensor: rawId,
        modeloSensor,
        puntoMedicion,
        estadoConexion,
        gatewayAsociado,
        fechaUltimaDescarga,
        fechaHoraDescarga,
        nivelBateria,
        observaciones,
        updatedAt: ahora,
        updatedBy: usuario
      }
    });
  });

  return { rows: results, skipped, omitidosOtraPlanta };
}

// ---------------------------------------------------------------------------
// Inventario de sensores: parche solo con lo que cambió
// ---------------------------------------------------------------------------
// Cada carga trae unos 7 archivos (batería, gateways, sensorización, colecta…).
// El inventario (moncon_sensores_dynamox_v1) se actualiza campo por campo: un
// sensor nuevo se agrega completo, uno existente solo recibe los campos que
// cambiaron y uno igual no se toca. Las marcas de tiempo no cuentan como cambio.
const CAMPOS_IGNORADOS_INVENTARIO = new Set(['actualizadoEn', 'updatedAt', 'updatedBy']);
const CAMPOS_FECHA_NO_RETROCEDE = new Set(['fechaUltimaDescarga', 'fechaHoraDescarga', 'lastCollection', 'lastConnectivity']);

function valorComparable(v) {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

/**
 * @param {Array<{key:string,payload:object}>} filas  filas del pack (buildPackImportResult)
 * @param {object} actual   nodo actual del inventario
 * @param {object} [o]
 * @param {Array}  [o.gateways]  gateways del pack
 * @param {object} [o.packStats]
 * @param {string} [o.fileName]  nombre del Excel o pack importado
 * @param {string} [o.usuario]   usuario que realiza la importación
 * @param {number} [o.ahora]
 * @param {(raw:string)=>string} [o.llaveGateway]
 * @returns {{ parche: object, nuevos: number, conCambios: number, sinCambios: number, gatewaysCambiados: number }}
 */
export function parcheInventarioDynamox(filas = [], actual = {}, o = {}) {
  const ahora = o.ahora || Date.now();
  const llaveGw = o.llaveGateway || ((s) => String(s || '').replace(/[.#$[\]/]/g, '_'));
  const parche = {};
  let nuevos = 0;
  let conCambios = 0;
  let sinCambios = 0;
  (filas || []).forEach((r) => {
    if (!r || !r.key || !r.payload) return;
    const previo = actual && actual[r.key];
    if (!previo || typeof previo !== 'object') {
      parche[r.key] = { ...r.payload, updatedAt: ahora };
      nuevos += 1;
      return;
    }
    let cambio = false;
    Object.entries(r.payload).forEach(([campo, valor]) => {
      if (CAMPOS_IGNORADOS_INVENTARIO.has(campo)) return;
      // Un vacío (null, '', espacios, NBSP) o NaN nunca se escribe: en update() de
      // RTDB un null BORRA el campo.
      if (!valorConDato(valor)) return;
      if (valorComparable(valor) === valorComparable(previo[campo])) return;
      // La última descarga nunca retrocede (un pack antiguo no la hace volver atrás).
      if (CAMPOS_FECHA_NO_RETROCEDE.has(campo) && valorConDato(previo[campo]) && String(valor) <= String(previo[campo])) return;
      parche[`${r.key}/${campo}`] = valor;
      cambio = true;
    });
    if (cambio) {
      parche[`${r.key}/updatedAt`] = ahora;
      conCambios += 1;
    } else {
      sinCambios += 1;
    }
  });

  let gatewaysCambiados = 0;
  const gwActual = (actual && actual._gateways) || {};
  (o.gateways || []).forEach((g) => {
    const k = llaveGw(g.gatewayId || g.gatewayDyid || g.gatewayName);
    if (!k) return;
    const nuevo = {
      gatewayId: g.gatewayId || '',
      gatewayDyid: g.gatewayDyid || '',
      gatewayName: g.gatewayName || g.gatewayDyid || k,
      connectivity: g.connectivity || '',
      lastConnectivity: g.lastConnectivity || '',
      lastCollection: g.lastCollection || '',
      spotCount: Number(g.spotCount || 0)
    };
    const previoGw = gwActual[k];
    if (!previoGw || typeof previoGw !== 'object') {
      parche[`_gateways/${k}`] = nuevo;
      gatewaysCambiados += 1;
      return;
    }
    // Gateway existente: se fusionan solo los campos con dato que cambiaron; un vacío
    // no borra y las fechas de conexión/colecta no retroceden.
    let cambioGw = false;
    Object.entries({ ...nuevo, gatewayName: g.gatewayName || g.gatewayDyid || '' }).forEach(([campo, valor]) => {
      if (!valorConDato(valor) || (campo === 'spotCount' && !valor)) return;
      if (valorComparable(valor) === valorComparable(previoGw[campo])) return;
      if (CAMPOS_FECHA_NO_RETROCEDE.has(campo) && valorConDato(previoGw[campo]) && String(valor) <= String(previoGw[campo])) return;
      parche[`_gateways/${k}/${campo}`] = valor;
      cambioGw = true;
    });
    if (cambioGw) gatewaysCambiados += 1;
  });

  const st = o.packStats;
  const metaActual = (actual && actual._meta_pack && typeof actual._meta_pack === 'object') ? actual._meta_pack : {};
  if (valorConDato(o.fileName)) {
    const nextMeta = {
      ...metaActual,
      updatedAt: new Date(ahora).toISOString(),
      archivoNombre: String(o.fileName).trim()
    };
    if (valorConDato(o.usuario)) nextMeta.usuario = String(o.usuario).trim();
    if (st && typeof st.skippedUnsensorized === 'number') {
      nextMeta.unsensorizedCount = st.skippedUnsensorized;
    }
    parche._meta_pack = nextMeta;
  } else if (st && typeof st.skippedUnsensorized === 'number' && st.skippedUnsensorized !== metaActual.unsensorizedCount) {
    parche._meta_pack = { unsensorizedCount: st.skippedUnsensorized, updatedAt: new Date(ahora).toISOString() };
  }
  return { parche, nuevos, conCambios, sinCambios, gatewaysCambiados };
}

const MIN_TIMESTAMP_MS = 946684800000; // 2000-01-01T00:00:00.000Z
const VENTANA_MISMA_CARGA_MS = 60 * 1000;

/**
 * Convierte número/string numérico/ISO a timestamp en ms (>= año 2000), o null.
 * @param {unknown} valor
 * @returns {number | null}
 */
function parsearTimestampMs(valor) {
  if (typeof valor === 'number') {
    return Number.isFinite(valor) && valor >= MIN_TIMESTAMP_MS ? valor : null;
  }
  if (typeof valor !== 'string') return null;
  const s = valor.trim();
  if (!s) return null;
  if (/^\d{10,15}$/.test(s)) {
    const n = Number(s);
    return Number.isFinite(n) && n >= MIN_TIMESTAMP_MS ? n : null;
  }
  const ms = Date.parse(s);
  return Number.isFinite(ms) && ms >= MIN_TIMESTAMP_MS ? ms : null;
}

/**
 * Convierte un array u objeto mapa en arreglo de objetos (opcionalmente ignorando claves internas `_`).
 * @param {unknown} coleccion
 * @param {boolean} [ignorarInternas]
 * @returns {Array<Record<string, any>>}
 */
function listaRegistros(coleccion, ignorarInternas = false) {
  if (Array.isArray(coleccion)) {
    return coleccion.filter((x) => x && typeof x === 'object');
  }
  if (coleccion && typeof coleccion === 'object') {
    return Object.entries(coleccion)
      .filter(([k, v]) => (!ignorarInternas || !k.startsWith('_')) && v && typeof v === 'object')
      .map(([, v]) => v);
  }
  return [];
}

/**
 * Resuelve la última fecha de actualización mediante Excel importado para `sensores-dynamox.html`.
 * @param {object} [o]
 * @param {Record<string, any> | null} [o.metaPack]
 * @param {Array<Record<string, any>> | Record<string, any> | null} [o.importaciones]
 * @param {Array<Record<string, any>> | Record<string, any> | null} [o.sensores]
 * @returns {{ timestamp: number | null, archivoNombre: string, usuario: string, ultimaDescargaIso: string, fuente: 'meta_pack' | 'importaciones' | 'sensores' | 'descarga' } | null}
 */
export function resolverUltimaActualizacionExcel(o = {}) {
  const sensoresArr = listaRegistros(o.sensores, true);
  let ultimaDescargaIso = '';
  for (const s of sensoresArr) {
    const f = String(s.fechaUltimaDescarga || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(f) && f > ultimaDescargaIso) {
      ultimaDescargaIso = f;
    }
  }

  /** @type {{ timestamp: number, archivoNombre: string, usuario: string, fuente: 'meta_pack' | 'importaciones' } | null} */
  let candMeta = null;
  if (o.metaPack && typeof o.metaPack === 'object') {
    const ts = parsearTimestampMs(o.metaPack.updatedAt);
    if (ts !== null) {
      candMeta = {
        timestamp: ts,
        archivoNombre: String(o.metaPack.archivoNombre || '').trim(),
        usuario: String(o.metaPack.usuario || '').trim(),
        fuente: 'meta_pack'
      };
    }
  }

  /** @type {{ timestamp: number, archivoNombre: string, usuario: string, fuente: 'meta_pack' | 'importaciones' } | null} */
  let candImp = null;
  const impArr = listaRegistros(o.importaciones, false);
  for (const item of impArr) {
    if (item.deshecha) continue;
    if (String(item.modulo || 'dynamox') !== 'dynamox') continue;
    const nombre = String(item.archivoNombre || item.fileName || '').trim();
    if (/tendencias\s+dynamox/i.test(nombre) || /^chart(?:\s*\(\d+\))?\.csv$/i.test(nombre)) continue;
    const ts = parsearTimestampMs(item.cuando);
    if (ts === null) continue;
    if (!candImp || ts > candImp.timestamp) {
      candImp = {
        timestamp: ts,
        archivoNombre: nombre,
        usuario: String(item.usuario || '').trim(),
        fuente: 'importaciones'
      };
    }
  }

  /** @type {{ timestamp: number, archivoNombre: string, usuario: string, fuente: 'meta_pack' | 'importaciones' | 'sensores' } | null} */
  let elegido = null;
  if (candMeta && candImp) {
    const ganador = candMeta.timestamp >= candImp.timestamp ? candMeta : candImp;
    const otro = ganador === candMeta ? candImp : candMeta;
    const mismaCarga = Math.abs(candMeta.timestamp - candImp.timestamp) <= VENTANA_MISMA_CARGA_MS;
    elegido = {
      timestamp: ganador.timestamp,
      archivoNombre: ganador.archivoNombre || (mismaCarga ? otro.archivoNombre : ''),
      usuario: ganador.usuario || (mismaCarga ? otro.usuario : ''),
      fuente: ganador.fuente
    };
  } else {
    elegido = candMeta || candImp;
  }

  if (!elegido) {
    let maxTs = null;
    let maxUsuario = '';
    for (const s of sensoresArr) {
      const ts = parsearTimestampMs(s.updatedAt ?? s.actualizadoEn);
      if (ts !== null && (maxTs === null || ts > maxTs)) {
        maxTs = ts;
        maxUsuario = String(s.updatedBy || s.actualizadoPor || '').trim();
      }
    }
    if (maxTs !== null) {
      elegido = {
        timestamp: maxTs,
        archivoNombre: '',
        usuario: maxUsuario,
        fuente: 'sensores'
      };
    }
  }

  if (!elegido) {
    if (!ultimaDescargaIso) return null;
    return {
      timestamp: null,
      archivoNombre: '',
      usuario: '',
      ultimaDescargaIso,
      fuente: 'descarga'
    };
  }

  return {
    ...elegido,
    ultimaDescargaIso
  };
}
