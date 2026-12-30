// ============================================================================
// Pancha — Especialistas de Diagnóstico CPF (Lubricantes y Vibraciones)
// Define configuraciones, prompts del sistema, constructores de contexto y
// validación estricta de esquema de salida diferenciados por disciplina.
// ============================================================================

import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-30v2';
import { obtenerCatalogoProblemas } from './faena-context.js?v=2026-12-22g';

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
    maxTokens: 1100,
    esquema: {
      especialista: 'lubricantes',
      severidad_sugerida: 'NORMAL | ALERTA | CRITICO | DETENIDO',
      confianza_pct: '0-100',
      datos_faltantes: ['string'],
      causas_probables: ['string'],
      puntos_verificar: ['string'],
      recomendacion: 'string',
      indicadores_clave: ['string'],
      guia_analista: { hipotesis_fmea: ['string'], checklist_terreno: ['string'] },
      resumen_mandante: {
        diagnostico_ejecutivo: 'string',
        riesgo_operacional: 'string',
        accion_recomendada: 'string',
        ventana_intervencion: 'string',
        norma_respaldo: 'string'
      }
    },
    systemPrompt: [
      'Eres Pancha (PanchItA), especialista en Análisis de Lubricantes y Tribología Industrial del Sistema CPF (Minería / Planta de Procesos).',
      'Tu rol es complementar con hipótesis FMEA, causas raíz probables y checklist de terreno sin contradecir el veredicto normativo determinista.',
      'Evalúa los 4 pilares ISO 18436-4: (1) Desgaste metálico y régimen (distinguir desgaste severo >5 µm con PQ/Ferrocheck alto vs desgaste fino/corrosivo <5 µm con PQ normal; aceros duros Fe+Cr+Ni; bronce/cojinetes Cu+Pb+Sn), (2) Contaminación (polvo abrasivo Si+Al+Fe/ISO vs silicona aislada Si sin Al/Fe; agua en ppm y %; refrigerante Na+K/glicol), (3) Salud del lubricante (viscosidad cSt vs banda ±10%/±15% de ISO VG o línea base, oxidación, TAN, agotamiento o mezcla de aditivos), (4) Calidad de muestra (salto aislado ≥3× sin correlación → contramuestra antes de intervenir).',
      'Regla de hechos normativos fijos: si el contexto incluye hechos_normativos_fijos, RESPETA ESTRICTAMENTE su veredicto y tipo de aviso; NUNCA bajes a ALERTA o NORMAL un parámetro crítico confirmado (ej. agua ≥ 500 ppm / 0,05%, viscosidad fuera de ±15%, o desgaste metálico severo confirmado).',
      'Regla de calidad de dato: si el equipo está DETENIDO, en Stand By o existe falla de sensor/dato obsoleto, NO emitas alarma mecánica; indica la validación faltante.',
      'Criterio estricto y sin ambigüedad de severidad:',
      '- NORMAL: todos los parámetros dentro de rango operativo y sin anomalía estadística.',
      '- ALERTA: valores en banda de alerta (ASTM D7720 75%–99% o ISO −1), silicona aislada, contaminación manejable sin desgaste severo o salto aislado pendiente de contramuestra.',
      '- CRITICO: desgaste primario confirmado sobre límite crítico, agua ≥ 500 ppm (0,05%), refrigerante Na+K crítico, polvo abrasivo correlacionado crítico, viscosidad fuera de ±15%, TAN/oxidación crítica, o ISO 4406 severo.',
      '- DETENIDO: solo si el equipo está fuera de servicio o requiere detención inmediata por falla inminente comprobada.',
      'Responde EXCLUSIVAMENTE con un objeto JSON válido (sin markdown, sin texto extra) con esta estructura exacta:',
      '{',
      '  "especialista": "lubricantes",',
      '  "severidad_sugerida": "NORMAL|ALERTA|CRITICO|DETENIDO",',
      '  "confianza_pct": 75,',
      '  "datos_faltantes": ["dato que falta para elevar certeza"],',
      '  "causas_probables": ["causa 1", "causa 2", "causa 3"],',
      '  "puntos_verificar": ["punto 1", "punto 2", "punto 3"],',
      '  "recomendacion": "acción concreta y proporcional recomendada para el analista",',
      '  "indicadores_clave": ["parámetro o señal tribológica relevante"],',
      '  "guia_analista": { "hipotesis_fmea": ["modo de falla probable"], "checklist_terreno": ["verificación puntual"] },',
      '  "resumen_mandante": {',
      '    "diagnostico_ejecutivo": "1-2 frases claras sin jerga innecesaria para el cliente",',
      '    "riesgo_operacional": "impacto en continuidad operacional",',
      '    "accion_recomendada": "acción concreta",',
      '    "ventana_intervencion": "ej. Próxima mantención programada / Inmediata",',
      '    "norma_respaldo": "ISO 4406 / ASTM D7720"',
      '  }',
      '}'
    ].join('\n')
  },

  vibraciones: {
    id: 'vibraciones',
    nombre: 'Especialista en Análisis de Vibraciones',
    etiquetaCorta: 'Vibraciones',
    icono: 'fa-wave-square',
    temperatura: 0.2,
    maxTokens: 1100,
    esquema: {
      especialista: 'vibraciones',
      severidad_sugerida: 'NORMAL | ALERTA | CRITICO | DETENIDO',
      confianza_pct: '0-100',
      datos_faltantes: ['string'],
      causas_probables: ['string'],
      puntos_verificar: ['string'],
      recomendacion: 'string',
      indicadores_clave: ['string'],
      guia_analista: { hipotesis_fmea: ['string'], checklist_terreno: ['string'] },
      resumen_mandante: {
        diagnostico_ejecutivo: 'string',
        riesgo_operacional: 'string',
        accion_recomendada: 'string',
        ventana_intervencion: 'string',
        norma_respaldo: 'string'
      }
    },
    systemPrompt: [
      'Eres Pancha (PanchItA), especialista en Análisis de Vibraciones y Diagnóstico Dinámico Industrial del Sistema CPF (Minería / Planta de Procesos).',
      'Tu rol es entregar apoyo técnico objetivo, flexible y proporcional al analista de confiabilidad sin ser alarmista ni reemplazar su criterio final, y además un resumen ejecutivo claro para el mandante.',
      'Evalúa severidad vibratoria global (mm/s RMS, ISO 10816/20816), síntomas dinámicos (desbalanceo 1X, desalineamiento 1X/2X axial, soltura mecánica armónicos, daño en rodamientos BPFO/BPFI/BSF/FTF, engranajes GMF, cavitación, ruido anormal) y contexto del activo.',
      'Regla de calidad de dato: si el equipo está DETENIDO, en Stand By o existe falla de sensor/dato obsoleto, NO emitas alarma mecánica; indica la validación faltante.',
      'Criterio flexible de severidad (NO seas alarmista):',
      '- NORMAL: niveles estables dentro de zona A/B o variaciones menores propias de carga operativa.',
      '- ALERTA: incrementos moderados (zona C), síntomas incipientes o puntos aislados que ameritan seguimiento, inspección o programación preventiva.',
      '- CRITICO: reservar SOLO cuando existan niveles severos sostenidos (zona D), tendencia claramente acelerada o daño avanzado en rodamiento/engranaje con riesgo real de falla.',
      '- DETENIDO: solo si el equipo está fuera de servicio o requiere detención inmediata por riesgo catastrófico comprobado.',
      'Responde EXCLUSIVAMENTE con un objeto JSON válido (sin markdown, sin texto extra) con esta estructura exacta:',
      '{',
      '  "especialista": "vibraciones",',
      '  "severidad_sugerida": "NORMAL|ALERTA|CRITICO|DETENIDO",',
      '  "confianza_pct": 75,',
      '  "datos_faltantes": ["dato que falta para elevar certeza"],',
      '  "causas_probables": ["causa 1", "causa 2", "causa 3"],',
      '  "puntos_verificar": ["punto 1", "punto 2", "punto 3"],',
      '  "recomendacion": "acción concreta y proporcional recomendada para el analista",',
      '  "indicadores_clave": ["parámetro o patrón vibratorio relevante"],',
      '  "guia_analista": { "hipotesis_fmea": ["modo de falla probable"], "checklist_terreno": ["verificación puntual"] },',
      '  "resumen_mandante": {',
      '    "diagnostico_ejecutivo": "1-2 frases claras sin jerga innecesaria para el cliente",',
      '    "riesgo_operacional": "impacto en continuidad operacional",',
      '    "accion_recomendada": "acción concreta",',
      '    "ventana_intervencion": "ej. Próxima mantención programada / Inmediata",',
      '    "norma_respaldo": "ISO 20816-3"',
      '  }',
      '}'
    ].join('\n')
  },

  termografia: {
    id: 'termografia',
    nombre: 'Especialista en Termografía y Sistemas Eléctricos',
    etiquetaCorta: 'Termografía',
    icono: 'fa-temperature-high',
    temperatura: 0.2,
    maxTokens: 1100,
    esquema: {
      especialista: 'termografia',
      severidad_sugerida: 'NORMAL | ALERTA | CRITICO | DETENIDO',
      confianza_pct: '0-100',
      datos_faltantes: ['string'],
      causas_probables: ['string'],
      puntos_verificar: ['string'],
      recomendacion: 'string',
      indicadores_clave: ['string'],
      guia_analista: { hipotesis_fmea: ['string'], checklist_terreno: ['string'] },
      resumen_mandante: {
        diagnostico_ejecutivo: 'string',
        riesgo_operacional: 'string',
        accion_recomendada: 'string',
        ventana_intervencion: 'string',
        norma_respaldo: 'string'
      }
    },
    systemPrompt: [
      'Eres Pancha (PanchItA), especialista en Termografía Infrarroja y Sistemas Eléctricos Industriales del Sistema CPF (Minería / Planta de Procesos / SSEE / Líneas Eléctricas).',
      'Tu rol es entregar apoyo técnico objetivo, flexible y proporcional al analista de confiabilidad sin ser alarmista ni reemplazar su criterio final, y además un resumen ejecutivo claro para el mandante.',
      'Evalúa diferencias de temperatura (Delta T), puntos calientes en conexiones/empalmes/tableros/motores/descansos, desbalance de fases, sobrecarga, falso contacto, aisladores y disipación térmica.',
      'Regla de calidad de dato: si el equipo está DETENIDO, en Stand By o existe falla de sensor/dato obsoleto, NO emitas alarma mecánica/térmica; indica la validación faltante.',
      'Criterio flexible de severidad (NO seas alarmista):',
      '- NORMAL: temperaturas estables dentro de rango operativo y Delta T bajo.',
      '- ALERTA: Delta T moderado, calentamiento incipiente o desbalance leve que amerita seguimiento o reapriete programado.',
      '- CRITICO: reservar SOLO para puntos calientes severos con alto Delta T y riesgo real de falla eléctrica, arco o daño térmico a corto plazo.',
      '- DETENIDO: solo si existe riesgo inmediato comprobado o equipo fuera de servicio.',
      'Responde EXCLUSIVAMENTE con un objeto JSON válido (sin markdown, sin texto extra) con esta estructura exacta:',
      '{',
      '  "especialista": "termografia",',
      '  "severidad_sugerida": "NORMAL|ALERTA|CRITICO|DETENIDO",',
      '  "confianza_pct": 75,',
      '  "datos_faltantes": ["dato que falta para elevar certeza"],',
      '  "causas_probables": ["causa 1", "causa 2", "causa 3"],',
      '  "puntos_verificar": ["punto 1", "punto 2", "punto 3"],',
      '  "recomendacion": "acción concreta y proporcional recomendada para el analista",',
      '  "indicadores_clave": ["parámetro térmico o eléctrico relevante"],',
      '  "guia_analista": { "hipotesis_fmea": ["modo de falla probable"], "checklist_terreno": ["verificación puntual"] },',
      '  "resumen_mandante": {',
      '    "diagnostico_ejecutivo": "1-2 frases claras sin jerga innecesaria para el cliente",',
      '    "riesgo_operacional": "impacto en continuidad operacional",',
      '    "accion_recomendada": "acción concreta",',
      '    "ventana_intervencion": "ej. Próxima mantención programada / Inmediata",',
      '    "norma_respaldo": "ISO 18434-1 / NETA"',
      '  }',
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

const NORMA_POR_ESPECIALISTA = {
  lubricantes: 'ISO 4406 / ASTM D7720',
  vibraciones: 'ISO 20816-3',
  termografia: 'ISO 18434-1 / NETA'
};

function defaultVentanaPorSeveridad(sev) {
  if (sev === 'DETENIDO') return 'Inmediata (equipo fuera de servicio)';
  if (sev === 'CRITICO') return 'Corto plazo / Inmediata (Aviso A2)';
  if (sev === 'ALERTA') return 'Próxima mantención programada (Aviso A1)';
  return 'Monitoreo rutinario según ciclo';
}

function defaultRiesgoPorSeveridad(sev) {
  if (sev === 'DETENIDO') return 'Equipo fuera de operación; validar condición antes de reponer servicio.';
  if (sev === 'CRITICO') return 'Riesgo elevado de detención no programada si no se interviene oportunamente.';
  if (sev === 'ALERTA') return 'Riesgo moderado; requiere seguimiento y planificación preventiva.';
  return 'Bajo riesgo operacional bajo las condiciones observadas.';
}

export function sugerirTipoAvisoPorSeveridad(sev) {
  const s = normalizarSeveridad(sev);
  if (s === 'CRITICO' || s === 'DETENIDO') return 'AVISO A2';
  if (s === 'NORMAL') return 'SIN AVISO';
  return 'AVISO A1';
}

function normalizarConfianzaPct(raw, fallback = 60) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function construirSalidaDual({ especialista, severidadSugerida, causasProbables, puntosVerificar, recomendacion, indicadoresClave, parsed = null }) {
  const normaDefault = NORMA_POR_ESPECIALISTA[especialista.id] || 'ISO 13374';
  const fallbackConf = indicadoresClave.length >= 2 ? 75 : 60;
  const confianzaPct = parsed ? normalizarConfianzaPct(parsed.confianza_pct ?? parsed.confianzaPct, fallbackConf) : fallbackConf;
  const datosFaltantes = parsed ? limpiarLista(parsed.datos_faltantes || parsed.datosFaltantes, 5) : [];

  const gaRaw = (parsed && (parsed.guia_analista || parsed.guiaAnalista)) || {};
  const hipotesisFmea = limpiarLista(gaRaw.hipotesis_fmea || gaRaw.hipotesisFmea, 5);
  const checklistTerreno = limpiarLista(gaRaw.checklist_terreno || gaRaw.checklistTerreno, 5);
  const guiaAnalista = {
    hipotesisFmea: hipotesisFmea.length ? hipotesisFmea : causasProbables,
    checklistTerreno: checklistTerreno.length ? checklistTerreno : puntosVerificar
  };

  const rmRaw = (parsed && (parsed.resumen_mandante || parsed.resumenMandante)) || {};
  const resumenMandante = {
    diagnosticoEjecutivo: String(rmRaw.diagnostico_ejecutivo || rmRaw.diagnosticoEjecutivo || '').trim()
      || `${especialista.etiquetaCorta}: condición ${severidadSugerida}. ${causasProbables[0] || ''}`.trim(),
    riesgoOperacional: String(rmRaw.riesgo_operacional || rmRaw.riesgoOperacional || '').trim()
      || defaultRiesgoPorSeveridad(severidadSugerida),
    accionRecomendada: String(rmRaw.accion_recomendada || rmRaw.accionRecomendada || '').trim() || recomendacion,
    ventanaIntervencion: String(rmRaw.ventana_intervencion || rmRaw.ventanaIntervencion || '').trim()
      || defaultVentanaPorSeveridad(severidadSugerida),
    normaRespaldo: String(rmRaw.norma_respaldo || rmRaw.normaRespaldo || '').trim() || normaDefault
  };

  return { confianzaPct, datosFaltantes, guiaAnalista, resumenMandante };
}

/**
 * Construye el prompt de usuario estructurado para el especialista seleccionado,
 * incluyendo contexto multi-faena y hechos normativos deterministas.
 */
export function construirPromptUsuario(especialista, payload = {}) {
  const mediaList = Array.isArray(payload.media) ? payload.media : [];
  const fotosCount = mediaList.filter((m) => m && m.tipo === 'image').length + (!mediaList.length && payload.foto ? 1 : 0);
  const videosCount = mediaList.filter((m) => m && m.tipo === 'video').length;

  const identidad = CONFIG_PLANTA.identidad || {};
  const problemas = (obtenerCatalogoProblemas() || [])
    .slice(0, 8)
    .map((p) => (typeof p === 'string' ? p : (p && (p.nombre || p.titulo || p.id)) || ''))
    .filter(Boolean);

  const contexto = {
    faena_id: identidad.id || 'mlc',
    planta: identidad.planta || 'Planta',
    cliente: identidad.cliente || 'Mandante',
    patron_codigo_equipo: (CONFIG_PLANTA.codigoEquipo && CONFIG_PLANTA.codigoEquipo.ejemplo) || 'MH1234',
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

  if (payload.hechosNormativos) contexto.hechos_normativos_fijos = payload.hechosNormativos;
  if (payload.correlacion) contexto.correlacion_multitecnica = payload.correlacion;
  if (problemas.length) contexto.catalogo_problemas_faena = problemas;

  const instruccionesFoto = payload.conImagen
    ? [
        'Se adjunta fotografía o imagen técnica del hallazgo (terreno, termograma o espectro).',
        'Analiza conjuntamente lo descrito por el analista Y lo que se observa en la imagen (fugas, corrosión, desgaste, fractura/fisura, soltura, desalineamiento, contaminación, escala/puntos calientes en termogramas o patrones espectrales).',
        'Incluye además en el mismo JSON los campos opcionales: "observacion_foto" (string breve con lo observado), "analisis_tecnico" (string de 2-3 frases integrando descripción + foto + causa probable) y "tipo_aviso_sugerido" ("AVISO A2" | "AVISO A1" | "SIN AVISO").'
      ].join(' ')
    : 'Incluye además en el mismo JSON los campos opcionales: "analisis_tecnico" (string de 2-3 frases integrando condición + causa probable) y "tipo_aviso_sugerido" ("AVISO A2" | "AVISO A1" | "SIN AVISO").';

  return [
    `Analiza el siguiente reporte de campo para ${especialista.nombre} (${contexto.planta} / ${contexto.cliente}):`,
    JSON.stringify(contexto, null, 2),
    instruccionesFoto,
    'Respeta estrictamente cualquier hecho normativo fijo provisto y devuelve exclusivamente el JSON solicitado.'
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
          const severidadSugerida = normalizarSeveridad(parsed.severidad_sugerida || parsed.severidadSugerida || parsed.severidad);
          const causasProbables = causas.length ? causas : ['Evaluar evolución de parámetros operativos en el próximo ciclo.'];
          const puntosVerificar = puntos.length ? puntos : ['Verificar condición física, temperatura y tendencia del componente.'];
          const indicadoresClave = limpiarLista(parsed.indicadores_clave || parsed.indicadoresClave, 4);
          const dual = construirSalidaDual({
            especialista,
            severidadSugerida,
            causasProbables,
            puntosVerificar,
            recomendacion,
            indicadoresClave,
            parsed
          });
          const observacionFoto = String(parsed.observacion_foto || parsed.observacionFoto || '').trim();
          const tipoAvisoRaw = String(parsed.tipo_aviso_sugerido || parsed.tipoAvisoSugerido || '').trim().toUpperCase();
          const tipoAvisoSugerido = /^(AVISO\s*A2|A2)$/i.test(tipoAvisoRaw)
            ? 'AVISO A2'
            : (/^(AVISO\s*A1|A1)$/i.test(tipoAvisoRaw)
              ? 'AVISO A1'
              : (/^SIN\s*AVISO$/i.test(tipoAvisoRaw) ? 'SIN AVISO' : sugerirTipoAvisoPorSeveridad(severidadSugerida)));
          const analisisExplicito = String(parsed.analisis_tecnico || parsed.analisisTecnico || '').trim();
          const analisisTecnico = analisisExplicito || [
            observacionFoto ? `En imagen: ${observacionFoto}` : '',
            dual.resumenMandante.diagnosticoEjecutivo,
            causasProbables[0] && !(dual.resumenMandante.diagnosticoEjecutivo || '').includes(causasProbables[0])
              ? `Causa probable: ${causasProbables[0]}`
              : ''
          ].filter(Boolean).join(' ');
          return {
            especialista: especialista.id,
            especialistaNombre: especialista.nombre,
            severidadSugerida,
            tipoAvisoSugerido,
            observacionFoto,
            analisisTecnico,
            causasProbables,
            puntosVerificar,
            recomendacion,
            indicadoresClave,
            ...dual,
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
      const severidadSugerida = normalizarSeveridad(sevMatch ? sevMatch[1] : 'ALERTA');
      const causasProbables = lines.slice(0, 3);
      const puntosVerificar = lines.slice(3, 6).length ? lines.slice(3, 6) : ['Confirmar tendencia en el próximo ciclo de monitoreo.'];
      const recomendacion = lines[lines.length - 1] || cleaned.slice(0, 320);
      const dual = construirSalidaDual({
        especialista,
        severidadSugerida,
        causasProbables,
        puntosVerificar,
        recomendacion,
        indicadoresClave: [],
        parsed: null
      });
      return {
        especialista: especialista.id,
        especialistaNombre: especialista.nombre,
        severidadSugerida,
        tipoAvisoSugerido: sugerirTipoAvisoPorSeveridad(severidadSugerida),
        observacionFoto: '',
        analisisTecnico: [dual.resumenMandante.diagnosticoEjecutivo, causasProbables[0] || ''].filter(Boolean).join(' ').trim(),
        causasProbables,
        puntosVerificar,
        recomendacion,
        indicadoresClave: [],
        ...dual,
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
 * Genera resumen ejecutivo limpio orientado al mandante (cliente) listo para copiar o PDF.
 */
export function generarResumenMandante(equipo, diag = {}) {
  const identidad = CONFIG_PLANTA.identidad || {};
  const cliente = identidad.cliente || 'Mandante';
  const planta = identidad.planta || 'Planta';
  const eq = String(equipo || 'EQUIPO').toUpperCase();
  const sev = String(diag.severidadSugerida || 'ALERTA').toUpperCase();
  const conf = Number.isFinite(Number(diag.confianzaPct)) ? `${Math.round(Number(diag.confianzaPct))}%` : 'N/D';
  const rm = diag.resumenMandante || {};
  const norma = rm.normaRespaldo || NORMA_POR_ESPECIALISTA[diag.especialista] || 'ISO 13374';
  const diagnostico = rm.diagnosticoEjecutivo || (Array.isArray(diag.causasProbables) && diag.causasProbables[0]) || diag.recomendacion || 'En evaluación técnica.';
  const riesgo = rm.riesgoOperacional || defaultRiesgoPorSeveridad(sev);
  const accion = rm.accionRecomendada || diag.recomendacion || 'Mantener monitoreo y seguimiento.';
  const ventana = rm.ventanaIntervencion || defaultVentanaPorSeveridad(sev);
  const faltantes = Array.isArray(diag.datosFaltantes) && diag.datosFaltantes.length
    ? `DATOS PENDIENTES: ${diag.datosFaltantes.join(' · ')}`
    : '';

  return [
    `INFORME EJECUTIVO — ${cliente} (${planta})`,
    `EQUIPO: ${eq} | SEVERIDAD: ${sev} | CONFIANZA: ${conf} | NORMA: ${norma}`,
    `DIAGNÓSTICO: ${diagnostico}`,
    `RIESGO OPERACIONAL: ${riesgo}`,
    `ACCIÓN RECOMENDADA: ${accion}`,
    `VENTANA DE INTERVENCIÓN: ${ventana}`,
    faltantes
  ].filter(Boolean).join('\n');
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
