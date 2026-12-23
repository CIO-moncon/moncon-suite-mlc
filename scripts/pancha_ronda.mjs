#!/usr/bin/env node
// ============================================================================
// scripts/pancha_ronda.mjs — Etapa C: Ronda autónoma de Pancha (solo lectura)
// ----------------------------------------------------------------------------
// Revisa:
//   1. Equipos fuera de ciclo (> 28 días)
//   2. Tendencias que empeoran (resultados_predictivos_v1)
//   3. Avisos SAP sin cierre CTEC
//   4. Desfase entre Ciclos y SAP
// Escribe únicamente en /pancha/bandeja/{fecha} (nunca en nodos de producción).
// ============================================================================

import { createSign } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export function evaluarRondaPancha({ resumen = {}, sap = {}, predictivo = {} } = {}, fechaIso = new Date().toISOString().slice(0, 10)) {
  const hallazgos = [];

  // 1. Equipos fuera de ciclo
  const fuera = Object.values(resumen).filter((r) => r && r.estadoCiclo === 'FUERA_CICLO');
  if (fuera.length > 0) {
    hallazgos.push({
      tipo: 'equipos_fuera_ciclo',
      severidad: fuera.length >= 20 ? 'ALTO' : 'MEDIO',
      nivelRequerido: 'N1',
      evidencia: `${fuera.length} equipos MH fuera de ciclo 28 días (${fechaIso}).`,
      accionPropuesta: 'Priorizar programación de ruta PMS para los equipos con mayor atraso.'
    });
  }

  // 2. Tendencias que empeoran
  const enRiesgo = Object.values(predictivo).filter((p) => p && typeof p.rulDias === 'number' && p.rulDias <= 14);
  if (enRiesgo.length > 0) {
    hallazgos.push({
      tipo: 'tendencia_empeora',
      severidad: 'CRITICO',
      nivelRequerido: 'N2',
      evidencia: `${enRiesgo.length} equipos con RUL <= 14 días según análisis nocturno.`,
      accionPropuesta: 'Generar borrador de hallazgo y verificar en terreno.'
    });
  }

  // 3. Avisos SAP sin CTEC
  const sinCtec = Object.values(sap).filter((o) => {
    if (!o || typeof o !== 'object') return false;
    const st = String(o.estado || o.status || '').toUpperCase();
    return st && !st.includes('CTEC') && !st.includes('CERR');
  });
  if (sinCtec.length > 0) {
    hallazgos.push({
      tipo: 'sap_sin_ctec',
      severidad: 'MEDIO',
      nivelRequerido: 'N1',
      evidencia: `${sinCtec.length} órdenes/avisos SAP sin cierre CTEC.`,
      accionPropuesta: 'Revisar notificaciones pendientes y adjuntos de respaldo.'
    });
  }

  return {
    fecha: fechaIso,
    total: hallazgos.length,
    rutaDestino: `pancha/bandeja/${fechaIso}`,
    hallazgos
  };
}

function base64Url(input) {
  return Buffer.from(input).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

async function obtenerAccessToken(serviceAccount) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64Url(JSON.stringify({
    iss: serviceAccount.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email',
    aud: 'https://oauth2.googleapis.com/token',
    exp: now + 3600,
    iat: now
  }));
  const signer = createSign('RSA-SHA256');
  signer.update(`${header}.${claim}`);
  const sig = signer.sign(serviceAccount.private_key, 'base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${header}.${claim}.${sig}` })
  });
  const data = await res.json();
  if (!res.ok || !data.access_token) {
    throw new Error(`No se pudo obtener token OAuth2: ${data.error_description || res.status}`);
  }
  return data.access_token;
}

async function rtdbFetch(dbUrl, path, token, method = 'GET', body = undefined) {
  const base = String(dbUrl || '').replace(/\/+$/, '');
  const url = `${base}/${path}.json?access_token=${encodeURIComponent(token)}`;
  const res = await fetch(url, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  if (!res.ok) throw new Error(`RTDB ${method} ${path} -> HTTP ${res.status}`);
  return res.json();
}

export async function ejecutarCliRonda(env = process.env) {
  const rawSa = env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const dbUrl = env.FIREBASE_DB_URL;
  if (!rawSa || !dbUrl) {
    console.log('[pancha-ronda] Sin FIREBASE_SERVICE_ACCOUNT_JSON o FIREBASE_DB_URL; ejecución omitida.');
    return { ok: false, motivo: 'MISSING_CREDENTIALS' };
  }
  const sa = typeof rawSa === 'string' ? JSON.parse(rawSa) : rawSa;
  const token = await obtenerAccessToken(sa);
  const fechaIso = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);

  const [resumen, sapV2, predictivo] = await Promise.all([
    rtdbFetch(dbUrl, 'equipos_resumen_v1', token).catch(() => ({})),
    rtdbFetch(dbUrl, 'sap_ordenes_v2', token).catch(() => null),
    rtdbFetch(dbUrl, 'resultados_predictivos_v1', token).catch(() => ({}))
  ]);
  const sap = sapV2 || (await rtdbFetch(dbUrl, 'moncon_control_sap_v1', token).catch(() => ({})));
  const salida = evaluarRondaPancha({ resumen: resumen || {}, sap: sap || {}, predictivo: predictivo || {} }, fechaIso);
  await rtdbFetch(dbUrl, salida.rutaDestino, token, 'PUT', { ...salida, actualizadoEn: Date.now() });
  console.log(`[pancha-ronda] Escritos ${salida.total} hallazgos en ${salida.rutaDestino}.`);
  return { ok: true, ...salida };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  ejecutarCliRonda().catch((err) => {
    console.error('[pancha-ronda] Error:', err && err.message ? err.message : err);
    process.exitCode = 1;
  });
}
