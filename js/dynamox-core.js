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

import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-18a';

const AREA_BY_EQUIPMENT = CONFIG_PLANTA.areaPorEquipo || {};
export const MH_TAG_RE = /^MH\d{3,6}[A-Z]?$/;

export function formatDateLocal(dt) {
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function isValidCalendarDate(y, m, d) {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function parseFlexibleDate(raw) {
  if (raw === null || raw === undefined) return '';
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    return formatDateLocal(raw);
  }

  // Serial numérico de Excel (entero o con decimales de hora, ej. 46350.612)
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 30000 && raw < 70000) {
    const epoch = new Date(1899, 11, 30);
    epoch.setDate(epoch.getDate() + Math.floor(raw));
    return formatDateLocal(epoch);
  }

  const s = String(raw).trim();
  if (!s || s === '-' || /^n\/a$/i.test(s) || /^sin\s*fecha$/i.test(s) || /^null$/i.test(s)) return '';

  // Serial numérico venido como texto
  if (/^\d{5}([.,]\d+)?$/.test(s)) {
    const serial = Math.floor(Number(s.replace(',', '.')));
    if (serial > 30000 && serial < 70000) {
      const epoch = new Date(1899, 11, 30);
      epoch.setDate(epoch.getDate() + serial);
      return formatDateLocal(epoch);
    }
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

export function calcDaysElapsed(isoStr, hoy = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(isoStr || ''))) return null;
  const [y, m, d] = isoStr.split('-').map(Number);
  const target = new Date(y, m - 1, d);
  const now = hoy instanceof Date ? hoy : new Date(hoy);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((today.getTime() - target.getTime()) / 86400000);
  return diff < 0 ? 0 : diff;
}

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

export function isEmptyGatewayValue(raw) {
  const s = String(raw == null ? '' : raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
  return !s || s === '-' || s === '--' || s === 'n/a' || s === 'na' || s === 'none' || s === 'null' || s === 'sin gateway' || s === 'no gateway' || s === 'manual' || s === 'ninguno';
}

export function isOutOfServiceText(raw) {
  const s = String(raw == null ? '' : raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
  return s === 'FUERA_DE_SERVICIO' || /FUERA\s*DE\s*SERVICIO|F\/S|^FS$|OUT\s*OF\s*SERVICE|DECOMMISSIONED|INACTIVO|DESINSTALADO|DETENIDO/.test(s);
}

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

/** Sensores de moncon_sensores_dynamox_v1 que pertenecen al equipo (normalizados). */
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
  const n = typeof raw === 'number' ? raw : Number(String(raw).replace(',', '.').replace(/[^0-9.\-]/g, ''));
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
    const vib = numeroDynamox(l.rms ?? l.velocidad ?? l.vibracion ?? l.rmsVelocidad ?? l.valor);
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
