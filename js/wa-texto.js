// @ts-check
// ============================================================================
// js/wa-texto.js — Helpers para textos de WhatsApp / portapapeles (módulo puro)
// ----------------------------------------------------------------------------
// Sin DOM ni Firebase: se puede importar desde cualquier módulo y desde node --test.
//   limpio(v, respaldo)  → texto sin HTML, sin entidades, sin saltos ni espacios
//                          dobles; si viene vacío/undefined/null/NaN, el respaldo.
//   b(v)                 → *negrita* segura: sin espacios pegados a los asteriscos
//                          ni asteriscos internos; vacío → '—' (nunca '*undefined*').
//   cerrar(lineas)       → une con \n, quita líneas null/false, espacios al final
//                          y líneas en blanco dobles.
//   lineasLibres(v)      → texto libre de varias líneas SIN CORTAR: conserva los
//                          saltos que escribió el usuario, limpia HTML/entidades y
//                          neutraliza los caracteres de formato de WhatsApp.
//   campoWa(et, v, s)    → «Etiqueta: texto» en una línea, o la etiqueta y debajo
//                          cada línea del texto con sangría si tiene varias.
//   planEnvioWa(texto)   → cómo enviar sin que el enlace wa.me corte el texto.
// ============================================================================

const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };

/** Texto limpio de una sola línea. Valores vacíos o "undefined" → respaldo. */
export function limpio(valor, respaldo = '—') {
  if (valor === null || valor === undefined || (typeof valor === 'number' && !Number.isFinite(valor))) return respaldo;
  const s = String(valor)
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (ent, cod) => {
      const c = cod.toLowerCase();
      if (ENTIDADES[c] !== undefined) return ENTIDADES[c];
      if (c.startsWith('#x')) return String.fromCodePoint(parseInt(c.slice(2), 16));
      if (c.startsWith('#')) return String.fromCodePoint(Number(c.slice(1)));
      return ent;
    })
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s || /^(undefined|null|nan|—|-)$/i.test(s)) return respaldo;
  return s;
}

/** Negrita de WhatsApp que siempre se cierra bien. */
export function b(valor, respaldo = '—') {
  const s = limpio(valor, '').replace(/\*/g, '').trim();
  return s ? `*${s}*` : respaldo;
}

/** Une líneas para WhatsApp: LF, sin espacios al final, sin dobles líneas en blanco. */
export function cerrar(lineas) {
  return (lineas || [])
    .filter((l) => l !== null && l !== undefined && l !== false)
    .join('\n')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Plural simple: plural(1, 'equipo') → '1 equipo'; plural(2, 'equipo') → '2 equipos'. */
export function plural(n, singular, pluralTxt = `${singular}s`, { conNumero = true } = {}) {
  const palabra = Number(n) === 1 ? singular : pluralTxt;
  return conNumero ? `${n} ${palabra}` : palabra;
}

/** Corta un texto largo en el último espacio antes de max (con "…"), nunca a mitad de palabra. */
export function cortarEnPalabra(texto, max = 110) {
  const s = limpio(texto, '');
  if (s.length <= max) return s;
  const corte = s.slice(0, max - 1);
  const i = corte.lastIndexOf(' ');
  return `${(i > max * 0.6 ? corte.slice(0, i) : corte).replace(/[\s,.;:–-]+$/, '')}…`;
}

/** Cabecera común: *Título · Planta* y, si se da, una línea 📅 con la fecha y un dato. */
export function encabezadoWa(titulo, planta, lineaFecha) {
  const t = [limpio(titulo, ''), limpio(planta, '')].filter(Boolean).join(' · ');
  return [b(t), lineaFecha ? `📅 ${lineaFecha}` : null];
}

/** Lista con tope: muestra hasta `tope` ítems (cada uno puede ser varias líneas) y "y N más…". */
export function conTope(items, tope, aLineas) {
  const lista = Array.isArray(items) ? items : [];
  const out = [];
  lista.slice(0, tope).forEach((it, i) => { [].concat(aLineas(it, i)).forEach((l) => out.push(l)); });
  if (lista.length > tope) out.push(`… y ${lista.length - tope} más`);
  return out;
}

/**
 * WhatsApp toma * ~ y ``` como formato: en texto libre (observaciones, notas) se
 * cambian por signos que se ven igual y no activan negritas ni tachados.
 */
export function sinFormatoWa(valor) {
  return String(valor ?? '').replace(/```/g, "'''").replace(/\*/g, '∗').replace(/~/g, '∼');
}

/**
 * Texto libre de varias líneas, completo (nunca se corta): una entrada por línea
 * escrita por el usuario, sin HTML ni entidades, sin líneas vacías (para que no se
 * confundan con la separación entre bloques) y sin caracteres de formato.
 */
export function lineasLibres(valor) {
  if (valor === null || valor === undefined) return [];
  return String(valor)
    .split(/<br\s*\/?>|<\/p>|<\/li>|<\/div>|\r\n?|\n/i)
    .map((l) => limpio(l, ''))
    .filter(Boolean)
    .map(sinFormatoWa);
}

/**
 * Campo de un bloque: «Etiqueta: texto» si cabe en una línea lógica; si el texto
 * trae varias líneas, la etiqueta va sola y cada línea debajo con sangría extra.
 * `transformar` se aplica al texto completo antes de partirlo (p. ej. textoCL).
 */
export function campoWa(etiqueta, valor, sangria = '   ', transformar = (s) => s) {
  const lineas = lineasLibres(valor === null || valor === undefined ? valor : transformar(String(valor)));
  if (!lineas.length) return [];
  if (lineas.length === 1) return [`${sangria}${etiqueta}: ${lineas[0]}`];
  return [`${sangria}${etiqueta}:`, ...lineas.map((l) => `${sangria}${sangria}${l}`)];
}

/**
 * Largo máximo de un enlace wa.me que abre completo en los navegadores y en
 * WhatsApp Web (más largo, algunos lo cortan sin avisar). Medido sobre
 * encodeURIComponent(texto).
 */
export const WA_URL_MAX = 2000;

/**
 * Cómo enviar el texto sin perder nada:
 *  - 'compartir': teléfono con navigator.share (sin límite de largo);
 *  - 'enlace'   : wa.me con el texto (cabe en WA_URL_MAX);
 *  - 'copiar'   : texto largo en computador → se copia completo al portapapeles y
 *                 se abre WhatsApp sin texto para pegarlo (url sin ?text).
 */
export function planEnvioWa(texto, { puedeCompartir = false, movil = false } = {}) {
  const t = String(texto ?? '');
  if (puedeCompartir && movil) return { modo: 'compartir', url: '' };
  const cod = encodeURIComponent(t);
  if (cod.length <= WA_URL_MAX) return { modo: 'enlace', url: `https://wa.me/?text=${cod}` };
  return { modo: 'copiar', url: 'https://wa.me/' };
}
