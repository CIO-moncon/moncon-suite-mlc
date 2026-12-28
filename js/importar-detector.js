// ============================================================================
// js/importar-detector.js — Reconoce qué tipo de Excel es cada archivo
// ----------------------------------------------------------------------------
// Módulo puro (sin DOM ni Firebase). Recibe las primeras filas de cada hoja y
// puntúa cada módulo según sus encabezados reales. Lo usa importar.html para
// mandar cada archivo al módulo que corresponde, donde se importa con su
// propia lógica (nuevos completos, existentes solo campos cambiados, deshacer).
// ============================================================================

export const MODULOS_IMPORTACION = {
  ciclos: { etiqueta: 'Ciclos', pagina: 'ciclos.html', input: 'excelFileInput' },
  sap: { etiqueta: 'Control SAP', pagina: 'control-sap.html', input: 'sapFileInput' },
  aceite: { etiqueta: 'Análisis de aceite', pagina: 'analisis-aceite.html', input: 'oilImportFile' },
  dynamox: { etiqueta: 'Sensores Dynamox', pagina: 'sensores-dynamox.html', input: 'dynamoxFileInput' },
  hallazgos: { etiqueta: 'Hallazgos', pagina: 'hallazgos.html', input: 'importFileInput' },
  mediciones: { etiqueta: 'Mediciones TAG', pagina: 'mediciones-tag.html', input: 'mtImportCsv' }
};

export function normalizarCelda(v) {
  return String(v == null ? '' : v)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

// Encabezados de la planilla semanal de Ciclos, comparados por token normalizado
// (sin tildes, mayúsculas, espacios, NBSP ni puntos): "FECHA EJECUCIÓN",
// "Fecha Ejecucion", "O.M." y la tilde NFD de macOS valen igual.
export const CICLOS_ALIAS = {
  equipo: ['equipo', 'tagequipo', 'codigoequipo', 'equipomh', 'codigomh', 'mh', 'tagmh', 'equipos', 'equipoid', 'equipotag', 'nombreequipo'],
  om: ['om', 'nroom', 'numeroom', 'nom', 'ordenom', 'omsap', 'ordensap', 'numeroorden', 'nroorden', 'norden', 'ordenmantencion', 'ordendetrabajo', 'ot', 'nroot'],
  actividad: ['actividad', 'puntomedicion', 'punto'],
  area: ['area'],
  turno: ['turno'],
  tipo: ['tipo', 'tipomedicion', 'tipoom'],
  realizado: ['realizado', 'realizada', 'ejecutado', 'ejecutada'],
  motivo: ['motivonorealizado', 'motivonoejecutado', 'motivo'],
  fechaProg: ['fechaprogr', 'fechaprogramada', 'fechaprog', 'fechaprogramacion', 'fprogr'],
  fechaEjec: ['fechaejecucion', 'fechaejec', 'fechaejecutada', 'fecharealizacion', 'fejec']
};

/**
 * Índices de columna de una fila de encabezado de Ciclos ({ equipo: 0, om: 1, ... })
 * o null si la fila no tiene Equipo y OM.
 */
export function indiceColumnasCiclos(row) {
  if (!Array.isArray(row)) return null;
  const toks = row.map(normalizarCelda);
  const idx = {};
  Object.entries(CICLOS_ALIAS).forEach(([campo, alias]) => {
    for (const a of alias) {
      const i = toks.indexOf(a);
      if (i !== -1) { idx[campo] = i; break; }
    }
  });
  return idx.equipo !== undefined && idx.om !== undefined ? idx : null;
}

const SAP_ALIAS = {
  aviso: ['aviso', 'notification', 'numeroaviso', 'naviso', 'nroaviso', 'avisosap', 'qmnum'],
  orden: ['orden', 'order', 'numeroorden', 'norden', 'nroorden', 'workorder', 'aufnr', 'ordensap'],
  texto: ['textobreve', 'shorttext', 'ktext', 'textodemensaje', 'denominaciondeobjetotecnico'],
  status: ['statussistema', 'statusdelsistema', 'estatussistema', 'statususuario', 'sttxt', 'status', 'estadodesistema', 'estadosistema', 'estadodelsistema'],
  // Columnas propias del export de órdenes SAP (IW38/IW39 en español)
  clase: ['clasedeorden', 'claseorden', 'ordertype', 'auart'],
  fechas: ['fechadeinicioextrema', 'fechainicioextrema', 'fechafinextrema', 'fechadefinextrema', 'iniciextremo', 'gstrp'],
  ubicacion: ['ubicaciontecnica', 'functionallocation', 'tplnr'],
  adjuntos: ['cantadj', 'cantidadadjuntos', 'adjuntos']
};
const DYN_ALIAS = {
  sensor: ['serial', 'serialnumber', 'serie', 'seriesensor', 'idsensor', 'dynalogger', 'dynaloggerserial', 'sensorserial', 'sensorid', 'codigosensor', 'mac', 'deviceid', 'sensor'],
  gateway: ['gateway', 'gatewayname', 'gatewayid', 'lastgateway', 'ultimogateway', 'gatewayasociado', 'gw', 'antena'],
  bateria: ['battery', 'batterylevel', 'batterypercent', 'bateria', 'nivelbateria', 'batterypercentage'],
  sync: ['lastsync', 'lastsynchronization', 'lastcollection', 'lastreading', 'lastcommunication', 'lastseen', 'ultimasincronizacion', 'ultimadescarga', 'ultimarecoleccion', 'fechaultimadescarga', 'fechadescarga', 'syncdate', 'sincronizacion'],
  spot: ['spot', 'spotname', 'point', 'pointname', 'puntomedicion', 'measuringpoint']
};
const HALLAZGOS_COLS = ['area', 'equipo', 'componente', 'tecnica', 'origen', 'severidad', 'avisosap', 'fechadeteccion', 'frecuenciadias', 'proximoseguimiento', 'descripcion', 'accionrecomendada', 'estado', 'fecharesuelto', 'notacierre'];

const RE_HOJA_SEMANA = /^(?:(?:sem(?:ana)?\.?|pms|s)\s*)?\d{1,2}(?:-\d{4})?$/i;

function tieneAlguno(set, lista) {
  return lista.some((a) => set.has(a));
}

/**
 * Resume las hojas, filas estimadas y primeros encabezados legibles de un libro
 * para diagnosticar archivos que no coinciden con ningún módulo.
 * @param {{ sheetNames?: string[], sheets?: Record<string, any[][]>, sheetRowCounts?: Record<string, number> }} libro
 * @returns {{ totalFilasEstimadas: number, hojas: Array<{ nombre: string, filas: number, encabezados: string[] }> }}
 */
export function resumirContenidoLibro(libro = {}) {
  const sheetNames = Array.isArray(libro.sheetNames) ? libro.sheetNames : Object.keys(libro.sheets || {});
  const sheets = libro.sheets || {};
  const counts = libro.sheetRowCounts || {};
  const hojas = [];
  let totalFilasEstimadas = 0;

  sheetNames.forEach((nombre) => {
    const rows = Array.isArray(sheets[nombre]) ? sheets[nombre] : [];
    let encabezados = [];
    for (let i = 0; i < Math.min(rows.length, 25); i++) {
      const r = Array.isArray(rows[i]) ? rows[i] : [];
      const textos = r
        .map((c) => String(c == null ? '' : c).trim())
        .filter((t) => t && !/^-?\d+(?:[.,]\d+)?$/.test(t));
      if (textos.length >= 2) {
        encabezados = textos.slice(0, 6);
        break;
      }
    }
    const filasReal = Number.isFinite(counts[nombre]) ? Number(counts[nombre]) : Math.max(0, rows.length - 1);
    if (rows.length > 0 || filasReal > 0) {
      totalFilasEstimadas += Math.max(0, filasReal);
      hojas.push({ nombre, filas: Math.max(0, filasReal), encabezados });
    }
  });

  return { totalFilasEstimadas, hojas };
}

/**
 * @param {{ sheetNames: string[], sheets: Record<string, any[][]> }} libro primeras filas de cada hoja
 * @returns {{ modulo: string|null, confianza: 'alta'|'media'|'baja', puntajes: Record<string, number>, motivo: string }}
 */
export function detectarTipoExcel(libro = {}) {
  const sheetNames = Array.isArray(libro.sheetNames) ? libro.sheetNames : Object.keys(libro.sheets || {});
  const sheets = libro.sheets || {};
  const p = { ciclos: 0, sap: 0, aceite: 0, dynamox: 0, hallazgos: 0, mediciones: 0 };
  const motivo = {};
  const nota = (m, t) => { if (!motivo[m]) motivo[m] = t; };

  // Nombres de hoja (numéricas "50", o "SEM 50", "Semana 50", "PMS50", "PMS50-2026", "S50")
  const hojasSemana = sheetNames.filter((n) => RE_HOJA_SEMANA.test(String(n).trim())).length;
  if (hojasSemana >= 2) { p.ciclos += 3; nota('ciclos', `${hojasSemana} hojas por semana`); }
  if (sheetNames.some((n) => /equipos\s*criticos|consolidado|export sap/i.test(String(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '')))) p.ciclos += 2;

  let mejorFilaHallazgos = 0;
  sheetNames.forEach((name) => {
    const rows = (sheets[name] || []).slice(0, 80);
    rows.forEach((row) => {
      if (!Array.isArray(row)) return;
      const crudas = row.map((c) => String(c == null ? '' : c).trim());
      const toks = new Set(crudas.map(normalizarCelda).filter(Boolean));
      if (!toks.size) return;

      // Ciclos: encabezado con Equipo y OM (sin importar mayúsculas, tildes ni espacios)
      if (indiceColumnasCiclos(row)) { p.ciclos += 6; nota('ciclos', 'columnas Equipo y OM'); }

      // Aceite: "FECHA MUESTRA", "FECHA DE MUESTREO", "FECHA TOMA" y parámetros de laboratorio
      if ([...toks].some((t) => /fechademuestra|fechamuestra|fechademuestreo|fechamuestreo|fechatoma/.test(t))) {
        p.aceite += 6;
        nota('aceite', 'columna Fecha muestra');
      }
      if (tieneAlguno(toks, [
        'viscosidad', 'viscosidad40', 'viscosidad100', 'iso4406', 'codigoiso', 'tan',
        'pqindex', 'pq', 'ferrocheck', 'fierro', 'silicio',
        'muestran', 'horometrocomponente', 'horasdelaceite',
        'desgasteppm', 'contaminacionppm', 'aditivosppm', 'fierrofe', 'siliciosi'
      ])) p.aceite += 1;

      // Mediciones TAG: columnas de vibración mm/s, Motor/Reductor y elemento
      const mms = crudas.filter((c) => /mm\s*\/\s*s/i.test(c)).length;
      if (mms) {
        p.mediciones += Math.min(6, 2 + mms);
        nota('mediciones', 'columnas mm/s');
        if ([...toks].some((t) => /temperatura|celsius|celcius|cf$/.test(t))) p.mediciones += 1;
      }
      if (toks.has('valorglobalmms') || (toks.has('componente') && toks.has('punto'))) {
        p.mediciones += 2;
        nota('mediciones', 'columnas Componente, Punto o Valor Global mm/s');
      }
      if (toks.has('elemento')) p.mediciones += 1;

      // Hallazgos: columnas de la plantilla
      const hits = HALLAZGOS_COLS.filter((c) => toks.has(c)).length;
      if (hits > mejorFilaHallazgos) mejorFilaHallazgos = hits;

      // SAP
      let sap = 0;
      if (tieneAlguno(toks, SAP_ALIAS.aviso)) sap += 3;
      if (tieneAlguno(toks, SAP_ALIAS.orden)) sap += 2;
      if (tieneAlguno(toks, SAP_ALIAS.texto)) sap += 2;
      if (tieneAlguno(toks, SAP_ALIAS.status)) sap += 1;
      if (tieneAlguno(toks, SAP_ALIAS.clase)) sap += 2;
      if (tieneAlguno(toks, SAP_ALIAS.fechas)) sap += 2;
      if (tieneAlguno(toks, SAP_ALIAS.ubicacion)) sap += 1;
      if (tieneAlguno(toks, SAP_ALIAS.adjuntos)) sap += 1;
      if (crudas.some((c) => /\b(CTEC|LIB\.?|NOTI|CERR|PTBO)\b/.test(c))) sap += 1;
      if (sap > p.sap) { p.sap = sap; if (sap >= 3) nota('sap', 'columnas de aviso u orden SAP'); }

      // Dynamox
      let dyn = 0;
      if (tieneAlguno(toks, DYN_ALIAS.gateway)) dyn += 3;
      if (tieneAlguno(toks, DYN_ALIAS.bateria)) dyn += 3;
      if (tieneAlguno(toks, DYN_ALIAS.sync)) dyn += 2;
      if (tieneAlguno(toks, DYN_ALIAS.sensor)) dyn += 1;
      if (tieneAlguno(toks, DYN_ALIAS.spot)) dyn += 1;
      if (dyn > p.dynamox) { p.dynamox = dyn; if (dyn >= 3) nota('dynamox', 'columnas de sensor, gateway o batería'); }
    });
  });
  if (mejorFilaHallazgos >= 4) {
    p.hallazgos = mejorFilaHallazgos + (mejorFilaHallazgos >= 6 ? 3 : 0);
    nota('hallazgos', `${mejorFilaHallazgos} columnas de la plantilla de hallazgos`);
  }

  const orden = Object.entries(p).sort((a, b) => b[1] - a[1]);
  const [primero, segundo] = orden;
  if (!primero || primero[1] < 5) {
    return { modulo: null, confianza: 'baja', puntajes: p, motivo: 'No se reconocen las columnas de ningún módulo' };
  }
  const confianza = primero[1] >= Math.max(8, segundo[1] * 2) ? 'alta' : primero[1] > segundo[1] ? 'media' : 'baja';
  return { modulo: primero[0], confianza, puntajes: p, motivo: motivo[primero[0]] || '' };
}
