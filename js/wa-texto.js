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
