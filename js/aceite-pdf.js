// ============================================================================
// aceite-pdf.js — Lectura directa del PDF del laboratorio de aceite
// (pdf.js 3.11, Apache-2.0; Tesseract.js como respaldo para PDF escaneados).
// ----------------------------------------------------------------------------
// - Lee el texto del PDF en el navegador; el archivo no se sube a ningún lado.
// - Cruza el texto con las variables del componente activo (las mismas del
//   Excel: Fierro (Fe) ppm, Viscosidad 100 °C, ISO 4406, etc.).
// - Nada se graba: crea una muestra nueva con lo leído para revisar y, recién
//   con "Guardar", va a Firebase.
// ============================================================================
import { loadVendor } from './vendor-loader.js?v=2026-12-30v1';

const NUM = String.raw`([<>]?\s*-?\d+(?:[.,]\d+)?)`;
const quitarTildes = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Formas en que el informe puede nombrar una variable: nombre, símbolo químico, sinónimos. */
export function aliasVariable(v) {
  const nombre = String((v && v.name) || '').trim();
  const out = new Set();
  const simbolo = nombre.match(/\(([A-Z][a-z]?)\)/);
  if (simbolo) out.add(simbolo[1]);
  const base = quitarTildes(nombre)
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b(ppm|cst|mg\s*koh\/g|%|p\/ml|ml)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (base.length >= 3) out.add(base);
  const sinonimos = [
    [/fierro|hierro/i, ['Hierro', 'Fierro', 'Iron']],
    [/cobre/i, ['Cobre', 'Copper']],
    [/silicio/i, ['Silicio', 'Silicon']],
    [/aluminio/i, ['Aluminio', 'Aluminum']],
    [/cromo/i, ['Cromo', 'Chromium']],
    [/plomo/i, ['Plomo', 'Lead']],
    [/esta[nñ]o/i, ['Estaño', 'Estano', 'Tin']],
    [/n[ií]quel/i, ['Niquel', 'Nickel']],
    [/sodio/i, ['Sodio', 'Sodium']],
    [/potasio/i, ['Potasio', 'Potassium']],
    [/agua|h2o/i, ['Agua', 'H2O', 'Water']],
    [/tan\b|acidez/i, ['TAN', 'Acidez']],
    [/pq\s*index|pqi|ferro/i, ['PQ Index', 'PQI', 'PQ']]
  ];
  sinonimos.forEach(([re, lista]) => { if (re.test(nombre)) lista.forEach((x) => out.add(x)); });
  return Array.from(out);
}

/** Primer número que aparece después de la etiqueta en una línea. */
function numeroTrasEtiqueta(linea, alias) {
  const corto = alias.length <= 2;
  const re = corto
    ? new RegExp(String.raw`(?:^|[^A-Za-z])` + escRe(alias) + String.raw`(?![A-Za-z])[^\d<>\n-]{0,40}` + NUM)
    : new RegExp(escRe(quitarTildes(alias)).replace(/\s+/g, String.raw`\s+`) + String.raw`[^\d<>\n]{0,40}` + NUM, 'i');
  const m = (corto ? linea : quitarTildes(linea)).match(re);
  return m ? m[1].replace(/\s+/g, '').replace(',', '.') : '';
}

/**
 * Busca en el texto un valor para cada variable del componente.
 * @returns {{ valores: Object<string,string>, meta: {fecha, muestraNro, horasAceite, horasComp}, encontrados: number }}
 */
export function extraerValoresDeTexto(texto, variables = []) {
  const lineas = String(texto || '').replace(/\r/g, '\n').split('\n').map((l) => l.trim()).filter(Boolean);
  const valores = {};
  const iso = String(texto || '').match(/\b([1-2]?\d)\s*\/\s*([1-2]?\d)\s*\/\s*([1-2]?\d)\b/);
  const codigoIso = iso ? `${iso[1]}/${iso[2]}/${iso[3]}` : '';

  (variables || []).forEach((v) => {
    if (!v || !v.key) return;
    const nombre = String(v.name || '');
    if (/ISO\s*4406/i.test(nombre) || /ISO/i.test(String(v.sublabel || ''))) {
      if (codigoIso) valores[v.key] = codigoIso;
      return;
    }
    if (v.sublabel) {
      // Rangos de partículas (>4, >6, >14 µm…): solo con una línea que nombre el rango.
      const rango = String(v.sublabel).replace(/\s+/g, '');
      const lin = lineas.find((l) => l.replace(/\s+/g, '').includes(rango) && /part[ií]cul|µm|um|micr/i.test(l));
      if (lin) {
        const compacta = lin.replace(/\s+/g, '');
        const resto = compacta.slice(compacta.indexOf(rango) + rango.length).replace(/^(?:µm|um|micras?)/i, '');
        const m = resto.match(/^[^\d<>]*([<>]?-?\d+(?:[.,]\d+)?)/);
        if (m) valores[v.key] = m[1].replace(',', '.');
      }
      return;
    }
    const alias = aliasVariable(v);
    const visc = nombre.match(/viscosidad[^\d]*(40|100)/i);
    for (const linea of lineas) {
      if (visc) {
        if (!/visc/i.test(linea) || !new RegExp(String.raw`\b${visc[1]}\b`).test(linea)) continue;
        const m = linea.replace(new RegExp(String.raw`^.*?\b${visc[1]}\b\s*°?\s*C?`), '').match(new RegExp(NUM));
        if (m) { valores[v.key] = m[1].replace(/\s+/g, '').replace(',', '.'); break; }
        continue;
      }
      let hallado = '';
      for (const a of alias) { hallado = numeroTrasEtiqueta(linea, a); if (hallado) break; }
      if (hallado) { valores[v.key] = hallado; break; }
    }
  });

  const buscar = (re) => { for (const l of lineas) { const m = l.match(re); if (m) return m[1].trim(); } return ''; };
  const fechaRaw = buscar(/(?:fecha\s+(?:de\s+)?(?:muestreo|toma|muestra)|sample\s+date|fecha)[^\d]{0,15}(\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4})/i);
  const meta = {
    fecha: normalizarFecha(fechaRaw),
    muestraNro: buscar(/(?:n[°ºo.]?\s*(?:de\s+)?muestra|muestra\s*n[°ºo.]?|sample\s*(?:no|id|number))[^\w]{0,6}([A-Z0-9-]{3,})/i),
    horasAceite: buscar(/horas?\s+(?:de[l]?\s+)?aceite[^\d]{0,10}(\d+(?:[.,]\d+)?)/i),
    horasComp: buscar(/horas?\s+(?:de[l]?\s+)?componente[^\d]{0,10}(\d+(?:[.,]\d+)?)/i)
  };
  return { valores, meta, encontrados: Object.keys(valores).length };
}

export function normalizarFecha(s) {
  const t = String(s || '').trim();
  let m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (m) {
    const anio = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${anio}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return '';
}

/** Texto del PDF, línea por línea (agrupa por altura). Si no trae texto, prueba OCR. */
export async function leerTextoPdf(file, { alAvanzar } = {}) {
  const pdfjsLib = await loadVendor('pdfjs');
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
  const datos = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjsLib.getDocument({ data: datos }).promise;
  const paginas = Math.min(pdf.numPages, 6);
  let texto = '';
  for (let p = 1; p <= paginas; p++) {
    if (alAvanzar) alAvanzar(`Leyendo página ${p} de ${paginas}…`);
    const page = await pdf.getPage(p);
    const contenido = await page.getTextContent();
    const filas = new Map();
    contenido.items.forEach((it) => {
      if (!it.str || !it.str.trim()) return;
      const y = Math.round(it.transform[5] / 3) * 3;
      if (!filas.has(y)) filas.set(y, []);
      filas.get(y).push({ x: it.transform[4], s: it.str });
    });
    Array.from(filas.keys()).sort((a, b) => b - a).forEach((y) => {
      texto += filas.get(y).sort((a, b) => a.x - b.x).map((i) => i.s).join(' ') + '\n';
    });
  }
  if (texto.replace(/\s/g, '').length > 40) return { texto, ocr: false };

  // PDF escaneado: dibujar cada página y pasarla por OCR.
  const Tesseract = await loadVendor('tesseract');
  let ocr = '';
  for (let p = 1; p <= Math.min(paginas, 3); p++) {
    if (alAvanzar) alAvanzar(`PDF escaneado: reconociendo texto de la página ${p}…`);
    const page = await pdf.getPage(p);
    const vista = page.getViewport({ scale: 2 });
    const canvas = document.createElement('canvas');
    canvas.width = vista.width;
    canvas.height = vista.height;
    await page.render({ canvasContext: canvas.getContext('2d'), viewport: vista }).promise;
    const r = await Tesseract.recognize(canvas, 'spa+eng');
    ocr += `${r.data.text}\n`;
  }
  return { texto: ocr, ocr: true };
}
