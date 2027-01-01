// Validador común para salidas de reporte (PDF y WhatsApp). Lo usan los *.test.mjs.
// Rechaza: undefined/null/NaN visibles, fechas ISO (aaaa-mm-dd) o dd-mm-aa,
// dd/mm/aaaa, decimales con punto (7.83), entidades HTML y asteriscos impares.

export function textosDe(valor, out = []) {
  if (valor === null || valor === undefined) return out;
  if (typeof valor === 'string') out.push(valor);
  else if (typeof valor === 'number') out.push(String(valor));
  else if (Array.isArray(valor)) valor.forEach((v) => textosDe(v, out));
  else if (typeof valor === 'object') {
    for (const [k, v] of Object.entries(valor)) {
      if (['dataUrl', 'tone', 'highlight', 'widths', 'fileName', 'reference', 'colores'].includes(k)) continue;
      textosDe(v, out);
    }
  }
  return out;
}

export function problemasReporte(texto, { whatsapp = false, lineasLargas = false } = {}) {
  const p = [];
  const t = String(texto);
  if (/\bundefined\b|\bnull\b|\bNaN\b/.test(t)) p.push('undefined/null/NaN');
  if (/(^|[^\d\w-])\d{4}-\d{2}-\d{2}(?![\d\wT:-])/.test(t)) p.push('fecha ISO');
  if (/(^|[^\d\w-])\d{2}-\d{2}-\d{2}(?![\d\w-])/.test(t)) p.push('fecha dd-mm-aa');
  if (/\b\d{1,2}\/\d{1,2}\/\d{4}\b/.test(t)) p.push('fecha dd/mm/aaaa');
  if (/(^|[^\d.\w])\d+\.\d{1,2}(?![\d.\w])/.test(t)) p.push('decimal con punto');
  if (/&(amp|lt|gt|quot|#39|nbsp);/.test(t)) p.push('entidad HTML');
  if (whatsapp) {
    t.split('\n').forEach((l, i) => {
      if ((l.match(/\*/g) || []).length % 2) p.push(`asteriscos impares en línea ${i + 1}: ${l}`);
      if (/\*\s|\s\*(?=[\s,.;:)]|$)/.test(l.replace(/^\s*\*\s/, ''))) {
        // "* texto" o "texto *" dentro de una negrita rompe el formato de WhatsApp
        const negritas = l.match(/\*[^*]*\*/g) || [];
        if (negritas.some((n) => /^\*\s|\s\*$/.test(n))) p.push(`negrita con espacio interno en línea ${i + 1}: ${l}`);
      }
      if (!lineasLargas && l.length > 120) p.push(`línea de ${l.length} caracteres: ${l.slice(0, 40)}…`);
    });
    if (/\n\n\n/.test(t)) p.push('líneas en blanco dobles');
    if (/\r/.test(t)) p.push('CRLF');
  }
  return p;
}
