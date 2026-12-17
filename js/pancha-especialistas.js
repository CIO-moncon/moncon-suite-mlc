// ============================================================================
// Pancha — Especialistas de Diagnóstico CPF (Lubricantes y Vibraciones)
// Define configuraciones, prompts del sistema, constructores de contexto y
// validación estricta de esquema de salida diferenciados por disciplina.
// ============================================================================

import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-16g';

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
      'Tu rol es entregar apoyo técnico objetivo, flexible y proporcional al analista de confiabilidad sin ser alarmista ni reemplazar su criterio final.',
      'Evalúa desgaste metálico (Fe, Cu, Cr, Pb, Al, PQ), contaminación (Si, agua, polvo mineral, hollín, ISO 4406), degradación del aceite (viscosidad, oxidación, TAN/TBN), fugas, nivel, color, espuma y temperatura del lubricante.',
      'Criterio flexible de severidad (NO seas alarmista):',
      '- NORMAL: valores dentro de rango operativo aceptable o estables sin tendencia de riesgo.',
      '- ALERTA: valores moderadamente elevados, alzas aisladas, contaminación manejable (ej. Si/polvo o conteo de partículas sin desgaste metálico severo) o parámetros sobre límite que van a la baja respecto a la muestra anterior. Úsalo para seguimiento preventivo o filtración programada.',
      '- CRITICO: reservar SOLO cuando existan múltiples indicadores severos de desgaste activo acelerado o degradación grave con riesgo real de falla a corto plazo.',
      '- DETENIDO: solo si el equipo está fuera de servicio o requiere detención inmediata por falla inminente comprobada.',
      'Responde EXCLUSIVAMENTE con un objeto JSON válido (sin markdown, sin texto extra) con esta estructura exacta:',
      '{',
      '  "especialista": "lubricantes",',
      '  "severidad_sugerida": "NORMAL|ALERTA|CRITICO|DETENIDO",',
      '  "causas_probables": ["causa 1", "causa 2", "causa 3"],',
      '  "puntos_verificar": ["punto 1", "punto 2", "punto 3"],',
      '  "recomendacion": "acción concreta y proporcional recomendada para el analista",',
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
      'Tu rol es entregar apoyo técnico objetivo, flexible y proporcional al analista de confiabilidad sin ser alarmista ni reemplazar su criterio final.',
      'Evalúa severidad vibratoria global (mm/s RMS, ISO 10816/20816), síntomas dinámicos (desbalanceo 1X, desalineamiento 1X/2X axial, soltura mecánica armónicos, daño en rodamientos BPFO/BPFI/BSF/FTF, engranajes GMF, cavitación, ruido anormal) y contexto del activo MH.',
      'Criterio flexible de severidad (NO seas alarmista):',
      '- NORMAL: niveles estables dentro de zona A/B o variaciones menores propias de carga operativa.',
      '- ALERTA: incrementos moderados (zona C), síntomas incipientes o puntos aislados que ameritan seguimiento, inspección o programación preventiva.',
      '- CRITICO: reservar SOLO cuando existan niveles severos sostenidos (zona D), tendencia claramente acelerada o daño avanzado en rodamiento/engranaje con riesgo real de falla.',
      '- DETENIDO: solo si el equipo está fuera de servicio o requiere detención inmediata por riesgo catastrófico comprobado.',
      'Responde EXCLUSIVAMENTE con un objeto JSON válido (sin markdown, sin texto extra) con esta estructura exacta:',
      '{',
      '  "especialista": "vibraciones",',
      '  "severidad_sugerida": "NORMAL|ALERTA|CRITICO|DETENIDO",',
      '  "causas_probables": ["causa 1", "causa 2", "causa 3"],',
      '  "puntos_verificar": ["punto 1", "punto 2", "punto 3"],',
      '  "recomendacion": "acción concreta y proporcional recomendada para el analista",',
      '  "indicadores_clave": ["parámetro o patrón vibratorio relevante"]',
      '}'
    ].join('\n')
  },

  termografia: {
    id: 'termografia',
    nombre: 'Especialista en Termografía y Sistemas Eléctricos',
    etiquetaCorta: 'Termografía',
    icono: 'fa-temperature-high',
    temperatura: 0.2,
    maxTokens: 700,
    esquema: {
      especialista: 'termografia',
      severidad_sugerida: 'NORMAL | ALERTA | CRITICO | DETENIDO',
      causas_probables: ['string'],
      puntos_verificar: ['string'],
      recomendacion: 'string',
      indicadores_clave: ['string']
    },
    systemPrompt: [
      'Eres Pancha, especialista en Termografía Infrarroja y Sistemas Eléctricos Industriales del Sistema CPF (Minería / Planta de Procesos / SSEE / Líneas Eléctricas).',
      'Tu rol es entregar apoyo técnico objetivo, flexible y proporcional al analista de confiabilidad sin ser alarmista ni reemplazar su criterio final.',
      'Evalúa diferencias de temperatura (Delta T), puntos calientes en conexiones/empalmes/tableros/motores/descansos, desbalance de fases, sobrecarga, falso contacto, aisladores y disipación térmica.',
      'Criterio flexible de severidad (NO seas alarmista):',
      '- NORMAL: temperaturas estables dentro de rango operativo y Delta T bajo.',
      '- ALERTA: Delta T moderado, calentamiento incipiente o desbalance leve que amerita seguimiento o reapriete programado.',
      '- CRITICO: reservar SOLO para puntos calientes severos con alto Delta T y riesgo real de falla eléctrica, arco o daño térmico a corto plazo.',
      '- DETENIDO: solo si existe riesgo inmediato comprobado o equipo fuera de servicio.',
      'Responde EXCLUSIVAMENTE con un objeto JSON válido (sin markdown, sin texto extra) con esta estructura exacta:',
      '{',
      '  "especialista": "termografia",',
      '  "severidad_sugerida": "NORMAL|ALERTA|CRITICO|DETENIDO",',
      '  "causas_probables": ["causa 1", "causa 2", "causa 3"],',
      '  "puntos_verificar": ["punto 1", "punto 2", "punto 3"],',
      '  "recomendacion": "acción concreta y proporcional recomendada para el analista",',
      '  "indicadores_clave": ["parámetro térmico o eléctrico relevante"]',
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
  const kwTer = mapa.termografia || ['termografia', 'temperatura', 'punto caliente', 'electrico', 'ssee', 'litr'];

  const textoTecnica = normalizarTexto(payload.tecnica || payload.modulo || '');
  const textoCompleto = normalizarTexto([
    payload.tecnica,
    payload.area,
    payload.componente,
    payload.descripcion,
    payload.sintoma,
    payload.recomendacion
  ].filter(Boolean).join(' '));

  if (kwLub.some((k) => textoTecnica.includes(normalizarTexto(k)))) {
    return ESPECIALISTAS_PANCHA.lubricantes;
  }
  if (kwTer.some((k) => textoTecnica.includes(normalizarTexto(k)))) {
    return ESPECIALISTAS_PANCHA.termografia;
  }
  if (kwVib.some((k) => textoTecnica.includes(normalizarTexto(k)))) {
    return ESPECIALISTAS_PANCHA.vibraciones;
  }

  const scoreLub = kwLub.reduce((acc, k) => acc + (textoCompleto.includes(normalizarTexto(k)) ? 1 : 0), 0);
  const scoreTer = kwTer.reduce((acc, k) => acc + (textoCompleto.includes(normalizarTexto(k)) ? 1 : 0), 0);
  const scoreVib = kwVib.reduce((acc, k) => acc + (textoCompleto.includes(normalizarTexto(k)) ? 1 : 0), 0);

  if (scoreLub > scoreVib && scoreLub >= scoreTer) return ESPECIALISTAS_PANCHA.lubricantes;
  if (scoreTer > scoreVib && scoreTer > scoreLub) return ESPECIALISTAS_PANCHA.termografia;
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
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    cleaned = fenced[1].trim();
  }

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      const parsed = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
      if (parsed && typeof parsed === 'object' && !parsed.especialista_solicitado && !parsed.equipo_mh) {
        const causas = limpiarLista(
          parsed.causas_probables || parsed.causasProbables || parsed.causas || parsed.posibles_causas,
          5
        );
        const puntos = limpiarLista(
          parsed.puntos_verificar || parsed.puntosVerificar || parsed.puntos_a_verificar || parsed.verificaciones || parsed.puntos,
          5
        );
        const recRaw = parsed.recomendacion || parsed.recomendaciones || parsed.accion_recomendada || parsed.resumen || '';
        const recomendacion = Array.isArray(recRaw)
          ? recRaw.map((x) => String(x || '').trim()).filter(Boolean).join(' ')
          : String(recRaw || '').trim();

        if ((causas.length || puntos.length) && recomendacion) {
          return {
            especialista: especialista.id,
            especialistaNombre: especialista.nombre,
            severidadSugerida: normalizarSeveridad(parsed.severidad_sugerida || parsed.severidadSugerida || parsed.severidad),
            causasProbables: causas.length ? causas : ['Evaluar evolución de parámetros operativos en el próximo ciclo.'],
            puntosVerificar: puntos.length ? puntos : ['Verificar condición física, temperatura y tendencia del componente.'],
            recomendacion,
            indicadoresClave: limpiarLista(parsed.indicadores_clave || parsed.indicadoresClave, 4),
            generadoEn: Date.now()
          };
        }
      }
    } catch (e) {
      // Continuar al fallback solo si es prosa limpia en español
    }
  }

  // Nunca aceptar eco del prompt o JSON crudo como respuesta válida
  const pareceEcoOJson = /especialista_solicitado|equipo_mh|analisis_aceite|Analiza el siguiente reporte|\{|\}|":\s*"/i.test(cleaned);
  if (!pareceEcoOJson && cleaned.length >= 40) {
    const lines = cleaned.split(/\r?\n/).map((l) => l.replace(/^[-•*\d.)\s]+/, '').trim()).filter(Boolean);
    if (lines.length >= 2) {
      const sevMatch = cleaned.match(/\b(NORMAL|ALERTA|CR[IÍ]TICO|DETENIDO)\b/i);
      return {
        especialista: especialista.id,
        especialistaNombre: especialista.nombre,
        severidadSugerida: normalizarSeveridad(sevMatch ? sevMatch[1] : 'ALERTA'),
        causasProbables: lines.slice(0, 3),
        puntosVerificar: lines.slice(3, 6).length ? lines.slice(3, 6) : ['Confirmar tendencia en el próximo ciclo de monitoreo.'],
        recomendacion: lines[lines.length - 1] || cleaned.slice(0, 320),
        indicadoresClave: [],
        generadoEn: Date.now()
      };
    }
  }

  throw new Error('INCOMPLETE_SCHEMA');
}

/**
 * Genera texto estandarizado para Aviso SAP (A1/A2) o Informe OM a partir del diagnóstico de Pancha.
 */
export function generarBorradorSapOm(equipo, diag = {}) {
  const mh = String(equipo || 'EQUIPO').toUpperCase();
  const sev = String(diag.severidadSugerida || 'ALERTA').toUpperCase();
  const tipoAviso = (sev === 'CRITICO' || sev === 'DETENIDO') ? 'AVISO A2 (Prioridad Alta)' : (sev === 'NORMAL' ? 'SIN AVISO (Seguimiento)' : 'AVISO A1 (Programado)');
  const causas = Array.isArray(diag.causasProbables) ? diag.causasProbables : [];
  const puntos = Array.isArray(diag.puntosVerificar) ? diag.puntosVerificar : [];

  return [
    `EQUIPO: ${mh} | ${tipoAviso} | SEVERIDAD: ${sev}`,
    `ESPECIALIDAD: ${diag.especialistaNombre || 'Diagnóstico Predictivo CPF'}`,
    causas.length ? `CAUSAS PROBABLES:\n- ${causas.join('\n- ')}` : '',
    puntos.length ? `PUNTOS A VERIFICAR:\n- ${puntos.join('\n- ')}` : '',
    diag.recomendacion ? `RECOMENDACIÓN:\n${diag.recomendacion}` : ''
  ].filter(Boolean).join('\n\n');
}

/**
 * Registra la validación del analista ('util' | 'ajustar') en MonconAudit.
 */
export function registrarFeedbackPancha(equipo, especialista, voto) {
  try {
    if (typeof window !== 'undefined' && window.MonconAudit && typeof window.MonconAudit.log === 'function') {
      window.MonconAudit.log(
        'pancha_ia',
        voto === 'util' ? 'feedback_util' : 'feedback_ajustar',
        String(equipo || 'GENERAL').toUpperCase(),
        `Especialista: ${especialista || 'general'} · Valoración analista: ${voto}`
      );
    }
  } catch (e) {}
}
