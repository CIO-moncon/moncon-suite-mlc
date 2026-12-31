// @ts-check
// ============================================================================
// lubricante-grado-core.js — Grado de viscosidad desde el nombre del lubricante
// del informe del laboratorio (módulo puro, sin DOM ni Firebase).
// ----------------------------------------------------------------------------
// Lee textos como «ISO VG 320», «VG320», «ISO 220», «Mobilgear 600 XP 320»,
// «Omala S2 GX 220», «Shell Tellus S2 MX 46», «Mobil SHC 630», «Mobil DTE 25»,
// «SAE 15W-40», «SAE 50», «80W-90», «ATF Dexron III» o «Grasa EP2».
//   - Orden de preferencia: VG explícito > número de la serie del producto
//     (tablas conocidas o el número final que sea un grado ISO 3448).
//   - SAE no se convierte a ISO VG (no hay equivalencia exacta): se entrega la
//     banda de viscosidad a 100 °C de SAE J300 (motor) o J306 (engranajes).
//   - ATF y grasas: no aplica un nominal de viscosidad del aceite.
// Lo usan aceite-tendencias-core.js y tribologia-core.js. Ver docs/motores-analisis.md.
// ============================================================================

/** Grados ISO 3448 (cSt a 40 °C). */
export const GRADOS_ISO_VG = Object.freeze([2, 3, 5, 7, 10, 15, 22, 32, 46, 68, 100, 150, 220, 320, 460, 680, 1000, 1500, 2200, 3200]);
const VG = new Set(GRADOS_ISO_VG);
/** El número final de un nombre comercial solo se toma como grado desde 22 (10 y 15 se confunden con otras cosas). */
const VG_SERIE_MIN = 22;

/** Series comerciales cuyo número NO es el grado (Mobil SHC 600 / Mobilgear 600 antiguos, DTE 20 y 700, SHC 500). */
const SERIES = Object.freeze([
  { re: /\b(?:SHC|MOBILGEAR|MOBIL GEAR)\s*(62[4-9]|63[0-9])\b/, mapa: { 624: 32, 625: 46, 626: 68, 627: 100, 629: 150, 630: 220, 632: 320, 634: 460, 636: 680, 639: 1000 } },
  { re: /\bSHC\s*(52[4-7])\b/, mapa: { 524: 32, 525: 46, 526: 68, 527: 100 } },
  { re: /\bDTE\s*(2[1-8])\b/, mapa: { 21: 10, 22: 22, 24: 32, 25: 46, 26: 68, 27: 100, 28: 150 } },
  { re: /\bDTE\s*(7(?:32|46|68|77))\b/, mapa: { 732: 32, 746: 46, 768: 68, 777: 100 } },
  { re: /\bDTE\s+(?:OIL\s+)?(EXTRA HEAVY|HEAVY MEDIUM|HEAVY|MEDIUM|LIGHT)\b/, mapa: { LIGHT: 32, MEDIUM: 46, 'HEAVY MEDIUM': 68, HEAVY: 100, 'EXTRA HEAVY': 150 } }
]);

/**
 * Bandas de viscosidad cinemática a 100 °C (cSt). Grados de verano de SAE J300
 * (motor) y J306 (engranajes); los de invierno (xxW) solo traen mínimo.
 * @type {Readonly<Record<string, [number, number|null]>>}
 */
export const BANDAS_SAE_100 = Object.freeze({
  8: [4.0, 6.1], 12: [5.0, 7.1], 16: [6.1, 8.2], 20: [6.9, 9.3], 30: [9.3, 12.5], 40: [12.5, 16.3], 50: [16.3, 21.9], 60: [21.9, 26.1],
  80: [7.0, 11.0], 85: [11.0, 13.5], 90: [13.5, 18.5], 110: [18.5, 24.0], 140: [24.0, 32.5], 190: [32.5, 41.0], 250: [41.0, null],
  '0W': [3.8, null], '5W': [3.8, null], '10W': [4.1, null], '15W': [5.6, null], '20W': [5.6, null], '25W': [9.3, null],
  '70W': [4.1, null], '75W': [4.1, null], '80W': [7.0, null], '85W': [11.0, null]
});

/**
 * @typedef {Object} GradoLubricante
 * @property {'vg'|'serie'|'sae'|'atf'|'grasa'|''} tipo
 *   vg = grado ISO explícito; serie = número de la serie comercial; sae; atf; grasa; '' = no se reconoce.
 * @property {number|null} vg          grado ISO VG (cSt a 40 °C) cuando tipo es vg o serie
 * @property {string} sae              grado SAE tal como se leyó («15W-40», «50», «80W-90»), '' si no
 * @property {[number, number|null]|null} banda100   banda a 100 °C del grado SAE de verano (o mínimo del de invierno)
 * @property {string} etiqueta         texto corto: «VG 320», «SAE 15W-40», «ATF», «Grasa»
 * @property {string} texto            el nombre original
 */

/** @param {unknown} s */
function normalizar(s) {
  return String(s ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Grado de viscosidad del lubricante a partir de su nombre.
 * @param {unknown} texto
 * @returns {GradoLubricante}
 */
export function gradoLubricante(texto) {
  const original = String(texto ?? '').trim();
  const s = normalizar(original);
  /** @type {GradoLubricante} */
  const vacio = { tipo: '', vg: null, sae: '', banda100: null, etiqueta: '', texto: original };
  if (!s || /^(-+|—|N\/?A|S\/?I|SIN ?(DATO|INFO|REG)|SINREG|NO APLICA)$/.test(s)) return vacio;

  // Grasa: el grado del aceite base no es el del lubricante (NLGI manda).
  if (/\bGRASA\b|\bGREASE\b|\bNLGI\b|\bMOBILUX\b|\bMOBILITH\b|\bALVANIA\b|\bGADUS\b|\bLGEP ?2\b/.test(s)) {
    return { ...vacio, tipo: 'grasa', etiqueta: 'Grasa' };
  }
  // ATF: fluido de transmisión automática, sin grado ISO VG.
  if (/\bATF\b|\bDEXRON\b|\bMERCON\b|\bALLISON TES\b/.test(s)) {
    return { ...vacio, tipo: 'atf', etiqueta: 'ATF' };
  }
  // 1. VG explícito: «ISO VG 320», «VG320», «VG-46», «ISO 220».
  const mVg = s.match(/\b(?:ISO\s*[-:]?\s*)?VG\s*[-:]?\s*(\d{1,4})\b/) || s.match(/\bISO\s*[-:]?\s*(\d{2,4})\b/);
  if (mVg && VG.has(Number(mVg[1]))) {
    const g = Number(mVg[1]);
    return { ...vacio, tipo: 'vg', vg: g, etiqueta: `VG ${g}` };
  }
  // 2. SAE: «SAE 15W-40», «SAE 50», «15W40», «80W-90», «SAE 10W».
  const mSae = s.match(/\bSAE\s*(\d{1,2}W)?\s*-?\s*(\d{2,3})?\b/);
  const mMulti = s.match(/\b(\d{1,2}W)\s*-?\s*(\d{2,3})\b/);
  if ((mSae && (mSae[1] || mSae[2])) || mMulti) {
    const fria = (mSae && mSae[1]) || (mMulti && mMulti[1]) || '';
    const caliente = (mSae && mSae[2]) || (mMulti && mMulti[2]) || '';
    const sae = fria && caliente ? `${fria}-${caliente}` : (fria || caliente);
    const banda = caliente ? (BANDAS_SAE_100[caliente] || null) : (BANDAS_SAE_100[fria] || null);
    return { ...vacio, tipo: 'sae', sae, banda100: banda ? [banda[0], banda[1]] : null, etiqueta: `SAE ${sae}` };
  }
  // 3. Serie comercial con tabla conocida.
  for (const ser of SERIES) {
    const m = s.match(ser.re);
    if (m && ser.mapa[m[1]] !== undefined) {
      const g = ser.mapa[m[1]];
      return { ...vacio, tipo: 'serie', vg: g, etiqueta: `VG ${g}` };
    }
  }
  // 4. Número final del nombre que sea un grado ISO (≥ 22): «Omala S2 GX 220», «Tellus S2 MX 46».
  const nums = s.match(/(?<![\d.,])\d{2,4}(?![\d.,]|\s*(?:L|LT|LTS|LITROS|KG|GL|GAL|%)\b)/g) || [];
  for (let i = nums.length - 1; i >= 0; i--) {
    const g = Number(nums[i]);
    if (VG.has(g) && g >= VG_SERIE_MIN) return { ...vacio, tipo: 'serie', vg: g, etiqueta: `VG ${g}` };
  }
  return vacio;
}

/**
 * Texto del lubricante del componente: ficha del Excel (ID DEL LUBRICANTE) o,
 * si no viene, el campo lubricante / producto / aceite de la muestra más nueva.
 * @param {{meta?:Record<string, any>, samples?:any}|null|undefined} comp
 * @returns {string}
 */
export function textoLubricanteComponente(comp) {
  const meta = (comp && comp.meta) || {};
  for (const k of ['lubricante', 'producto', 'aceite', 'lubricant', 'product']) {
    const v = meta[k];
    if (typeof v === 'string' && v.trim() && v.trim() !== '—') return v.trim();
  }
  const ss = Array.isArray(comp && comp.samples) ? comp.samples : Object.values((comp && comp.samples) || {});
  for (let i = ss.length - 1; i >= 0; i--) {
    const s = ss[i];
    if (!s || typeof s !== 'object') continue;
    for (const k of ['lubricante', 'producto', 'aceite', 'lubricant', 'product']) {
      const v = s[k];
      if (typeof v === 'string' && v.trim()) return v.trim();
    }
  }
  return '';
}
