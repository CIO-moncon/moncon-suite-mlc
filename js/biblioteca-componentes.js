// ============================================================================
// biblioteca-componentes.js — Biblioteca de rodamientos y ficha por equipo
// ----------------------------------------------------------------------------
// - Busca un rodamiento por designación (catálogo NTN, carga diferida).
// - Calcula sus frecuencias de falla a una velocidad dada.
// - Arma la ficha de un tipo de equipo (motor, reductor, polea, bomba,
//   ventilador...) con sus rodamientos, frecuencias y fallas típicas.
// Todo es estático: no lee ni escribe Firebase.
// ============================================================================

import { MACHINES } from './biblioteca-contenido.js?v=2026-12-07g';

const PULGADA_MM = 25.4;

/** Fallas típicas por familia de rodamiento (índice de TIPOS_RODAMIENTO). */
export const FALLAS_POR_TIPO = {
  0: {
    fallas: ['Pista exterior (BPFO), la más frecuente con aro exterior fijo', 'Lubricación escasa o grasa contaminada', 'Paso de corriente por VFD (acanalado o fluting) en motores', 'Exceso de carga axial', 'Ajuste flojo en eje o alojamiento'],
    uso: 'Motores eléctricos, bombas y ventiladores pequeños.'
  },
  1: {
    fallas: ['Daño en la ranura de llenado con carga axial', 'Pista exterior (BPFO)', 'Lubricación deficiente'],
    uso: 'Cargas radiales altas sin carga axial.'
  },
  2: {
    fallas: ['Precarga incorrecta', 'Par montado en orientación equivocada', 'Pista interior por sobrecarga axial', 'Calentamiento por exceso de velocidad'],
    uso: 'Bombas, compresores y ejes con carga axial.'
  },
  3: {
    fallas: ['Precarga o holgura interna incorrecta', 'Pista interior por carga axial alta', 'Lubricación deficiente'],
    uso: 'Ejes cortos con carga combinada.'
  },
  4: {
    fallas: ['Manguito de fijación suelto', 'Holgura interna excesiva', 'Contaminación por polvo'],
    uso: 'Poleas, ventiladores y ejes largos con flexión.'
  },
  5: {
    fallas: ['Desalineación (no la tolera)', 'Patinaje de rodillos con carga baja (skidding)', 'Carga axial no prevista', 'Desgaste de jaula'],
    uso: 'Motores grandes, reductores y laminadores.'
  },
  6: {
    fallas: ['Contaminación y humedad (polvo de mina)', 'Lubricación insuficiente en baja velocidad', 'Manguito o tuerca de fijación suelta', 'Holgura interna mal ajustada al montar', 'Pista exterior en la zona de carga'],
    uso: 'Poleas de correas transportadoras, chancadores, harneros y reductores.'
  }
};

let cache = null;

/** Carga el catálogo una sola vez (import dinámico, no se baja si no se usa). */
export async function cargarCatalogo() {
  if (!cache) {
    const mod = await import('./biblioteca-rodamientos-datos.js?v=2026-12-20a');
    cache = { filas: mod.RODAMIENTOS, tipos: mod.TIPOS_RODAMIENTO, fuente: mod.FUENTE_RODAMIENTOS };
  }
  return cache;
}

export function normalizarDesignacion(texto) {
  return String(texto || '')
    .toUpperCase()
    .replace(/^(SKF|FAG|NSK|NTN|TIMKEN|KOYO)\s*/, '')
    .replace(/[\s.]/g, '')
    .replace(/-?(2RS1?|2Z|ZZ|2RSH|LLU|LLB|C3|C4|E|EK|CC|CA|MB|K|W33)+$/g, '');
}

/** Convierte una fila del catálogo en objeto. */
export function filaAObjeto(fila, tipos = []) {
  const [designacion, tipo, n, bdIn, pdIn, angulo, bpfo, bpfi, ftf, bsf] = fila;
  return {
    designacion,
    tipoIdx: tipo,
    tipo: tipos[tipo] || '',
    elementos: n,
    diametroElementoMm: Number((bdIn * PULGADA_MM).toFixed(2)),
    diametroPrimitivoMm: Number((pdIn * PULGADA_MM).toFixed(2)),
    anguloDeg: angulo,
    factores: { bpfo, bpfi, ftf, bsf }
  };
}

/** Busca por designación: primero exacta, luego las que empiezan igual. */
export function buscarEnFilas(filas, consulta, tipos = [], max = 12) {
  const q = normalizarDesignacion(consulta);
  if (!q) return [];
  const exactas = [];
  const prefijo = [];
  for (const f of filas) {
    const d = String(f[0]).toUpperCase();
    if (d === q) exactas.push(f);
    else if (d.startsWith(q) || d.replace(/[A-Z]+$/, '') === q) prefijo.push(f);
    if (exactas.length + prefijo.length >= max * 3) break;
  }
  return [...exactas, ...prefijo].slice(0, max).map((f) => filaAObjeto(f, tipos));
}

/** Frecuencias de falla en Hz y CPM a partir de los factores y las RPM. */
export function frecuenciasA(rodamiento, rpm) {
  const r = Number(rpm);
  if (!rodamiento || !Number.isFinite(r) || r <= 0) return null;
  const f1 = r / 60;
  const out = { '1X': { orden: 1, hz: f1, cpm: r } };
  for (const [k, v] of Object.entries(rodamiento.factores)) {
    out[k.toUpperCase()] = { orden: v, hz: v * f1, cpm: v * r };
  }
  return out;
}

/** Ficha de un tipo de equipo: fallas típicas, dónde medir y frecuencias. */
export function fichaEquipo({ tipo, rpm, dientes, alabes, rodamientos = [] } = {}) {
  const maquina = MACHINES.find((m) => m.key === tipo);
  if (!maquina) return null;
  const r = Number(rpm);
  const f1 = Number.isFinite(r) && r > 0 ? r / 60 : null;
  const extras = [];
  if (f1 && Number(dientes) > 0) extras.push({ nombre: 'GMF (dientes × 1X)', hz: Number(dientes) * f1, cpm: Number(dientes) * r });
  if (f1 && Number(alabes) > 0) extras.push({ nombre: 'Paso de álabes (álabes × 1X)', hz: Number(alabes) * f1, cpm: Number(alabes) * r });
  return {
    maquina,
    rpm: f1 ? r : null,
    extras,
    rodamientos: rodamientos.filter(Boolean).map((rod) => ({
      ...rod,
      frecuencias: f1 ? frecuenciasA(rod, r) : null,
      fallasTipo: FALLAS_POR_TIPO[rod.tipoIdx] || null
    }))
  };
}

export const TIPOS_EQUIPO = MACHINES.map((m) => ({ key: m.key, nombre: m.name }));
