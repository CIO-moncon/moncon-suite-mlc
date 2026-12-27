// ============================================================================
// js/diagnostico-espectral.js — Diagnóstico numérico sobre un espectro FFT
// ----------------------------------------------------------------------------
// Port a JavaScript (simplificado, un canal) de la lógica de diagnóstico de
// LGDiMaggio/predictive-maintenance-mcp (MIT, commit f93f8d8, 2026-12-25):
//   src/diagnostics/bearing_evidence.py  → evaluarRodamiento (OS-CFAR, armónicos,
//                                          bandas laterales, regla "any line")
//   src/diagnostics/speed_check.py       → verificarVelocidad (1X real + 2X/3X)
//   src/diagnostics/shaft_fault_evidence.py → patronesEje (1X dominante,
//                                          armónicos ≥ 1X, medios órdenes)
// Copyright (c) Luigi Gianpio Di Maggio. Licencia MIT (ver js/vendor/predictive-maintenance-mcp.LICENSE).
// Sin servidor, sin LLM: todo corre en el navegador. Funciones puras.
// ============================================================================

// --- Constantes del original (bearing_evidence.py) ---------------------------
const PFA_CHEQUEO = 0.01;          // presupuesto de falsa alarma de un chequeo
const PFA_CORROBORACION = 0.01;    // de cada línea corroborante
const MIN_BINS_BUSQUEDA = 3;
const MIN_BINS_REFERENCIA = 16;
const FRACCION_REFERENCIA = 0.3;
const MIN_REF_POR_LADO = 40;
const BINS_GUARDA = 2;
const BIN_REF_MAS_BAJO = 3;
const MIN_BINS_VENTANA_ANGOSTA = 3;
const FRACCION_VENTANA_ANGOSTA = 0.01;
// speed_check.py
const ARMONICOS_CONFIRMAN = [2, 3];
const SEMIANCHO_ARMONICO_PCT = 0.5;
// shaft_fault_evidence.py
const ARMONICOS_DESALINEACION = [2, 3, 4];
const MEDIOS_ORDENES_SOLTURA = [0.5, 1.5, 2.5];
const CUOTA_DOMINANTE = 0.5;

// --- Lectura de un espectro exportado (CSV/TSV/texto pegado) -----------------
/**
 * Acepta dos columnas numéricas (frecuencia, amplitud), con o sin encabezado,
 * separadas por coma, punto y coma o tabulación; decimales con punto o coma.
 * Si la frecuencia viene en CPM (máximo > 3× el esperado), se puede indicar unidad.
 */
export function columnasEspectro(texto) {
  const primera = String(texto || '').replace(/^\uFEFF/, '').split(/\r?\n/).find((l) => l.trim()) || '';
  const sep = separador(primera);
  const celdas = dividir(primera, sep).map((c) => c.replace(/^"|"$/g, '').trim());
  const esEncabezado = celdas.some((c) => c && !Number.isFinite(Number(c.replace(',', '.'))));
  return {
    encabezado: esEncabezado ? celdas : null,
    unidad: esEncabezado && /cpm/i.test(celdas[0] || '') ? 'cpm' : 'hz',
    ejes: esEncabezado ? celdas.slice(1).map((n, i) => ({ indice: i + 1, nombre: n || `Columna ${i + 2}` })) : [{ indice: 1, nombre: 'Amplitud' }]
  };
}

function separador(l) {
  if (l.includes('\t')) return '\t';
  if (l.includes(';')) return ';';
  if (l.includes(',')) return ',';
  return /\s+/;
}
function dividir(l, sep) { return l.trim().split(sep); }

/**
 * Lee un espectro exportado: primera columna frecuencia, otra columna amplitud
 * (Dynamox: "Frequency (CPM)","Horizontal","Axial","Vertical"; cada eje puede
 * venir con celdas vacías porque usa su propia grilla). CPM se detecta por el
 * encabezado. Acepta coma, punto y coma o tabulación; decimal con punto, o con
 * coma cuando el separador no es coma.
 */
export function leerEspectro(texto, { unidadFrecuencia = null, columna = 1 } = {}) {
  const limpio = String(texto || '').replace(/^\uFEFF/, '').replace(/\r/g, '');
  const info = columnasEspectro(limpio);
  const unidad = unidadFrecuencia || info.unidad;
  const filas = limpio.split('\n').filter((l) => l.trim());
  const sep = separador(filas[0] || '');
  const f = [];
  const a = [];
  for (const linea of filas) {
    const partes = dividir(linea, sep).map((c) => c.replace(/^"|"$/g, '').trim());
    if (partes.length <= columna || partes[columna] === '') continue;
    const dec = (c) => Number(sep === ',' ? c : c.replace(',', '.'));
    const x = dec(partes[0]);
    const y = dec(partes[columna]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    f.push(unidad === 'cpm' ? x / 60 : x);
    a.push(Math.abs(y));
  }
  if (f.length < 8) throw new Error('El archivo no trae al menos 8 filas de frecuencia y amplitud en esa columna.');
  const orden = f.map((_, i) => i).sort((i, j) => f[i] - f[j]);
  const res = remuestrearUniforme(orden.map((i) => f[i]), orden.map((i) => a[i]));
  return { ...res, unidadOrigen: unidad, eje: info.ejes.find((e) => e.indice === columna)?.nombre || null };
}

/** El OS-CFAR supone bins uniformes: si el export no lo es, se interpola. */
function remuestrearUniforme(freqs, mags) {
  const n = freqs.length;
  const df = (freqs[n - 1] - freqs[0]) / (n - 1);
  let uniforme = df > 0;
  for (let i = 1; i < n && uniforme; i++) if (Math.abs(freqs[i] - freqs[i - 1] - df) > df * 0.02) uniforme = false;
  if (uniforme) return { freqs, mags, df };
  if (!(df > 0)) throw new Error('Las frecuencias no avanzan.');
  const F = [];
  const M = [];
  let j = 0;
  for (let k = 0; k < n; k++) {
    const x = freqs[0] + k * df;
    while (j < n - 2 && freqs[j + 1] < x) j++;
    const t = (x - freqs[j]) / ((freqs[j + 1] - freqs[j]) || 1);
    F.push(x);
    M.push(mags[j] + Math.max(0, Math.min(1, t)) * (mags[j + 1] - mags[j]));
  }
  return { freqs: F, mags: M, df, remuestreado: true };
}

// --- OS-CFAR (bearing_evidence.py: os_cfar_false_alarm_probability/threshold)
export function osCfarProbabilidad(umbral, nRef, rango) {
  let log = 0;
  for (let i = 0; i < rango; i++) log += Math.log((nRef - i) / (nRef - i + umbral));
  return Math.exp(log);
}

const cacheUmbral = new Map();
export function osCfarUmbral(nRef, rango, nBusqueda, probabilidad) {
  const clave = `${nRef}|${rango}|${nBusqueda}|${probabilidad}`;
  if (cacheUmbral.has(clave)) return cacheUmbral.get(clave);
  const objetivo = Math.log(probabilidad / nBusqueda);
  const exceso = (t) => Math.log(osCfarProbabilidad(t, nRef, rango)) - objetivo;
  let lo = 0;
  let hi = 1;
  while (exceso(hi) > 0) hi *= 2;
  for (let k = 0; k < 200 && hi - lo > 1e-12 * Math.max(1, hi); k++) {
    const mid = (lo + hi) / 2;
    if (exceso(mid) > 0) lo = mid; else hi = mid;
  }
  const t = (lo + hi) / 2;
  cacheUmbral.set(clave, t);
  return t;
}

function kEsimo(arr, k) { return [...arr].sort((x, y) => x - y)[k]; }
function primeroMayorIgual(freqs, x) { let i = 0; while (i < freqs.length && freqs[i] < x) i++; return i; }
function binsHasta(freqs, x) { let i = 0; while (i < freqs.length && freqs[i] <= x) i++; return i; }

/** _measure: ventana, referencia y bin más fuerte de una línea. */
export function medirLinea(esp, centro, semiancho, usableHz = null) {
  const { freqs, mags, df } = esp;
  const base = { esperadoHz: centro, semianchoHz: semiancho };
  if (centro - semiancho > freqs[freqs.length - 1]) return { ...base, testeable: false, motivo: 'sobre_rango' };
  if (usableHz != null && centro + semiancho > usableHz) return { ...base, testeable: false, motivo: 'fuera_banda_util' };
  const ventana = [];
  for (let i = 0; i < freqs.length; i++) if (Math.abs(freqs[i] - centro) <= semiancho) ventana.push(i);
  if (ventana.length < MIN_BINS_BUSQUEDA) return { ...base, testeable: false, motivo: 'ventana_angosta' };
  const lo = ventana[0];
  const hi = ventana[ventana.length - 1];
  const lado = Math.max(Math.ceil(FRACCION_REFERENCIA * centro / df), MIN_REF_POR_LADO);
  const minimo = primeroMayorIgual(freqs, BIN_REF_MAS_BAJO * df * (1 - 1e-9));
  const abajo = mags.slice(Math.max(lo - BINS_GUARDA - lado, minimo), Math.max(lo - BINS_GUARDA, minimo));
  const alcance = Math.min(hi + BINS_GUARDA + 1 + lado, freqs.length);
  const fin = usableHz == null ? alcance : Math.min(alcance, binsHasta(freqs, usableHz));
  const arriba = mags.slice(hi + BINS_GUARDA + 1, fin);
  const ref = abajo.concat(arriba).map((x) => x * x);
  const rango = Math.floor((ref.length + 1) / 2);
  const piso = ref.length ? kEsimo(ref, rango - 1) : 0;
  if (ref.length < MIN_BINS_REFERENCIA || !(piso > 0)) return { ...base, testeable: false, motivo: 'piso_no_estimable' };
  let pico = lo;
  for (const i of ventana) if (mags[i] > mags[pico]) pico = i;
  const maxLocal = lo < pico && pico < hi && mags[pico] > mags[pico - 1] && mags[pico] > mags[pico + 1];
  return {
    ...base, testeable: true, motivo: null,
    picoHz: freqs[pico], amplitud: mags[pico], razon: (mags[pico] ** 2) / piso,
    maxLocal, binsBusqueda: ventana.length, binsReferencia: ref.length, rangoReferencia: rango
  };
}

/** _decide: aplica el umbral OS-CFAR para la probabilidad dada. */
export function decidirLinea(m, probabilidad) {
  if (!m.testeable || probabilidad == null) return { ...m, significativa: false };
  const umbral = osCfarUmbral(m.binsReferencia, m.rangoReferencia, m.binsBusqueda, probabilidad);
  return {
    ...m,
    nivelDb: 10 * Math.log10(Math.max(m.razon, 1e-30)),
    umbralDb: 10 * Math.log10(umbral),
    significativa: m.maxLocal && m.razon > umbral
  };
}

const semianchoAngosto = (c, df) => Math.max(MIN_BINS_VENTANA_ANGOSTA * df, FRACCION_VENTANA_ANGOSTA * c);
function enOrdenDeEje(hz, ejeHz, df) {
  if (!ejeHz) return false;
  const orden = Math.max(1, Math.round(hz / ejeHz));
  return Math.abs(hz - orden * ejeHz) <= semianchoAngosto(orden * ejeHz, df);
}

const HIPOTESIS = {
  bpfo: { tipo: 'pista_externa', nombre: 'Pista externa (BPFO)' },
  bpfi: { tipo: 'pista_interna', nombre: 'Pista interna (BPFI)' },
  bsf: { tipo: 'elemento', nombre: 'Elemento rodante (BSF)' },
  ftf: { tipo: 'jaula', nombre: 'Jaula (FTF)' }
};

/** _family: armónicos, bandas laterales (BPFI ± 1X, BSF ± FTF) y subarmónico BSF/2. */
function familia(tipo, detectadoHz, ejeHz, jaulaHz, nArm) {
  const out = [];
  for (let h = 2; h <= nArm + 1; h++) out.push({ clase: 'armónico', h, centro: h * detectadoHz });
  const mod = tipo === 'pista_interna' ? ejeHz : tipo === 'elemento' ? jaulaHz : null;
  if (mod) for (const s of [-1, 1]) if (detectadoHz + s * mod > 0) out.push({ clase: 'banda lateral', h: null, centro: detectadoHz + s * mod });
  if (tipo === 'elemento') out.push({ clase: 'subarmónico', h: null, centro: detectadoHz / 2 });
  return out;
}

/**
 * evaluate_hypotheses (regla "any_line"): una falla queda "respaldada" cuando su
 * línea fundamental supera el piso local (OS-CFAR) y al menos una línea de su
 * familia (armónico o banda lateral) también, sin caer en un orden de eje ni
 * compartirse con otra hipótesis.
 * @param esp { freqs, mags, df } — idealmente espectro de ENVOLVENTE
 * @param frec { bpfo, bpfi, bsf, ftf } en Hz; ejeHz = RPM/60
 */
export function evaluarRodamiento(esp, frec, { ejeHz = null, armonicos = 3, tolPct = 5, bandaEnvolventeHz = null } = {}) {
  const usable = bandaEnvolventeHz ? 0.9 * bandaEnvolventeHz : null;
  const hips = Object.entries(HIPOTESIS).filter(([k]) => Number(frec?.[k]) > 0).map(([k, v]) => ({ clave: k, ...v, hz: Number(frec[k]) }));
  const medidas = hips.map((h) => medirLinea(esp, h.hz, h.hz * tolPct / 100, usable));
  const testeadas = medidas.filter((m) => m.testeable).length;
  const cuota = testeadas ? PFA_CHEQUEO / testeadas : null;
  const lineas = medidas.map((m) => decidirLinea(m, cuota));
  const jaulaHz = Number(frec?.ftf) > 0 ? Number(frec.ftf) : null;
  const familias = new Map();
  hips.forEach((h, n) => {
    if (!lineas[n].significativa) return;
    familias.set(n, familia(h.tipo, lineas[n].picoHz, ejeHz, jaulaHz, armonicos).map((mi) => ({
      ...decidirLinea(medirLinea(esp, mi.centro, semianchoAngosto(mi.centro, esp.df), usable), PFA_CORROBORACION), clase: mi.clase, h: mi.h
    })));
  });
  const ventanas = (n) => [[lineas[n].esperadoHz, lineas[n].semianchoHz], ...familias.get(n).map((m) => [m.esperadoHz, m.semianchoHz])];
  const compartida = (n, hz) => [...familias.keys()].filter((o) => o !== n && ventanas(o).some(([c, w]) => Math.abs(hz - c) <= w)).map((o) => hips[o].nombre);
  const chequeos = hips.map((h, n) => {
    const l = lineas[n];
    const corro = (familias.get(n) || []).map((m) => {
      let excluida = null;
      if (m.significativa) {
        if (enOrdenDeEje(m.picoHz, ejeHz, esp.df)) excluida = 'orden_de_eje';
        else if (compartida(n, m.picoHz).length) excluida = 'compartida';
      }
      return { clase: m.clase, h: m.h, esperadoHz: r3(m.esperadoHz), picoHz: r3(m.picoHz), significativa: !!m.significativa, cuenta: !!m.significativa && !excluida, excluida };
    });
    const conCorro = corro.some((c) => c.cuenta);
    const comp = l.significativa ? compartida(n, l.picoHz) : [];
    let estado;
    if (!l.testeable) estado = 'no_testeable';
    else if (!l.significativa) estado = 'ausente';
    else if (enOrdenDeEje(l.picoHz, ejeHz, esp.df)) estado = 'sin_confirmar_orden_eje';
    else if (comp.length) estado = 'compartida';
    else if (conCorro) estado = 'respaldada';
    else estado = 'sin_confirmar';
    return { clave: h.clave, falla: h.nombre, tipo: h.tipo, estado, esperadoHz: r3(h.hz), picoHz: r3(l.picoHz), amplitud: l.amplitud ?? null, nivelDb: r2(l.nivelDb), umbralDb: r2(l.umbralDb), motivo: l.motivo || null, corroboracion: corro, compartidaCon: comp };
  });
  // _hold_back_lone_cage: jaula sola + línea BSF significativa ⇒ no se respalda
  const resp = chequeos.filter((c) => c.estado === 'respaldada');
  if (resp.length === 1 && resp[0].tipo === 'jaula' && hips.some((h, n) => h.tipo === 'elemento' && lineas[n].significativa)) resp[0].estado = 'sin_confirmar_por_bsf';
  const candidatos = chequeos.filter((c) => c.estado === 'respaldada').sort((a, b) => b.nivelDb - a.nivelDb);
  const debiles = chequeos.filter((c) => c.estado.startsWith('sin_confirmar') || c.estado === 'compartida');
  const resultado = candidatos.length === 1 ? 'indicada' : candidatos.length > 1 ? 'varias' : (debiles.length || !testeadas) ? 'inconclusa' : 'sin_indicacion';
  return { resultado, candidatos, chequeos, texto: textoRodamiento(resultado, candidatos, debiles, ejeHz) };
}

function textoRodamiento(resultado, cands, debiles, ejeHz) {
  if (resultado === 'indicada') return `Evidencia de falla en ${cands[0].falla.toLowerCase()}: la línea a ${cands[0].picoHz} Hz supera el piso de ruido y la acompaña su familia (armónicos o bandas laterales).`;
  if (resultado === 'varias') return `Hay evidencia de más de un tipo: ${cands.map((c) => c.falla).join(', ')}. Revisar con espectro de envolvente y cascada.`;
  if (resultado === 'inconclusa') {
    if (!debiles.length) return 'No se pudo testear ninguna frecuencia (fuera de rango o sin piso de ruido estimable).';
    return `Hay líneas en ${debiles.map((c) => c.falla).join(', ')} pero sin corroboración suficiente${ejeHz ? '' : ' (sin RPM no se prueban bandas laterales)'}. Repetir con envolvente o más resolución.`;
  }
  return 'Sin indicación de falla de rodamiento en este espectro.';
}

/**
 * check_declared_speed sobre un espectro: busca una única línea cerca de la RPM
 * declarada (±tolPct) y la confirma si 2X o 3X también son significativas.
 */
export function verificarVelocidad(esp, rpmDeclarada, { tolPct = 5 } = {}) {
  const declHz = Number(rpmDeclarada) / 60;
  const resolucionPct = (100 * esp.df) / declHz;
  const base = { estado: 'no_observada', rpmDeclarada: Number(rpmDeclarada), rpmEstimada: null, desviacionPct: null, resolucionPct: r2(resolucionPct), armonicos: [] };
  if (!(declHz > 0)) return { ...base, texto: 'Sin RPM declarada.' };
  const lo = declHz * (1 - tolPct / 100);
  const hi = declHz * (1 + tolPct / 100);
  const { freqs, mags } = esp;
  const maximos = [];
  for (let i = 1; i < freqs.length - 1; i++) if (freqs[i] >= lo && freqs[i] <= hi && mags[i] > mags[i - 1] && mags[i] > mags[i + 1]) maximos.push(i);
  const sig = maximos.map((i) => decidirLinea(medirLinea(esp, freqs[i], Math.max(MIN_BINS_BUSQUEDA * esp.df, 0.005 * freqs[i])), PFA_CORROBORACION)).filter((m) => m.significativa);
  const unicos = sig.filter((m, k) => sig.findIndex((o) => Math.abs(o.picoHz - m.picoHz) < 2 * esp.df) === k);
  if (!unicos.length) return { ...base, texto: `No aparece una línea clara a ±${tolPct}% de la RPM declarada.` };
  if (unicos.length > 1) return { ...base, estado: 'ambigua', texto: `Hay ${unicos.length} líneas a ±${tolPct}% de la RPM declarada; no se puede elegir el 1X.` };
  const lineaHz = unicos[0].picoHz;
  const arm = ARMONICOS_CONFIRMAN.filter((h) => {
    const c = h * lineaHz;
    const m = decidirLinea(medirLinea(esp, c, Math.max(MIN_BINS_BUSQUEDA * esp.df, SEMIANCHO_ARMONICO_PCT / 100 * c)), PFA_CORROBORACION);
    return m.testeable && m.significativa;
  });
  const rpm = Math.round(lineaHz * 60);
  if (!arm.length) return { ...base, estado: 'sin_confirmar', texto: `Hay una línea a ${rpm} RPM, pero sin 2X ni 3X que la confirmen como giro.` };
  const desv = (100 * (lineaHz - declHz)) / declHz;
  const res = (100 * esp.df) / lineaHz;
  const consistente = Math.abs(desv) <= res;
  return {
    ...base, estado: consistente ? 'consistente' : 'desviada', rpmEstimada: rpm, desviacionPct: r2(desv), resolucionPct: r2(res), armonicos: arm,
    texto: consistente ? `Giro real ≈ ${rpm} RPM, consistente con la RPM declarada.` : `Giro real ≈ ${rpm} RPM (${desv > 0 ? '+' : ''}${r2(desv)}% vs declarada). Recalcular frecuencias de falla con esta velocidad.`
  };
}

/**
 * Patrones de eje de un canal (shaft_fault_evidence.py, simplificado):
 * - Desbalance: 1X lleva > 50 % de la potencia del espectro (10 Hz a fmax).
 * - Desalineación: 2X, 3X o 4X con amplitud ≥ 1X (radial), o axial alto.
 * - Soltura: líneas en 0.5X, 1.5X o 2.5X sobre el piso.
 * Como en el original, son observaciones compatibles, no un diagnóstico validado.
 */
export function patronesEje(esp, ejeHz, { direccion = '' } = {}) {
  if (!(ejeHz > 0)) return [];
  // Con menos de 8 bins por orden no se separan 0.5X/1X/2X (equipos lentos con poca resolución)
  if (ejeHz / esp.df < 8) return [{ patron: 'Resolución insuficiente', compatible: false, detalle: `1X = ${r2(ejeHz)} Hz con resolución de ${r2(esp.df)} Hz; se necesita una colecta más larga.` }];
  const linea = (orden) => decidirLinea(medirLinea(esp, orden * ejeHz, semianchoAngosto(orden * ejeHz, esp.df)), PFA_CORROBORACION);
  const uno = linea(1);
  const out = [];
  if (uno.testeable) {
    const desde = Math.max(10, esp.freqs[0]);
    let total = 0;
    let en1x = 0;
    const w = semianchoAngosto(ejeHz, esp.df) + esp.df;
    esp.freqs.forEach((f, i) => {
      if (f < desde) return;
      const p = esp.mags[i] ** 2;
      total += p;
      if (Math.abs(f - ejeHz) <= w) en1x += p;
    });
    const cuota = total > 0 ? en1x / total : 0;
    if (uno.significativa && cuota > CUOTA_DOMINANTE) {
      out.push({ patron: 'Desbalance', compatible: true, detalle: `1X concentra ${Math.round(cuota * 100)}% de la energía del espectro.`, axialOjo: /ax/i.test(direccion) });
    }
    const arm = ARMONICOS_DESALINEACION.map((o) => ({ o, l: linea(o) })).filter(({ l }) => l.significativa && (!uno.significativa || l.amplitud >= uno.amplitud));
    if (arm.length) out.push({ patron: 'Desalineación', compatible: true, detalle: arm.map(({ o, l }) => uno.significativa ? `${o}X = ${r2(l.amplitud / uno.amplitud)}× el 1X` : `${o}X sobre el piso sin 1X`).join(', ') + (/ax/i.test(direccion) ? ' (canal axial: refuerza desalineación).' : '.') });
  }
  const medios = MEDIOS_ORDENES_SOLTURA.filter((o) => linea(o).significativa);
  if (medios.length) out.push({ patron: 'Soltura / roce', compatible: true, detalle: `Líneas en ${medios.map((o) => `${o}X`).join(', ')} sobre el piso local.` });
  return out;
}

/**
 * Engranajes: frecuencia de engrane GMF = dientes × giro del eje y sus bandas
 * laterales GMF ± k·1X (k = 1…bandas), en 1×, 2× y 3× GMF. Cada línea pasa
 * la misma prueba OS-CFAR contra el piso local. Bandas laterales a ±1X
 * alrededor del GMF indican modulación (excentricidad, diente dañado o
 * desgaste); el cociente de bandas laterales (SER) es la suma de sus
 * amplitudes sobre la del GMF.
 * @param esp { freqs, mags, df } — espectro (aceleración o velocidad)
 * @param {{ejeHz:number, dientes:number, bandas?:number, armonicos?:number}} o
 */
export function analizarEngrane(esp, { ejeHz, dientes, bandas = 3, armonicos = 3 } = {}) {
  const z = Math.round(Number(dientes));
  const f1 = Number(ejeHz);
  if (!(z > 0) || !(f1 > 0)) return { estado: 'sin_datos', gmfHz: null, lineas: [], texto: 'Falta el número de dientes o la RPM para calcular el engrane.' };
  const gmf = z * f1;
  const fmax = esp.freqs[esp.freqs.length - 1];
  if (gmf + f1 > fmax) return { estado: 'fuera_rango', gmfHz: r3(gmf), lineas: [], texto: `El GMF (${r2(gmf)} Hz) queda sobre el rango del espectro (${r2(fmax)} Hz): se necesita más frecuencia de muestreo.` };
  if (f1 / esp.df < 4) return { estado: 'resolucion', gmfHz: r3(gmf), lineas: [], texto: `La resolución (${r2(esp.df)} Hz) no separa bandas laterales a ±${r2(f1)} Hz: se necesita una colecta más larga.` };
  const ancho = (c) => Math.max(MIN_BINS_VENTANA_ANGOSTA * esp.df, Math.min(FRACCION_VENTANA_ANGOSTA * c, f1 * 0.25));
  const medir = (c) => decidirLinea(medirLinea(esp, c, ancho(c)), PFA_CORROBORACION);
  const lineas = [];
  for (let h = 1; h <= armonicos; h++) {
    const c = h * gmf;
    if (c + f1 > fmax) break;
    const m = medir(c);
    lineas.push({ clase: h === 1 ? 'GMF' : `${h}×GMF`, h, k: 0, esperadoHz: r3(c), picoHz: r3(m.picoHz), amplitud: m.amplitud ?? null, significativa: !!m.significativa, testeable: !!m.testeable });
    for (let k = 1; k <= bandas; k++) {
      for (const s of [-1, 1]) {
        const cb = c + s * k * f1;
        if (cb <= 0 || cb > fmax) continue;
        const mb = medir(cb);
        lineas.push({ clase: 'banda lateral', h, k: s * k, esperadoHz: r3(cb), picoHz: r3(mb.picoHz), amplitud: mb.amplitud ?? null, significativa: !!mb.significativa, testeable: !!mb.testeable });
      }
    }
  }
  const principal = lineas.find((l) => l.h === 1 && l.k === 0);
  const laterales = lineas.filter((l) => l.h === 1 && l.k !== 0 && l.significativa);
  const ser = principal && principal.significativa && principal.amplitud > 0
    ? laterales.reduce((a, l) => a + (l.amplitud || 0), 0) / principal.amplitud : null;
  const armSig = lineas.filter((l) => l.h > 1 && l.k === 0 && l.significativa).map((l) => l.clase);
  let estado;
  let texto;
  if (!principal || !principal.significativa) {
    estado = 'gmf_ausente';
    texto = `No aparece una línea clara en el GMF (${r2(gmf)} Hz = ${z} dientes × ${r2(f1)} Hz).`;
  } else if (laterales.length >= 2) {
    estado = 'modulado';
    texto = `GMF ${r2(principal.picoHz)} Hz con ${laterales.length} bandas laterales a ±1X (SER ${r2(ser)}): modulación por el eje (excentricidad, diente dañado o desgaste). Revisar tendencia y forma de onda.`;
  } else {
    estado = 'normal';
    texto = `GMF ${r2(principal.picoHz)} Hz presente${armSig.length ? ` con ${armSig.join(', ')}` : ''} y sin familia de bandas laterales: engrane sin modulación marcada.`;
  }
  return { estado, gmfHz: r3(gmf), dientes: z, ejeHz: r3(f1), ser: r2(ser), bandasLaterales: laterales.length, armonicos: armSig, lineas, texto };
}

/**
 * Pasa un espectro de aceleración (g pico) a velocidad (mm/s pico): v = a·g/(2πf).
 * Los patrones de eje del original comparan amplitudes en VELOCIDAD; en
 * aceleración los armónicos altos dominan solos y falsean la desalineación.
 * Bajo 2 Hz se anula (la integración explota y es ruido de sensor).
 */
export function aceleracionAVelocidad(esp) {
  const G = 9806.65;
  return { ...esp, mags: esp.mags.map((a, i) => (esp.freqs[i] < 2 ? 0 : (a * G) / (2 * Math.PI * esp.freqs[i]))) };
}

const r2 = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 100) / 100);
const r3 = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 1000) / 1000);

export const ETIQUETA_ESTADO = {
  respaldada: 'Respaldada', ausente: 'Ausente', no_testeable: 'No testeable', compartida: 'Compartida',
  sin_confirmar: 'Sin confirmar', sin_confirmar_orden_eje: 'Cae en orden de eje', sin_confirmar_por_bsf: 'Explicada por BSF'
};
