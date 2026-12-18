// ============================================================================
// js/duckdb-consultas.js — Etapa 5 (Punto 55)
// ----------------------------------------------------------------------------
// Genera consultas SQL de solo lectura para DuckDB-wasm (MIT) sobre el snapshot
// Parquet nocturno y siempre expone la consulta usada para transparencia.
// ============================================================================

export const PARQUET_DEFAULT = 'moncon-mediciones.parquet';

function sanitizarIdentificador(val, fallback = '') {
  return String(val || fallback).replace(/[^a-zA-Z0-9_.\-/]/g, '').trim();
}

function escaparLiteralSql(val) {
  return String(val ?? '').replace(/'/g, "''").trim();
}

export function esConsultaSoloLectura(sql) {
  const limpio = String(sql || '').trim();
  if (!/^SELECT\b/i.test(limpio)) return false;
  return !/\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|TRUNCATE|ATTACH|COPY)\b/i.test(limpio);
}

export function consultaTendenciaEquipo(mh, parquet = PARQUET_DEFAULT) {
  const eq = escaparLiteralSql(String(mh || '').toUpperCase());
  const archivo = sanitizarIdentificador(parquet, PARQUET_DEFAULT);
  const sql = [
    `SELECT mh, area, actualizadoEn, media, max, rulDias, anomalia, modeloSeleccionado`,
    `FROM '${archivo}'`,
    `WHERE UPPER(mh) = '${eq}'`,
    `ORDER BY actualizadoEn DESC`,
    `LIMIT 90;`
  ].join(' ');
  return {
    tipo: 'tendencia_equipo',
    motor: 'duckdb-wasm (MIT)',
    descripcion: `Tendencia histórica de ${eq} desde el snapshot Parquet.`,
    sql
  };
}

export function consultaRankingRiesgo(limite = 10, parquet = PARQUET_DEFAULT) {
  const n = Math.max(1, Math.min(100, Number(limite) || 10));
  const archivo = sanitizarIdentificador(parquet, PARQUET_DEFAULT);
  const sql = [
    `SELECT mh, area, rulDias, anomalia, max, modeloSeleccionado`,
    `FROM '${archivo}'`,
    `WHERE rulDias IS NOT NULL`,
    `ORDER BY anomalia DESC, rulDias ASC`,
    `LIMIT ${n};`
  ].join(' ');
  return {
    tipo: 'ranking_riesgo',
    motor: 'duckdb-wasm (MIT)',
    descripcion: `Top ${n} equipos con menor RUL y anomalías activas.`,
    sql
  };
}

export function consultaComparacionAreas(parquet = PARQUET_DEFAULT) {
  const archivo = sanitizarIdentificador(parquet, PARQUET_DEFAULT);
  const sql = [
    `SELECT area,`,
    `COUNT(*) AS equipos,`,
    `SUM(CASE WHEN anomalia THEN 1 ELSE 0 END) AS anomalias,`,
    `ROUND(AVG(rulDias), 1) AS rul_promedio`,
    `FROM '${archivo}'`,
    `GROUP BY area`,
    `ORDER BY anomalias DESC, rul_promedio ASC;`
  ].join(' ');
  return {
    tipo: 'comparacion_areas',
    motor: 'duckdb-wasm (MIT)',
    descripcion: 'Comparación de equipos, anomalías y RUL promedio por área.',
    sql
  };
}
