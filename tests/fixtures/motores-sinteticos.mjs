// ============================================================================
// motores-sinteticos.mjs — Series sintéticas con fallas y cambios conocidos
// para las pruebas y el backtest de los motores de aceite, vibración y RUL.
// Todo con semilla fija: el mismo resultado en cada corrida.
// ============================================================================
import { aleatorioConSemilla, normalAleatoria } from '../../js/estadistica-robusta-core.js';

export const DIA = 86400000;
export const T0 = Date.UTC(2025, 0, 6);

/**
 * Serie de vibración global (mm/s RMS) de un punto.
 * @param {object} o
 * @param {number} o.semilla
 * @param {number} [o.base]        nivel sano
 * @param {number|null} [o.fallaDia]  día en que cruza `umbral` (null = sano)
 * @param {number} [o.umbral]
 * @param {number} [o.inicioDegradacion]  días antes de la falla en que empieza a subir
 * @param {number|null} [o.reparacionDia]  bajada a nivel sano (intervención) a mitad de serie
 * @param {number} [o.cadencia]    días entre mediciones
 * @param {number} [o.dias]        largo total
 * @param {number} [o.pDetenido]   probabilidad de lectura con el equipo detenido
 * @param {number} [o.pPico]       probabilidad de un pico aislado
 */
export function serieVibracion({ semilla, base = 1.8, fallaDia = null, umbral = 7.1, inicioDegradacion = 150, reparacionDia = null, cadencia = 14, dias = 540, pDetenido = 0.05, pPico = 0.03, ruido = 0.08 }) {
  const rnd = aleatorioConSemilla(semilla);
  const pts = [];
  // Antes de una reparación: degradación previa que la intervención corta.
  for (let d = 0; d <= dias; d += cadencia + Math.round((rnd() - 0.5) * 4)) {
    let nivel = base;
    if (reparacionDia !== null && d < reparacionDia) {
      const ini = reparacionDia - 120;
      if (d > ini) nivel = base * Math.exp(Math.log(3) * (d - ini) / 120);
    }
    if (fallaDia !== null) {
      const ini = fallaDia - inicioDegradacion;
      if (d > ini) nivel = Math.max(nivel, base * Math.exp(Math.log(umbral / base) * (d - ini) / inicioDegradacion));
    }
    let val = nivel * (1 + ruido * normalAleatoria(rnd));
    const u = rnd();
    if (u < pDetenido) val = 0.02 + 0.05 * rnd();
    else if (u < pDetenido + pPico) val *= 2.5;
    pts.push({ dia: d, ms: T0 + d * DIA, val: Math.round(Math.max(0, val) * 100) / 100, nivelReal: Math.round(nivel * 100) / 100, base });
  }
  return pts;
}

/**
 * Componente de aceite sintético con ciclos (cambios de aceite) y, si se pide,
 * una falla de desgaste en el último ciclo.
 * @param {object} o
 * @param {number} o.semilla
 * @param {number} [o.ciclos]
 * @param {number} [o.muestrasPorCiclo]
 * @param {number} [o.cadenciaDias]
 * @param {number} [o.horasDia]
 * @param {number} [o.tasaFe]   ppm por 100 h
 * @param {boolean} [o.falla]   en el último ciclo el fierro sube `factorFalla` veces más rápido
 * @param {number} [o.factorFalla]
 * @param {number} [o.pRegistro]  probabilidad de que el cambio esté registrado
 * @param {number} [o.pHoras]     probabilidad de que la muestra traiga horas de aceite
 * @param {number} [o.pRelleno]   probabilidad de un relleno (dilución 30 %) dentro del ciclo
 */
export function componenteAceite({ semilla, ciclos = 3, muestrasPorCiclo = 7, cadenciaDias = 30, horasDia = 20, tasaFe = 1.6, falla = false, pRegistro = 0.3, pHoras = 0.5, pRelleno = 0.12, nombre = 'REDUCTOR', factorFalla = 4 }) {
  const rnd = aleatorioConSemilla(semilla);
  const n = (m, s) => m * (1 + s * normalAleatoria(rnd));
  const variables = [
    { key: 'fe', group: 'Desgaste PPM', name: 'Fierro (Fe) ppm', limit: '100' },
    { key: 'cu', group: 'Desgaste PPM', name: 'Cobre (Cu) ppm', limit: '50' },
    { key: 'al', group: 'Desgaste PPM', name: 'Aluminio (Al) ppm', limit: '25' },
    { key: 'cr', group: 'Desgaste PPM', name: 'Cromo (Cr) ppm', limit: '15' },
    { key: 'si', group: 'Contaminación PPM', name: 'Silicio (Si) ppm', limit: '35' },
    { key: 'na', group: 'Contaminación PPM', name: 'Sodio (Na) ppm', limit: '30' },
    { key: 'zn', group: 'Aditivos PPM', name: 'Zinc (Zn) ppm' },
    { key: 'p', group: 'Aditivos PPM', name: 'Fósforo (P) ppm' },
    { key: 'visc', group: 'Viscosidad', name: 'Viscosidad 40 °C (cSt)', limit: '' }
  ];
  const samples = []; const eventos = []; const cambiosReales = []; const rellenosReales = [];
  let dia = 0; let fallaCruceDia = null;
  for (let c = 0; c < ciclos; c++) {
    const ultimo = c === ciclos - 1;
    const tasa = ultimo && falla ? tasaFe * factorFalla : tasaFe;
    let dilucion = 1;
    for (let k = 0; k < muestrasPorCiclo; k++) {
      const horas = (k + 0.3) * cadenciaDias * horasDia;
      if (k > 1 && rnd() < pRelleno) { dilucion *= 0.7; rellenosReales.push(samples.length); }
      const fe = (3 + tasa * horas / 100) * dilucion;
      if (ultimo && falla && fallaCruceDia === null) {
        // día en que el fierro sin ruido cruza 100 ppm en este ciclo
        const h100 = ((100 / dilucion) - 3) * 100 / tasa;
        fallaCruceDia = dia - (k + 0.3) * cadenciaDias + h100 / horasDia;
      }
      const values = {
        fe: Math.round(n(fe, 0.08) * 10) / 10,
        cu: Math.round(n((1 + 0.15 * horas / 100) * dilucion, 0.12) * 10) / 10,
        al: Math.round(n((1 + 0.08 * horas / 100) * dilucion, 0.15) * 10) / 10,
        cr: Math.round(n((0.5 + 0.05 * horas / 100) * dilucion, 0.2) * 10) / 10,
        si: Math.round(n(8, 0.15) * 10) / 10,
        na: Math.round(n(3, 0.2) * 10) / 10,
        zn: Math.round(n(400 * (1 - 0.006 * horas / 100) * (dilucion < 1 ? 1.05 : 1), 0.04)),
        p: Math.round(n(350 * (1 - 0.006 * horas / 100), 0.04)),
        visc: Math.round(n(320 * (1 + 0.0012 * horas / 100), 0.015) * 10) / 10
      };
      const fecha = new Date(T0 + dia * DIA).toISOString().slice(0, 10);
      samples.push({ fecha, values, horasAceite: rnd() < pHoras ? String(Math.round(horas)) : '', muestraNro: String(samples.length + 1) });
      dia += cadenciaDias;
    }
    if (!ultimo) {
      cambiosReales.push(samples.length); // la próxima muestra ya es aceite nuevo
      const fechaCambio = new Date(T0 + (dia - cadenciaDias / 2) * DIA).toISOString().slice(0, 10);
      if (rnd() < pRegistro) eventos.push({ id: `ev${c}`, tipo: 'cambio_aceite', fecha: fechaCambio, nota: 'sintético' });
    }
  }
  return {
    comp: { id: nombre, sheetName: nombre, meta: { lubricante: 'Mobilgear 600 XP 320' }, variables, samples, eventos },
    cambiosReales,
    rellenosReales,
    fallaCruceMs: fallaCruceDia === null ? null : T0 + fallaCruceDia * DIA
  };
}
