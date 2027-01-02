// ============================================================================
// REPORTE PDF CORPORATIVO MONCON (formato único para todos los módulos)
// ----------------------------------------------------------------------------
// Descarga jsPDF bajo demanda al exportar (vendor-loader.js → window.jspdf.jsPDF).
// Uso:
//   import { generateCorporatePdf } from './js/pdf-report.js?v=2027-01-01v1';
//   const saved = await generateCorporatePdf({
//     title, subtitle, fileName, reference, status: { text, tone },
//     meta:     [{ label, value }],
//     kpis:     [{ label, value, sub, tone }],        // hasta 8 tarjetas (filas balanceadas)
//     sections: [
//       { heading, note, table: { headers, rows, highlight: { [rowIndex]: tone } } },
//       { heading, image: { dataUrl, width, height, caption } },
//       { heading, gallery: { columns: 2|3|4, ratio, note, items: [{ dataUrl, caption, tone }] } },
//       { heading, paragraphs: ['...'], tone: 'critical' | 'warning' | 'normal' | 'info' },
//       { heading, timeline: { items: [{ fecha, titulo, detalle, tone }] } }   // línea cronológica (se ordena por fecha)
//     ],
//     background: true | false,   // foto de planta sutil en la portada (por defecto true)
//     preview: true | false,      // vista previa antes de descargar (por defecto true)
//     formato: 'a4' | 'presentacion', // formato inicial en vista previa o descarga ('a4' por defecto)
//     colores: 'fijos' | 'pagina', // paleta corporativa fija (por defecto) o la del tema en pantalla
//     unaHoja: true | false,      // informe de un equipo: achica todo (hasta 72%) para que quepa en una hoja
//     firmas: [{ nombre, cargo, dataUrl, width, height }] // firma(s) a mano al final del informe
//   });
// ============================================================================

import { fetchWithTimeout } from './utils.js?v=2026-12-22f';
import { fechaCL, fechasCL, horaCL, fechaRef, numCL, nombreArchivoPdf, SIN_INFO } from './formato-cl.js?v=2026-12-28c';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-30v2';
import { identidadPdf, subtituloPdf } from './pdf-diferido.js?v=2027-01-01v1';

// Medidas de la hoja (A4, mm): se definen en renderCorporatePdf según la escala.

// Paleta corporativa fija Tremor + ISA-101 (misma identidad visual en PDF y PPT).
// Fondo #FFFFFF / #F9FAFB y texto oscuro siempre; el azul (#3B82F6) solo marca
// gestión y el rojo queda reservado para estado Crítico (ISA-101). La franja y
// los acentos NO cambian con el tema salvo que se pida colores: 'pagina'.
const PDF_HEX = {
  navy: '#111827',
  navyLight: '#1F2937',
  navySoft: '#EFF6FF',
  accent: '#3B82F6',
  sky: '#E5E7EB',
  ink: '#111827',
  text: '#374151',
  muted: '#6B7280',
  line: '#E5E7EB',
  soft: '#F9FAFB',
  white: '#FFFFFF',
  critical: '#B91C1C',
  warning: '#B45309',
  normal: '#047857',
  info: '#1D4ED8',
  neutral: '#6B7280'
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
// se está viendo (Tremor claro u oscuro). El cuerpo sigue en fondo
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

// Texto secundario sobre la franja oscura.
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

import { ensureJsPDF } from './vendor-loader.js?v=2026-12-30v1';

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

// Identidad y subtítulo: una sola implementación en js/pdf-diferido.js (la usan las
// páginas sin cargar este motor); se reexportan para los que importan de aquí.
export { identidadPdf, subtituloPdf };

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

const MESES_LARGO_ES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

function fechaLargaPdf(date = new Date()) {
  const d = date instanceof Date && !isNaN(date) ? date : new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mes = MESES_LARGO_ES[d.getMonth()] || '';
  return `${dd} de ${mes} | ${d.getFullYear()}`;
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
  const [logo, background, bgImg] = await Promise.all([
    loadLogo(logoUrl),
    options.background === false ? Promise.resolve(null) : loadCoverBackground(bgUrl),
    options.background === false ? Promise.resolve(null) : cargarImagenHtml(bgUrl)
  ]);
  const assets = { JsPDF, C, now, logo, background, bgImg };

  const construirDoc = (modo) => {
    if (modo === 'presentacion') return renderCorporateDeckPdf(options, assets);
    let doc = null;
    if (options.unaHoja) {
      for (const escala of ESCALAS_UNA_HOJA) {
        const intento = renderCorporatePdf(options, assets, escala);
        if (intento.internal.getNumberOfPages() === 1) { doc = intento; break; }
      }
    }
    if (!doc) doc = renderCorporatePdf(options, assets, 1);
    return doc;
  };

  const formatoInicial = (options.formato === 'presentacion' || options.formato === '16:9') ? 'presentacion' : 'a4';
  const doc = construirDoc(formatoInicial);

  const fileName = options.fileName || nombreArchivoPdf(options.title || 'Reporte');
  const nombreSalida = (modo) => (
    modo === 'presentacion'
      ? fileName.replace(/\.pdf$/i, '') + (/_16x9\.pdf$/i.test(fileName) ? '' : '_16x9.pdf')
      : fileName
  );
  if (options.preview === false) {
    doc.save(nombreSalida(formatoInicial));
    return true;
  }
  return openPreview(doc, fileName, {
    formatoInicial,
    permitirCambioFormato: true,
    construirFormato: construirDoc
  });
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
    doc.rect(0, 0, 3.2, COVER_H, 'F');
    doc.rect(0, COVER_H, PAGE_W * 0.62, 1.1, 'F');
    fill(C.navySoft || C.sky);
    doc.rect(PAGE_W * 0.62, COVER_H, PAGE_W * 0.38, 1.1, 'F');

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
    doc.rect(0, 13, PAGE_W, 0.9, 'F');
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
    doc.rect(M, y + 2.1, 24, 0.95, 'F');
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
        fill(C.navy);
        doc.rect(x, y + 2, 1, rowH - 4, 'F');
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
    const all = items.slice(0, 8);
    if (!all.length) return;
    const porFila = all.length <= 4 ? all.length : (all.length <= 6 ? 3 : 4);
    const filas = [];
    for (let i = 0; i < all.length; i += porFila) filas.push(all.slice(i, i + porFila));
    const gap = 3;

    filas.forEach((list) => {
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
      y += h + (K ? 2.5 : 3);
    });
    y += K ? 0.5 : 1;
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
      const hh = (K ? 5 : 5.6) + (headLines - 1) * headStep;
      fill(C.navySoft || C.soft);
      doc.rect(M, y, CW, hh, 'F');
      fill(C.accent);
      doc.rect(M, y, CW, 0.6, 'F');
      font('bold', headSize);
      headWrapped.forEach((lines, i) => {
        ink(C.navy);
        doc.setCharSpace(0.15);
        const align = centered[i] ? 'center' : 'left';
        const tx = align === 'center' ? xs[i] + widths[i] / 2 : xs[i] + pad;
        lines.forEach((line, k) => txt(line, tx, y + 4.0 + k * headStep, { align }));
        doc.setCharSpace(0);
      });
      y += hh;
      draw(C.navy);
      doc.setLineWidth(0.45);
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
      fill(C.navySoft || C.soft);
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
        if (it.dataUrl) {
          fill(C.white);
          draw(C.line);
          doc.setLineWidth(0.2);
          doc.rect(x, y, cellW, imgH, 'FD');
          try { doc.addImage(it.dataUrl, formatoImagenPdf(it.dataUrl, 'JPEG'), x, y, cellW, imgH, undefined, 'FAST'); } catch (err) { avisarImagen(it.caption, err); }
        } else {
          fill(C.soft);
          doc.rect(x, y, cellW, imgH, 'F');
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

function renderCorporateDeckPdf(options, assets) {
  const { JsPDF, C, now, logo, bgImg } = assets;
  const W = 297;
  const H = 167;
  const MX = 12;
  const CW = W - MX * 2;
  const TOP = 29;
  const LIMIT = 151;
  const doc = new JsPDF({ orientation: 'landscape', unit: 'mm', format: [W, H], compress: true });

  const bgWatermark = recorteFondoDeck(bgImg, 1280, 720, 'rgba(249, 250, 251, 0.90)', 0.14);
  const bgBand = recorteFondoDeck(bgImg, 1280, 260, 'rgba(9, 14, 26, 0.78)', 1);
  const lineaRoja = lineaDegradadaRoja();

  const setFill = (c) => doc.setFillColor(c[0], c[1], c[2]);
  const setDraw = (c) => doc.setDrawColor(c[0], c[1], c[2]);
  const setInk = (c) => doc.setTextColor(c[0], c[1], c[2]);
  const fText = (t, x, yy, opts) => doc.text(sanitizePdfText(t), x, yy, opts);
  const toneRgb = (tone) => (tone === 'navy' || !C[tone] ? DECK_CPF.navy : C[tone]);
  const tintRgb = (tone) => TINT[tone] || TINT.info;

  const idCfg = identidadPdf();
  const ubiCfg = (CONFIG_PLANTA && CONFIG_PLANTA.ubicacion) || {};
  const organizacion = options.organizacion || idCfg.organizacion || '';
  const plantaBase = idCfg.planta || '';
  const plantaLabel = options.plantaLabel || (plantaBase ? (/^planta\b/i.test(plantaBase) ? plantaBase : `Planta ${plantaBase}`) : '');
  const ubicacion = options.ubicacion || [ubiCfg.zona || ubiCfg.region || '', (CONFIG_PLANTA && CONFIG_PLANTA.identidad && CONFIG_PLANTA.identidad.unidad) || ''].filter(Boolean).join(' | ');
  const reference = options.reference || `MON-${now.ref}`;

  const fitSize = (str, maxW, size, min, style) => {
    let s = size;
    doc.setFont('helvetica', style);
    doc.setFontSize(s);
    while (s > min && doc.getTextWidth(sanitizePdfText(str)) > maxW) {
      s -= 0.5;
      doc.setFontSize(s);
    }
    return s;
  };

  const fitLine = (str, maxW, size, min, style) => {
    const s = fitSize(str, maxW, size, min, style);
    let out = sanitizePdfText(str);
    if (doc.getTextWidth(out) <= maxW) return { text: out, size: s };
    while (out.length > 1 && doc.getTextWidth(out + '...') > maxW) out = out.slice(0, -1);
    return { text: out.trimEnd() + '...', size: s };
  };

  // ---------------- Lámina 1: Portada 16:9 ----------------
  if (bgWatermark) doc.addImage(bgWatermark, 'JPEG', 0, 0, W, H);
  else { setFill(DECK_CPF.canvasBg); doc.rect(0, 0, W, H, 'F'); }

  dibujarLogoAjustado(doc, logo, 18, 12, 118, 46, 'left');
  setFill(DECK_CPF.red);
  doc.rect(18, 60.5, 116, 1.4, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  setInk(DECK_CPF.slate);
  fText(`${organizacion}  ·  Monitoreo de Condiciones y Confiabilidad de Activos`, 18, 66.5);

  const bandY = 72;
  const bandH = 54;
  if (bgBand) doc.addImage(bgBand, 'JPEG', 0, bandY, W, bandH);
  else { setFill(DECK_CPF.navy); doc.rect(0, bandY, W, bandH, 'F'); }
  setFill(DECK_CPF.red);
  doc.rect(0, bandY, 4.5, bandH, 'F');

  const titRaw = sanitizePdfText(String(options.title || 'Reporte').toUpperCase());
  const titSize = fitSize(titRaw, W - 36, 24, 15, 'bold');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(titSize);
  setInk(DECK_CPF.white);
  if (doc.getTextWidth(titRaw) <= W - 36) {
    fText(titRaw, W - 16, bandY + 21, { align: 'right' });
  } else {
    const ls = doc.splitTextToSize(titRaw, W - 36).slice(0, 2);
    ls.forEach((ln, k) => fText(ln, W - 16, bandY + 17 + k * (titSize * 0.43), { align: 'right' }));
  }

  const subDeck = fitLine(options.subtitle || plantaLabel || subtituloPdf(), W - 36, 13.5, 9, 'normal');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(subDeck.size);
  setInk(DECK_CPF.white);
  fText(subDeck.text, W - 16, bandY + 34, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  setInk(DECK_CPF.navySoft);
  let refRightX = W - 16;
  if (options.status && options.status.text) {
    const stFit = fitLine(String(options.status.text).toUpperCase(), 92, 8.5, 6.5, 'bold');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(stFit.size);
    const pw = doc.getTextWidth(stFit.text) + 9;
    const px = W - 16 - pw;
    setFill(toneRgb(options.status.tone || 'info'));
    doc.roundedRect(px, bandY + 39.5, pw, 7.2, 3.6, 3.6, 'F');
    setInk(DECK_CPF.white);
    fText(stFit.text, px + pw / 2, bandY + 44.3, { align: 'center' });
    refRightX = px - 5;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  setInk(DECK_CPF.navySoft);
  fText(reference, refRightX, bandY + 44.8, { align: 'right' });

  // Pie de portada
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  setInk(DECK_CPF.navy);
  fText(fechaLargaPdf(new Date()), 18, 148.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  setInk(DECK_CPF.navy);
  fText(`MONCON Suite · ${organizacion}`, W - 16, 141.5, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  setInk(DECK_CPF.slate);
  fText(`Emitido ${now.day} · ${now.time}`, W - 16, 150, { align: 'right' });

  const metaResumen = (options.meta || []).slice(0, 3).map((m) => `${m.label}: ${celdaPdf(m.value) || '-'}`).join('  ·  ');
  const resumenPortada = metaResumen || `${(options.kpis || []).length} indicador(es)  ·  ${(options.sections || []).length} sección(es)`;
  const resFit = fitLine(resumenPortada, W - 36, 8.8, 6.8, 'normal');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(resFit.size);
  setInk(DECK_CPF.muted);
  fText(resFit.text, 18, 156.5);

  // Helper de lámina de contenido
  let y = TOP;
  const nuevaLamina = (prefijo, destacado) => {
    doc.addPage([W, H], 'landscape');
    if (bgWatermark) doc.addImage(bgWatermark, 'JPEG', 0, 0, W, H);
    else { setFill(DECK_CPF.canvasBg); doc.rect(0, 0, W, H, 'F'); }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    setInk(DECK_CPF.muted);
    fText(plantaLabel || subtituloPdf(), MX, 10.2);

    const pref = `${sanitizePdfText(prefijo)} | `;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16.5);
    setInk(DECK_CPF.navy);
    fText(pref, MX, 19.2);
    const prefW = doc.getTextWidth(pref);
    const maxDestW = W - MX - 54 - (MX + prefW);
    const dest = fitLine(destacado || '', Math.max(40, maxDestW), 16.5, 10, 'bold');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(dest.size);
    setInk(DECK_CPF.red);
    fText(dest.text, MX + prefW, 19.2);

    if (lineaRoja) doc.addImage(lineaRoja, 'JPEG', MX, 21.8, 195, 1.4);
    else { setFill(DECK_CPF.red); doc.rect(MX, 22, 160, 1.1, 'F'); }
    dibujarLogoAjustado(doc, logo, W - MX - 46, 5.5, 46, 17, 'right');
    y = TOP;
  };

  // ---------------- Lámina 2: Resumen Ejecutivo (KPIs + Meta) ----------------
  const kpis = Array.isArray(options.kpis) ? options.kpis.slice(0, 8) : [];
  const metas = Array.isArray(options.meta) ? options.meta : [];
  if (kpis.length || metas.length) {
    nuevaLamina('Resumen Ejecutivo', reference);
    if (kpis.length) {
      const porFila = kpis.length <= 4 ? kpis.length : (kpis.length <= 6 ? 3 : 4);
      const filasKpi = [];
      for (let i = 0; i < kpis.length; i += porFila) filasKpi.push(kpis.slice(i, i + porFila));
      const gap = 4.5;
      const kh = filasKpi.length > 1 ? 26 : 32;
      filasKpi.forEach((fila) => {
        const kw = (CW - gap * (fila.length - 1)) / fila.length;
        const prepK = fila.map((k) => {
          const valSize = filasKpi.length > 1 ? 15.5 : 18;
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(valSize);
          const valLines = doc.splitTextToSize(sanitizePdfText(celdaPdf(k.value) || '-'), kw - 10).slice(0, 2);
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(filasKpi.length > 1 ? 7.2 : 8);
          const subLines = k.sub ? doc.splitTextToSize(sanitizePdfText(k.sub), kw - 10).slice(0, 2) : [];
          return { k, valLines, subLines, valSize };
        });
        if (y + kh > LIMIT) nuevaLamina('Resumen Ejecutivo', `${reference} (cont.)`);
        prepK.forEach(({ k, valLines, subLines, valSize }, i) => {
          const x = MX + i * (kw + gap);
          const col = toneRgb(k.tone || 'info');
          setFill(tintRgb(k.tone || 'info'));
          setDraw(col);
          doc.setLineWidth(0.28);
          doc.roundedRect(x, y, kw, kh, 2, 2, 'FD');
          setFill(col);
          doc.rect(x, y, kw, 2.2, 'F');
          const lbl = fitLine(String(k.label || '').toUpperCase(), kw - 9, filasKpi.length > 1 ? 6.8 : 7.6, 5.4, 'bold');
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(lbl.size);
          setInk(col);
          fText(lbl.text, x + 5, y + (filasKpi.length > 1 ? 7.4 : 8.5));
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(valLines.length > 1 ? Math.max(12, valSize - 3) : valSize);
          setInk(col);
          const valBaseY = filasKpi.length > 1 ? 14.8 : 18.5;
          valLines.forEach((ln, n) => fText(ln, x + 5, y + (valLines.length > 1 ? valBaseY - 1.5 : valBaseY) + n * 4.8));
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(filasKpi.length > 1 ? 7.0 : 7.8);
          setInk(DECK_CPF.slate);
          const subBaseY = filasKpi.length > 1 ? 20.4 : 24.5;
          subLines.forEach((ln, n) => fText(ln, x + 5, y + subBaseY + n * 3.1));
        });
        y += kh + 4;
      });
      y += 2;
    }

    if (metas.length) {
      const gap = 4;
      const filas = [];
      let cur = [];
      metas.forEach((m) => {
        if (m && m.wide) {
          if (cur.length) filas.push(cur);
          filas.push([m]);
          cur = [];
          return;
        }
        cur.push(m);
        if (cur.length === 3) { filas.push(cur); cur = []; }
      });
      if (cur.length) filas.push(cur);
      filas.forEach((fila) => {
        const mw = (CW - gap * (fila.length - 1)) / fila.length;
        const prep = fila.map((m) => {
          const val = sanitizePdfText(celdaPdf(m && m.value) || '-');
          const sz = fitSize(val, mw - 10, 11.5, 8.2, 'bold');
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(sz);
          const ls = doc.splitTextToSize(val, mw - 10).slice(0, 3);
          return { m, sz, ls };
        });
        const mh = Math.max(19, ...prep.map((p) => 12 + p.ls.length * (p.sz * 0.44) + 3));
        if (y + mh > LIMIT) nuevaLamina('Resumen Ejecutivo', `${reference} (cont.)`);
        prep.forEach(({ m, sz, ls }, idx) => {
          const x = MX + idx * (mw + gap);
          setFill(DECK_CPF.white);
          setDraw(DECK_CPF.border);
          doc.setLineWidth(0.2);
          doc.roundedRect(x, y, mw, mh, 1.8, 1.8, 'FD');
          setFill(DECK_CPF.navy);
          doc.rect(x, y + 2, 1.4, mh - 4, 'F');
          const lbl = fitLine(String((m && m.label) || '').toUpperCase(), mw - 10, 7.2, 5.4, 'bold');
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(lbl.size);
          setInk(DECK_CPF.muted);
          fText(lbl.text, x + 5, y + 6.5);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(sz);
          setInk(DECK_CPF.navy);
          ls.forEach((ln, k) => fText(ln, x + 5, y + 12.8 + k * (sz * 0.44)));
        });
        y += mh + gap;
      });
    }
  }

  // ---------------- Láminas de secciones ----------------
  const drawDeckTable = (table, note, prefijo, titulo) => {
    const headers = (table.headers || []).map((h) => sanitizePdfText(h));
    if (!headers.length) return;
    const grupos = {};
    const rows = [];
    (table.rows || []).forEach((r) => {
      if (r && !Array.isArray(r) && r.grupo) {
        grupos[rows.length] = (grupos[rows.length] || []).concat(sanitizePdfText(r.grupo));
        return;
      }
      rows.push(headers.map((_, i) => sanitizePdfText(celdaPdf(r && r[i]))));
    });
    const size = headers.length >= 9 ? 7.2 : 8;
    const lineH = size * 0.48;
    const pad = 2.6;
    const rowPad = 3;
    const widths = (() => {
      if (Array.isArray(table.widths) && table.widths.length === headers.length) {
        const s = table.widths.reduce((a, b) => a + b, 0) || 1;
        return table.widths.map((f) => (f / s) * CW);
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(size);
      const stats = headers.map((h, i) => {
        const vals = rows.map((r) => String(r[i] ?? ''));
        const lens = vals.map((v) => Math.min(doc.getTextWidth(v), 120)).sort((a, b) => a - b);
        const p90 = lens.length ? lens[Math.min(lens.length - 1, Math.floor(lens.length * 0.9))] : 0;
        const hw = doc.getTextWidth(h.toUpperCase()) * 0.95;
        const min = Math.max(16, Math.min(Math.max(hw, 18) + pad * 2, 46));
        return { min, want: Math.max(min, p90 + pad * 2) };
      });
      const sumMin = stats.reduce((a, c) => a + c.min, 0);
      if (sumMin >= CW) return stats.map((c) => (c.min / sumMin) * CW);
      const sumWant = stats.reduce((a, c) => a + c.want, 0);
      if (sumWant <= CW) return stats.map((c) => (c.want / sumWant) * CW);
      const spare = CW - sumMin;
      const grow = stats.reduce((a, c) => a + (c.want - c.min), 0) || 1;
      return stats.map((c) => c.min + ((c.want - c.min) / grow) * spare);
    })();
    const xs = widths.reduce((acc, w, i) => { acc.push(i === 0 ? MX : acc[i - 1] + widths[i - 1]); return acc; }, []);

    const drawHeader = () => {
      const hh = 7.4;
      setFill(DECK_CPF.navy);
      doc.rect(MX, y, CW, hh, 'F');
      setFill(DECK_CPF.red);
      doc.rect(MX, y + hh, CW, 0.7, 'F');
      headers.forEach((h, i) => {
        const hf = fitLine(h.toUpperCase(), widths[i] - pad * 2, 6.8, 5, 'bold');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(hf.size);
        setInk(DECK_CPF.white);
        fText(hf.text, xs[i] + pad, y + 4.9);
      });
      y += hh + 0.8;
    };

    if (note) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      setInk(DECK_CPF.muted);
      doc.splitTextToSize(sanitizePdfText(note), CW).forEach((ln) => {
        if (y + 4 > LIMIT) nuevaLamina(prefijo, `${titulo} (cont.)`);
        doc.text(ln, MX, y + 2.6);
        y += 3.8;
      });
      y += 2;
    }

    drawHeader();
    rows.forEach((row, idx) => {
      (grupos[idx] || []).forEach((g) => {
        if (y + 6.5 > LIMIT) { nuevaLamina(prefijo, `${titulo} (cont.)`); drawHeader(); }
        setFill(DECK_CPF.navySoft);
        doc.rect(MX, y, CW, 5.6, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.2);
        setInk(DECK_CPF.navy);
        fText(g.toUpperCase(), MX + pad, y + 3.9);
        y += 5.6;
      });
      const cells = row.map((c, i) => {
        doc.setFont(i === 0 ? 'bold' : 'normal', size);
        return doc.splitTextToSize(c || '-', widths[i] - pad * 2);
      });
      const nLines = Math.max(1, ...cells.map((c) => c.length));
      const rh = Math.min(LIMIT - TOP - 10, nLines * lineH + rowPad);
      if (y + rh > LIMIT) { nuevaLamina(prefijo, `${titulo} (cont.)`); drawHeader(); }
      const tone = table.highlight && table.highlight[idx];
      if (tone) {
        setFill(tintRgb(tone));
        doc.rect(MX, y, CW, rh, 'F');
      } else if (idx % 2 === 1) {
        setFill(DECK_CPF.cardBg);
        doc.rect(MX, y, CW, rh, 'F');
      }
      const maxL = Math.max(1, Math.floor((rh - rowPad + 0.5) / lineH));
      cells.forEach((ls, i) => {
        doc.setFont('helvetica', i === 0 ? 'bold' : 'normal');
        doc.setFontSize(size);
        setInk(i === 0 ? DECK_CPF.navy : DECK_CPF.slate);
        ls.slice(0, maxL).forEach((ln, k) => doc.text(ln, xs[i] + pad, y + 3.8 + k * lineH));
      });
      setDraw(DECK_CPF.border);
      doc.setLineWidth(0.15);
      doc.line(MX, y + rh, MX + CW, y + rh);
      y += rh;
    });
    y += 4;
  };

  (options.sections || []).forEach((section, sIdx) => {
    const num = String(sIdx + 1).padStart(2, '0');
    const prefijo = `Sección ${num}`;
    const titulo = String(section.heading || `Detalle ${num}`).toUpperCase();
    nuevaLamina(prefijo, titulo);

    if (section.table) {
      drawDeckTable(section.table, section.note, prefijo, titulo);
    }
    if (section.image && section.image.dataUrl) {
      const maxW = CW - 8;
      const maxH = section.image.caption ? 100 : 108;
      let iw = maxW;
      let ih = section.image.height && section.image.width ? (section.image.height / section.image.width) * iw : maxH;
      if (ih > maxH) { iw *= maxH / ih; ih = maxH; }
      if (y + ih + 8 > LIMIT) nuevaLamina(prefijo, `${titulo} (gráfico)`);
      setFill(DECK_CPF.white);
      setDraw(DECK_CPF.border);
      doc.setLineWidth(0.25);
      doc.roundedRect(MX, y, CW, ih + 6, 2, 2, 'FD');
      try { doc.addImage(section.image.dataUrl, formatoImagenPdf(section.image.dataUrl, 'PNG'), MX + (CW - iw) / 2, y + 3, iw, ih); } catch (err) { avisarImagen(section.image.caption, err); }
      y += ih + 9;
      if (section.image.caption) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.6);
        setInk(DECK_CPF.muted);
        doc.splitTextToSize(sanitizePdfText(section.image.caption), CW).forEach((ln) => {
          if (y + 3.8 <= LIMIT) { doc.text(ln, MX, y); y += 3.6; }
        });
        y += 2;
      }
    }
    if (section.gallery && Array.isArray(section.gallery.items) && section.gallery.items.length) {
      const items = section.gallery.items;
      const cols = Math.max(2, Math.min(4, section.gallery.columns || 3));
      const gap = 5;
      const cellW = (CW - gap * (cols - 1)) / cols;
      const ratio = section.gallery.ratio || 0.72;
      const imgH = Math.min(cols <= 2 ? 78 : 54, cellW * ratio);
      for (let i = 0; i < items.length; i += cols) {
        const fila = items.slice(i, i + cols);
        const rowH = imgH + 10;
        if (y + rowH > LIMIT) nuevaLamina(prefijo, `${titulo} (cont.)`);
        fila.forEach((it, k) => {
          const x = MX + k * (cellW + gap);
          setFill(it.dataUrl ? DECK_CPF.white : DECK_CPF.cardBg);
          setDraw(DECK_CPF.border);
          doc.setLineWidth(0.2);
          doc.rect(x, y, cellW, rowH, 'FD');
          if (it.dataUrl) {
            try { doc.addImage(it.dataUrl, formatoImagenPdf(it.dataUrl, 'JPEG'), x, y, cellW, imgH, undefined, 'FAST'); } catch (err) { avisarImagen(it.caption, err); }
          } else {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(7);
            setInk(DECK_CPF.muted);
            fText('Sin imagen', x + cellW / 2, y + imgH / 2, { align: 'center' });
          }
          setFill(toneRgb(it.tone || 'info'));
          doc.rect(x, y, cellW, 1.4, 'F');
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(6.9);
          setInk(DECK_CPF.slate);
          const cls = recortarTextoLineas(doc, it.caption || '', cellW - 4, 2);
          cls.forEach((ln, n) => doc.text(ln, x + 2, y + imgH + 3.8 + n * 3.1));
        });
        y += rowH + 4;
      }
      if (section.gallery.note) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.4);
        setInk(DECK_CPF.muted);
        doc.splitTextToSize(sanitizePdfText(section.gallery.note), CW).forEach((ln) => { if (y + 4 <= LIMIT) { doc.text(ln, MX, y); y += 3.6; } });
      }
    }
    if (section.paragraphs && Array.isArray(section.paragraphs) && section.paragraphs.length) {
      const bar = toneRgb(section.tone || 'info');
      const bg = tintRgb(section.tone || 'info');
      const lines = [];
      section.paragraphs.forEach((p, idx) => {
        const item = typeof p === 'string' ? { text: p, bold: false } : p;
        doc.setFont('helvetica', item.bold ? 'bold' : 'normal');
        doc.setFontSize(9.2);
        doc.splitTextToSize(sanitizePdfText(item.text), CW - 14).forEach((ln) => lines.push({ text: ln, bold: item.bold }));
        if (idx < section.paragraphs.length - 1) lines.push({ text: '', bold: false });
      });
      const paso = 4.6;
      let from = 0;
      while (from < lines.length) {
        const fit = Math.max(1, Math.floor((LIMIT - y - 10) / paso));
        const chunk = lines.slice(from, from + fit);
        const bh = chunk.length * paso + 8;
        if (y + bh > LIMIT && y > TOP) { nuevaLamina(prefijo, `${titulo} (cont.)`); continue; }
        setFill(bg);
        doc.roundedRect(MX, y, CW, bh, 2, 2, 'F');
        setFill(bar);
        doc.roundedRect(MX, y, 1.8, bh, 0.9, 0.9, 'F');
        let ty = y + 5.6;
        chunk.forEach((ln) => {
          doc.setFont('helvetica', ln.bold ? 'bold' : 'normal');
          doc.setFontSize(9.2);
          setInk(ln.bold ? DECK_CPF.navy : DECK_CPF.slate);
          doc.text(ln.text, MX + 6, ty);
          ty += paso;
        });
        from += chunk.length;
        y += bh + 4;
        if (from < lines.length) nuevaLamina(prefijo, `${titulo} (cont.)`);
      }
    }
    if (section.timeline && Array.isArray(section.timeline.items) && section.timeline.items.length) {
      const items = ordenarCronologico(section.timeline.items);
      const xLine = MX + 32;
      const xText = xLine + 6;
      const wText = W - MX - xText;
      items.forEach((it, idx) => {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.8);
        const titL = doc.splitTextToSize(sanitizePdfText(it.titulo || '-'), wText);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        const detL = it.detalle ? doc.splitTextToSize(sanitizePdfText(it.detalle), wText) : [];
        const h = 3.5 + titL.length * 4.1 + detL.length * 3.7 + 3;
        if (y + h > LIMIT) nuevaLamina(prefijo, `${titulo} (cont.)`);
        setDraw(DECK_CPF.border);
        doc.setLineWidth(0.5);
        if (idx < items.length - 1) doc.line(xLine, y + 2.2, xLine, y + h + 1);
        setFill(toneRgb(it.tone || 'info'));
        doc.circle(xLine, y + 2.2, 1.5, 'F');
        const fTxt = fitLine(fechaCL(it.fecha, it.fecha || 's/f'), 28, 8.2, 6.2, 'bold');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(fTxt.size);
        setInk(DECK_CPF.navy);
        fText(fTxt.text, xLine - 4, y + 3.4, { align: 'right' });
        let ty = y + 3.4;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.8);
        setInk(DECK_CPF.navy);
        titL.forEach((ln) => { doc.text(ln, xText, ty); ty += 4.1; });
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        setInk(DECK_CPF.slate);
        detL.forEach((ln) => { doc.text(ln, xText, ty); ty += 3.7; });
        y += h;
      });
    }
  });

  // Firmas a mano si vienen en el reporte
  const firmas = (options.firmas || []).filter((f) => f && f.dataUrl);
  if (firmas.length) {
    const ancho = Math.min(72, (CW - 8 * (firmas.length - 1)) / firmas.length);
    const altoFirma = 20;
    if (y + altoFirma + 16 > LIMIT) nuevaLamina('Validación', 'FIRMAS');
    y += 6;
    firmas.forEach((f, i) => {
      const x = W - MX - (firmas.length - i) * ancho - (firmas.length - 1 - i) * 8;
      const r = f.width && f.height ? Math.min(ancho / f.width, altoFirma / f.height) : altoFirma / 40;
      const fw = f.width && f.height ? f.width * r : ancho;
      const fh = f.width && f.height ? f.height * r : altoFirma;
      try { doc.addImage(f.dataUrl, formatoImagenPdf(f.dataUrl, 'PNG'), x + (ancho - fw) / 2, y + (altoFirma - fh), fw, fh); } catch (err) { avisarImagen(f.nombre, err); }
      setDraw(DECK_CPF.navy);
      doc.setLineWidth(0.3);
      doc.line(x, y + altoFirma + 1, x + ancho, y + altoFirma + 1);
      const nom = fitLine(f.nombre || ' ', ancho, 8.2, 6.5, 'bold');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(nom.size);
      setInk(DECK_CPF.navy);
      fText(nom.text, x + ancho / 2, y + altoFirma + 5, { align: 'center' });
      const cargo = fitLine(f.cargo || '', ancho, 7.2, 6, 'normal');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(cargo.size);
      setInk(DECK_CPF.muted);
      fText(cargo.text, x + ancho / 2, y + altoFirma + 8.6, { align: 'center' });
    });
  }

  // Pie unificado en todas las láminas interiores (sin contraportada oscura)
  const totalPaginas = doc.internal.getNumberOfPages();
  for (let p = 2; p <= totalPaginas; p++) {
    doc.setPage(p);
    setDraw(DECK_CPF.border);
    doc.setLineWidth(0.2);
    doc.line(MX, 155, W - MX, 155);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.6);
    setInk(DECK_CPF.navy);
    fText(ubicacion, MX, 161.2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.6);
    setInk(DECK_CPF.muted);
    fText(`MONCON Suite · ${reference}`, W / 2, 161.2, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    setInk(DECK_CPF.navy);
    fText(`${organizacion}  ·  Pág. ${p}/${totalPaginas}`, W - MX, 161.2, { align: 'right' });
  }

  return doc;
}

function openPreview(doc, fileName, opts = {}) {
  return new Promise((resolve) => {
    const permitirCambio = Boolean(opts.permitirCambioFormato && typeof opts.construirFormato === 'function');
    let formatoActual = opts.formatoInicial === 'presentacion' ? 'presentacion' : 'a4';
    let docActual = doc;
    let url = docActual.output('bloburl');
    const nombrePara = (modo) => (
      modo === 'presentacion'
        ? fileName.replace(/\.pdf$/i, '') + (/_16x9\.pdf$/i.test(fileName) ? '' : '_16x9.pdf')
        : fileName
    );
    let nombreActual = nombrePara(formatoActual);
    const textoPaginas = () => {
      const n = docActual.internal.getNumberOfPages();
      if (formatoActual === 'presentacion') return `${n} ${n === 1 ? 'lámina' : 'láminas'} · 16:9`;
      return `${n} ${n === 1 ? 'página' : 'páginas'} · A4`;
    };
    const estiloBtnFormato = (activo) => (
      activo
        ? 'color: #FFFFFF !important; background-color: #2563EB !important; border-color: #2563EB !important;'
        : 'color: #111827 !important; background-color: #FFFFFF !important; border-color: #E5E7EB !important;'
    );
    const selectorHtml = permitirCambio ? `
      <div role="group" aria-label="Formato de exportación PDF" class="inline-flex items-center gap-1 shrink-0">
        <button type="button" data-pdf-formato="a4" aria-pressed="${formatoActual === 'a4'}" class="px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition" style="${estiloBtnFormato(formatoActual === 'a4')}">Informe A4</button>
        <button type="button" data-pdf-formato="presentacion" aria-pressed="${formatoActual === 'presentacion'}" class="px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition" style="${estiloBtnFormato(formatoActual === 'presentacion')}">Presentación 16:9</button>
      </div>
    ` : '';

    const overlay = document.createElement('div');
    overlay.id = 'moncon-pdf-preview';
    overlay.className = 'fixed inset-0 z-[10002] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6';
    overlay.style.colorScheme = 'light';
    overlay.innerHTML = `
      <div role="dialog" aria-modal="true" aria-label="Vista previa del PDF" class="w-full max-w-5xl h-full max-h-[92vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden text-slate-900" style="color: #111827 !important; background-color: #FFFFFF !important;">
        <div class="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 bg-slate-50" style="background-color: #F9FAFB !important; border-color: #E5E7EB !important;">
          <div class="min-w-0">
            <p class="text-[10px] font-bold uppercase tracking-[0.18em]" style="color: #1D4ED8 !important;">Vista previa del reporte</p>
            <h2 data-pdf-titulo class="text-sm font-extrabold text-slate-900 truncate" style="color: #111827 !important;">${escapeAttr(nombreActual)}</h2>
          </div>
          <div class="flex items-center gap-3 shrink-0">
            ${selectorHtml}
            <span data-pdf-paginas class="text-[11px] font-mono text-slate-500" style="color: #6B7280 !important;">${textoPaginas()}</span>
            <button type="button" data-pdf-close class="w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-200 transition" aria-label="Cerrar vista previa" style="color: #6B7280 !important;"><i class="fa-solid fa-xmark"></i></button>
          </div>
        </div>
        <div class="flex-1 min-h-0 bg-slate-200" style="background-color: #E5E7EB !important;">
          <iframe title="Vista previa PDF" src="${url}" class="w-full h-full border-0"></iframe>
        </div>
        <div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 px-5 py-3.5 border-t border-slate-200 bg-white" style="background-color: #FFFFFF !important; border-color: #E5E7EB !important;">
          <button type="button" data-pdf-close class="px-4 py-2.5 rounded-lg text-xs font-semibold bg-white hover:bg-slate-50 text-slate-600 border border-slate-200 transition" style="color: #374151 !important; background-color: #FFFFFF !important; border-color: #E5E7EB !important;">Cancelar</button>
          <button type="button" data-pdf-print class="px-4 py-2.5 rounded-lg text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 transition" style="color: #111827 !important; background-color: #F3F4F6 !important; border-color: #E5E7EB !important;"><i class="fa-solid fa-print mr-1"></i>Imprimir</button>
          <button type="button" data-pdf-save class="px-4 py-2.5 rounded-lg text-xs font-bold text-white transition" style="color: #FFFFFF !important; background-color: #2563EB !important;"><i class="fa-solid fa-file-arrow-down mr-1"></i>Descargar PDF</button>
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

    const cambiarFormato = (nuevo) => {
      if (!permitirCambio || nuevo === formatoActual) return;
      formatoActual = nuevo;
      docActual = opts.construirFormato(nuevo);
      const urlAnterior = url;
      url = docActual.output('bloburl');
      nombreActual = nombrePara(nuevo);
      const frame = overlay.querySelector('iframe');
      if (frame) frame.src = url;
      const h2 = overlay.querySelector('[data-pdf-titulo]');
      if (h2) h2.textContent = escapeAttr(nombreActual);
      const pag = overlay.querySelector('[data-pdf-paginas]');
      if (pag) pag.textContent = textoPaginas();
      overlay.querySelectorAll('[data-pdf-formato]').forEach((b) => {
        const activo = b.getAttribute('data-pdf-formato') === nuevo;
        b.setAttribute('aria-pressed', String(activo));
        b.setAttribute('style', estiloBtnFormato(activo));
      });
      setTimeout(() => URL.revokeObjectURL(urlAnterior), 500);
    };

    overlay.addEventListener('click', (event) => {
      const btnFmt = event.target.closest('[data-pdf-formato]');
      if (btnFmt) {
        cambiarFormato(btnFmt.getAttribute('data-pdf-formato'));
        return;
      }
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
        docActual.save(nombreActual);
        finish(true);
      }
    });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(overlay);
  });
}

// ============================================================================
// CONSTANTES Y HELPERS COMPARTIDOS PARA DECK 16:9 (usados por renderCorporateDeckPdf)
// ============================================================================
const DECK_CPF = {
  navy: [17, 24, 39],        // #111827 (Tremor gray-900)
  navySoft: [239, 246, 255], // #EFF6FF (blue-50)
  barFoot: [243, 244, 246],  // #F3F4F6 (gray-100)
  cardBg: [249, 250, 251],   // #F9FAFB (gray-50)
  canvasBg: [249, 250, 251], // #F9FAFB (gray-50)
  red: [59, 130, 246],       // #3B82F6 (acento de gestión Tremor; rojo solo en Crítico ISA-101)
  slate: [55, 65, 81],       // #374151 (gray-700)
  muted: [107, 114, 128],    // #6B7280 (gray-500)
  border: [229, 231, 235],   // #E5E7EB (gray-200)
  white: [255, 255, 255]
};

function cargarImagenHtml(url) {
  return new Promise((resolve) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => resolve(null);
    el.src = url;
  });
}

function recorteFondoDeck(img, W, H, overlayRgba, alphaImg = 1) {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#F5F7FB';
    ctx.fillRect(0, 0, W, H);
    if (img && img.naturalWidth && img.naturalHeight) {
      ctx.save();
      ctx.globalAlpha = alphaImg;
      const scale = Math.max(W / img.naturalWidth, H / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
      ctx.restore();
    }
    if (overlayRgba) {
      ctx.fillStyle = overlayRgba;
      ctx.fillRect(0, 0, W, H);
    }
    return canvas.toDataURL('image/jpeg', 0.84);
  } catch {
    return null;
  }
}

function lineaDegradadaRoja(W = 600, H = 10) {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, 'rgba(59, 130, 246, 1)');
    g.addColorStop(0.65, 'rgba(59, 130, 246, 0.35)');
    g.addColorStop(1, 'rgba(59, 130, 246, 0)');
    ctx.fillStyle = '#F9FAFB';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    return canvas.toDataURL('image/jpeg', 0.9);
  } catch {
    return null;
  }
}

function dibujarLogoAjustado(doc, logo, x, y, maxW, maxH, align = 'left') {
  if (!logo || !logo.dataUrl || !logo.w || !logo.h) return;
  const r = Math.min(maxW / logo.w, maxH / logo.h);
  const w = logo.w * r;
  const h = logo.h * r;
  const dx = align === 'right' ? (x + maxW - w) : (align === 'center' ? (x + (maxW - w) / 2) : x);
  const dy = y + (maxH - h) / 2;
  try { doc.addImage(logo.dataUrl, formatoImagenPdf(logo.dataUrl, 'PNG'), dx, dy, w, h); } catch (err) { avisarImagen('logo', err); }
}

function recortarTextoLineas(doc, raw, maxW, maxLines) {
  const txt = sanitizePdfText(raw || '');
  const lines = doc.splitTextToSize(txt, maxW);
  if (lines.length <= maxLines) return lines;
  const out = lines.slice(0, maxLines);
  const last = String(out[maxLines - 1] || '');
  out[maxLines - 1] = last.length > 3 ? `${last.slice(0, Math.max(0, last.length - 3)).trimEnd()}...` : `${last}...`;
  return out;
}

// ============================================================================
// PALETA TREMOR CLARO + SEMÁFORO ISA-101 (Boletín A4 y Presentación 16:9)
// ----------------------------------------------------------------------------
// Reutiliza el mismo motor único (jsPDF bajo demanda, sanitización Latin-1,
// vista previa openPreview y logo corporativo desde CONFIG_PLANTA).
// El color de acento (#3B82F6) solo marca gestión; el semáforo ISA-101 solo
// marca estado. Fondo claro con contraste AA; contraportada Tremor oscura.
// ============================================================================
const TREMOR_PDF = {
  canvas: [249, 250, 251],       // #F9FAFB
  white: [255, 255, 255],        // #FFFFFF
  surfaceSoft: [243, 244, 246],  // #F3F4F6
  border: [229, 231, 235],       // #E5E7EB
  borderStrong: [209, 213, 219], // #D1D5DB
  ink: [17, 24, 39],             // #111827
  inkSoft: [55, 65, 81],         // #374151
  muted: [107, 114, 128],        // #6B7280
  accent: [59, 130, 246],        // #3B82F6
  accentText: [29, 78, 216],     // #1D4ED8
  accentSoft: [239, 246, 255],   // #EFF6FF
  accentBorder: [191, 219, 254], // #BFDBFE
  darkBg: [9, 14, 26],           // #090E1A
  darkMuted: [156, 163, 175]     // #9CA3AF
};

const TREMOR_ISA = {
  critical: { solid: [220, 38, 38], text: [185, 28, 28], bg: [254, 242, 242], border: [254, 202, 202] },
  high: { solid: [249, 115, 22], text: [194, 65, 12], bg: [255, 247, 237], border: [254, 215, 170] },
  medium: { solid: [234, 179, 8], text: [161, 98, 7], bg: [254, 252, 232], border: [254, 240, 138] },
  resolved: { solid: [21, 128, 61], text: [4, 120, 87], bg: [236, 253, 245], border: [167, 243, 208] },
  info: { solid: [59, 130, 246], text: [29, 78, 216], bg: [239, 246, 255], border: [191, 219, 254] },
  neutral: { solid: [107, 114, 128], text: [75, 85, 99], bg: [243, 244, 246], border: [229, 231, 235] }
};

function isaDe(tone) {
  return TREMOR_ISA[tone] || TREMOR_ISA.neutral;
}

function dibujarBadgePildora(doc, texto, x, y, tone, fontSize = 6.5, maxW = 42) {
  const pal = isaDe(tone);
  const label = sanitizePdfText(String(texto || '').toUpperCase());
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(fontSize);
  let out = label;
  while (out.length > 2 && doc.getTextWidth(out) + 5 > maxW) out = out.slice(0, -1);
  if (out !== label) out = `${out.trimEnd()}..`;
  const pw = Math.min(maxW, doc.getTextWidth(out) + 5.2);
  const ph = fontSize * 0.42 + 2.3;
  doc.setFillColor(pal.bg[0], pal.bg[1], pal.bg[2]);
  doc.setDrawColor(pal.border[0], pal.border[1], pal.border[2]);
  doc.setLineWidth(0.22);
  doc.roundedRect(x, y, pw, ph, ph / 2, ph / 2, 'FD');
  doc.setTextColor(pal.text[0], pal.text[1], pal.text[2]);
  doc.text(out, x + pw / 2, y + ph - 1.55, { align: 'center' });
  return pw;
}

function dibujarKpiCardTremor(doc, x, y, w, h, label, valor, sub, tone = 'info', sizeVal = 17) {
  const pal = isaDe(tone);
  doc.setFillColor(TREMOR_PDF.canvas[0], TREMOR_PDF.canvas[1], TREMOR_PDF.canvas[2]);
  doc.setDrawColor(TREMOR_PDF.border[0], TREMOR_PDF.border[1], TREMOR_PDF.border[2]);
  doc.setLineWidth(0.25);
  doc.roundedRect(x, y, w, h, 1.8, 1.8, 'FD');
  doc.setFillColor(pal.solid[0], pal.solid[1], pal.solid[2]);
  doc.roundedRect(x, y, w, 1.4, 0.7, 0.7, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(TREMOR_PDF.muted[0], TREMOR_PDF.muted[1], TREMOR_PDF.muted[2]);
  doc.text(sanitizePdfText(String(label || '').toUpperCase()), x + 3.2, y + 5.8);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(sizeVal);
  const valCol = tone === 'info' ? TREMOR_PDF.ink : pal.text;
  doc.setTextColor(valCol[0], valCol[1], valCol[2]);
  doc.text(sanitizePdfText(String(valor ?? '0')), x + 3.2, y + (h > 22 ? 14.2 : 12.6));
  if (sub) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(TREMOR_PDF.muted[0], TREMOR_PDF.muted[1], TREMOR_PDF.muted[2]);
    const subL = recortarTextoLineas(doc, sub, w - 6.4, 1)[0];
    doc.text(subL, x + 3.2, y + h - 2.8);
  }
}

function dibujarBarraSemaforoTremor(doc, x, y, w, distribucion) {
  const items = (Array.isArray(distribucion) ? distribucion : []).filter((d) => Number(d.cantidad) > 0);
  const total = items.reduce((s, d) => s + Number(d.cantidad || 0), 0);
  const barH = 3.6;
  doc.setFillColor(TREMOR_PDF.surfaceSoft[0], TREMOR_PDF.surfaceSoft[1], TREMOR_PDF.surfaceSoft[2]);
  doc.roundedRect(x, y, w, barH, 1.8, 1.8, 'F');
  if (total > 0) {
    let cx = x;
    items.forEach((d, idx) => {
      const segW = idx === items.length - 1 ? Math.max(0.8, x + w - cx) : Math.max(1.2, (Number(d.cantidad) / total) * w);
      const pal = isaDe(d.tono);
      doc.setFillColor(pal.solid[0], pal.solid[1], pal.solid[2]);
      doc.rect(cx, y, Math.min(segW, x + w - cx), barH, 'F');
      cx += segW;
    });
    doc.setDrawColor(TREMOR_PDF.border[0], TREMOR_PDF.border[1], TREMOR_PDF.border[2]);
    doc.setLineWidth(0.2);
    doc.roundedRect(x, y, w, barH, 1.8, 1.8, 'S');
  }
  let lx = x;
  const ly = y + barH + 4.4;
  (Array.isArray(distribucion) ? distribucion : []).forEach((d) => {
    const pal = isaDe(d.tono);
    doc.setFillColor(pal.solid[0], pal.solid[1], pal.solid[2]);
    doc.circle(lx + 1.3, ly - 1.1, 1.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(TREMOR_PDF.ink[0], TREMOR_PDF.ink[1], TREMOR_PDF.ink[2]);
    const txt = sanitizePdfText(`${d.etiqueta}: ${d.cantidad} (${d.pctCL || `${numCL(d.pct || 0, 1)}%`})`);
    doc.text(txt, lx + 3.6, ly);
    lx += doc.getTextWidth(txt) + 8.5;
  });
}

function dibujarPlaceholderFoto(doc, x, y, w, h, tecnica) {
  doc.setFillColor(TREMOR_PDF.surfaceSoft[0], TREMOR_PDF.surfaceSoft[1], TREMOR_PDF.surfaceSoft[2]);
  doc.setDrawColor(TREMOR_PDF.border[0], TREMOR_PDF.border[1], TREMOR_PDF.border[2]);
  doc.setLineWidth(0.2);
  doc.roundedRect(x, y, w, h, 1.4, 1.4, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.3);
  doc.setTextColor(TREMOR_PDF.muted[0], TREMOR_PDF.muted[1], TREMOR_PDF.muted[2]);
  doc.text('SIN FOTO', x + w / 2, y + h / 2 - (tecnica ? 0.8 : -0.8), { align: 'center' });
  if (tecnica) {
    const tL = recortarTextoLineas(doc, tecnica, w - 4, 1)[0];
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.8);
    doc.setTextColor(TREMOR_PDF.accentText[0], TREMOR_PDF.accentText[1], TREMOR_PDF.accentText[2]);
    doc.text(tL, x + w / 2, y + h / 2 + 2.6, { align: 'center' });
  }
}

/**
 * Genera el Boletín Ejecutivo Tremor de hallazgos en A4 vertical (210×297 mm):
 * resumen ejecutivo directo en página 1 (4 KPIs, barra semáforo ISA-101 y
 * estado por área) seguido de fichas horizontales con foto, seguimiento y gestión.
 */
export async function generateHallazgosBoletinPdf(opciones = {}) {
  const JsPDF = await getJsPdf();
  const logoUrl = opciones.logoUrl || new URL('../assets/logo-cpf.png', import.meta.url).href;
  const logo = await loadLogo(logoUrl);

  const W = 210;
  const H = 297;
  const MX = 12;
  const CW = W - MX * 2;
  const LIMIT_Y = H - 18;
  const doc = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });

  const setFill = (c) => doc.setFillColor(c[0], c[1], c[2]);
  const setDraw = (c) => doc.setDrawColor(c[0], c[1], c[2]);
  const setInk = (c) => doc.setTextColor(c[0], c[1], c[2]);
  const fText = (t, x, y, opts) => doc.text(sanitizePdfText(t), x, y, opts);

  const idCfg = identidadPdf();
  const ubiCfg = (CONFIG_PLANTA && CONFIG_PLANTA.ubicacion) || {};
  const organizacion = opciones.organizacion || idCfg.organizacion || '';
  const plantaBase = idCfg.planta || '';
  const plantaLabel = opciones.plantaLabel || (plantaBase ? (/^planta\b/i.test(plantaBase) ? plantaBase : `Planta ${plantaBase}`) : '');
  const ubicacion = opciones.ubicacion || [ubiCfg.zona || ubiCfg.region || '', (CONFIG_PLANTA && CONFIG_PLANTA.identidad && CONFIG_PLANTA.identidad.unidad) || ''].filter(Boolean).join(' | ');
  const responsable = opciones.responsable || (CONFIG_PLANTA && CONFIG_PLANTA.identidad && CONFIG_PLANTA.identidad.equipo) || '';
  const k = opciones.kpis || { total: 0, activos: 0, criticos: 0, altos: 0, medios: 0, vencidos: 0, resueltos: 0, equipos: 0, pctResolucionCL: '0%' };
  const dist = Array.isArray(opciones.distribucionSev) ? opciones.distribucionSev : [];
  const areas = Array.isArray(opciones.porArea) ? opciones.porArea : [];
  const grupos = Array.isArray(opciones.grupos) ? opciones.grupos : [];

  const pintarCabeceraPagina = (esPrimera) => {
    setFill(TREMOR_PDF.accent);
    doc.rect(0, 0, W, 1.8, 'F');
    if (esPrimera) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      setInk(TREMOR_PDF.accentText);
      fText(`${opciones.semanaPms || ''}  ·  ${opciones.reference || ''}`.replace(/^\s*·\s*|\s*·\s*$/g, ''), MX, 11.5);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(17.5);
      setInk(TREMOR_PDF.ink);
      fText(String(opciones.titulo || 'Registro de hallazgos').toUpperCase(), MX, 19.2);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      setInk(TREMOR_PDF.muted);
      const subLine = recortarTextoLineas(doc, opciones.subtitulo || `${plantaLabel} · Emitido ${opciones.fechaEmisionCL || fechaCL(new Date())}`, CW - 48, 1)[0];
      fText(subLine, MX, 24.2);
      dibujarLogoAjustado(doc, logo, W - MX - 42, 7.5, 42, 16, 'right');
      setDraw(TREMOR_PDF.border);
      doc.setLineWidth(0.3);
      doc.line(MX, 27.5, W - MX, 27.5);
      return 32.5;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    setInk(TREMOR_PDF.ink);
    fText(`${String(opciones.titulo || 'Registro de hallazgos').toUpperCase()}  ·  `, MX, 11.5);
    const pw = doc.getTextWidth(sanitizePdfText(`${String(opciones.titulo || 'Registro de hallazgos').toUpperCase()}  ·  `));
    setInk(TREMOR_PDF.accentText);
    fText(opciones.semanaPms || plantaLabel, MX + pw, 11.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    setInk(TREMOR_PDF.muted);
    fText(`${opciones.reference || ''}  ·  Emitido ${opciones.fechaEmisionCL || fechaCL(new Date())}`, MX, 15.6);
    dibujarLogoAjustado(doc, logo, W - MX - 30, 5.2, 30, 11, 'right');
    setDraw(TREMOR_PDF.border);
    doc.setLineWidth(0.25);
    doc.line(MX, 18.2, W - MX, 18.2);
    return 23;
  };

  let y = pintarCabeceraPagina(true);

  // Resumen ejecutivo (4 KPIs Tremor + barra semáforo + grilla de áreas)
  const kpiGap = 3.5;
  const kpiW = (CW - kpiGap * 3) / 4;
  const kpiH = 22.5;
  dibujarKpiCardTremor(doc, MX, y, kpiW, kpiH, 'Activos', k.activos, `${k.equipos || 0} equipo(s) en registro`, 'info', 17.5);
  dibujarKpiCardTremor(doc, MX + (kpiW + kpiGap), y, kpiW, kpiH, 'Críticos activos', k.criticos, k.criticos > 0 ? 'Atención prioritaria' : 'Sin críticos activos', k.criticos > 0 ? 'critical' : 'resolved', 17.5);
  dibujarKpiCardTremor(doc, MX + (kpiW + kpiGap) * 2, y, kpiW, kpiH, 'Severidad alta', k.altos ?? 0, 'Planificar intervención', (k.altos ?? 0) > 0 ? 'high' : 'neutral', 17.5);
  dibujarKpiCardTremor(doc, MX + (kpiW + kpiGap) * 3, y, kpiW, kpiH, 'Resueltos', k.resueltos, `Tasa cierre: ${k.pctResolucionCL || '0%'}`, 'resolved', 17.5);
  y += kpiH + 4;

  // Bloque barra semáforo ISA-101 + metadatos de filtro
  setFill(TREMOR_PDF.white);
  setDraw(TREMOR_PDF.border);
  doc.setLineWidth(0.25);
  doc.roundedRect(MX, y, CW, 17, 1.8, 1.8, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  setInk(TREMOR_PDF.muted);
  fText('DISTRIBUCIÓN POR SEVERIDAD (ISA-101)', MX + 3.5, y + 4.8);
  const metaFiltro = sanitizePdfText(`${opciones.equipoTexto ? `Equipo: ${opciones.equipoTexto}  ·  ` : ''}Estado: ${opciones.estadoTexto || 'Todos'}  ·  Severidad: ${opciones.severidadTexto || 'Todas'}  ·  Total: ${k.total}`);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  fText(metaFiltro, W - MX - 3.5, y + 4.8, { align: 'right' });
  dibujarBarraSemaforoTremor(doc, MX + 3.5, y + 6.8, CW - 7, dist);
  y += 20.5;

  // Mapa rápido por área (hasta 12 áreas, filas de 4)
  if (areas.length > 0) {
    const visibles = areas.slice(0, 12);
    const cols = 4;
    const rows = Math.ceil(visibles.length / cols);
    const pillGap = 2.6;
    const pillW = (CW - pillGap * (cols - 1)) / cols;
    const pillH = 10.6;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    setInk(TREMOR_PDF.muted);
    fText(`SEMÁFORO POR ÁREA (${areas.length}${areas.length > 12 ? ', top 12' : ''})`, MX, y + 3);
    y += 4.8;
    visibles.forEach((a, idx) => {
      const c = idx % cols;
      const r = Math.floor(idx / cols);
      const px = MX + c * (pillW + pillGap);
      const py = y + r * (pillH + 2.2);
      const pal = isaDe(a.peorNivel);
      setFill(TREMOR_PDF.white);
      setDraw(TREMOR_PDF.border);
      doc.setLineWidth(0.22);
      doc.roundedRect(px, py, pillW, pillH, 1.5, 1.5, 'FD');
      setFill(pal.solid);
      doc.circle(px + 3.4, py + pillH / 2, 1.45, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.1);
      setInk(TREMOR_PDF.ink);
      const areaNom = recortarTextoLineas(doc, a.area, pillW - 9, 1)[0];
      fText(areaNom, px + 6.4, py + 4.4);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.1);
      setInk(TREMOR_PDF.muted);
      const detArea = a.criticos > 0 ? `${a.activos} act. · ${a.criticos} crít.` : (a.activos > 0 ? `${a.activos} act. · ${a.resueltos} res.` : `${a.resueltos} resuelto(s)`);
      fText(sanitizePdfText(detArea), px + 6.4, py + 8.3);
    });
    y += rows * (pillH + 2.2) + 3.2;
  }

  // Fichas horizontales por grupo
  const CARD_H = 58;
  const CARD_GAP = 3.5;
  const FOTO_X_OFF = 4.2;
  const FOTO_W = 45;
  const FOTO_H = 34;
  const RIGHT_W = 46;
  const MID_W = CW - FOTO_X_OFF - FOTO_W - RIGHT_W - 6.5;

  const dibujarFichaHorizontal = (f, yTop) => {
    const pal = isaDe(f.criticidadTone);
    // Tarjeta blanca con borde fino y barra izquierda ISA-101
    setFill(TREMOR_PDF.white);
    setDraw(TREMOR_PDF.border);
    doc.setLineWidth(0.25);
    doc.roundedRect(MX, yTop, CW, CARD_H, 1.8, 1.8, 'FD');
    setFill(pal.solid);
    doc.roundedRect(MX, yTop, 2.2, CARD_H, 0.9, 0.9, 'F');

    // Columna derecha (caja de gestión #F9FAFB)
    const rx = MX + CW - RIGHT_W;
    setFill(TREMOR_PDF.canvas);
    doc.roundedRect(rx, yTop + 0.3, RIGHT_W - 0.3, CARD_H - 0.6, 1.4, 1.4, 'F');
    setDraw(TREMOR_PDF.border);
    doc.setLineWidth(0.2);
    doc.line(rx, yTop + 1, rx, yTop + CARD_H - 1);

    // Cabecera de foto + foto
    const fx = MX + FOTO_X_OFF;
    const fy = yTop + 3.4;
    if (f.fotoDataUrl) {
      try {
        doc.addImage(f.fotoDataUrl, formatoImagenPdf(f.fotoDataUrl, 'JPEG'), fx, fy, FOTO_W, FOTO_H);
        setDraw(TREMOR_PDF.border);
        doc.setLineWidth(0.2);
        doc.rect(fx, fy, FOTO_W, FOTO_H);
      } catch (err) {
        avisarImagen(f.equipo, err);
        dibujarPlaceholderFoto(doc, fx, fy, FOTO_W, FOTO_H, f.tecnica);
      }
    } else {
      dibujarPlaceholderFoto(doc, fx, fy, FOTO_W, FOTO_H, f.tecnica);
    }
    // Pie de foto: área + técnica
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    setInk(TREMOR_PDF.muted);
    fText(recortarTextoLineas(doc, f.areaLabel || '', FOTO_W, 1)[0], fx, fy + FOTO_H + 4.1);
    if (f.tecnica) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6);
      setInk(TREMOR_PDF.accentText);
      fText(recortarTextoLineas(doc, f.tecnica, FOTO_W, 1)[0], fx, fy + FOTO_H + 7.6);
    }

    // Columna central, misma jerarquía que la tarjeta en pantalla (js/hallazgos-vista.js):
    // 1) MH + componente / punto como título; 2) criticidad (color), estado y edad;
    // 3) análisis; 4) último seguimiento o cierre.
    const midX = fx + FOTO_W + 3.5;
    let cy = yTop + 3.4;
    doc.setFont('courier', 'bold');
    doc.setFontSize(10);
    setInk(TREMOR_PDF.ink);
    fText(f.equipo || '', midX, cy + 3.4);
    const eqW = doc.getTextWidth(sanitizePdfText(f.equipo || ''));
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    const compTit = f.componenteTitulo || [f.componente || 'General'].join('');
    const compLines = recortarTextoLineas(doc, `·  ${compTit}`, MID_W - eqW - 2, 1);
    fText(compLines[0] || '', midX + eqW + 2, cy + 3.4);
    cy += 6.4;

    // Mismo rótulo que el Badge de la pantalla (Crítico / Alto / Medio / Bajo); gris si ya se cerró
    const critTxt = f.criticidadTexto || f.criticidadCorto || f.criticidadLabel;
    const bw = dibujarBadgePildora(doc, critTxt, midX, cy, f.criticidadToneActual || f.criticidadTone, 6.2, 26);
    const bw2 = dibujarBadgePildora(doc, f.estadoEtiqueta || (f.cerrado ? 'Cerrado' : 'Abierto'), midX + bw + 1.6, cy, f.estadoTone || (f.cerrado ? 'resolved' : 'neutral'), 6.2, 30);
    const metaLinea = [f.edadTexto || (f.diasAbierto != null ? `${f.diasAbierto} d abierto` : ''), f.tecnica, f.modoFalla].filter(Boolean).join('  ·  ');
    if (metaLinea) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.4);
      setInk(TREMOR_PDF.muted);
      fText(recortarTextoLineas(doc, metaLinea, MID_W - bw - bw2 - 5, 1)[0] || '', midX + bw + bw2 + 4.2, cy + 3.2);
    }
    cy += 7.4;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    setInk(TREMOR_PDF.inkSoft);
    const tieneCierre = Boolean(f.cerrado && (f.notaCierre || f.valorAntes || f.valorDespues));
    const maxDescLines = tieneCierre ? 4 : 7;
    const descLines = recortarTextoLineas(doc, `Análisis: ${f.descripcion || 'Sin análisis registrado.'}`, MID_W, maxDescLines);
    descLines.forEach((ln) => {
      doc.text(ln, midX, cy + 1);
      cy += 3.25;
    });

    // Caja de cierre o último seguimiento
    const segBoxY = yTop + CARD_H - 16.5;
    const segBoxH = 13.5;
    if (tieneCierre) {
      setFill(TREMOR_ISA.resolved.bg);
      setDraw(TREMOR_ISA.resolved.border);
      doc.setLineWidth(0.2);
      doc.roundedRect(midX, segBoxY, MID_W, segBoxH, 1.2, 1.2, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.0);
      setInk(TREMOR_ISA.resolved.text);
      const headCierre = f.fechaResueltoCL ? `CIERRE (${f.fechaResueltoCL})` : 'CIERRE';
      const asFound = (f.valorAntes || f.valorDespues) ? `  ·  ${f.valorAntes || '—'} → ${f.valorDespues || '—'}` : '';
      fText(recortarTextoLineas(doc, `${headCierre}${asFound}`, MID_W - 4, 1)[0], midX + 2, segBoxY + 3.4);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.2);
      setInk(TREMOR_PDF.inkSoft);
      const lns = recortarTextoLineas(doc, f.notaCierre || 'Condición mitigada / cerrada.', MID_W - 4, 3);
      lns.forEach((ln, kIdx) => doc.text(ln, midX + 2, segBoxY + 6.4 + kIdx * 2.8));
    } else if (f.ultimoSeguimiento && f.ultimoSeguimiento.nota) {
      setFill(TREMOR_PDF.surfaceSoft);
      setDraw(TREMOR_PDF.border);
      doc.setLineWidth(0.2);
      doc.roundedRect(midX, segBoxY, MID_W, segBoxH, 1.2, 1.2, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.0);
      setInk(TREMOR_PDF.muted);
      fText(sanitizePdfText(`ÚLTIMO SEGUIMIENTO${f.ultimoSeguimiento.fechaCL ? ` · ${f.ultimoSeguimiento.fechaCL}` : ''}`), midX + 2, segBoxY + 3.4);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.2);
      setInk(TREMOR_PDF.inkSoft);
      const lns = recortarTextoLineas(doc, f.ultimoSeguimiento.nota, MID_W - 4, 3);
      lns.forEach((ln, kIdx) => doc.text(ln, midX + 2, segBoxY + 6.4 + kIdx * 2.8));
    }

    // Caja derecha: fechas, estado (con frecuencia y próximo control si está «En
    // seguimiento»), aviso SAP, parada y recomendación
    const rpx = rx + 3;
    const rw = RIGHT_W - 6;
    let ry = yTop + 4.8;
    const pintarDato = (lbl, val, colVal = TREMOR_PDF.ink) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.7);
      setInk(TREMOR_PDF.muted);
      fText(lbl.toUpperCase(), rpx, ry);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      setInk(colVal);
      fText(recortarTextoLineas(doc, val, rw, 1)[0], rpx, ry + 3.2);
      ry += 7.4;
    };

    pintarDato('Detectado', f.fechaDeteccionCL || '—');
    pintarDato('Estado', f.cerrado ? (f.fechaResueltoCL ? `Cerrado ${f.fechaResueltoCL}` : 'Cerrado') : [f.estadoEtiqueta || 'Abierto', f.frecuenciaTexto].filter(Boolean).join(' · '), f.cerrado ? TREMOR_ISA.resolved.text : (f.estadoTone === 'info' ? TREMOR_ISA.info.text : TREMOR_PDF.ink));
    // «En seguimiento» (marcado a mano): próximo control, en rojo si ya venció
    if (!f.cerrado && f.enSeguimiento && f.proximoSegCL) {
      pintarDato(f.segVencido ? 'Control vencido' : 'Próx. control', f.proximoSegCL, f.segVencido ? TREMOR_ISA.critical.text : TREMOR_PDF.ink);
    }
    const avisoTxt = f.aviso || f.tipoAvisoSugerido || 'Por emitir';
    pintarDato('Aviso SAP', avisoTxt, f.aviso ? TREMOR_PDF.accentText : TREMOR_PDF.muted);
    if (f.ventanaParada) {
      pintarDato('Ventana parada', f.ventanaParada);
    }

    // Recomendación al pie de la caja derecha
    const accY = Math.max(ry + 1, yTop + CARD_H - 19);
    setDraw(TREMOR_PDF.border);
    doc.setLineWidth(0.18);
    doc.line(rpx, accY - 1.5, rx + RIGHT_W - 3, accY - 1.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.7);
    setInk(TREMOR_PDF.muted);
    fText('RECOMENDACIÓN:', rpx, accY + 1);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.1);
    setInk(TREMOR_PDF.inkSoft);
    const accMax = Math.max(1, Math.min(4, Math.floor((yTop + CARD_H - 1.8 - (accY + 4)) / 2.7) + 1));
    const accLns = recortarTextoLineas(doc, f.recomendacion || f.accion || f.pieAccion || 'Seguimiento en terreno.', rw, accMax);
    accLns.forEach((ln, kIdx) => doc.text(ln, rpx, accY + 4 + kIdx * 2.7));
  };

  if (!grupos.length || grupos.every((g) => !(g.fichas && g.fichas.length))) {
    setFill(TREMOR_PDF.white);
    setDraw(TREMOR_PDF.border);
    doc.roundedRect(MX, y + 4, CW, 24, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    setInk(TREMOR_PDF.ink);
    fText('Sin hallazgos para la selección', W / 2, y + 14.5, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    setInk(TREMOR_PDF.muted);
    fText('Ajusta el período, estado o severidad en el selector para incluir registros.', W / 2, y + 20.5, { align: 'center' });
  } else {
    grupos.forEach((g) => {
      const fichas = Array.isArray(g.fichas) ? g.fichas : [];
      if (!fichas.length) return;
      // Cabecera de grupo + primera ficha juntas en la misma página
      if (y + 9 + CARD_H > LIMIT_Y) {
        doc.addPage('a4', 'portrait');
        y = pintarCabeceraPagina(false);
      }
      const palG = isaDe(g.tono || 'info');
      setFill(palG.solid);
      doc.circle(MX + 1.8, y + 3.4, 1.4, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      setInk(TREMOR_PDF.ink);
      fText(`${g.titulo}  (${fichas.length})`, MX + 5, y + 4.5);
      setDraw(TREMOR_PDF.border);
      doc.setLineWidth(0.2);
      doc.line(MX, y + 6.4, W - MX, y + 6.4);
      y += 8.6;

      fichas.forEach((f) => {
        if (y + CARD_H > LIMIT_Y) {
          doc.addPage('a4', 'portrait');
          y = pintarCabeceraPagina(false);
        }
        dibujarFichaHorizontal(f, y);
        y += CARD_H + CARD_GAP;
      });
      y += 2;
    });
  }

  // Pie de página en todas las hojas (con total real de páginas)
  const totalPags = doc.getNumberOfPages();
  for (let p = 1; p <= totalPags; p++) {
    doc.setPage(p);
    setDraw(TREMOR_PDF.border);
    doc.setLineWidth(0.22);
    doc.line(MX, H - 12.5, W - MX, H - 12.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    setInk(TREMOR_PDF.muted);
    const izq = [ubicacion, responsable].filter(Boolean).join('  ·  ');
    fText(izq, MX, H - 7.8);
    doc.setFont('helvetica', 'bold');
    setInk(TREMOR_PDF.inkSoft);
    fText(`${organizacion}  ·  Pág. ${p}/${totalPags}`, W - MX, H - 7.8, { align: 'right' });
  }

  const fileName = opciones.fileName || nombreArchivoPdf('Hallazgos-Boletin');
  if (opciones.preview === false) {
    doc.save(fileName);
    return true;
  }
  return openPreview(doc, fileName);
}

/**
 * Genera una presentación PDF widescreen 16:9 (297×167 mm) estilo Tremor + ISA-101:
 * portada limpia, lámina opcional «Pulso de Planta» (KPIs + barras por área +
 * foco inmediato) y láminas de tarjetas 2×2 o 2×3 con foto/seguimiento/SAP.
 */
export async function generateHallazgosDeckPdf(opciones = {}) {
  const JsPDF = await getJsPdf();
  const logoUrl = opciones.logoUrl || new URL('../assets/logo-cpf.png', import.meta.url).href;
  const logo = await loadLogo(logoUrl);

  const W = 297;
  const H = 167;
  const MX = 12;
  const CW = W - MX * 2;
  const doc = new JsPDF({ orientation: 'landscape', unit: 'mm', format: [W, H], compress: true });

  const setFill = (c) => doc.setFillColor(c[0], c[1], c[2]);
  const setDraw = (c) => doc.setDrawColor(c[0], c[1], c[2]);
  const setInk = (c) => doc.setTextColor(c[0], c[1], c[2]);
  const fText = (t, x, y, opts) => doc.text(sanitizePdfText(t), x, y, opts);

  const laminas = Array.isArray(opciones.laminas) ? opciones.laminas : [];
  const porArea = Array.isArray(opciones.porArea) ? opciones.porArea : [];
  const dist = Array.isArray(opciones.distribucionSev) ? opciones.distribucionSev : [];
  const prioritarios = Array.isArray(opciones.prioritarios) ? opciones.prioritarios : [];
  const kpisData = opciones.kpis || {
    total: opciones.totalHallazgos || 0,
    activos: Math.max(0, (opciones.totalHallazgos || 0) - (opciones.totalResueltos || 0)),
    criticos: opciones.totalCriticos || 0,
    altos: opciones.totalAltos || 0,
    vencidos: 0,
    resueltos: opciones.totalResueltos || 0,
    equipos: 0,
    pctResolucionCL: '0%'
  };
  const incluirResumen = opciones.incluirResumen !== false && (porArea.length > 0 || dist.length > 0 || Boolean(opciones.kpis));
  const totalPaginas = laminas.length + (incluirResumen ? 2 : 1);

  const idCfg = identidadPdf();
  const ubiCfg = (CONFIG_PLANTA && CONFIG_PLANTA.ubicacion) || {};
  const organizacion = opciones.organizacion || idCfg.organizacion || '';
  const plantaBase = idCfg.planta || '';
  const plantaLabel = opciones.plantaLabel || (plantaBase ? (/^planta\b/i.test(plantaBase) ? plantaBase : `Planta ${plantaBase}`) : '');
  const ubicacion = opciones.ubicacion || [ubiCfg.zona || ubiCfg.region || '', (CONFIG_PLANTA && CONFIG_PLANTA.identidad && CONFIG_PLANTA.identidad.unidad) || ''].filter(Boolean).join(' | ');
  const responsable = opciones.responsable || (CONFIG_PLANTA && CONFIG_PLANTA.identidad && CONFIG_PLANTA.identidad.equipo) || '';

  const pintarCabeceraLamina = (prefijo, acento) => {
    setFill(TREMOR_PDF.canvas);
    doc.rect(0, 0, W, H, 'F');
    setFill(TREMOR_PDF.accent);
    doc.rect(0, 0, W, 1.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    setInk(TREMOR_PDF.muted);
    fText(`${plantaLabel}${opciones.semanaPms ? `  ·  ${opciones.semanaPms}` : ''}`, MX, 9.8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17.5);
    setInk(TREMOR_PDF.ink);
    const pref = `${sanitizePdfText(prefijo)} | `;
    fText(pref, MX, 18.2);
    const pw = doc.getTextWidth(pref);
    setInk(TREMOR_PDF.accentText);
    fText(recortarTextoLineas(doc, acento, CW - pw - 50, 1)[0], MX + pw, 18.2);
    setDraw(TREMOR_PDF.border);
    doc.setLineWidth(0.28);
    doc.line(MX, 21.8, W - MX, 21.8);
    setFill(TREMOR_PDF.accent);
    doc.rect(MX, 21.4, 34, 0.9, 'F');
    dibujarLogoAjustado(doc, logo, W - MX - 44, 5.2, 44, 15, 'right');
  };

  const pintarPieLamina = (pagNum) => {
    setDraw(TREMOR_PDF.border);
    doc.setLineWidth(0.2);
    doc.line(MX, 155, W - MX, 155);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    setInk(TREMOR_PDF.inkSoft);
    fText(ubicacion, MX, 161);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    setInk(TREMOR_PDF.muted);
    fText(responsable, W / 2, 161, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    setInk(TREMOR_PDF.inkSoft);
    fText(`${organizacion}  ·  Pág. ${pagNum}/${totalPaginas}`, W - MX, 161, { align: 'right' });
  };

  // ---------------- Lámina 1: Portada limpia Tremor ----------------
  setFill(TREMOR_PDF.white);
  doc.rect(0, 0, W, H, 'F');
  setFill(TREMOR_PDF.accent);
  doc.rect(0, 0, 3.2, H, 'F');

  dibujarLogoAjustado(doc, logo, 18, 13, 88, 32, 'left');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  setInk(TREMOR_PDF.muted);
  fText(`${organizacion}  ·  Monitoreo de Condiciones`, W - 18, 28, { align: 'right' });
  setDraw(TREMOR_PDF.border);
  doc.setLineWidth(0.28);
  doc.line(18, 49, W - 18, 49);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  setInk(TREMOR_PDF.accentText);
  fText(`${opciones.periodoPortada || ''}${opciones.semanaPms ? `  ·  ${opciones.semanaPms}` : ''}`.replace(/^\s*·\s*|\s*·\s*$/g, ''), 18, 66);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(30);
  setInk(TREMOR_PDF.ink);
  fText(opciones.tituloPortada || 'HALLAZGOS RELEVANTES', 18, 80);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(16);
  setInk(TREMOR_PDF.accentText);
  fText(plantaLabel, 18, 91.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  setInk(TREMOR_PDF.muted);
  fText(`${opciones.fechaLarga || fechaCL(new Date())}  ·  ${responsable}`, 18, 102);

  // Banda inferior con 4 KPI Cards Tremor
  setFill(TREMOR_PDF.canvas);
  doc.rect(3.2, 118, W - 3.2, H - 118, 'F');
  setDraw(TREMOR_PDF.border);
  doc.setLineWidth(0.28);
  doc.line(3.2, 118, W, 118);

  const kwPort = (W - 36 - 15) / 4;
  dibujarKpiCardTremor(doc, 18, 127, kwPort, 27, 'Total hallazgos', kpisData.total ?? 0, `${kpisData.activos ?? 0} activo(s) en registro`, 'info', 21);
  dibujarKpiCardTremor(doc, 18 + (kwPort + 5), 127, kwPort, 27, 'Críticos activos', kpisData.criticos ?? 0, (kpisData.criticos ?? 0) > 0 ? 'Prioridad inmediata' : 'Sin críticos', (kpisData.criticos ?? 0) > 0 ? 'critical' : 'resolved', 21);
  dibujarKpiCardTremor(doc, 18 + (kwPort + 5) * 2, 127, kwPort, 27, 'Severidad alta', kpisData.altos ?? 0, 'Planificar intervención', 'high', 21);
  dibujarKpiCardTremor(doc, 18 + (kwPort + 5) * 3, 127, kwPort, 27, 'Resueltos', kpisData.resueltos ?? 0, `Tasa cierre: ${kpisData.pctResolucionCL || '0%'}`, 'resolved', 21);

  let pagActual = 1;

  // ---------------- Lámina 2 (opcional): Pulso de Planta ----------------
  if (incluirResumen) {
    pagActual += 1;
    doc.addPage([W, H], 'landscape');
    pintarCabeceraLamina('Pulso de Planta', 'Resumen ejecutivo');

    const kGap = 4.5;
    const kwR = (CW - kGap * 3) / 4;
    dibujarKpiCardTremor(doc, MX, 27, kwR, 21.5, 'Activos', kpisData.activos ?? 0, `${kpisData.equipos ?? 0} equipo(s)`, 'info', 17);
    dibujarKpiCardTremor(doc, MX + (kwR + kGap), 27, kwR, 21.5, 'Críticos activos', kpisData.criticos ?? 0, 'Atención inmediata', (kpisData.criticos ?? 0) > 0 ? 'critical' : 'resolved', 17);
    dibujarKpiCardTremor(doc, MX + (kwR + kGap) * 2, 27, kwR, 21.5, 'Severidad alta', kpisData.altos ?? 0, 'Planificar intervención', (kpisData.altos ?? 0) > 0 ? 'high' : 'neutral', 17);
    dibujarKpiCardTremor(doc, MX + (kwR + kGap) * 3, 27, kwR, 21.5, 'Resueltos', kpisData.resueltos ?? 0, `Cierre: ${kpisData.pctResolucionCL || '0%'}`, 'resolved', 17);

    // Barra semáforo ISA-101
    setFill(TREMOR_PDF.white);
    setDraw(TREMOR_PDF.border);
    doc.setLineWidth(0.25);
    doc.roundedRect(MX, 52.5, CW, 17, 1.8, 1.8, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    setInk(TREMOR_PDF.muted);
    fText('DISTRIBUCIÓN DE SEVERIDAD (ISA-101)', MX + 4, 57.5);
    if (dist.length) dibujarBarraSemaforoTremor(doc, MX + 4, 59.5, CW - 8, dist);

    // Izquierda: gráfico de barras horizontales apiladas por Área (top 8)
    const boxY = 74;
    const boxH = 77;
    const leftW = 148;
    setFill(TREMOR_PDF.white);
    setDraw(TREMOR_PDF.border);
    doc.roundedRect(MX, boxY, leftW, boxH, 1.8, 1.8, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    setInk(TREMOR_PDF.ink);
    fText('Hallazgos activos por área (top 8)', MX + 4.5, boxY + 7);
    const MAX_AREAS_DECK = 8;
    const topAreas = porArea.filter((a) => a.activos > 0).slice(0, MAX_AREAS_DECK);
    const maxAct = Math.max(1, ...topAreas.map((a) => a.activos));
    if (!topAreas.length) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      setInk(TREMOR_PDF.muted);
      fText('Sin hallazgos activos por área.', MX + leftW / 2, boxY + boxH / 2, { align: 'center' });
    } else {
      const barStartX = MX + 36;
      const barMaxW = leftW - 50;
      const stepY = Math.min(8.1, (boxH - 15) / topAreas.length);
      topAreas.forEach((a, i) => {
        const by = boxY + 13 + i * stepY;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.2);
        setInk(TREMOR_PDF.inkSoft);
        fText(recortarTextoLineas(doc, a.area, 30, 1)[0], MX + 4.5, by + 3.6);
        setFill(TREMOR_PDF.surfaceSoft);
        doc.roundedRect(barStartX, by, barMaxW, 4.4, 0.8, 0.8, 'F');
        let sx = barStartX;
        const segs = [
          { n: a.criticos, c: TREMOR_ISA.critical.solid },
          { n: a.altos, c: TREMOR_ISA.high.solid },
          { n: a.medios, c: TREMOR_ISA.medium.solid }
        ];
        segs.forEach((sg) => {
          if (!sg.n) return;
          const sw = Math.max(1, (sg.n / maxAct) * barMaxW);
          setFill(sg.c);
          doc.rect(sx, by, Math.min(sw, barStartX + barMaxW - sx), 4.4, 'F');
          sx += sw;
        });
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        setInk(TREMOR_PDF.ink);
        fText(String(a.activos), barStartX + barMaxW + 2.5, by + 3.5);
      });
    }

    // Derecha: Foco inmediato (top 5 críticos / vencidos)
    const rxBox = MX + leftW + 5;
    const rightW = CW - leftW - 5;
    setFill(TREMOR_PDF.white);
    setDraw(TREMOR_PDF.border);
    doc.roundedRect(rxBox, boxY, rightW, boxH, 1.8, 1.8, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    setInk(TREMOR_PDF.ink);
    fText('Foco inmediato (prioritarios)', rxBox + 4.5, boxY + 7);
    if (!prioritarios.length) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      setInk(TREMOR_PDF.muted);
      fText('Sin hallazgos prioritarios abiertos.', rxBox + rightW / 2, boxY + boxH / 2, { align: 'center' });
    } else {
      prioritarios.slice(0, 5).forEach((pItem, idx) => {
        const py = boxY + 11.5 + idx * 12.6;
        const pal = isaDe(pItem.criticidadTone);
        setFill(TREMOR_PDF.canvas);
        setDraw(TREMOR_PDF.border);
        doc.setLineWidth(0.2);
        doc.roundedRect(rxBox + 4, py, rightW - 8, 10.6, 1.2, 1.2, 'FD');
        setFill(pal.solid);
        doc.rect(rxBox + 4, py, 1.6, 10.6, 'F');
        doc.setFont('courier', 'bold');
        doc.setFontSize(7.6);
        setInk(TREMOR_PDF.ink);
        fText(pItem.equipo || '', rxBox + 7.5, py + 4.4);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.4);
        setInk(TREMOR_PDF.muted);
        fText(recortarTextoLineas(doc, `${pItem.areaLabel || ''}${pItem.componente ? ` · ${pItem.componente}` : ''}`, rightW - 44, 1)[0], rxBox + 25, py + 4.3);
        const estTxt = pItem.aviso ? `SAP ${pItem.aviso}` : (pItem.tipoAvisoSugerido || pItem.criticidadCorto || '');
        dibujarBadgePildora(doc, estTxt, rxBox + rightW - 31, py + 1.9, pItem.criticidadTone, 5.5, 25);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.3);
        setInk(TREMOR_PDF.inkSoft);
        fText(recortarTextoLineas(doc, pItem.descripcion || '', rightW - 14, 1)[0], rxBox + 7.5, py + 8.5);
      });
    }
    pintarPieLamina(pagActual);
  }

  // ---------------- Láminas de hallazgos (2×2 amplio o 2×3 compacto) ----------------
  const GRID_TOP = 26.5;
  const GRID_BOTTOM = 152;
  const GAP_X = 5.5;
  const GAP_Y = 4.5;

  laminas.forEach((lamina) => {
    pagActual += 1;
    doc.addPage([W, H], 'landscape');
    const sufPag = lamina.totalPaginasDia > 1 ? ` (${lamina.paginaDia}/${lamina.totalPaginasDia})` : '';
    const tituloDest = `${lamina.tituloGrupo || lamina.fechaTexto || ''}${sufPag}`;
    pintarCabeceraLamina('Hallazgos', tituloDest);

    const tarjetas = Array.isArray(lamina.tarjetas) ? lamina.tarjetas : [];
    const modo2x2 = Number(opciones.porLamina) === 4 || tarjetas.length <= 4;
    const filas = modo2x2 ? 2 : 3;
    const cardW = (CW - GAP_X) / 2;
    const cardH = (GRID_BOTTOM - GRID_TOP - GAP_Y * (filas - 1)) / filas;
    const fotoW = modo2x2 ? 52 : 42;
    const barFootH = modo2x2 ? 9.5 : 7.5;

    tarjetas.forEach((t, k) => {
      const col = Math.floor(k / filas);
      const row = k % filas;
      const x = MX + col * (cardW + GAP_X);
      const yCard = GRID_TOP + row * (cardH + GAP_Y);
      const pal = isaDe(t.criticidadTone);

      // Marco blanco redondeado Tremor + acento lateral izquierdo ISA-101
      setFill(TREMOR_PDF.white);
      setDraw(TREMOR_PDF.border);
      doc.setLineWidth(0.28);
      doc.roundedRect(x, yCard, cardW, cardH, 2, 2, 'FD');
      setFill(pal.solid);
      doc.roundedRect(x, yCard, 2.2, cardH, 1, 1, 'F');

      // Cabecera interna: badge suave + MH + área + fecha/días
      const headY = yCard + 3.2;
      const critTxtDeck = t.criticidadTexto || t.criticidadCorto || t.criticidadLabel;
      const bw = dibujarBadgePildora(doc, critTxtDeck, x + 5, headY, t.criticidadToneActual || t.criticidadTone, modo2x2 ? 6.5 : 5.8, 28);
      doc.setFont('courier', 'bold');
      doc.setFontSize(modo2x2 ? 9.6 : 8.5);
      setInk(TREMOR_PDF.ink);
      fText(t.equipo || '', x + 5 + bw + 2.5, headY + (modo2x2 ? 3.8 : 3.4));
      const areaMeta = [t.areaLabel, t.estadoEtiqueta, t.frecuenciaTexto, t.edadTexto || (t.diasAbierto != null ? `${t.diasAbierto} d` : '')].filter(Boolean).join(' · ');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(modo2x2 ? 6.5 : 5.8);
      setInk(TREMOR_PDF.muted);
      fText(sanitizePdfText(areaMeta), x + cardW - 3.5, headY + (modo2x2 ? 3.6 : 3.2), { align: 'right' });

      // Foto izquierda
      const fotoX = x + 5;
      const fotoY = yCard + (modo2x2 ? 10.8 : 9.4);
      const fotoH = cardH - (modo2x2 ? 10.8 : 9.4) - barFootH - 2.6;
      if (t.fotoDataUrl) {
        try {
          doc.addImage(t.fotoDataUrl, formatoImagenPdf(t.fotoDataUrl, 'JPEG'), fotoX, fotoY, fotoW, fotoH);
          setDraw(TREMOR_PDF.border);
          doc.setLineWidth(0.2);
          doc.rect(fotoX, fotoY, fotoW, fotoH);
        } catch (err) {
          avisarImagen(t.equipo, err);
          dibujarPlaceholderFoto(doc, fotoX, fotoY, fotoW, fotoH, t.tecnica);
        }
      } else {
        dibujarPlaceholderFoto(doc, fotoX, fotoY, fotoW, fotoH, t.tecnica);
      }

      // Columna derecha: componente / punto (título junto al MH), Análisis y cierre/seguimiento
      const rx = fotoX + fotoW + 3.5;
      const rw = x + cardW - rx - 3.5;
      let ty = fotoY + 2.8;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(modo2x2 ? 7.6 : 6.8);
      setInk(TREMOR_PDF.ink);
      const subComp = [t.componenteTitulo || t.componente || 'General', t.modoFalla || t.tecnica].filter(Boolean).join(' · ');
      const compLines = recortarTextoLineas(doc, subComp, rw, 2);
      compLines.forEach((ln) => {
        doc.text(ln, rx, ty);
        ty += modo2x2 ? 3.5 : 2.95;
      });
      ty += modo2x2 ? 1.0 : 0.7;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(modo2x2 ? 7.2 : 6.5);
      setInk(TREMOR_PDF.inkSoft);
      const tieneCierre = Boolean(t.cerrado && t.notaCierre);
      const tieneBloque = tieneCierre || (modo2x2 && Boolean(t.ultimoSeguimiento && t.ultimoSeguimiento.nota));
      const descLines = recortarTextoLineas(doc, `Análisis: ${t.descripcion || 'Sin análisis registrado.'}`, rw, modo2x2 ? (tieneBloque ? 4 : 7) : (tieneBloque ? 2 : 4));
      descLines.forEach((ln) => {
        doc.text(ln, rx, ty);
        ty += modo2x2 ? 3.3 : 2.8;
      });

      if (tieneBloque) {
        const bh = modo2x2 ? 11.4 : 8.6;
        const sy = yCard + cardH - barFootH - bh - 2.2;
        setFill(tieneCierre ? TREMOR_ISA.resolved.bg : TREMOR_PDF.surfaceSoft);
        setDraw(tieneCierre ? TREMOR_ISA.resolved.border : TREMOR_PDF.border);
        doc.setLineWidth(0.18);
        doc.roundedRect(rx, sy, rw, bh, 1, 1, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(modo2x2 ? 5.7 : 5.3);
        setInk(tieneCierre ? TREMOR_ISA.resolved.text : TREMOR_PDF.muted);
        const titBloque = tieneCierre
          ? `CIERRE${t.fechaResueltoCL ? ` · ${t.fechaResueltoCL}` : ''}`
          : `ÚLT. SEG.${t.ultimoSeguimiento.fechaCL ? ` · ${t.ultimoSeguimiento.fechaCL}` : ''}`;
        fText(sanitizePdfText(titBloque), rx + 2, sy + 2.9);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(modo2x2 ? 6.0 : 5.6);
        setInk(TREMOR_PDF.inkSoft);
        const bodyBloque = tieneCierre ? t.notaCierre : t.ultimoSeguimiento.nota;
        const sLns = recortarTextoLineas(doc, bodyBloque, rw - 4, modo2x2 ? 3 : 2);
        sLns.forEach((ln, kIdx) => doc.text(ln, rx + 2, sy + 5.6 + kIdx * (modo2x2 ? 2.5 : 2.3)));
      }

      // Pie de tarjeta: Recomendación + Aviso SAP (sin próxima medición interna)
      const fyFoot = yCard + cardH - barFootH;
      setFill(TREMOR_PDF.surfaceSoft);
      doc.roundedRect(x + 2.2, fyFoot, cardW - 2.4, barFootH - 0.2, 0.8, 0.8, 'F');
      setDraw(TREMOR_PDF.border);
      doc.setLineWidth(0.18);
      doc.line(x + 2.2, fyFoot, x + cardW - 0.2, fyFoot);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(modo2x2 ? 6.5 : 6.0);
      setInk(TREMOR_PDF.inkSoft);
      const pieIzq = `Recomendación: ${t.recomendacion || t.accion || t.pieAccion || 'En seguimiento'}`;
      const metaDer = t.aviso ? `SAP ${t.aviso}` : (t.tipoAvisoSugerido || '');
      // «En seguimiento»: próximo control a la derecha del pie, en rojo si venció
      const ctrlDer = !t.cerrado && t.enSeguimiento && t.proximoSegCL ? `${t.segVencido ? 'Control vencido' : 'Próx. control'} ${t.proximoSegCL}` : '';
      const anchoMeta = metaDer ? doc.getTextWidth(sanitizePdfText(metaDer)) + 3 : 0;
      const anchoCtrl = ctrlDer ? doc.getTextWidth(sanitizePdfText(ctrlDer)) + 3 : 0;
      fText(recortarTextoLineas(doc, pieIzq, cardW - Math.max(12, anchoMeta + anchoCtrl + 9), 1)[0], x + 5, fyFoot + barFootH / 2 + 1.1);
      if (metaDer) {
        setInk(t.aviso ? TREMOR_PDF.accentText : TREMOR_PDF.muted);
        fText(sanitizePdfText(metaDer), x + cardW - 3.5, fyFoot + barFootH / 2 + 1.1, { align: 'right' });
      }
      if (ctrlDer) {
        setInk(t.segVencido ? TREMOR_ISA.critical.text : TREMOR_PDF.inkSoft);
        fText(sanitizePdfText(ctrlDer), x + cardW - 3.5 - anchoMeta, fyFoot + barFootH / 2 + 1.1, { align: 'right' });
      }
    });

    pintarPieLamina(pagActual);
  });

  const fileName = opciones.fileName || nombreArchivoPdf('Hallazgos-Visual');
  if (opciones.preview === false) {
    doc.save(fileName);
    return true;
  }
  return openPreview(doc, fileName);
}
