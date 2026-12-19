// ============================================================================
// js/pancha/router-chat.js — Respuesta rápida con herramientas para Pancha Chat
// ----------------------------------------------------------------------------
// Identifica la intención en lenguaje natural, ejecuta la herramienta de solo
// lectura en js/pancha/herramientas.js y devuelve una respuesta corta con
// cifras exactas, fecha y cita de fuente (sin inventar datos).
// ============================================================================

export const CONTEXTO_POR_MODULO = {
  'index.html': {
    nombre: 'Portal',
    saludo: 'Estoy viendo los KPIs del Portal. ¿Qué revisamos hoy?',
    sugerencias: ['¿Cuántos equipos están fuera de ciclo?', 'Resume los KPI del portal', '¿Qué hallazgos críticos hay?']
  },
  'ciclos.html': {
    nombre: 'Ciclos',
    saludo: 'Estoy en Control de Ciclos. Puedo ver atrasos, cumplimientos y cruces con SAP.',
    sugerencias: ['¿Cuántos equipos están fuera de ciclo?', '¿Qué equipos llevan más de 35 días sin medir?']
  },
  'control-sap.html': {
    nombre: 'Control SAP',
    saludo: 'Estoy en Control SAP. Puedo revisar órdenes sin CTEC y desfases con Ciclos.',
    sugerencias: ['¿Qué avisos SAP no tienen cierre CTEC?', 'Cruza Ciclos y SAP para MH2712']
  },
  'hallazgos.html': {
    nombre: 'Hallazgos',
    saludo: 'Estoy en Hallazgos. Puedo filtrar por severidad, área o equipo MH.',
    sugerencias: ['Muéstrame los hallazgos críticos abiertos', 'Hallazgos abiertos en AR52']
  },
  'sensores-dynamox.html': {
    nombre: 'Sensores Dynamox',
    saludo: 'Estoy en Sensores Dynamox. Puedo revisar gateways, baterías y tendencias de vibración.',
    sugerencias: ['Dame la tendencia de vibración de MH2712', 'Resume los KPI del portal']
  },
  'centro-operaciones.html': {
    nombre: 'Centro 360° MH',
    saludo: 'Estoy en el Centro 360°. Dime un equipo MH y te resumo todo.',
    sugerencias: ['¿Cómo va MH2712?', '¿Cómo salió el último aceite de MH2712?']
  },
  'analisis-aceite.html': {
    nombre: 'Análisis de Aceite',
    saludo: 'Estoy en Tribología y Aceite. Puedo consultar códigos ISO 4406 y alertas.',
    sugerencias: ['¿Cómo salió el último aceite de MH2712?', 'Código ISO 4406 reciente de MH3107']
  },
  'mediciones-tag.html': {
    nombre: 'Mediciones TAG',
    saludo: 'Estoy en Mediciones TAG. Puedo revisar tendencias y zonas ISO 20816.',
    sugerencias: ['¿Qué zona ISO 20816 tiene MH2712?', 'Tendencia vibratoria de MH3107']
  },
  'informes-om.html': {
    nombre: 'Informes OM',
    saludo: 'Estoy en Informes OM. Puedo cruzar órdenes con respaldos y ciclos.',
    sugerencias: ['Cruza Ciclos y SAP para MH2712', '¿Qué avisos SAP no tienen cierre CTEC?']
  }
};

export function obtenerContextoModulo(pathname = '') {
  const file = String(pathname || (typeof location !== 'undefined' ? location.pathname : '')).split('/').pop().toLowerCase() || 'index.html';
  return CONTEXTO_POR_MODULO[file] || CONTEXTO_POR_MODULO['index.html'];
}

export function detectarIntencionChat(texto = '') {
  const q = String(texto || '').toLowerCase();
  const mhMatch = String(texto || '').toUpperCase().match(/\bMH\d{3,6}[A-Z]?\b/);
  const mh = mhMatch ? mhMatch[0] : '';

  if (/fuera\s+de\s+ciclo|atrasad|vencid/.test(q)) {
    return { tool: 'equiposFueraDeCiclo', args: { dias: 28 }, estado: 'Consultando Ciclos…' };
  }
  if (/cruza|desfase/.test(q) && mh) {
    return { tool: 'cruzarCiclosSap', args: { mh }, estado: `Cruzando Ciclos y SAP para ${mh}…` };
  }
  if (/sap|ctec|aviso|orden/.test(q)) {
    return { tool: 'avisosSapSinCierre', args: { dias: 30 }, estado: 'Revisando SAP…' };
  }
  if (/hallazgo|alerta/.test(q)) {
    return { tool: 'hallazgosAbiertos', args: { filtro: mh || (q.includes('crít') || q.includes('crit') ? 'CRITICO' : '') }, estado: 'Consultando Hallazgos…' };
  }
  if (/vibrac|iso\s*20816|tendenc/.test(q) && mh) {
    return { tool: 'serieVibracion', args: { mh }, estado: `Revisando vibraciones de ${mh}…` };
  }
  if (/aceite|lubric|iso\s*4406/.test(q) && mh) {
    return { tool: 'serieAceite', args: { mh }, estado: `Revisando aceite de ${mh}…` };
  }
  if (/termog|delta\s*t|neta/.test(q) && mh) {
    return { tool: 'termografias', args: { mh }, estado: `Revisando termografías de ${mh}…` };
  }
  if (mh) {
    return { tool: 'estadoEquipo', args: { mh }, estado: `Consultando ${mh}…` };
  }
  if (/kpi|resumen|adherencia|cr[ií]tico/.test(q)) {
    return { tool: 'kpisPortal', args: {}, estado: 'Consultando KPIs del Portal…' };
  }
  return null;
}

export async function responderChatPancha(texto, ejecutor) {
  const intencion = detectarIntencionChat(texto);
  if (!intencion || !ejecutor) {
    return {
      ok: false,
      requiereAgente: true,
      texto: 'Puedo ayudarte mejor si me indicas un equipo (ej. MH2712) o el módulo (Ciclos, SAP, Hallazgos o KPIs).'
    };
  }

  const data = await ejecutor.ejecutar(intencion.tool, intencion.args);
  let respuesta = '';

  switch (intencion.tool) {
    case 'equiposFueraDeCiclo':
      respuesta = `Hoy hay **${data.totalFuera}** equipos MH fuera de ciclo (${data.diasLimite} días).`;
      if (data.top?.[0]) {
        respuesta += ` El más atrasado es **${data.top[0].mh}** (${data.top[0].diasSinMedir ?? 'S/D'} días).`;
      }
      break;
    case 'estadoEquipo':
      respuesta = data.encontrado
        ? `**${data.mh}** (${data.area || 'S/A'}) está en estado **${data.estadoCiclo}**. Última medición: ${data.ultimaMedicion || 'S/D'}${data.ultimaOm ? ` · OM ${data.ultimaOm}` : ''}.`
        : `No encontré **${data.mh}** en el resumen de equipos.`;
      break;
    case 'serieVibracion':
      respuesta = data.muestras > 0
        ? `**${data.mh}** marca **${data.ultimoValor} mm/s** (Zona ISO 20816 **${data.zonaIso20816}**) al ${data.ultimaFecha || 'S/D'}. Confianza: ${data.confianza} (${data.muestras} muestras).`
        : `No tengo mediciones de vibración suficientes para **${data.mh}**.`;
      break;
    case 'hallazgosAbiertos':
      respuesta = `Hay **${data.totalAbiertos}** hallazgos abiertos${data.filtro ? ` para filtro "${data.filtro}"` : ''}.`;
      break;
    case 'avisosSapSinCierre':
      respuesta = `Hay **${data.totalPendientes}** avisos/órdenes SAP sin cierre CTEC en los últimos ${data.ventanaDias} días.`;
      break;
    case 'kpisPortal':
      respuesta = `KPIs actuales: **${data.criticosActivos ?? 'S/D'}** críticos activos, **${data.hallazgosAbiertos ?? 'S/D'}** hallazgos abiertos.`;
      break;
    default:
      respuesta = `Consulta completada en **${data.fuente}**.`;
  }

  return {
    ok: true,
    estado: intencion.estado,
    tool: intencion.tool,
    fuente: data.fuente || '',
    texto: respuesta,
    data
  };
}
