// ============================================================================
// aceite-ocr.js — Extractor de informes de laboratorio de aceite (FASE 8, 72)
// ----------------------------------------------------------------------------
// - Extrae código ISO 4406 (XX/YY/ZZ) y parámetros principales (Fe, Cu, Si,
//   H2O, viscosidad) desde texto obtenido vía pdf.js (Apache 2.0) o
//   Tesseract.js (Apache 2.0).
// - Deja siempre los valores para confirmación humana antes de grabar.
// ============================================================================

export function parsearTextoInformeAceite(textoRaw = '') {
  const txt = String(textoRaw || '').replace(/\r/g, '\n');

  const isoMatch = txt.match(/(?:ISO\s*4406|LIMPIEZA|CLEANLINESS)[^\d]{0,20}(\d{1,2}\s*\/\s*\d{1,2}\s*\/\s*\d{1,2})/i)
    || txt.match(/\b(1\d|2\d)\s*\/\s*(1\d|2\d)\s*\/\s*(1\d|2\d)\b/);
  const codigoIso4406 = isoMatch ? isoMatch[1].replace(/\s+/g, '') : '';

  const numDespuesDe = (regex) => {
    const m = txt.match(regex);
    if (!m || !m[1]) return null;
    const n = Number(String(m[1]).replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  };

  return {
    codigoIso4406,
    fePpm: numDespuesDe(/(?:\bFe\b|Fierro|Hierro|Iron)[^:\n\d]{0,15}[:=\s]+(\d+(?:[.,]\d+)?)/i),
    cuPpm: numDespuesDe(/(?:\bCu\b|Cobre|Copper)[^:\n\d]{0,15}[:=\s]+(\d+(?:[.,]\d+)?)/i),
    siPpm: numDespuesDe(/(?:\bSi\b|Silicio|Silicon)[^:\n\d]{0,15}[:=\s]+(\d+(?:[.,]\d+)?)/i),
    aguaPpm: numDespuesDe(/(?:H2O|\bAgua\b|\bWater\b)[^:\n]{0,15}[:=\s]+(\d+(?:[.,]\d+)?)/i),
    viscosidad40: numDespuesDe(/(?:Viscosidad\s*(?:a\s*)?40(?:\s*°?C)?|Visc\.?\s*40|KV\s*40)[^:\n\d]{0,10}[:=\s]+(\d+(?:[.,]\d+)?)/i),
    requiereConfirmacion: true
  };
}
