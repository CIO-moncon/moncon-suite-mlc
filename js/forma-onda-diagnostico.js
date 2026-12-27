// ============================================================================
// js/forma-onda-diagnostico.js — Diagnóstico de una forma de onda ya analizada
// ----------------------------------------------------------------------------
// Une el resultado de analizarFormaOnda (Worker) con la lógica de
// diagnostico-espectral.js: rodamiento (BPFO/BPFI/BSF/FTF) sobre el espectro
// de ENVOLVENTE, patrones de eje (desbalance, desalineación, soltura) sobre el
// espectro en VELOCIDAD y engrane (GMF y bandas laterales) sobre el espectro.
// La pantalla y la herramienta de PanchItA usan estas mismas funciones, así el
// chat dice las mismas cifras que se ven. Funciones puras.
// ============================================================================
import { evaluarRodamiento, patronesEje, analizarEngrane, verificarVelocidad } from './diagnostico-espectral.js?v=2026-12-26d';
import { picosPrincipales } from './workers/forma-onda-core.js?v=2026-12-26a';

const G = 9806.65; // mm/s² por g

/**
 * Espectro en velocidad (mm/s) según la unidad de la señal: g y m/s² se
 * integran (÷ 2πf); mm/s queda igual; una unidad desconocida queda igual
 * (los patrones de eje comparan amplitudes relativas). Bajo 2 Hz se anula.
 * @param {{freqs:number[], mags:number[], df:number}} esp
 * @param {string} unidad
 */
export function espectroEnVelocidad(esp, unidad = '') {
  const u = String(unidad || '').trim().toLowerCase().replace('²', '2');
  let factor = null;
  if (/^g(\s*pk|\s*pico|\s*rms)?$/.test(u)) factor = G;
  else if (/^m\s*\/\s*s\s*\^?2$|^m\/s\/s$/.test(u)) factor = 1000;
  else if (/^mm\s*\/\s*s\s*\^?2$/.test(u)) factor = 1;
  if (factor === null) return { ...esp, enVelocidad: /mm\s*\/\s*s$|in\s*\/\s*s$/.test(u) };
  return { ...esp, enVelocidad: true, mags: esp.mags.map((a, i) => (esp.freqs[i] < 2 ? 0 : (a * factor) / (2 * Math.PI * esp.freqs[i]))) };
}

/**
 * Diagnóstico de la señal analizada.
 * @param {{espectro, envolvente, metricas, kurtograma}} res  analizarFormaOnda
 * @param {{rpm?:number|null, rodamiento?:{codigo:string, factores:{bpfo:number,bpfi:number,bsf:number,ftf:number}}|null, dientes?:number|null, unidad?:string, direccion?:string}} [o]
 *   rodamiento.factores: órdenes de falla (× giro) de frecuenciasRodamiento; se multiplican por el giro usado.
 */
export function diagnosticoFormaOnda(res, { rpm = null, rodamiento = null, dientes = null, unidad = '', direccion = '' } = {}) {
  const rpmDecl = Number(rpm) > 0 ? Number(rpm) : null;
  const vel = espectroEnVelocidad(res.espectro, unidad);
  const giro = rpmDecl ? verificarVelocidad(vel, rpmDecl) : null;
  // Si el giro real se aleja de la RPM declarada, se usa el real (como el panel de espectro).
  const rpmUso = giro && giro.estado === 'desviada' && giro.rpmEstimada ? giro.rpmEstimada : rpmDecl;
  const ejeHz = rpmUso ? rpmUso / 60 : null;
  let rod = null;
  if (rodamiento && rodamiento.factores && ejeHz) {
    const f = rodamiento.factores;
    const hz = { bpfo: f.bpfo * ejeHz, bpfi: f.bpfi * ejeHz, bsf: f.bsf * ejeHz, ftf: f.ftf * ejeHz };
    const ev = evaluarRodamiento(res.envolvente, hz, { ejeHz, bandaEnvolventeHz: res.envolvente.banda ? res.envolvente.banda.ancho : null });
    rod = { codigo: rodamiento.codigo || '', frecuencias: Object.fromEntries(Object.entries(hz).map(([k, v]) => [k, r(v, 2)])), ...ev };
  }
  const engrane = Number(dientes) > 0 && ejeHz ? analizarEngrane(res.espectro, { ejeHz, dientes: Number(dientes) }) : null;
  const ejes = ejeHz ? patronesEje(vel, ejeHz, { direccion }) : [];
  return {
    rpmDeclarada: rpmDecl,
    rpmUso,
    ejeHz,
    giro,
    picosEspectro: picosPrincipales(res.espectro, { cantidad: 8, ejeHz }),
    picosEnvolvente: picosPrincipales(res.envolvente, { cantidad: 8, ejeHz, fMin: Math.max(1, 2 * res.envolvente.df) }),
    rodamiento: rod,
    engrane,
    ejes,
    espectroVelocidad: vel.enVelocidad
  };
}

const r = (v, d = 3) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Math.round(Number(v) * 10 ** d) / 10 ** d);

/**
 * Resumen compacto (pocos tokens) para PanchItA, con las cifras de la pantalla.
 * @param {{nombre?:string, origen?:string, fs:number, unidad?:string, mh?:string, verdad?:object|null, datos:ArrayLike<number>}} senal
 * @param {object} res  analizarFormaOnda
 * @param {object} diag diagnosticoFormaOnda
 */
export function resumenFormaOndaPancha(senal, res, diag) {
  const m = res.metricas || {};
  const k = res.kurtograma && res.kurtograma.mejor;
  return {
    fuente: 'Diagnóstico numérico · forma de onda (Espectros IA), calculado en este equipo',
    senal: {
      nombre: senal.nombre || '',
      origen: senal.origen || 'archivo',
      mh: senal.mh || '',
      fsHz: r(senal.fs, 2),
      duracionS: r(res.duracion, 3),
      muestras: res.n,
      unidad: senal.unidad || ''
    },
    metricas: { rms: r(m.rms, 4), pico: r(m.pico, 4), picoPico: r(m.picoPico, 4), factorCresta: r(m.factorCresta, 2), curtosis: r(m.curtosis, 2) },
    espectro: { resolucionHz: r(res.espectro.df, 3), picos: diag.picosEspectro.slice(0, 6) },
    envolvente: {
      bandaHz: res.envolvente.banda ? [r(res.envolvente.banda.f1, 1), r(res.envolvente.banda.f2, 1)] : null,
      origenBanda: res.envolvente.origenBanda,
      kurtosisBanda: k && res.envolvente.origenBanda === 'kurtograma' ? r(k.kurtosis, 2) : null,
      resolucionHz: r(res.envolvente.df, 3),
      picos: diag.picosEnvolvente.slice(0, 6)
    },
    giro: diag.giro ? { estado: diag.giro.estado, rpmEstimada: diag.giro.rpmEstimada, texto: diag.giro.texto } : null,
    rpmUsada: diag.rpmUso,
    rodamiento: diag.rodamiento ? {
      codigo: diag.rodamiento.codigo,
      resultado: diag.rodamiento.resultado,
      texto: diag.rodamiento.texto,
      chequeos: diag.rodamiento.chequeos.map((c) => ({ falla: c.falla, esperadoHz: c.esperadoHz, picoHz: c.picoHz, estado: c.estado }))
    } : null,
    engrane: diag.engrane ? { estado: diag.engrane.estado, gmfHz: diag.engrane.gmfHz, bandasLaterales: diag.engrane.bandasLaterales, ser: diag.engrane.ser, texto: diag.engrane.texto } : null,
    patronesEje: diag.ejes.map((p) => ({ patron: p.patron, detalle: p.detalle })),
    verdadSintetica: senal.verdad || null,
    nota: 'Evidencias compatibles (prueba OS-CFAR contra el piso local), no un diagnóstico validado. La señal no se sube a la base.'
  };
}

export const HERRAMIENTA_FORMA_ONDA = {
  type: 'function',
  function: {
    name: 'formaOndaCargada',
    description: 'Análisis de la forma de onda cargada en Diagnóstico numérico (Espectros IA): RMS, pico, factor de cresta, curtosis, picos del espectro y de la envolvente, banda del kurtograma, rodamiento (BPFO/BPFI/BSF/FTF) y engrane (GMF y bandas laterales). Opcional: otro rodamiento, dientes o rpm.',
    parameters: {
      type: 'object',
      properties: {
        rodamiento: { type: 'string', description: 'Código de rodamiento, ej. 6316 (vacío = el de la pantalla)' },
        dientes: { type: 'number', description: 'Dientes del engranaje del eje medido' },
        rpm: { type: 'number', description: 'RPM del eje (vacío = la del formulario)' }
      }
    }
  }
};

/**
 * Herramienta de PanchItA sobre la señal cargada en la página.
 * @param {() => ({senal, resultado, opciones}|null)} obtenerEstado
 * @param {{frecuencias?: (codigo:string) => Promise<{codigo:string, factores:object}|null>}} [o]
 */
export function crearHerramientaFormaOnda(obtenerEstado, { frecuencias = null } = {}) {
  return {
    herramientas: [HERRAMIENTA_FORMA_ONDA],
    nombres: [HERRAMIENTA_FORMA_ONDA.function.name],
    async ejecutar(nombre, args = {}) {
      if (nombre !== HERRAMIENTA_FORMA_ONDA.function.name) return { error: `Herramienta desconocida: ${nombre}` };
      const e = obtenerEstado();
      if (!e || !e.senal || !e.resultado) return { error: 'No hay una forma de onda analizada en esta página. Carga un archivo UFF, CSV o WAV (o genera una señal de prueba) y pulsa Analizar.' };
      const o = { ...(e.opciones || {}) };
      if (Number(args.rpm) > 0) o.rpm = Number(args.rpm);
      if (Number(args.dientes) > 0) o.dientes = Number(args.dientes);
      const codigo = String(args.rodamiento || '').trim();
      if (codigo && frecuencias) {
        o.rodamiento = await frecuencias(codigo);
        if (!o.rodamiento) return { error: `El rodamiento ${codigo} no está en la base NTN de la Biblioteca.` };
      }
      const diag = diagnosticoFormaOnda(e.resultado, o);
      return resumenFormaOndaPancha(e.senal, e.resultado, diag);
    }
  };
}
