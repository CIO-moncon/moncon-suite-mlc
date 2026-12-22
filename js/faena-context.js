// ============================================================================
// js/faena-context.js — Motor de Contexto Multi-Faena (100 % Open Source)
// ----------------------------------------------------------------------------
// Resuelve la faena activa, sus reglas de codificación de equipos, namespace
// de Firebase RTDB, aislamiento de caché local y módulos habilitados.
// ============================================================================

import { FAENA_MLC } from './faenas/mlc.js?v=2026-12-22g';
import { FAENA_DEMO } from './faenas/plantilla-nueva-faena.js?v=2026-12-22g';

export const FAENA_STORAGE_KEY = 'moncon_faena_id';

export const FAENAS_REGISTRO = {
  [FAENA_MLC.id]: FAENA_MLC,
  [FAENA_DEMO.id]: FAENA_DEMO
};

export function registrarFaena(perfil) {
  if (!perfil || !perfil.id) return false;
  FAENAS_REGISTRO[String(perfil.id).trim().toLowerCase()] = perfil;
  return true;
}

export function resolverFaenaActiva() {
  const fallback = FAENA_MLC;
  try {
    if (typeof globalThis !== 'undefined' && globalThis.__MONCON_FAENA_OVERRIDE__) {
      const ov = globalThis.__MONCON_FAENA_OVERRIDE__;
      if (typeof ov === 'object' && ov.id) return ov;
      if (typeof ov === 'string' && FAENAS_REGISTRO[ov]) return FAENAS_REGISTRO[ov];
    }
    if (typeof location !== 'undefined' && location.search) {
      const param = new URLSearchParams(location.search).get('faena');
      if (param) {
        const key = param.trim().toLowerCase();
        if (FAENAS_REGISTRO[key]) {
          try {
            if (typeof localStorage !== 'undefined') localStorage.setItem(FAENA_STORAGE_KEY, key);
          } catch (_) {
            // almacenamiento bloqueado
          }
          return FAENAS_REGISTRO[key];
        }
      }
    }
    if (typeof localStorage !== 'undefined') {
      const saved = String(localStorage.getItem(FAENA_STORAGE_KEY) || '').trim().toLowerCase();
      if (saved && FAENAS_REGISTRO[saved]) return FAENAS_REGISTRO[saved];
    }
  } catch (_) {
    // entorno sin DOM / storage
  }
  return fallback;
}

export const FAENA_ACTIVA = resolverFaenaActiva();

function regexEquipo(faena = FAENA_ACTIVA) {
  const ce = faena?.codigoEquipo;
  if (ce?.expresion instanceof RegExp) return ce.expresion;
  if (ce?.patron) return new RegExp(ce.patron);
  return /^MH\d{3,6}[A-Z]?$/;
}

export function esCodigoEquipoValido(codigo, faena = FAENA_ACTIVA) {
  const clean = String(codigo ?? '').trim().toUpperCase();
  if (!clean) return false;
  return regexEquipo(faena).test(clean);
}

export function normalizarCodigoEquipoFaena(raw, faena = FAENA_ACTIVA) {
  const clean = String(raw ?? '').trim().toUpperCase().replace(/\s+/g, '');
  if (!clean) return '';
  const prefijo = String(faena?.codigoEquipo?.prefijo ?? 'MH').toUpperCase();
  const re = regexEquipo(faena);
  if (re.test(clean)) return clean;
  if (/^\d{3,6}[A-Z]?$/.test(clean)) {
    const candidate = `${prefijo}${clean}`;
    if (re.test(candidate)) return candidate;
  }
  return clean;
}

export function tenantPath(ruta, faena = FAENA_ACTIVA) {
  const cleanRuta = String(ruta ?? '').replace(/^\/+/, '');
  const ns = String(faena?.firebaseNamespace ?? '').replace(/^\/+|\/+$/g, '');
  if (!ns || !cleanRuta) return cleanRuta;
  if (cleanRuta === ns || cleanRuta.startsWith(`${ns}/`)) return cleanRuta;
  return `${ns}/${cleanRuta}`;
}

export function tenantCacheKey(clave, faena = FAENA_ACTIVA) {
  const clean = String(clave ?? '');
  const id = String(faena?.id ?? 'mlc').trim().toLowerCase();
  if (!id || id === 'mlc' || !clean) return clean;
  const prefix = `${id}::`;
  return clean.startsWith(prefix) ? clean : `${prefix}${clean}`;
}

export function esModuloActivo(moduloId, faena = FAENA_ACTIVA) {
  const activos = faena?.modulosActivos;
  if (activos === '*' || !Array.isArray(activos)) return true;
  return activos.includes(String(moduloId ?? ''));
}

export function obtenerUbicacionFaena(faena = FAENA_ACTIVA) {
  const u = faena?.ubicacion || {};
  return {
    lat: Number.isFinite(Number(u.lat)) ? Number(u.lat) : -28.29083,
    lon: Number.isFinite(Number(u.lon)) ? Number(u.lon) : -70.81222,
    solarLat: Number.isFinite(Number(u.solarLat)) ? Number(u.solarLat) : -28.58,
    solarLon: Number.isFinite(Number(u.solarLon)) ? Number(u.solarLon) : -70.76,
    zonaHoraria: String(u.zonaHoraria || 'America/Santiago'),
    ciudad: String(u.ciudad || 'Vallenar')
  };
}

export function obtenerCatalogoProblemas(faena = FAENA_ACTIVA) {
  return Array.isArray(faena?.catalogoProblemas) ? faena.catalogoProblemas : [];
}
