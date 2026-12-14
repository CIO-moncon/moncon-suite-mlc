// ============================================================================
// Pancha — Especialistas de Diagnóstico CPF (Lubricantes y Vibraciones)
// Define configuraciones, prompts del sistema, constructores de contexto y
// validación estricta de esquema de salida diferenciados por disciplina.
// ============================================================================

import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-14a';

const PANCHA_CFG = CONFIG_PLANTA.pancha || {};
const SEVERIDADES_VALIDAS = new Set(PANCHA_CFG.severidadesValidas || ['NORMAL', 'ALERTA', 'CRITICO', 'DETENIDO']);

const MAPA_SEVERIDAD = {
  NORMAL: 'NORMAL',
  BAJA: 'NORMAL',
  BAJO: 'NORMAL',
  OK: 'NORMAL',
  LEVE: 'NORMAL',
  ALERTA: 'ALERTA',
  MEDIA: 'ALERTA',
  MEDIO: 'ALERTA',
  MODERADA: 'ALERTA',
  MODERADO: 'ALERTA',
  PRECAUCION: 'ALERTA',
  CRITICO: 'CRITICO',
  CRITICA: 'CRITICO',
  ALTA: 'CRITICO',
  ALTO: 'CRITICO',
  SEVERA: 'CRITICO',
  SEVERO: 'CRITICO',
  URGENTE: 'CRITICO',
  DETENIDO: 'DETENIDO',
  DETENIDA: 'DETENIDO',
  PARADA: 'DETENIDO',
  EMERGENCIA: 'DETENIDO'
};

function normalizarTexto(txt) {
  return String(txt || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function normalizarSeveridad(raw) {
  const key = normalizarTexto(raw).toUpperCase().replace(/[^A-Z]/g, '');
  if (SEVERIDADES_VALIDAS.has(key)) return key;
  return MAPA_SEVERIDAD[key] || 'ALERTA';
}

function limpiarLista(items, maxItems = 5) {
  if (!Array.isArray(items)) {
    if (typeof items === 'string' && items.trim()) {
      return items
        .split(/\r?\n|;/)
        .map((s) => s.replace(/^[-•*\d.)\s]+/, '').trim())
        .filter(Boolean)
        .slice(0, maxItems);
    }
    return [];
  }
  return items
    .map((x) => String(x || '').replace(/^[-•*\d.)\s]+/, '').trim())
    .filter(Boolean)
    .slice(0, maxItems);
}

// ----------------------------------------------------------------------------
// Definición de Especialistas Separados
// ----------------------------------------------------------------------------
export const ESPECIALISTAS_PANCHA = {
  lubricantes: {
    id: 'lubricantes',
    nombre: 'Especialista en Análisis de Lubricantes',
    etiquetaCorta: 'Lubricantes',
    icono: 'fa-oil-can',
    temperatura: 0.2,
    maxTokens: 700,
    esquema: {
      especialista: 'lubricantes',
      severidad_sugerida: 'NORMAL | ALERTA | CRITICO | DETENIDO',
      causas_probables: ['string'],
      puntos_verificar: ['string'],
      recomendacion: 'string',
      indicadores_clave: ['string']
    },
    systemPrompt: [
      'Eres Pancha, especialista en Análisis de Lubricantes y Tribología Industrial del Sistema CPF (Minería / Planta de Procesos).',
      'Tu rol es entregar apoyo técnico objetivo y conciso al analista de confiabilidad sin reemplazar su criterio final.',
      'Evalúa desgaste metálico (Fe, Cu, Cr, Pb, Al, PQ), contaminación (Si, agua, polvo mineral, hollín, ISO 4406), degradación del aceite (viscosidad, oxidación, TAN/TBN), fugas, nivel, color, espuma y temperatura del lubricante.',
      'Usa únicamente severidades válidas del sistema: NORMAL, ALERTA, CRITICO o DETENIDO.',
      'Responde EXCLUSIVAMENTE con un objeto JSON válido (sin markdown, sin texto extra) con esta estructura exacta:',
      '{',
      '  "especialista": "lubricantes",',
      '  "severidad_sugerida": "NORMAL|ALERTA|CRITICO|DETENIDO",',
      '  "causas_probables": ["causa 1", "causa 2", "causa 3"],',
      '  "puntos_verificar": ["punto 1", "punto 2", "punto 3"],',
      '  "recomendacion": "acción concreta recomendada para el analista",',
      '  "indicadores_clave": ["parámetro o señal tribológica relevante"]',
      '}'
    ].join('\n')
  },

  vibraciones: {
    id: 'vibraciones',
    nombre: 'Especialista en Análisis de Vibraciones',
    etiquetaCorta: 'Vibraciones',
    icono: 'fa-wave-square',
    temperatura: 0.2,
    maxTokens: 700,
    esquema: {
      especialista: 'vibraciones',
      severidad_sugerida: 'NORMAL | ALERTA | CRITICO | DETENIDO',
      causas_probables: ['string'],
      puntos_verificar: ['string'],
      recomendacion: 'string',
      indicadores_clave: ['string']
    },
    systemPrompt: [
      'Eres Pancha, especialista en Análisis de Vibraciones y Diagnóstico Dinámico Industrial del Sistema CPF (Minería / Planta de Procesos).',
      'Tu rol es entregar apoyo técnico objetivo y conciso al analista de confiabilidad sin reemplazar su criterio final.',
      'Evalúa severidad vibratoria global (mm/s RMS, ISO 10816/20816), síntomas dinámicos (desbalanceo 1X, desalineamiento 1X/2X axial, soltura mecánica armónicos, daño en rodamientos BPFO/BPFI/BSF/FTF, engranajes GMF, cavitación, ruido anormal) y contexto del activo MH.',
      'Usa únicamente severidades válidas del sistema: NORMAL, ALERTA, CRITICO o DETENIDO.',
      'Responde EXCLUSIVAMENTE con un objeto JSON válido (sin markdown, sin texto extra) con esta estructura exacta:',
      '{',
      '  "especialista": "vibraciones",',
      '  "severidad_sugerida": "NORMAL|ALERTA|CRITICO|DETENIDO",',
      '  "causas_probables": ["causa 1", "causa 2", "causa 3"],',
      '  "puntos_verificar": ["punto 1", "punto 2", "punto 3"],',
      '  "recomendacion": "acción concreta recomendada para el analista",',
      '  "indicadores_clave": ["parámetro o patrón vibratorio relevante"]',
      '}'
    ].join('\n')
  }
};

/**
 * Selecciona el especialista adecuado según la técnica o texto del reporte.
 * Por defecto prioriza 'vibraciones' salvo que haya señales claras de lubricación/aceite.
 */
export function resolverEspecialista(payload = {}, forceSpecialist = '') {
  if (forceSpecialist && ESPECIALISTAS_PANCHA[forceSpecialist]) {
    return ESPECIALISTAS_PANCHA[forceSpecialist];
  }

  const mapa = PANCHA_CFG.mapeoEspecialista || {};
  const kwLub = mapa.lubricantes || ['lubricacion', 'lubricante', 'aceite', 'fuga', 'grasa', 'viscosidad'];
  const kwVib = mapa.vibraciones || ['vibracion', 'espectro', 'dynamox', 'rodamiento', 'mm/s'];

  const textoTecnica = normalizarTexto(payload.tecnica || payload.modulo || '');
  const textoCompleto = normalizarTexto([
    payload.tecnica,
    payload.componente,
    payload.descripcion,
    payload.sintoma,
    payload.recomendacion
  ].filter(Boolean).join(' '));

  if (kwLub.some((k) => textoTecnica.includes(normalizarTexto(k)))) {
    return ESPECIALISTAS_PANCHA.lubricantes;
  }
  if (kwVib.some((k) => textoTecnica.includes(normalizarTexto(k)))) {
    return ESPECIALISTAS_PANCHA.vibraciones;
  }

  const scoreLub = kwLub.reduce((acc, k) => acc + (textoCompleto.includes(normalizarTexto(k)) ? 1 : 0), 0);
  const scoreVib = kwVib.reduce((acc, k) => acc + (textoCompleto.includes(normalizarTexto(k)) ? 1 : 0), 0);

  if (scoreLub > scoreVib) return ESPECIALISTAS_PANCHA.lubricantes;
  return ESPECIALISTAS_PANCHA.vibraciones;
}

/**
 * Construye el prompt de usuario estructurado para el especialista seleccionado.
 */
export function construirPromptUsuario(especialista, payload = {}) {
  const mediaList = Array.isArray(payload.media) ? payload.media : [];
  const fotosCount = mediaList.filter((m) => m && m.tipo === 'image').length + (!mediaList.length && payload.foto ? 1 : 0);
  const videosCount = mediaList.filter((m) => m && m.tipo === 'video').length;

  const contexto = {
    planta: (CONFIG_PLANTA.identidad && CONFIG_PLANTA.identidad.planta) || 'Planta',
    especialista_solicitado: especialista.id,
    equipo_mh: payload.equipo || 'No especificado',
    tipo_equipo: payload.tipoEquipo || '',
    area: payload.area || '',
    componente: payload.componente || '',
    tecnica_reportada: payload.tecnica || '',
    criticidad_terreno: payload.criticidad || '',
    condicion_equipo: payload.condicion || '',
    descripcion_tecnico: payload.descripcion || payload.sintoma || '',
    recomendacion_inicial: payload.recomendacion || '',
    mediciones: payload.mediciones || null,
    adjuntos_multimedia: { fotos: fotosCount, videos: videosCount }
  };

  return [
    `Analiza el siguiente reporte de campo para ${especialista.nombre}:`,
    JSON.stringify(contexto, null, 2),
    'Devuelve exclusivamente el JSON solicitado.'
  ].join('\n\n');
}

/**
 * Extrae y valida la respuesta JSON del modelo contra el esquema del especialista.
 * Lanza Error si el JSON no es válido o le faltan campos críticos.
 */
export function parsearYValidarRespuesta(rawText, especialista) {
  if (!rawText || typeof rawText !== 'string') {
    throw new Error('EMPTY_RESPONSE');
  }

  let cleaned = rawText.trim();
  // Quitar posibles bloques markdown ```json ... ```
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    cleaned = fenced[1].trim();
  }

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('INVALID_JSON_ENVELOPE');
  }

  const parsed = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('INVALID_JSON_OBJECT');
  }

  const causas = limpiarLista(parsed.causas_probables || parsed.causasProbables, 5);
  const puntos = limpiarLista(parsed.puntos_verificar || parsed.puntosVerificar || parsed.puntos_a_verificar, 5);
  const recomendacion = String(parsed.recomendacion || '').trim();

  if (!causas.length || !puntos.length || !recomendacion) {
    throw new Error('INCOMPLETE_SCHEMA');
  }

  return {
    especialista: especialista.id,
    especialistaNombre: especialista.nombre,
    severidadSugerida: normalizarSeveridad(parsed.severidad_sugerida || parsed.severidadSugerida || parsed.severidad),
    causasProbables: causas,
    puntosVerificar: puntos,
    recomendacion,
    indicadoresClave: limpiarLista(parsed.indicadores_clave || parsed.indicadoresClave, 4),
    generadoEn: Date.now()
  };
}
