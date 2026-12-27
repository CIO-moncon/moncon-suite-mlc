// ============================================================================
// resultados-vista.mjs — Casos «con resultados a la vista» para movil-390 y
// contraste-claro (roadmap fase 4)
// ----------------------------------------------------------------------------
// - DATOS_RESULTADOS: DATOS_PRUEBA + MH2704 con vibración en alza, lecturas
//   Dynamox con ejes X/Y/Z, análisis nocturno con rango RUL y comportamiento
//   anómalo, y detenciones: el Centro 360° muestra el «por qué» del índice y
//   del dictamen, el aviso de anomalía y la tendencia triaxial.
// - servirChartLocal: si existe un Chart.js 4.4.3 local (CHART_JS_LOCAL o
//   /tmp/chart.umd.min.js) se sirve en vez del CDN, solo en la prueba; si no,
//   va al CDN (en CI hay red). El SRI del vendor-loader lo valida igual.
// - prepararResultados: deja a la vista lo que se mide (forma de onda con la
//   señal sintética en Espectros IA; bloques del Centro 360°) y devuelve los
//   problemas si algo no apareció.
// ============================================================================
import fs from 'node:fs';
import { DATOS_PRUEBA } from './datos-prueba.mjs';

const DIA = 86400000;
const iso = (n) => new Date(Date.now() - n * DIA).toISOString().slice(0, 10);

function datosResultados() {
  const d = JSON.parse(JSON.stringify(DATOS_PRUEBA));
  d.activos_criticos.MH2704.descripcion = 'Correa 2704 transportadora';
  // Mediciones TAG: 6 meses subiendo hasta zona C/D
  d.moncon_mediciones_tag_v1 = { MH2704: {} };
  [150, 120, 90, 60, 30, 2].forEach((n, i) => {
    d.moncon_mediciones_tag_v1.MH2704[`r${i}`] = { fecha: iso(n), points: [{ componente: 'Motor', punto: 'LA', vib: 2.2 + 0.45 * i, temp: 48 + i }, { componente: 'Reductor', punto: 'LB', vib: 1.8 + 0.3 * i, temp: 52 + i }] };
  });
  // Dynamox con ejes (tendencia triaxial)
  d.dynamox_lecturas_v2 = {};
  for (let i = 0; i < 21; i++) {
    d.dynamox_lecturas_v2[`L${i}`] = { idSensor: 'DY1', tagEquipo: 'MH2704', puntoMedicion: 'Motor LA', fechaHoraDescarga: iso(20 - i), metrica: 'velocidad', unidad: 'mm/s', ejeX: 1.1 + i * 0.04, ejeY: 2 + i * 0.09, ejeZ: 0.9 + i * 0.03, rms: 2 + i * 0.09 };
  }
  d.moncon_sensores_dynamox_v1 = { DY1: { idSensor: 'DY1', tagEquipo: 'MH2704', puntoMedicion: 'Motor LA', fechaUltimaDescarga: iso(0), estadoConexion: 'ONLINE' } };
  // Análisis nocturno: rango P10/P50/P90 y comportamiento anómalo vigente
  d.resultados_predictivos_v1 = {
    MH2704: {
      mh: 'MH2704', actualizadoEn: new Date(Date.now() - 3 * 3600000).toISOString().replace(/\.\d+Z$/, 'Z'), rulUnidad: 'dias', rulDias: 40, rulTendenciaFirme: true, rulLimite: 4.5,
      rulP10: 22, rulP50: 35, rulP90: 60, rulModelo: 'exponencial', rulConfianza: 'media', probZonaD30d: 0.4,
      anomaliaScore: 9.8, anomaliaDesde: iso(2), anomaliaVariables: ['rms', 'temperatura'], anomaliaDetalle: { cruzaIsoBC: false, limiteBC: 2.8 }
    }
  };
  d.moncon_paradas_v1 = { detenciones: { d1: { mh: 'MH2704', fecha: iso(12), tipo: 'IMPREVISTA', horas: 5, causa: 'Rodamiento' }, d2: { mh: 'MH2704', fecha: iso(40), tipo: 'IMPREVISTA', horas: 3, causa: 'Correa' } } };
  d.moncon_hallazgos_v4.h2 = { equipo: 'MH2704', area: 'AREA 52', criticidad: 'CRITICO', descripcion: 'Holgura en base del motor con impactos', fecha: iso(5), estado: 'ACTIVO', tecnica: 'VIBRACION' };
  return d;
}

export const DATOS_RESULTADOS = datosResultados();

/** Páginas «con resultados a la vista»: [ruta, preparación]. */
export const PAGINAS_RESULTADOS = ['centro-operaciones.html?mh=MH2704#resultados', 'espectros-ia.html#forma-onda'];

export async function servirChartLocal(ctx) {
  const local = process.env.CHART_JS_LOCAL || '/tmp/chart.umd.min.js';
  if (!fs.existsSync(local)) return false;
  const body = fs.readFileSync(local);
  await ctx.route(/cdn\.jsdelivr\.net\/npm\/chart\.js@4\.4\.3\/dist\/chart\.umd\.min\.js/, (r) => r.fulfill({ contentType: 'text/javascript', headers: { 'Access-Control-Allow-Origin': '*' }, body }));
  return true;
}

const visible = (page, sel) => page.evaluate((s) => {
  const el = document.querySelector(s);
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return !el.closest('.hidden') && r.width > 0 && r.height > 0;
}, sel);

/**
 * Deja a la vista los resultados de la página y devuelve los problemas.
 * @returns {Promise<string[]>}
 */
export async function prepararResultados(page, pagina) {
  const problemas = [];
  if (pagina.startsWith('espectros-ia.html')) {
    await page.click('#foSintBtn');
    await page.waitForFunction(() => {
      const r = document.getElementById('foResultado');
      return r && !r.classList.contains('hidden') && document.getElementById('foMetricas').children.length > 0;
    }, null, { timeout: 30000 }).catch(() => problemas.push('la forma de onda sintética no mostró resultados'));
    await page.locator('#foResultado').scrollIntoViewIfNeeded().catch(() => {});
  } else if (pagina.startsWith('centro-operaciones.html')) {
    await page.waitForFunction(() => !document.getElementById('coTriaxialSection').classList.contains('hidden'), null, { timeout: 20000 }).catch(() => {});
    for (const [sel, nombre] of [['#coSaludPorQue', '«por qué» del índice'], ['#coDecisionPorQue', '«por qué» del dictamen'], ['#coAnomaliaBox', 'aviso de anomalía'], ['#coTriaxialSection', 'tendencia triaxial']]) {
      if (!(await visible(page, sel))) problemas.push(`no se ve el ${nombre} (${sel})`);
    }
    const chart = await page.evaluate(() => {
      const c = document.getElementById('coTriaxialChart');
      return Boolean(window.Chart && c && window.Chart.getChart(c));
    });
    if (!chart) problemas.push('la tendencia triaxial no dibujó el gráfico (¿Chart.js sin red?)');
  }
  await page.waitForTimeout(500);
  return problemas;
}
