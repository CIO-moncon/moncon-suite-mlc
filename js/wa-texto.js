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
