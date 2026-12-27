// ============================================================================
// REPORTE PDF CORPORATIVO MONCON (formato único para todos los módulos)
// ----------------------------------------------------------------------------
// Descarga jsPDF bajo demanda al exportar (vendor-loader.js → window.jspdf.jsPDF).
// Uso:
//   import { generateCorporatePdf } from './js/pdf-report.js?v=2026-12-27tw4';
//   const saved = await generateCorporatePdf({
//     title, subtitle, fileName, reference, status: { text, tone },
//     meta:     [{ label, value }],
//     kpis:     [{ label, value, sub, tone }],        // hasta 4 tarjetas
//     sections: [
//       { heading, note, table: { headers, rows, highlight: { [rowIndex]: tone } } },
//       { heading, image: { dataUrl, width, height, caption } },
//       { heading, gallery: { columns: 2|3|4, ratio, note, items: [{ dataUrl, caption, tone }] } },
//       { heading, paragraphs: ['...'], tone: 'critical' | 'warning' | 'normal' | 'info' },
//       { heading, timeline: { items: [{ fecha, titulo, detalle, tone }] } }   // línea cronológica (se ordena por fecha)
//     ],
//     background: true | false,   // foto de planta sutil en la portada (por defecto true)
//     preview: true | false,      // vista previa antes de descargar (por defecto true)
//     colores: 'fijos' | 'pagina', // paleta corporativa fija (por defecto) o la del tema en pantalla
//     unaHoja: true | false,      // informe de un equipo: achica todo (hasta 72%) para que quepa en una hoja
//     firmas: [{ nombre, cargo, dataUrl, width, height }] // firma(s) a mano al final del informe
//   });
// ============================================================================

import { fetchWithTimeout } from './utils.js?v=2026-12-22f';
import { fechaCL, fechasCL, horaCL, fechaRef, numCL, nombreArchivoPdf, SIN_INFO } from './formato-cl.js?v=2026-12-26d';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-22l';

// Medidas de la hoja (A4, mm): se definen en renderCorporatePdf según la escala.

// Paleta corporativa fija. Fondo #FFFFFF y texto oscuro siempre; la franja y los
// acentos NO cambian con el tema de la página salvo que se pida colores: 'pagina'
// (ver paletaPdf y paletaDesdePagina más abajo).
const PDF_HEX = {
  navy: '#1d1d1f',
  navyLight: '#2a2a2d',
  accent: '#1d1d1f',
  sky: '#a1a1a6',
  ink: '#1d1d1f',
  text: '#334155',
  muted: '#636366',
  line: '#E2E8F0',
  soft: '#F5F5F7',
  white: '#FFFFFF',
  critical: '#C62828',
  warning: '#B45309',
  normal: '#047857',
  info: '#0369A1',
  neutral: '#636366'
};

function hexToRgb(hex) {
  const value = String(hex).replace('#', '');
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16)
  ];
}

// jsPDF recibe tripletas RGB; se derivan de los hexadecimales fijos de arriba.
const C_BASE = Object.fromEntries(
  Object.entries(PDF_HEX).map(([key, hex]) => [key, hexToRgb(hex)])
);

// ---------------------------------------------------------------------------
// Colores de la página web en el PDF
// ---------------------------------------------------------------------------
// La franja de portada, el encabezado de cada hoja y los acentos toman el color
// de la barra superior (--mp-header-bg) y el acento (--mp-accent) del estilo que
// se está viendo (Hark, Industrial, claro u oscuro). El cuerpo sigue en fondo
// blanco con texto oscuro y los colores de estado (crítico, alerta, normal) no
// cambian, para que el informe se lea igual impreso.

/** '#0B2545' | 'rgb(11, 37, 69)' | 'rgba(29,29,31,0.86)' → [r, g, b] o null. */
export function colorCssARgb(valor) {
  const v = String(valor || '').trim();
  if (!v) return null;
  let m = v.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (m) {
    const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
    return hexToRgb(h);
  }
  m = v.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
  if (m) return [m[1], m[2], m[3]].map((n) => Math.max(0, Math.min(255, Math.round(Number(n)))));
  return null;
}

function luminancia([r, g, b]) {
  const lin = (c) => { const x = c / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function mezclar(a, b, t) {
  return a.map((c, i) => Math.round(c + (b[i] - c) * t));
}

/**
 * Paleta del PDF a partir de los colores de la página. Si un color no se puede
 * leer o es demasiado claro para llevar texto blanco encima, se usa la paleta fija.
 * leer(nombre) devuelve el valor de la variable CSS (inyectable en pruebas).
 */
export function paletaDesdePagina(leer) {
  const base = { navy: C_BASE.navy, navyLight: C_BASE.navyLight, accent: C_BASE.accent, sky: C_BASE.sky, skySoft: SKY_SOFT_FIJO };
  let get = leer;
  if (typeof get !== 'function') {
    try {
      const cs = getComputedStyle(document.documentElement);
      get = (n) => cs.getPropertyValue(n);
    } catch (_) {
      return base;
    }
  }
  const barra = colorCssARgb(get('--mp-header-bg'));
  if (!barra || luminancia(barra) > 0.18) return base;
  let acento = colorCssARgb(get('--mp-accent'));
  // El acento va sobre blanco (números de sección, líneas): debe verse sobre papel.
  if (!acento || luminancia(acento) > 0.35) acento = barra;
  const blanco = [255, 255, 255];
  return {
    navy: barra,
    navyLight: mezclar(barra, blanco, 0.12),
    accent: acento,
    sky: mezclar(barra, blanco, 0.62),
    skySoft: mezclar(barra, blanco, 0.82)
  };
}

// Texto secundario sobre la franja oscura (antes celeste #BAE6FD, que no es de la paleta).
const SKY_SOFT_FIJO = hexToRgb('#D1D5DB');

/**
 * Paleta de un informe. Por defecto es FIJA (formato único: el mismo PDF sale
 * igual sin importar el tema que tenga abierto el usuario). Sólo con
 * colores: 'pagina' toma la franja y el acento del estilo en pantalla.
 */
export function paletaPdf(colores, leer) {
  return { ...C_BASE, skySoft: SKY_SOFT_FIJO, ...(colores === 'pagina' ? paletaDesdePagina(leer) : {}) };
}

const TINT = {
  critical: [255, 241, 244],
  warning: [255, 247, 230],
  normal: [236, 253, 245],
  info: [239, 246, 255],
  neutral: [241, 245, 249]
};

const CHAR_MAP = {
  '→': '->', '←': '<-', '↑': '^', '↓': 'v', '▲': '^', '▼': 'v',
  '≤': '<=', '≥': '>=', '≈': '~', '—': '-', '“': '"', '”': '"',
  '‘': "'", '’': "'", '…': '...', '–': '-', '•': '-', '✓': 'OK', '✔': 'OK',
  '✗': 'X', '━': '-', '▪': '-', '✅': 'OK', '⚠': '!', '⏳': '', '⊘': '-',
  'Δ': 'Delta ', 'µ': 'u', 'μ': 'u', '±': '+/-', 'Ω': 'ohm'
};

// Emojis y selectores de variante: Helvetica (WinAnsi) no los tiene; se omiten.
const RE_EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{1F1E6}-\u{1F1FF}\uFE0E\uFE0F\u200D\u20E3]/gu;

export function sanitizePdfText(value) {
  return String(value == null ? '' : value)
    // 1) Recompone tildes y ñ que llegan descompuestas (NFD: Excel/CSV de macOS, nombres de archivo).
    .normalize('NFC')
    // 2) Símbolos con equivalente legible (→, ≤, ✓...) antes de quitar emojis.
    .replace(/./gsu, (ch) => (CHAR_MAP[ch] !== undefined ? CHAR_MAP[ch] : ch))
    // 3) Emojis fuera.
    .replace(RE_EMOJI, '')
    // 4) Espacios especiales (no separable, fino, de cifra) → espacio normal.
    .replace(/[\u00A0\u2007\u2009\u202F]/g, ' ')
    // 5) Diacríticos sueltos que no se pudieron recomponer.
    .replace(/[\u0300-\u036f]/g, '')
    // 6) Cualquier otro carácter fuera de Latin-1 se omite (antes salía "?").
    .replace(/[^\u0000-\u00FF]/gu, '')
    .replace(/ {2,}/g, ' ');
}

import { ensureJsPDF } from './vendor-loader.js?v=2026-12-26a';

async function getJsPdf() {
  // jsPDF se descarga recién al exportar (antes iba en <script> en 10 páginas).
  if (!(window.jspdf && window.jspdf.jsPDF)) {
    await ensureJsPDF().catch(() => null);
  }
  const lib = window.jspdf && window.jspdf.jsPDF;
  if (!lib) throw new Error('jsPDF no está cargado. Revisa la conexión a Internet.');
  return lib;
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

async function loadLogo(url) {
  try {
    const response = await fetchWithTimeout(url, {}, 8000);
    if (!response.ok) return null;
    const dataUrl = await blobToDataUrl(await response.blob());
    const size = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve({ w: el.naturalWidth, h: el.naturalHeight });
      el.onerror = reject;
      el.src = dataUrl;
    });
    return { dataUrl, ...size };
  } catch (err) {
    return null;
  }
}

// Foto de planta recortada al formato de portada y comprimida, para que el PDF pese poco.
async function loadCoverBackground(url) {
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });
    // Devuelve un recorte para la proporción de portada que pida cada escala.
    const cache = {};
    return (ratio, rgb = [29, 29, 31]) => {
      const key = `${ratio.toFixed(4)}-${rgb.join(',')}`;
      if (!cache[key]) cache[key] = recortePortada(img, ratio, rgb);
      return cache[key];
    };
  } catch (err) {
    return null;
  }
}

function recortePortada(img, ratio, rgb = [29, 29, 31]) {
  try {
    const W = 1400;
    const H = Math.round(W * ratio);
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    const scale = Math.max(W / img.naturalWidth, H / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
    // Degradado horneado en la imagen: sin franjas vectoriales que se vean en la impresión.
    const shade = ctx.createLinearGradient(0, 0, 0, H);
    // Degradado del mismo color de la franja (antes azul marino fijo aunque la franja fuera negra).
    const [r, g, bl] = rgb;
    shade.addColorStop(0, `rgba(${r}, ${g}, ${bl}, 0.45)`);
    shade.addColorStop(0.55, `rgba(${r}, ${g}, ${bl}, 0.8)`);
    shade.addColorStop(1, `rgba(${r}, ${g}, ${bl}, 0.96)`);
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, W, H);
    return canvas.toDataURL('image/jpeg', 0.85);
  } catch (err) {
    return null;
  }
}

// Formato de una imagen según su dataUrl (antes se forzaba PNG o JPEG y una foto
// en otro formato quedaba en gris sin aviso). Las URL http se dejan a jsPDF.
export function formatoImagenPdf(dataUrl, porDefecto = 'JPEG') {
  const m = String(dataUrl || '').match(/^data:image\/(png|jpe?g|webp|gif)/i);
  if (!m) return porDefecto;
  const t = m[1].toLowerCase();
  return t === 'jpg' || t === 'jpeg' ? 'JPEG' : t.toUpperCase();
}

function avisarImagen(caption, err) {
  try { console.warn(`[pdf-report] No se pudo insertar la imagen${caption ? ` "${caption}"` : ''}:`, err && err.message ? err.message : err); } catch (_) {}
}

// Identidad de la faena activa (js/config-planta.js): para llevar la suite a otra
// planta se edita sólo config-planta.js; el motor no repite nombres a mano.
export function identidadPdf() {
  const id = (CONFIG_PLANTA && CONFIG_PLANTA.identidad) || {};
  return { organizacion: id.organizacion || '', planta: id.planta || id.faena || '' };
}

/** Subtítulo común: "<organización> · <planta> · <complementos>". */
export function subtituloPdf(...extras) {
  const { organizacion, planta } = identidadPdf();
  return [organizacion, planta, ...extras].map((x) => String(x ?? '').trim()).filter(Boolean).join(' · ');
}

// Fecha de emisión en formato común dd-mm-aaaa y hora de Chile (js/formato-cl.js).
export function stampOf(date) {
  return { day: fechaCL(date), time: horaCL(date), ref: fechaRef(date) };
}

// Valor de celda, KPI o meta: números con coma decimal y NaN/Infinity/'undefined' → 's/i'.
export function celdaPdf(valor) {
  if (valor === null || valor === undefined) return '';
  if (typeof valor === 'number') return Number.isFinite(valor) ? numCL(valor, 2) : SIN_INFO;
  const s = String(valor);
  // Fechas sueltas (ISO, dd-mm-aa, dd/mm/aaaa) → dd-mm-aaaa, también en tablas copiadas de pantalla.
  return /^\s*(NaN|undefined|null|-?Infinity)\s*$/.test(s) ? SIN_INFO : fechasCL(s);
}

// Escalas que se prueban cuando el informe es de un solo equipo (unaHoja):
// se usa la primera con la que todo cabe en una hoja; si ni al 72% cabe, sale
// a tamaño normal en varias hojas (para que siga siendo legible).
export const ESCALAS_UNA_HOJA = [1, 0.92, 0.85, 0.78, 0.72];

// Fecha de un ítem de la línea cronológica → clave ordenable (AAAA-MM-DD).
export function claveFechaPdf(valor) {
  const t = String(valor == null ? '' : valor).trim();
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (m) {
    const yy = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${yy}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return '9999-99-99';
}

// Ordena de la más antigua a la más reciente; las sin fecha quedan al final.
export function ordenarCronologico(items) {
  return (items || [])
    .map((it, i) => ({ it, i, k: claveFechaPdf(it && it.fecha) }))
    .sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : a.i - b.i))
    .map((x) => x.it);
}

// Secciones con el formato antiguo ({ title, columns, rows }) se convierten al
// formato del motor ({ heading, table: { headers, rows } }) con un aviso en
// consola. Antes se descartaban sin avisar y el PDF salía sin tablas.
const CLAVES_CONTENIDO = ['table', 'image', 'gallery', 'paragraphs', 'timeline'];
export function normalizarSeccionPdf(section, avisar = (m) => { try { console.warn(m); } catch (_) {} }) {
  if (!section || typeof section !== 'object') return null;
  const s = { ...section };
  const antiguo = [];
  if (!s.heading && s.title) { s.heading = s.title; antiguo.push('title'); }
  if (!s.table && (Array.isArray(s.columns) || Array.isArray(s.rows))) {
    const rows = Array.isArray(s.rows) ? s.rows : [];
    let headers = Array.isArray(s.columns) ? s.columns : null;
    if (!headers) {
      const ancho = rows.reduce((max, r) => Math.max(max, Array.isArray(r) ? r.length : 0), 0);
      headers = Array.from({ length: ancho }, () => '');
      avisar(`[pdf-report] La sección "${s.heading || ''}" trae filas sin encabezados (columns/table.headers).`);
    }
    s.table = { headers, rows };
    antiguo.push(Array.isArray(s.columns) ? 'columns' : 'rows');
  }
  if (s.table && Array.isArray(s.table.rows) && !Array.isArray(s.table.headers)) {
    s.table = { ...s.table, headers: [] };
  }
  delete s.title; delete s.columns; delete s.rows;
  if (antiguo.length) avisar(`[pdf-report] Sección "${s.heading || ''}" con formato antiguo (${antiguo.join(', ')}); usa { heading, table: { headers, rows } }.`);
  if (!CLAVES_CONTENIDO.some((k) => s[k])) avisar(`[pdf-report] La sección "${s.heading || ''}" no trae contenido reconocible (table, image, gallery, paragraphs o timeline).`);
  return s;
}

export async function generateCorporatePdf(opciones) {
  const options = { ...opciones, sections: (opciones.sections || []).map((sec) => normalizarSeccionPdf(sec)).filter(Boolean) };
  const JsPDF = await getJsPdf();
  // Paleta fija por defecto (formato único); colores: 'pagina' para seguir el tema en pantalla.
  const C = paletaPdf(options.colores);
  const now = stampOf(new Date());
  const logoUrl = options.logoUrl || new URL('../assets/logo-cpf.png', import.meta.url).href;
  // Literal para que Vite la incluya en dist/; antes apuntaba a js/assets/ (no existía) y la portada salía sin foto.
  const bgUrl = new URL('../assets/login-industrial.jpg', import.meta.url).href;
  const [logo, background] = await Promise.all([
    loadLogo(logoUrl),
    options.background === false ? Promise.resolve(null) : loadCoverBackground(bgUrl)
  ]);
  const assets = { JsPDF, C, now, logo, background };

  let doc = null;
  if (options.unaHoja) {
    for (const escala of ESCALAS_UNA_HOJA) {
      const intento = renderCorporatePdf(options, assets, escala);
      if (intento.internal.getNumberOfPages() === 1) { doc = intento; break; }
    }
  }
  if (!doc) doc = renderCorporatePdf(options, assets, 1);

  const fileName = options.fileName || nombreArchivoPdf(options.title || 'Reporte');
  if (options.preview === false) {
    doc.save(fileName);
    return true;
  }
  return openPreview(doc, fileName);
}

// Dibuja el informe completo a una escala dada. Con escala < 1 se diseña sobre
// una hoja "virtual" más grande y se reduce a A4 con una matriz de PDF, así
// letras, márgenes y espacios se achican en la misma proporción y nada se encima.
function renderCorporatePdf(options, assets, escala) {
  const { JsPDF, C, now, logo, background } = assets;
  const S = escala || 1;
  // Modo compacto (informe de un equipo): portada baja y espacios más ajustados.
  const K = !!options.unaHoja;
  const PAGE_W = 210 / S;
  const PAGE_H = 297 / S;
  const M = 16 / S;
  const CW = PAGE_W - M * 2;
  const BODY_TOP = 26;
  const BODY_LIMIT = PAGE_H - 26;
  const doc = new JsPDF({ unit: 'mm', format: 'a4', compress: true });
  doc.__escala = S; // lo leen las pruebas de diagramación
  const aplicarEscala = () => {
    if (S === 1) return;
    const hPt = doc.internal.pageSize.getHeight() * doc.internal.scaleFactor;
    doc.internal.write(`${S.toFixed(4)} 0 0 ${S.toFixed(4)} 0 ${((1 - S) * hPt).toFixed(3)} cm`);
  };
  aplicarEscala();
  // jsPDF invierte Y con la altura real de la hoja; la matriz lleva la hoja virtual a A4.
  const reference = options.reference || `MON-${now.ref}`;

  let y = 0;
  let sectionNo = 0;

  const fill = (c) => doc.setFillColor(c[0], c[1], c[2]);
  const draw = (c) => doc.setDrawColor(c[0], c[1], c[2]);
  const ink = (c) => doc.setTextColor(c[0], c[1], c[2]);
  const txt = (str, x, yy, opts) => doc.text(sanitizePdfText(str), x, yy, opts);
  const font = (style, size) => { doc.setFont('helvetica', style); doc.setFontSize(size); };
  const toneColor = (tone) => (tone === 'navy' || !C[tone] ? C.info : C[tone]);
  const tint = (tone) => TINT[tone] || TINT.info;

  // Reduce el tamaño de fuente hasta que el texto quepa en una línea.
  function fitSize(str, maxW, size, min, style) {
    let s = size;
    font(style, s);
    while (s > min && doc.getTextWidth(sanitizePdfText(str)) > maxW) {
      s -= 0.5;
      font(style, s);
    }
    return s;
  }

  // Si ni con el mínimo cabe, corta con puntos suspensivos (nunca deja texto cortado a medias).
  function fitLine(str, maxW, size, min, style) {
    const s = fitSize(str, maxW, size, min, style);
    let out = sanitizePdfText(str);
    if (doc.getTextWidth(out) <= maxW) return { text: out, size: s };
    while (out.length > 1 && doc.getTextWidth(out + '...') > maxW) out = out.slice(0, -1);
    return { text: out.trimEnd() + '...', size: s };
  }

  // Etiqueta en mayúsculas espaciadas. Con maxW se achica (hasta 5 pt) y, si aún
  // no cabe, se corta con puntos suspensivos: nunca invade la tarjeta vecina.
  function caps(str, x, yy, color = C.muted, size = 6.6, align, maxW) {
    let label = sanitizePdfText(String(str).toUpperCase());
    let s = size;
    const ancho = (t) => doc.getTextWidth(t) + 0.22 * t.length;
    font('bold', s);
    if (maxW) {
      while (s > 5 && ancho(label) > maxW) { s -= 0.25; font('bold', s); }
      if (ancho(label) > maxW) {
        while (label.length > 1 && ancho(label + '...') > maxW) label = label.slice(0, -1);
        label = label.trimEnd() + '...';
      }
    }
    ink(color);
    doc.setCharSpace(0.22);
    doc.text(label, x, yy, align ? { align } : undefined);
    doc.setCharSpace(0);
  }

  function pill(text, x, yy, tone, align) {
    const fit = fitLine(text, CW - 7, 7, 5.5, 'bold');
    text = fit.text;
    font('bold', fit.size);
    const w = doc.getTextWidth(sanitizePdfText(text)) + 7;
    const px = align === 'right' ? x - w : x;
    fill(toneColor(tone));
    doc.roundedRect(px, yy, w, 5.8, 2.9, 2.9, 'F');
    ink(C.white);
    txt(text, px + 3.5, yy + 3.9);
    return w;
  }

  function coverHeader() {
    fill(C.navy);
    doc.rect(0, 0, PAGE_W, COVER_H, 'F');

    const fondo = background ? background(COVER_H / PAGE_W, C.navy) : null;
    if (fondo) {
      doc.addImage(fondo, 'JPEG', 0, 0, PAGE_W, COVER_H);
    }

    fill(C.accent);
    doc.rect(0, COVER_H, PAGE_W * 0.62, 1, 'F');
    fill(C.sky);
    doc.rect(PAGE_W * 0.62, COVER_H, PAGE_W * 0.38, 1, 'F');

    if (logo) {
      const boxW = 26;
      const boxH = 10;
      const scale = Math.min(boxW / logo.w, boxH / logo.h);
      const lw = logo.w * scale;
      const lh = logo.h * scale;
      fill(C.white);
      doc.roundedRect(M, 5, 30, 14, 2, 2, 'F');
      doc.addImage(logo.dataUrl, 'PNG', M + (30 - lw) / 2, 5 + (14 - lh) / 2, lw, lh);
    }

    const rightX = PAGE_W - M;
    caps('Reporte técnico', rightX, 10, C.sky, 6.4, 'right');
    font('bold', 9);
    ink(C.white);
    txt(reference, rightX, 15, { align: 'right' });
    font('normal', 7);
    ink(C.skySoft || SKY_SOFT_FIJO);
    txt(`Emitido ${now.day} · ${now.time}`, rightX, 19.5, { align: 'right' });

    if (K) {
      // Portada compacta: título en una línea, subtítulo y estado en la línea siguiente.
      const t = fitLine(options.title || 'Reporte', CW, 16, 11, 'bold');
      font('bold', t.size);
      ink(C.white);
      txt(t.text, M, 27);
      let pillW = 0;
      if (options.status) {
        const stTxt = fitLine(options.status.text, CW * 0.45, 7, 5.5, 'bold').text;
        pillW = pill(stTxt, PAGE_W - M, 29.6, options.status.tone || 'info', 'right');
      }
      const sub = fitLine(options.subtitle || subtituloPdf(), CW - pillW - (pillW ? 4 : 0), 8, 6.5, 'normal');
      font('normal', sub.size);
      ink(C.sky);
      txt(sub.text, M, 33.6);
      return;
    }

    // Título: se achica hasta 13 pt; si aún no cabe, pasa a dos líneas.
    const titleText = sanitizePdfText(options.title || 'Reporte');
    const titleSize = fitSize(titleText, CW, 18, 13, 'bold');
    let subY = 37;
    ink(C.white);
    if (doc.getTextWidth(titleText) <= CW) {
      txt(titleText, M, 30);
    } else {
      const two = doc.splitTextToSize(titleText, CW);
      txt(two[0], M, 26.5);
      const rest = fitLine(two.slice(1).join(' '), CW, titleSize, 11, 'bold');
      font('bold', rest.size);
      ink(C.white);
      txt(rest.text, M, 32.2);
      subY = 38;
    }

    const sub = fitLine(options.subtitle || subtituloPdf(), CW, 8.5, 7, 'normal');
    font('normal', sub.size);
    ink(C.sky);
    txt(sub.text, M, subY);
    const subEnd = subY;

    if (options.status) pill(options.status.text, M, subEnd + 3, options.status.tone || 'info');
  }

  function runningHeader() {
    fill(C.navy);
    doc.rect(0, 0, PAGE_W, 13, 'F');
    fill(C.accent);
    doc.rect(0, 13, PAGE_W, 0.8, 'F');
    const left = fitLine(options.title || 'Reporte', CW * 0.6, 8.5, 7, 'bold');
    font('bold', left.size);
    ink(C.white);
    txt(left.text, M, 8.3);
    font('normal', 7.2);
    ink(C.sky);
    txt(`${reference} · ${now.day}`, PAGE_W - M, 8.3, { align: 'right' });
  }

  function newPage() {
    doc.addPage();
    aplicarEscala();
    fill(C.white);
    doc.rect(0, 0, PAGE_W, PAGE_H, 'F');
    runningHeader();
    y = BODY_TOP;
  }

  function ensure(height) {
    if (y + height > BODY_LIMIT) newPage();
  }

  function sectionHeading(title) {
    sectionNo += 1;
    ensure(K ? 13 : 18);
    y += K ? 3.5 : 5;
    font('bold', 8.5);
    ink(C.accent);
    txt(String(sectionNo).padStart(2, '0'), M, y);
    font('bold', 10.5);
    ink(C.navy);
    const titleLines = doc.splitTextToSize(sanitizePdfText(title.toUpperCase()), CW - 9);
    titleLines.forEach((l, k) => { if (k) y += 4.6; txt(l, M + 9, y); });
    draw(C.line);
    doc.setLineWidth(0.3);
    doc.line(M, y + 2.6, PAGE_W - M, y + 2.6);
    fill(C.accent);
    doc.rect(M, y + 2.1, 22, 0.9, 'F');
    y += K ? 7 : 9;
  }

  function drawMeta(items) {
    const gap = K ? 2 : 2.5;
    const h = K ? 12.5 : 18;
    const labelY = K ? 4.6 : 6.4;
    const valueY0 = K ? 9.6 : 13;
    const rows = [];
    let current = [];
    items.forEach((item) => {
      if (item.wide) {
        if (current.length) rows.push(current);
        rows.push([item]);
        current = [];
        return;
      }
      current.push(item);
      if (current.length === 3) {
        rows.push(current);
        current = [];
      }
    });
    if (current.length) rows.push(current);
    rows.forEach((row) => {
      const w = (CW - gap * (row.length - 1)) / row.length;
      // El valor se achica hasta 8 pt y, si aún no cabe, pasa a varias líneas (nunca se corta).
      const prepared = row.map((item) => {
        const value = sanitizePdfText(celdaPdf(item.value) || '—');
        const size = fitSize(value, w - 7, K ? 9.5 : 11, K ? 7.5 : 8, 'bold');
        font('bold', size);
        return { item, size, lines: doc.splitTextToSize(value, w - 7) };
      });
      const extra = Math.max(0, ...prepared.map((p) => (p.lines.length - 1) * (p.size * 0.42)));
      const rowH = h + extra;
      ensure(rowH + gap);
      prepared.forEach(({ item, size, lines }, col) => {
        const x = M + col * (w + gap);
        fill(C.soft);
        doc.roundedRect(x, y, w, rowH, 1.6, 1.6, 'F');
        fill(C.accent);
        doc.rect(x, y + 2, 0.9, rowH - 4, 'F');
        caps(item.label, x + 4, y + labelY, C.muted, 6.6, undefined, w - 7);
        font('bold', size);
        ink(C.ink);
        lines.forEach((l, k) => txt(l, x + 4, y + valueY0 + k * size * 0.42));
      });
      y += rowH + gap;
    });
    y += K ? 1 : 2;
  }
  function drawKpis(items) {
    const list = items.slice(0, 4);
    if (!list.length) return;
    const gap = 3;
    const w = (CW - gap * (list.length - 1)) / list.length;

    // Altura según las líneas reales: evita espacio vacío cuando el valor cabe en una línea.
    const prepared = list.map((kpi) => {
      font('bold', 12.5);
      const valueLines = doc.splitTextToSize(sanitizePdfText(celdaPdf(kpi.value) || '—'), w - 8);
      font('normal', 6.8);
      const subLines = kpi.sub ? doc.splitTextToSize(sanitizePdfText(kpi.sub), w - 8) : [];
      return { kpi, valueLines, subLines };
    });

    const maxValueLines = Math.max(1, ...prepared.map((p) => p.valueLines.length));
    const maxSubLines = Math.max(0, ...prepared.map((p) => p.subLines.length));
    const valueY = K ? 12.6 : 15;
    const valueStep = 4.6;
    const subGap = maxSubLines ? 5 : 0;
    const subStep = 3;
    const h = valueY + (maxValueLines - 1) * valueStep + subGap + (maxSubLines ? (maxSubLines - 1) * subStep : 0) + (K ? 3.6 : 4.5);

    ensure(h + 4);
    prepared.forEach(({ kpi, valueLines, subLines }, i) => {
      const x = M + i * (w + gap);
      const tone = kpi.tone || 'info';
      const color = toneColor(tone);
      fill(tint(tone));
      draw(color);
      doc.setLineWidth(0.2);
      doc.roundedRect(x, y, w, h, 2, 2, 'FD');
      fill(color);
      doc.roundedRect(x, y, w, 1.6, 0.8, 0.8, 'F');
      caps(kpi.label, x + 4, y + (K ? 6.2 : 7.2), color, 6.6, undefined, w - 7);
      font('bold', 12.5);
      ink(color);
      valueLines.forEach((line, k) => txt(line, x + 4, y + valueY + k * valueStep));
      if (subLines.length) {
        font('normal', 6.8);
        ink(C.text);
        const subY = y + valueY + (valueLines.length - 1) * valueStep + subGap;
        subLines.forEach((line, k) => txt(line, x + 4, subY + k * subStep));
      }
    });
    y += h + (K ? 3 : 4);
  }
  // Anchos de columna según el contenido real: las columnas de texto largo
  // (descripción, recomendación) reciben más espacio y ninguna queda bajo el ancho
  // de su palabra más larga (hasta un tope), así el texto se ajusta en líneas.
  function autoWidths(headers, rows, size) {
    font('normal', size);
    const pad = 4.8;
    const stats = headers.map((h, i) => {
      const vals = rows.map((r) => String(r[i] ?? ''));
      const natural = vals.map((v) => Math.min(doc.getTextWidth(v), 140)).sort((a, b) => a - b);
      const p90 = natural.length ? natural[Math.min(natural.length - 1, Math.floor(natural.length * 0.9))] : 0;
      font(i === 0 ? 'bold' : 'normal', size);
      const longestWord = Math.max(0, ...vals.flatMap((v) => v.split(/\s+/)).map((wd) => doc.getTextWidth(wd) + 1));
      font('bold', 6.6);
      const headWord = Math.max(0, ...String(h).toUpperCase().split(/\s+/).map((wd) => doc.getTextWidth(wd) * 1.05));
      font('normal', size);
      const min = Math.max(11, Math.min(Math.max(longestWord, headWord) + pad, 30));
      return { min, want: Math.max(min, p90 + pad) };
    });
    const sumMin = stats.reduce((a, c) => a + c.min, 0);
    if (sumMin >= CW) return stats.map((c) => (c.min / sumMin) * CW);
    const sumWant = stats.reduce((a, c) => a + c.want, 0);
    if (sumWant <= CW) return stats.map((c) => (c.want / sumWant) * CW);
    const spare = CW - sumMin;
    const sumGrow = stats.reduce((a, c) => a + (c.want - c.min), 0) || 1;
    return stats.map((c) => c.min + ((c.want - c.min) / sumGrow) * spare);
  }

  function drawTable(table, note) {
    const headers = table.headers.map((h) => sanitizePdfText(h));
    // Una fila { grupo: 'Nombre' } es un subtítulo que cruza toda la tabla.
    const grupos = {};
    const rows = [];
    table.rows.forEach((r) => {
      if (r && !Array.isArray(r) && r.grupo) { grupos[rows.length] = (grupos[rows.length] || []).concat(sanitizePdfText(r.grupo)); return; }
      rows.push(headers.map((_, i) => sanitizePdfText(celdaPdf(r[i]))));
    });
    const highlightOf = (idx) => table.highlight && table.highlight[idx];
    const size = headers.length >= 8 || K ? 7 : 7.8;
    const lineH = size * 0.47;
    const widths = table.widths
      ? table.widths.map((f) => (f / table.widths.reduce((a, b) => a + b, 0)) * CW)
      : autoWidths(headers, rows, size);
    const xs = widths.reduce((acc, w, i) => { acc.push(i === 0 ? M : acc[i - 1] + widths[i - 1]); return acc; }, []);
    const pad = 2.4;
    const rowPad = K ? 2 : 3.4;
    const textOff = K ? 3.2 : 4;

    // Cada celda se parte con la misma fuente con que se dibuja.
    const wrapCell = (cell, i) => {
      font(i === 0 ? 'bold' : 'normal', size);
      return doc.splitTextToSize(cell || '—', widths[i] - pad * 2);
    };
    const wrapped = rows.map((row) => row.map(wrapCell));
    // Columna corta (todo en una línea) va centrada; texto largo, a la izquierda.
    const centered = headers.map((_, i) => i > 0 && wrapped.every((r) => r[i].length <= 1) && widths[i] < 40);

    // Encabezados: la fuente baja (hasta 5 pt) para que ninguna palabra se parta a la mitad.
    let headSize = 6.6;
    const anchoPalabraMax = (h) => Math.max(0, ...h.toUpperCase().split(/\s+/).map((wd) => doc.getTextWidth(wd) + 0.15 * wd.length));
    font('bold', headSize);
    while (headSize > 5 && headers.some((h, i) => anchoPalabraMax(h) > widths[i] - pad * 2)) {
      headSize -= 0.2;
      font('bold', headSize);
    }
    const headStep = headSize * 0.45;
    doc.setCharSpace(0.15);
    const headWrapped = headers.map((h, i) => doc.splitTextToSize(h.toUpperCase(), widths[i] - pad * 2));
    doc.setCharSpace(0);
    const headLines = Math.max(1, ...headWrapped.map((l) => l.length));

    const headerRow = () => {
      ensure(6 + headLines * headStep + lineH * 2);
      font('bold', headSize);
      headWrapped.forEach((lines, i) => {
        ink(C.muted);
        doc.setCharSpace(0.15);
        const align = centered[i] ? 'center' : 'left';
        const tx = align === 'center' ? xs[i] + widths[i] / 2 : xs[i] + pad;
        lines.forEach((line, k) => txt(line, tx, y + 4.2 + k * headStep, { align }));
        doc.setCharSpace(0);
      });
      y += (K ? 5 : 5.6) + (headLines - 1) * headStep;
      draw(C.navy);
      doc.setLineWidth(0.4);
      doc.line(M, y, PAGE_W - M, y);
      y += 1.2;
    };

    if (note) {
      font('normal', 7.4);
      ink(C.muted);
      const lines = doc.splitTextToSize(sanitizePdfText(note), CW);
      lines.forEach((l) => { ensure(3.6); txt(l, M, y + 2.5); y += 3.6; });
      y += 2;
    }

    const filaGrupo = (nombre) => {
      const gh = K ? 4.6 : 5.4;
      if (y + gh + lineH + rowPad > BODY_LIMIT) { newPage(); headerRow(); }
      fill(C.soft);
      doc.rect(M, y, CW, gh, 'F');
      caps(nombre, M + pad, y + gh * 0.68, C.navy, 6.4, undefined, CW - pad * 2);
      y += gh;
    };

    headerRow();
    wrapped.forEach((cells, index) => {
      (grupos[index] || []).forEach(filaGrupo);
      const total = Math.max(1, ...cells.map((c) => c.length));
      const tone = highlightOf(index);
      let from = 0;
      // Una fila muy larga continúa en la hoja siguiente en vez de salirse del margen.
      while (from < total) {
        let fit = Math.floor((BODY_LIMIT - y - rowPad) / lineH);
        if (fit < Math.min(total - from, 2)) {
          newPage();
          headerRow();
          fit = Math.floor((BODY_LIMIT - y - rowPad) / lineH);
        }
        const count = Math.max(1, Math.min(total - from, fit));
        const rowH = count * lineH + rowPad;
        if (tone) {
          fill(tint(tone));
          doc.rect(M, y, CW, rowH, 'F');
        }
        cells.forEach((c, i) => {
          ink(i === 0 ? C.ink : C.text);
          font(i === 0 ? 'bold' : 'normal', size);
          c.slice(from, from + count).forEach((l, k) => {
            const ly = y + textOff + k * lineH;
            if (centered[i]) txt(l, xs[i] + widths[i] / 2, ly, { align: 'center' });
            else txt(l, xs[i] + pad, ly);
          });
        });
        y += rowH;
        from += count;
        draw(C.line);
        doc.setLineWidth(0.15);
        if (from >= total) doc.line(M, y, PAGE_W - M, y);
      }
    });
    y += K ? 3.5 : 5;
  }

  // En modo compacto el gráfico no pasa de 52 mm de alto y, si al final de la hoja
  // quedan al menos 30 mm, se achica para usar ese espacio (siempre sin deformarse).
  let topeImagen = 52;
  function medidaImagen(image) {
    let innerW = CW - 6;
    let h = image.height && image.width ? (image.height / image.width) * innerW : innerW * 0.5;
    if (K && h > topeImagen) { innerW *= topeImagen / h; h = topeImagen; }
    return { innerW, h };
  }

  function drawImage(image) {
    const { innerW, h } = medidaImagen(image);
    const captionH = image.caption ? 6 : 0;
    ensure(h + 8 + captionH);
    draw(C.line);
    fill(C.white);
    doc.setLineWidth(0.25);
    doc.roundedRect(M, y, CW, h + 6, 2, 2, 'FD');
    try { doc.addImage(image.dataUrl, formatoImagenPdf(image.dataUrl, 'PNG'), M + (CW - innerW) / 2, y + 3, innerW, h); } catch (err) { avisarImagen(image.caption, err); }
    y += h + 9;
    if (image.caption) {
      font('normal', 7);
      ink(C.muted);
      const cap = doc.splitTextToSize(sanitizePdfText(image.caption), CW);
      cap.forEach((l, k) => { ensure(3.4); txt(l, M, y - 2 + k * 3.4); });
      y += captionH - 2 + (cap.length - 1) * 3.4;
    }
  }

  // Galería: fotos en grilla (2, 3 o 4 columnas) con su pie y una franja del
  // color de estado arriba. Cada fila salta entera a la hoja siguiente.
  function drawGallery(gallery) {
    const items = (gallery && gallery.items) || [];
    if (!items.length) return;
    const cols = Math.max(1, Math.min(4, gallery.columns || 3));
    const gap = 4;
    const cellW = (CW - gap * (cols - 1)) / cols;
    const ratio = gallery.ratio || 0.75;
    const imgH = cellW * ratio;
    const capSize = cols >= 4 ? 6.2 : 6.8;
    for (let i = 0; i < items.length; i += cols) {
      const fila = items.slice(i, i + cols);
      font('normal', capSize);
      const caps = fila.map((it) => doc.splitTextToSize(sanitizePdfText(it.caption || ''), cellW - 2).slice(0, 2));
      const capH = Math.max(...caps.map((c) => c.length)) * (capSize * 0.42) + 2;
      const rowH = imgH + 1.2 + capH;
      ensure(rowH + 2);
      fila.forEach((it, k) => {
        const x = M + k * (cellW + gap);
        fill(C.soft);
        doc.rect(x, y, cellW, imgH, 'F');
        if (it.dataUrl) {
          try { doc.addImage(it.dataUrl, formatoImagenPdf(it.dataUrl, 'JPEG'), x, y, cellW, imgH, undefined, 'FAST'); } catch (err) { avisarImagen(it.caption, err); }
        } else {
          font('normal', 6.5);
          ink(C.muted);
          txt('Foto no disponible', x + cellW / 2, y + imgH / 2, { align: 'center' });
        }
        fill(toneColor(it.tone || 'info'));
        doc.rect(x, y, cellW, 1.2, 'F');
        font('normal', capSize);
        ink(C.text);
        caps[k].forEach((l, n) => txt(l, x, y + imgH + 1.2 + (n + 1) * (capSize * 0.42)));
      });
      y += rowH + 3;
    }
    if (gallery.note) {
      font('normal', 7);
      ink(C.muted);
      doc.splitTextToSize(sanitizePdfText(gallery.note), CW).forEach((l) => { ensure(3.6); txt(l, M, y); y += 3.6; });
    }
    y += 2;
  }

  function drawBlock(paragraphs, tone) {
    const bar = toneColor(tone || 'info');
    const bg = tint(tone || 'info');
    const items = paragraphs.map((p) => (typeof p === 'string' ? { text: p, bold: false } : p));
    const lines = [];
    items.forEach((item, idx) => {
      font(item.bold ? 'bold' : 'normal', 8.6);
      doc.splitTextToSize(sanitizePdfText(item.text), CW - 14).forEach((l) => lines.push({ text: l, bold: item.bold }));
      if (idx < items.length - 1) lines.push({ text: '', bold: false });
    });
    // Un bloque largo sigue en la hoja siguiente en vez de salirse del margen.
    const paso = K ? 3.9 : 4.3;
    const relleno = K ? 6 : 8;
    let from = 0;
    while (from < lines.length) {
      let fit = Math.floor((BODY_LIMIT - y - relleno) / paso);
      if (fit < Math.min(lines.length - from, 3)) {
        newPage();
        fit = Math.floor((BODY_LIMIT - y - relleno) / paso);
      }
      const chunk = lines.slice(from, from + Math.max(1, fit));
      const blockH = chunk.length * paso + relleno;
      fill(bg);
      doc.roundedRect(M, y, CW, blockH, 2, 2, 'F');
      fill(bar);
      doc.roundedRect(M, y, 1.4, blockH, 0.7, 0.7, 'F');
      let ty = y + (K ? 4.4 : 5.4);
      chunk.forEach((line) => {
        font(line.bold ? 'bold' : 'normal', 8.6);
        ink(line.bold ? C.ink : C.text);
        txt(line.text, M + 6, ty);
        ty += paso;
      });
      from += chunk.length;
      y += blockH + (from < lines.length ? 0 : (K ? 3.5 : 5));
    }
  }
  // Línea cronológica: de la fecha más antigua a la más reciente, una fila por
  // evento con su punto sobre una línea vertical. Cada evento salta entero de hoja.
  function drawTimeline(timeline) {
    const items = ordenarCronologico((timeline && timeline.items) || []);
    if (!items.length) return;
    const xLine = M + 26;
    const xText = xLine + 5;
    const wText = PAGE_W - M - xText;
    items.forEach((it, idx) => {
      font('bold', 8);
      const titulo = doc.splitTextToSize(sanitizePdfText(it.titulo || '—'), wText);
      font('normal', 7.6);
      const detalle = it.detalle ? doc.splitTextToSize(sanitizePdfText(it.detalle), wText) : [];
      const h = 3.2 + titulo.length * 3.8 + detalle.length * 3.5 + 2.6;
      ensure(h);
      const color = toneColor(it.tone || 'info');
      draw(C.line);
      doc.setLineWidth(0.5);
      if (idx < items.length - 1) doc.line(xLine, y + 2, xLine, y + h + 1);
      fill(color);
      doc.circle(xLine, y + 2, 1.3, 'F');
      const fecha = fitLine(fechaCL(it.fecha, it.fecha || 's/f'), 24, 7.8, 6, 'bold');
      font('bold', fecha.size);
      ink(C.ink);
      txt(fecha.text, xLine - 3.5, y + 3, { align: 'right' });
      let ty = y + 3;
      font('bold', 8);
      ink(C.ink);
      titulo.forEach((l) => { txt(l, xText, ty); ty += 3.8; });
      font('normal', 7.6);
      ink(C.text);
      detalle.forEach((l) => { txt(l, xText, ty); ty += 3.5; });
      y += h;
    });
    if (timeline.note) {
      font('normal', 7);
      ink(C.muted);
      doc.splitTextToSize(sanitizePdfText(timeline.note), CW).forEach((l) => { ensure(3.6); txt(l, M, y + 1); y += 3.6; });
    }
    y += 4;
  }

  const COVER_H = K ? 38 : 50;
  const coverBottom = COVER_H + 1.2;
  doc.setPage(1);
  fill(C.white);
  doc.rect(0, 0, PAGE_W, PAGE_H, 'F');
  coverHeader();
  y = coverBottom + (K ? 5 : 8);

  if (options.meta && options.meta.length) drawMeta(options.meta);
  if (options.kpis && options.kpis.length) drawKpis(options.kpis);

  // Altura mínima que necesita una sección para que su título no quede solo al final de una hoja.
  function minSectionHeight(section) {
    if (section.image) return medidaImagen(section.image).h + 9 + (section.image.caption ? 6 : 0);
    if (section.table) return 22 + (section.note ? 8 : 0);
    if (section.gallery) return ((CW - 4 * ((section.gallery.columns || 3) - 1)) / (section.gallery.columns || 3)) * (section.gallery.ratio || 0.75) + 10;
    if (section.paragraphs) return Math.min(12 + section.paragraphs.length * 4.3 * 2, 40);
    if (section.timeline) return 14;
    return 0;
  }

  (options.sections || []).forEach((section) => {
    if (K && section.image) {
      const libre = BODY_LIMIT - y - (section.heading ? 13 : 0) - 9 - (section.image.caption ? 6 : 0);
      topeImagen = libre >= 30 ? Math.min(52, libre) : 52;
    }
    if (section.heading) {
      if (y + (K ? 13 : 18) + minSectionHeight(section) > BODY_LIMIT) newPage();
      sectionHeading(section.heading);
    }
    if (section.table) drawTable(section.table, section.note);
    if (section.image) drawImage(section.image);
    if (section.gallery) drawGallery(section.gallery);
    if (section.paragraphs) drawBlock(section.paragraphs, section.tone);
    if (section.timeline) drawTimeline(section.timeline);
  });

  // Firmas a mano al final: recuadro con la firma, línea y nombre debajo.
  const firmas = (options.firmas || []).filter((f) => f && f.dataUrl);
  if (firmas.length) {
    const ancho = Math.min(70, (CW - 6 * (firmas.length - 1)) / firmas.length);
    const altoFirma = 20;
    ensure(altoFirma + 14);
    y += 4;
    firmas.forEach((f, i) => {
      const x = PAGE_W - M - (firmas.length - i) * ancho - (firmas.length - 1 - i) * 6;
      const r = f.width && f.height ? Math.min(ancho / f.width, altoFirma / f.height) : altoFirma / 40;
      const w = f.width && f.height ? f.width * r : ancho;
      const h = f.width && f.height ? f.height * r : altoFirma;
      try { doc.addImage(f.dataUrl, formatoImagenPdf(f.dataUrl, 'PNG'), x + (ancho - w) / 2, y + (altoFirma - h), w, h); } catch (err) { avisarImagen(f.nombre, err); }
      draw(C.ink);
      doc.setLineWidth(0.3);
      doc.line(x, y + altoFirma + 1, x + ancho, y + altoFirma + 1);
      const nom = fitLine(f.nombre || ' ', ancho, 8, 6.5, 'bold');
      font('bold', nom.size);
      ink(C.ink);
      txt(nom.text, x + ancho / 2, y + altoFirma + 5, { align: 'center' });
      const cargo = fitLine(f.cargo || '', ancho, 7, 6, 'normal');
      font('normal', cargo.size);
      ink(C.muted);
      txt(cargo.text, x + ancho / 2, y + altoFirma + 8.6, { align: 'center' });
    });
    y += altoFirma + 10;
  }

  const total = doc.internal.getNumberOfPages();
  for (let page = 1; page <= total; page++) {
    doc.setPage(page);
    draw(C.line);
    doc.setLineWidth(0.2);
    doc.line(M, PAGE_H - 16, PAGE_W - M, PAGE_H - 16);
    font('normal', 6.8);
    ink(C.muted);
    txt(['MONCON Suite', subtituloPdf()].filter(Boolean).join(' · '), M, PAGE_H - 11);
    txt('Documento de uso interno · confidencial', M, PAGE_H - 7.5);
    font('bold', 7.4);
    ink(C.navy);
    txt(`Página ${page} de ${total}`, PAGE_W - M, PAGE_H - 9.5, { align: 'right' });
    // Fecha de emisión también en el pie: si se imprime una sola hoja, no se pierde.
    font('normal', 6.4);
    ink(C.muted);
    txt(`Emitido ${now.day} · ${now.time}`, PAGE_W - M, PAGE_H - 6, { align: 'right' });
    fill(C.accent);
    doc.rect(PAGE_W - M - 6, PAGE_H - 16.6, 6, 0.9, 'F');
  }

  return doc;
}

function escapeAttr(value) {
  return sanitizePdfText(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function openPreview(doc, fileName) {
  return new Promise((resolve) => {
    const url = doc.output('bloburl');
    const pages = doc.internal.getNumberOfPages();
    const overlay = document.createElement('div');
    overlay.id = 'moncon-pdf-preview';
    overlay.className = 'fixed inset-0 z-[10002] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6';
    overlay.style.colorScheme = 'light';
    overlay.innerHTML = `
      <div role="dialog" aria-modal="true" aria-label="Vista previa del PDF" class="w-full max-w-5xl h-full max-h-[92vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden text-slate-900" style="color: #0F172A !important; background-color: #FFFFFF !important;">
        <div class="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-200 bg-slate-50" style="background-color: #F8FAFC !important; border-color: #E2E8F0 !important;">
          <div class="min-w-0">
            <p class="text-[10px] font-bold uppercase tracking-[0.18em] text-blue-700" style="color: #1D4ED8 !important;">Vista previa del reporte</p>
            <h2 class="text-sm font-extrabold text-slate-900 truncate" style="color: #0F172A !important;">${escapeAttr(fileName)}</h2>
          </div>
          <div class="flex items-center gap-3 shrink-0">
            <span class="text-[11px] font-mono text-slate-500" style="color: #64748B !important;">${pages} ${pages === 1 ? 'página' : 'páginas'}</span>
            <button type="button" data-pdf-close class="w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-200 transition" aria-label="Cerrar vista previa" style="color: #64748B !important;"><i class="fa-solid fa-xmark"></i></button>
          </div>
        </div>
        <div class="flex-1 min-h-0 bg-slate-200" style="background-color: #E2E8F0 !important;">
          <iframe title="Vista previa PDF" src="${url}" class="w-full h-full border-0"></iframe>
        </div>
        <div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 px-5 py-3.5 border-t border-slate-200 bg-white" style="background-color: #FFFFFF !important; border-color: #E2E8F0 !important;">
          <button type="button" data-pdf-close class="px-4 py-2.5 rounded-lg text-xs font-semibold bg-white hover:bg-slate-50 text-slate-600 border border-slate-200 transition" style="color: #475569 !important; background-color: #FFFFFF !important; border-color: #CBD5E1 !important;">Cancelar</button>
          <button type="button" data-pdf-print class="px-4 py-2.5 rounded-lg text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 transition" style="color: #0F172A !important; background-color: #F1F5F9 !important; border-color: #CBD5E1 !important;"><i class="fa-solid fa-print mr-1"></i>Imprimir</button>
          <button type="button" data-pdf-save class="px-4 py-2.5 rounded-lg text-xs font-bold text-white bg-blue-600 hover:bg-blue-500 shadow-lg shadow-blue-600/20 transition" style="color: #FFFFFF !important; background-color: #2563EB !important;"><i class="fa-solid fa-file-arrow-down mr-1"></i>Descargar PDF</button>
        </div>
      </div>`;

    const finish = (saved) => {
      document.removeEventListener('keydown', onKey, true);
      overlay.remove();
      URL.revokeObjectURL(url);
      resolve(saved);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); finish(false); }
    };

    overlay.addEventListener('click', (event) => {
      if (event.target === overlay || event.target.closest('[data-pdf-close]')) finish(false);
      if (event.target.closest('[data-pdf-print]')) {
        const frame = overlay.querySelector('iframe');
        try {
          if (frame && frame.contentWindow) {
            frame.contentWindow.focus();
            frame.contentWindow.print();
            return;
          }
        } catch (_) {}
        window.open(url, '_blank', 'noopener');
      }
      if (event.target.closest('[data-pdf-save]')) {
        doc.save(fileName);
        finish(true);
      }
    });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(overlay);
  });
}
